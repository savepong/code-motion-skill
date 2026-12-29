// bun run lint:policy <projectId> [--platforms yt,tt,ig,fb] [--channel default|<profile>] [--strict] [--json]
// bun run lint:policy --all [--platforms yt,tt,ig,fb] [--channel default|<profile>] [--strict] [--json]
// bun run lint:policy --backfill-ledger [--no-oembed]
// Standalone 4-platform (YouTube, TikTok, Instagram Reels, Facebook Reels) 2025–2026 policy compliance audit.
import { execFileSync } from "node:child_process"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { getProjectPaths, loadSocialConfig, loadSocialEnv, parseArgs } from "./social-utils"
import {
  ALL_POLICY_PLATFORMS,
  auditAllPlatformsPolicy,
  detectCommercialPromo,
  detectTrademarkSpecAd,
  formatMultiPlatformAuditReport,
  parsePolicyPlatforms,
  type MultiPlatformAuditResult,
  type PolicyPlatform,
} from "./social-policy"
import { resolveYouTubeCaptionTracks, resolveYouTubeChannelProfile, resolveYouTubeLocalizations } from "./youtube-meta"
import {
  auditTvGlobalReadiness,
  auditYouTubePolicy,
  computeFileSha256,
  formatPolicyAuditReport,
  formatTvReadinessReport,
  getUploadLedgerPath,
  inferChannelProfileFromUploadMeta,
  loadYouTubeUploadLedger,
  recordYouTubeUpload,
  resolveSyntheticMediaDisclosure,
  saveYouTubeUploadLedger,
  type YouTubeUploadLedger,
} from "./youtube-policy"

const tutorialRoot = join(import.meta.dir, "..")
const repoRoot = join(tutorialRoot, "..", "..")
loadSocialEnv(tutorialRoot)

function readJsonIfExists<T>(filePath: string): T | null {
  if (!existsSync(filePath)) return null
  try {
    return JSON.parse(readFileSync(filePath, "utf8")) as T
  } catch {
    return null
  }
}

export function discoverAllProjectIds(): string[] {
  const ids = new Set<string>()
  const projectsDir = join(repoRoot, "projects")
  if (existsSync(projectsDir)) {
    for (const entry of readdirSync(projectsDir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith(".") || /-shared$/i.test(entry.name)) continue
      ids.add(entry.name)
    }
  }
  const builtInDir = join(tutorialRoot, "src", "videos")
  if (existsSync(builtInDir)) {
    for (const entry of readdirSync(builtInDir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith(".")) continue
      ids.add(entry.name)
    }
  }
  return Array.from(ids).sort()
}

function probeVideoStream(filePath: string): { width?: number; height?: number; durationSec?: number } {
  if (!existsSync(filePath)) return {}
  try {
    const out = execFileSync("ffprobe", [
      "-v",
      "error",
      "-select_streams",
      "v:0",
      "-show_entries",
      "stream=width,height:format=duration",
      "-of",
      "json",
      filePath,
    ]).toString()
    const parsed = JSON.parse(out) as {
      streams?: Array<{ width?: number; height?: number }>
      format?: { duration?: string }
    }
    const stream = parsed.streams?.[0]
    const dur = parsed.format?.duration ? Number(parsed.format.duration) : undefined
    return {
      width: typeof stream?.width === "number" ? stream.width : undefined,
      height: typeof stream?.height === "number" ? stream.height : undefined,
      durationSec: typeof dur === "number" && Number.isFinite(dur) ? dur : undefined,
    }
  } catch {
    return {}
  }
}

export function inspectProjectForPolicy(
  id: string,
  opts?: {
    channel?: string
    aspect?: "9:16" | "16:9" | "1:1"
    tv?: boolean
    ledger?: YouTubeUploadLedger
    platforms?: PolicyPlatform[]
    videoPathOverride?: string
    skipSha256?: boolean
  }
) {
  const { projectDir } = getProjectPaths(tutorialRoot, id)

  let socialConfig: ReturnType<typeof loadSocialConfig>["config"] = {}
  try {
    socialConfig = loadSocialConfig(tutorialRoot, id).config
  } catch {
    // social.json is optional for early-stage projects
  }

  const narration = readJsonIfExists<{
    engine?: string
    voice?: string
    duration?: number
    beats?: Array<{ start?: number; text?: string; engine?: string; voice?: string }>
    cast?: Record<string, string | { engine?: string; voice?: string }>
    social?: { title?: string; description?: string; tags?: string[] }
  }>(join(projectDir, "narration.json"))

  const hasLyrics = existsSync(join(projectDir, "lyrics.json"))
  const visualsPath = join(projectDir, "visuals.js")
  const visualsCode = existsSync(visualsPath) ? readFileSync(visualsPath, "utf8") : ""

  const dirFiles = existsSync(projectDir) ? readdirSync(projectDir) : []
  const hasLegacyVoiceFile = dirFiles.some((f) => /-voice\.(mp3|wav)$/i.test(f))

  // Gather extra context from local AI video shoot scripts (e.g. Wan2.2 / MLX) & storyboards
  let extraSyntheticContext = visualsCode.slice(0, 4000)
  for (const f of dirFiles) {
    if (/^(?:shoot|gen|generate).*\.py$/i.test(f) || /^jobs.*\.json$/i.test(f)) {
      try {
        extraSyntheticContext += "\n" + readFileSync(join(projectDir, f), "utf8").slice(0, 4000)
      } catch {}
    }
  }
  const storyboardPath = join(projectDir, "storyboard.html")
  const storyboardText = existsSync(storyboardPath)
    ? readFileSync(storyboardPath, "utf8").slice(0, 4000)
    : ""

  let inferredStyle: string | undefined
  if (/window\.MV\b|music-video/i.test(visualsCode) || hasLyrics) {
    inferredStyle = "music-video"
  }

  let musicSource: string | undefined
  const musicFile = dirFiles.find((f) => /music|suno|acestep/i.test(f) && /\.(mp3|wav)$/i.test(f))
  if (musicFile) musicSource = musicFile
  if (!musicSource && /suno|acestep|ace-step|lyria/i.test(visualsCode)) {
    musicSource = visualsCode.match(/suno|acestep|ace-step|lyria/i)?.[0]
  }

  // Detect multiple full-length alternate-ending movie cuts in out/ (e.g. saphan-nam-happy & saphan-nam-sad)
  const outDir = join(projectDir, "out")
  const outMp4s = existsSync(outDir) ? readdirSync(outDir).filter((f) => f.endsWith(".mp4")) : []
  const fullMovieVariants = outMp4s.filter(
    (f) => !/-vertical\.mp4$/i.test(f) && !/-square\.mp4$/i.test(f) && !/-tv\.mp4$/i.test(f)
  )
  const multipleFullMovieVariants =
    fullMovieVariants.length > 1 && /movie/i.test(id) ? fullMovieVariants : undefined

  const channelProfile = resolveYouTubeChannelProfile(
    opts?.channel ?? socialConfig.youtube?.channel,
    process.env
  )
  const title = socialConfig.youtube?.title ?? narration?.social?.title ?? id
  const description = socialConfig.youtube?.description ?? narration?.social?.description ?? ""
  const tags = socialConfig.youtube?.tags ?? narration?.social?.tags ?? []

  const synthetic = resolveSyntheticMediaDisclosure({
    configValue: socialConfig.youtube?.containsSyntheticMedia,
    description,
    tags,
    extraContext: extraSyntheticContext,
  })

  const platforms = opts?.platforms ?? [...ALL_POLICY_PLATFORMS]
  const includesYt = platforms.includes("yt")
  const aspect = opts?.tv ? "16:9" : (opts?.aspect ?? "9:16")
  const tvCandidate = join(projectDir, "out", `${id}-tv.mp4`)
  const relVideo =
    opts?.tv && existsSync(tvCandidate)
      ? `out/${id}-tv.mp4`
      : aspect === "1:1"
        ? socialConfig.files?.squareVideo || `out/${id}-square.mp4`
        : aspect === "9:16"
          ? socialConfig.files?.verticalVideo || `out/${id}-vertical.mp4`
          : socialConfig.files?.landscapeVideo || `out/${id}.mp4`
  const absVideoPath = opts?.videoPathOverride ?? join(projectDir, relVideo)
  const videoSha256 = includesYt && !opts?.skipSha256 ? computeFileSha256(absVideoPath) : undefined

  // Resolve vertical video path & duration for TikTok / IG / FB policy checks
  const verticalRel = socialConfig.files?.verticalVideo || `out/${id}-vertical.mp4`
  const verticalAbs = join(projectDir, verticalRel)
  const fallbackMainAbs = join(projectDir, `out/${id}.mp4`)
  const hasVerticalVideoPath = existsSync(verticalAbs)
  const probeTarget = opts?.videoPathOverride
    ? opts.videoPathOverride
    : existsSync(verticalAbs)
      ? verticalAbs
      : existsSync(fallbackMainAbs)
        ? fallbackMainAbs
        : outMp4s[0]
          ? join(outDir, outMp4s[0])
          : absVideoPath
  const probedPrimary = probeVideoStream(probeTarget)
  const durationSec = probedPrimary.durationSec ?? narration?.duration

  const ledger = includesYt ? (opts?.ledger ?? loadYouTubeUploadLedger(getUploadLedgerPath(repoRoot))) : undefined
  const youtubeInput = includesYt
    ? {
        projectId: id,
        channel: channelProfile.id,
        title,
        description,
        style: inferredStyle,
        narration,
        hasNarration: Boolean(narration),
        hasLegacyVoiceFile,
        hasLyrics,
        musicSource,
        storyboardText,
        multipleFullMovieVariants,
        containsSyntheticMedia: synthetic.containsSyntheticMedia,
        videoSha256,
        ledger,
      }
    : undefined

  const scriptText = (narration?.beats ?? []).map((b) => b.text ?? "").join(" ")
  const hasExplicitMultiPlatformCta = /ctaMode\s*:\s*['"]multi-platform['"]/i.test(visualsCode)
  const hasEngagementPrompts = /engagementPrompts\s*:/i.test(visualsCode)
  const isStandaloneAiMusic =
    (inferredStyle === "music-video" || (hasLyrics && !narration)) &&
    (Boolean(musicSource) || !narration)
  const isTrademarkSpecAd = Boolean(
    detectTrademarkSpecAd(`${id} ${title} ${description} ${storyboardText}`)
  )
  const isTemplateRiskSeries = /(?:horoscope|zodiac|tarot|ดวง|ราศี|ดูดวง)/i.test(`${id} ${title}`)
  const isCommercial = detectCommercialPromo({
    projectId: id,
    title,
    caption: socialConfig.tiktok?.caption ?? socialConfig.instagram?.caption,
    visualsCode,
  })

  const multiPlatform: MultiPlatformAuditResult = auditAllPlatformsPolicy({
    platforms,
    youtubeInput,
    tiktokInput: {
      projectId: id,
      caption: socialConfig.tiktok?.caption,
      durationSec,
      containsSyntheticMedia:
        typeof socialConfig.tiktok?.isAigc === "boolean"
          ? socialConfig.tiktok.isAigc
          : synthetic.containsSyntheticMedia,
      isAigcConfigured: socialConfig.tiktok?.isAigc,
      brandOrganicToggle: socialConfig.tiktok?.brandOrganicToggle,
      brandContentToggle: socialConfig.tiktok?.brandContentToggle,
      isCommercial,
      hasCompetitorWatermarkOverlay: hasExplicitMultiPlatformCta,
      hasEngagementPrompts,
      hasVerticalVideoPath,
      isStandaloneAiMusic,
      isTrademarkSpecAd,
      hasLegacyUntrackedVoice: hasLegacyVoiceFile && !narration,
      scriptText,
    },
    instagramInput: {
      projectId: id,
      caption: socialConfig.instagram?.caption,
      durationSec,
      containsSyntheticMedia:
        socialConfig.instagram?.containsSyntheticMedia ?? synthetic.containsSyntheticMedia,
      isCommercial: socialConfig.instagram?.isCommercial ?? isCommercial,
      hasCompetitorWatermarkOverlay: hasExplicitMultiPlatformCta,
      hasEngagementPrompts,
      hasVerticalVideoPath,
      isTrademarkSpecAd,
      hasLegacyUntrackedVoice: hasLegacyVoiceFile && !narration,
      isTemplateRiskSeries,
      scriptText,
    },
    facebookInput: {
      projectId: id,
      caption: socialConfig.facebook?.description,
      durationSec,
      containsSyntheticMedia:
        socialConfig.facebook?.containsSyntheticMedia ?? synthetic.containsSyntheticMedia,
      isCommercial: socialConfig.facebook?.isCommercial ?? isCommercial,
      hasCompetitorWatermarkOverlay: hasExplicitMultiPlatformCta,
      hasEngagementPrompts,
      hasVerticalVideoPath,
      isTrademarkSpecAd,
      hasLegacyUntrackedVoice: hasLegacyVoiceFile && !narration,
      isTemplateRiskSeries,
      scriptText,
    },
  })

  const ytPlatformAudit = multiPlatform.platforms.yt
  const audit: ReturnType<typeof auditYouTubePolicy> = ytPlatformAudit
    ? {
        ok: ytPlatformAudit.ok,
        errors: ytPlatformAudit.errors as ReturnType<typeof auditYouTubePolicy>["errors"],
        warnings: ytPlatformAudit.warnings as ReturnType<typeof auditYouTubePolicy>["warnings"],
        info: ytPlatformAudit.info as ReturnType<typeof auditYouTubePolicy>["info"],
        findings: ytPlatformAudit.findings as ReturnType<typeof auditYouTubePolicy>["findings"],
      }
    : { ok: true, errors: [], warnings: [], info: [], findings: [] }

  let tvReadiness: ReturnType<typeof auditTvGlobalReadiness> | undefined
  if (opts?.tv) {
    const probed = probeVideoStream(absVideoPath)
    const defaultLang = socialConfig.youtube?.defaultLanguage || (/[\u0E00-\u0E7F]/.test(`${title} ${description}`) ? "th" : "en")
    const locs = resolveYouTubeLocalizations({
      projectDir,
      defaultLanguage: defaultLang,
      defaultTitle: title,
      defaultDescription: description,
      configLocalizations: socialConfig.youtube?.localizations,
    })
    const ccTracks = resolveYouTubeCaptionTracks({
      id,
      root: tutorialRoot,
      projectDir,
      defaultLanguage: defaultLang,
      cliSpecs: [],
      configCaptions: socialConfig.youtube?.captions,
      configFilesCaptions: socialConfig.files?.captions,
      configDefaultSrt: socialConfig.files?.srt,
    })
    tvReadiness = auditTvGlobalReadiness({
      projectId: id,
      width: probed.width,
      height: probed.height,
      durationSec: probed.durationSec ?? narration?.duration,
      title,
      narration,
      localizationCount: locs.count,
      captionTrackCount: ccTracks.length,
    })
  }

  return {
    projectDir,
    channelProfile,
    synthetic,
    audit,
    multiPlatform,
    tvReadiness,
    durationSec,
    signals: {
      narration,
      hasLegacyVoiceFile,
      hasLyrics,
      inferredStyle,
      musicSource,
      extraSyntheticContext,
      storyboardText,
      multipleFullMovieVariants,
      scriptText,
      hasExplicitMultiPlatformCta,
      hasEngagementPrompts,
      hasVerticalVideoPath,
      isStandaloneAiMusic,
      isTrademarkSpecAd,
      isTemplateRiskSeries,
      isCommercial,
      visualsCode,
    },
  }
}

interface StudioDataSubset {
  youtubeSync?: {
    handle?: string
    videos?: Array<{
      videoId?: string
      title?: string
      url?: string
      publishedAt?: string
      isShort?: boolean
      matchedProjectId?: string
    }>
  }
  overrides?: Record<
    string,
    {
      title?: string
      performance?: {
        yt?: {
          url?: string
          externalId?: string
          publishedAt?: string
          notes?: string
        }
      }
    }
  >
}

async function fetchYouTubeOEmbedAuthor(videoUrl: string): Promise<{ authorUrl?: string; authorName?: string }> {
  try {
    const res = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(videoUrl)}&format=json`, {
      signal: AbortSignal.timeout(5000),
    })
    if (!res.ok) return {}
    const data = (await res.json()) as { author_url?: string; author_name?: string }
    return { authorUrl: data.author_url, authorName: data.author_name }
  } catch {
    return {}
  }
}

export async function backfillYouTubeUploadLedger(opts?: {
  useOEmbed?: boolean
  studioDataPath?: string
  ledgerPath?: string
}): Promise<{ ledgerPath: string; totalEntries: number; addedOrUpdated: number; entries: YouTubeUploadLedger["uploads"] }> {
  const studioDataPath = opts?.studioDataPath ?? join(repoRoot, "projects", ".studio-data.json")
  const ledgerPath = opts?.ledgerPath ?? getUploadLedgerPath(repoRoot)
  const useOEmbed = opts?.useOEmbed !== false

  const studioData = readJsonIfExists<StudioDataSubset>(studioDataPath)
  let ledger = loadYouTubeUploadLedger(ledgerPath)
  let addedOrUpdated = 0

  if (!studioData) {
    return { ledgerPath, totalEntries: ledger.uploads.length, addedOrUpdated: 0, entries: ledger.uploads }
  }

  // 1. Backfill from Studio project overrides (includes published & scheduled videos across channels)
  for (const [projectId, ov] of Object.entries(studioData.overrides ?? {})) {
    const yt = ov?.performance?.yt
    if (!yt?.externalId && !yt?.url) continue

    const videoId =
      yt.externalId ||
      yt.url?.match(/(?:v=|\/shorts\/|youtu\.be\/)([a-zA-Z0-9_-]{11})/)?.[1]
    const videoUrl = yt.url || (videoId ? `https://www.youtube.com/watch?v=${videoId}` : undefined)

    let authorUrl: string | undefined
    let authorName: string | undefined
    if (useOEmbed && videoUrl && !/(?:^|[\s([{"'])@[a-zA-Z0-9._-]{2,}/.test(yt.notes ?? "")) {
      const oembed = await fetchYouTubeOEmbedAuthor(videoUrl)
      authorUrl = oembed.authorUrl
      authorName = oembed.authorName
    }

    const channel = inferChannelProfileFromUploadMeta({
      notes: yt.notes,
      authorUrl,
      authorName,
      fallbackHandle: "default",
    })

    const isShort = Boolean(videoUrl && /\/shorts\//i.test(videoUrl))
    const aspect: "9:16" | "16:9" = isShort ? "9:16" : "16:9"

    let sha256: string | undefined
    try {
      const { projectDir } = getProjectPaths(tutorialRoot, projectId)
      if (projectDir) {
        const candidate = isShort
          ? join(projectDir, "out", `${projectId}-vertical.mp4`)
          : join(projectDir, "out", `${projectId}.mp4`)
        const fallback = join(projectDir, "out", `${projectId}.mp4`)
        sha256 = computeFileSha256(existsSync(candidate) ? candidate : fallback)
      }
    } catch {}

    ledger = recordYouTubeUpload(ledger, {
      projectId,
      channel,
      videoId,
      aspect,
      sha256,
      title: ov.title,
      uploadedAt: yt.publishedAt ?? "1970-01-01T00:00:00.000Z",
    })
    addedOrUpdated++
  }

  // 2. Backfill any additional matched videos from Studio's youtubeSync snapshot
  const syncHandle = studioData.youtubeSync?.handle
  for (const vid of studioData.youtubeSync?.videos ?? []) {
    if (!vid.matchedProjectId || !vid.videoId) continue
    const channel = inferChannelProfileFromUploadMeta({ fallbackHandle: syncHandle || "default" })
    const alreadyRecorded = ledger.uploads.some(
      (u) => u.projectId === vid.matchedProjectId && u.channel === channel && u.videoId === vid.videoId
    )
    if (alreadyRecorded) continue

    const aspect: "9:16" | "16:9" = vid.isShort ? "9:16" : "16:9"
    let sha256: string | undefined
    try {
      const { projectDir } = getProjectPaths(tutorialRoot, vid.matchedProjectId)
      if (projectDir) {
        const candidate = vid.isShort
          ? join(projectDir, "out", `${vid.matchedProjectId}-vertical.mp4`)
          : join(projectDir, "out", `${vid.matchedProjectId}.mp4`)
        sha256 = computeFileSha256(candidate)
      }
    } catch {}

    ledger = recordYouTubeUpload(ledger, {
      projectId: vid.matchedProjectId,
      channel,
      videoId: vid.videoId,
      aspect,
      sha256,
      title: vid.title,
      uploadedAt: vid.publishedAt ?? "1970-01-01T00:00:00.000Z",
    })
    addedOrUpdated++
  }

  saveYouTubeUploadLedger(ledgerPath, ledger)
  return {
    ledgerPath,
    totalEntries: ledger.uploads.length,
    addedOrUpdated,
    entries: ledger.uploads,
  }
}

async function runCli() {
  const { flags, positional } = parseArgs(process.argv.slice(2))
  const id = positional[0]
  const runAll = Boolean(flags.all)
  const runBackfill = Boolean(flags["backfill-ledger"])

  if ((!id && !runAll && !runBackfill) || flags.help || flags.h) {
    console.log(`
Usage:
  bun run lint:policy <projectId> [options]
  bun run lint:policy --all [options]
  bun run lint:policy --backfill-ledger [--no-oembed]

Options:
  --all                 Audit every video project in projects/ and examples/tutorial/src/videos/
  --platforms <list>    Comma-separated targets: yt,tt,ig,fb (default: yt,tt,ig,fb; also accepts meta, all)
  --backfill-ledger     Populate projects/.youtube-uploads.json from existing Studio YouTube links
  --no-oembed           Skip YouTube oEmbed channel lookups during --backfill-ledger
  --channel <profile>   Override YouTube channel profile (default | custom slug)
  --tv                  Run Connected TV & Global Long-Form readiness checks (1080p/4K, 8m+ mid-roll, spoken keywords, localizations, CC)
  --landscape           Check 16:9 rendered video hash instead of 9:16
  --square              Check 1:1 rendered video hash
  --strict              Exit non-zero on warnings as well as blocking errors
  --json                Print machine-readable JSON report
`)
    process.exit(id || runAll || runBackfill ? 0 : 1)
  }

  if (runBackfill) {
    const res = await backfillYouTubeUploadLedger({ useOEmbed: !Boolean(flags["no-oembed"]) })
    if (flags.json) {
      console.log(JSON.stringify(res, null, 2))
    } else {
      console.log(`📒 Backfilled YouTube upload ledger: ${res.ledgerPath}`)
      console.log(`   Synced entries: ${res.addedOrUpdated} · Total tracked uploads: ${res.totalEntries}`)
      for (const entry of res.entries) {
        console.log(
          `   • ${entry.projectId.padEnd(26)} -> ${entry.channel.padEnd(13)} [${entry.aspect}] ${entry.videoId ?? "—"} ${entry.sha256 ? `(sha256:${entry.sha256.slice(0, 8)})` : ""}`
        )
      }
    }
    if (!runAll && !id) return
  }

  const aspect = flags.square ? "1:1" : flags.landscape ? "16:9" : "9:16"
  const channelOverride = typeof flags.channel === "string" ? flags.channel : undefined
  const platformsRaw =
    typeof flags.platforms === "string"
      ? flags.platforms
      : typeof flags.platform === "string"
        ? flags.platform
        : undefined
  const platforms = parsePolicyPlatforms(platformsRaw)
  const ytOnly = platforms.length === 1 && platforms[0] === "yt"

  if (runAll) {
    const ids = discoverAllProjectIds()
    const ledger = loadYouTubeUploadLedger(getUploadLedgerPath(repoRoot))
    const tvFlag = Boolean(flags.tv)
    const rows = ids.map((projId) => {
      const { channelProfile, synthetic, audit, multiPlatform, tvReadiness, durationSec } = inspectProjectForPolicy(projId, {
        channel: channelOverride,
        aspect,
        tv: tvFlag,
        ledger,
        platforms,
      })
      const errors = ytOnly ? audit.errors : multiPlatform.allErrors
      const warnings = ytOnly ? audit.warnings : multiPlatform.allWarnings
      return {
        id: projId,
        channel: channelProfile.handle,
        durationSec: durationSec ? Math.round(durationSec * 10) / 10 : null,
        synthetic: synthetic.containsSyntheticMedia,
        ok: errors.length === 0,
        errorCodes: Array.from(new Set(errors.map((e) => `${"platform" in e ? e.platform.toUpperCase() + ":" : ""}${e.code}`))),
        warningCodes: Array.from(new Set(warnings.map((w) => `${"platform" in w ? w.platform.toUpperCase() + ":" : ""}${w.code}`))),
        errors,
        warnings,
        platforms: multiPlatform.platforms,
        ...(tvReadiness ? { tvReadiness } : {}),
      }
    })

    const errorProjects = rows.filter((r) => r.errors.length > 0)
    const warnProjects = rows.filter((r) => r.errors.length === 0 && r.warnings.length > 0)
    const cleanProjects = rows.filter((r) => r.errors.length === 0 && r.warnings.length === 0)

    if (flags.json) {
      console.log(
        JSON.stringify(
          {
            platforms,
            total: rows.length,
            clean: cleanProjects.length,
            warned: warnProjects.length,
            blocked: errorProjects.length,
            projects: rows,
          },
          null,
          2
        )
      )
    } else {
      const titleLabel = platforms.map((p) => p.toUpperCase()).join(" · ")
      console.log(`\n====================================================================`)
      console.log(`🛡️ POLICY AUDIT [${titleLabel}] — ALL PROJECTS (${rows.length} scanned)`)
      console.log(`====================================================================`)
      console.log(
        `✅ Clean: ${cleanProjects.length}  |  ⚠️ Warnings: ${warnProjects.length}  |  ❌ Blocked: ${errorProjects.length}`
      )

      if (errorProjects.length > 0) {
        console.log(`\n❌ BLOCKED (${errorProjects.length}):`)
        for (const r of errorProjects) {
          console.log(`   • ${r.id.padEnd(26)} (${r.channel}${r.durationSec ? ` · ${r.durationSec}s` : ""}) -> ${r.errorCodes.join(", ")}`)
          for (const e of r.errors) console.log(`     ↳ [${"platform" in e ? e.platform.toUpperCase() : "YT"}] ${e.message}`)
        }
      }

      if (warnProjects.length > 0) {
        console.log(`\n⚠️ WARNINGS (${warnProjects.length}):`)
        for (const r of warnProjects) {
          console.log(`   • ${r.id.padEnd(26)} (${r.durationSec ? `${r.durationSec}s` : "—"}) -> ${r.warningCodes.join(", ")}`)
        }
      }

      console.log(`\n✅ CLEAN (${cleanProjects.length}):`)
      console.log(`   ${cleanProjects.map((r) => r.id).join(", ")}`)
      console.log(`====================================================================\n`)
    }

    const strictFailed = Boolean(flags.strict) && warnProjects.length > 0
    if (errorProjects.length > 0 || strictFailed) {
      process.exit(1)
    }
    return
  }

  const { channelProfile, synthetic, audit, multiPlatform, tvReadiness, durationSec } = inspectProjectForPolicy(id!, {
    channel: channelOverride,
    aspect,
    tv: Boolean(flags.tv),
    platforms,
  })

  if (flags.json) {
    console.log(
      JSON.stringify(
        {
          projectId: id,
          channel: channelProfile.id,
          durationSec: durationSec ?? null,
          platforms,
          synthetic,
          audit,
          multiPlatform,
          tvReadiness,
        },
        null,
        2
      )
    )
  } else {
    if (ytOnly) {
      console.log(formatPolicyAuditReport(audit, id!, channelProfile.handle))
    } else {
      console.log(formatMultiPlatformAuditReport(multiPlatform))
    }
    console.log(
      `\n   🔖 Synthetic disclosure: containsSyntheticMedia=${synthetic.containsSyntheticMedia} (${synthetic.source})`
    )
    if (durationSec) {
      console.log(`   ⏱️ Duration: ${durationSec.toFixed(1)}s`)
    }
    if (tvReadiness) {
      console.log(`\n${formatTvReadinessReport(tvReadiness, id!)}`)
    }
  }

  const ok = ytOnly ? audit.ok : multiPlatform.ok
  const hasWarnings = ytOnly ? audit.warnings.length > 0 : multiPlatform.allWarnings.length > 0
  const strictFailed = Boolean(flags.strict) && hasWarnings
  if (!ok || strictFailed) {
    process.exit(1)
  }
}

if (import.meta.main) {
  runCli().catch((err) => {
    console.error(`❌ [lint:policy] ${err instanceof Error ? err.message : String(err)}`)
    process.exit(1)
  })
}
