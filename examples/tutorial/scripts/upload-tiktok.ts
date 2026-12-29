// bun run upload:tt <projectId> [--caption "<text>"] [--inbox] [--export-kit] [--dry-run]
// Uploads a 9:16 video to TikTok via Content Posting API v2 (direct post or creator inbox draft),
// OR packages a ready-to-post Creator Kit (`--export-kit`) with normalized MP4, 9:16 cover, SRT & caption.
import { copyFileSync, existsSync, mkdirSync, statSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { inspectProjectForPolicy } from "./lint-policy"
import { auditTikTokPolicy, detectCommercialPromo, formatPlatformAuditReport } from "./social-policy"
import { safeSlice } from "./youtube-meta"
import { loadSocialConfig, loadSocialEnv, parseArgs } from "./social-utils"
import {
  getTikTokTokenPath,
  getValidTikTokAccessToken,
  loadTikTokClientConfig,
  parseTikTokScopes,
  runInteractiveTikTokDesktopAuth,
} from "./tiktok-auth"

const TIKTOK_MAX_SINGLE_CHUNK_BYTES = 64 * 1024 * 1024 // 64 MB
const TIKTOK_DEFAULT_MULTI_CHUNK_BYTES = 10 * 1024 * 1024 // 10 MB (TikTok requires 5..64 MB)

export interface TikTokChunkPlan {
  chunkSize: number
  totalChunkCount: number
  chunks: Array<{ index: number; start: number; end: number; size: number }>
}

/**
 * Plans byte chunks for TikTok Content Posting API v2 `FILE_UPLOAD`:
 * - <= 64 MB: single chunk (`chunk_size = fileSize`, `total_chunk_count = 1`)
 * - > 64 MB: 10 MB chunks with trailing remainder folded into the final chunk
 *   (`total_chunk_count = Math.floor(fileSize / chunk_size)` per TikTok spec).
 */
export function planTikTokUploadChunks(
  fileSize: number,
  maxSingleChunkBytes = TIKTOK_MAX_SINGLE_CHUNK_BYTES,
  multiChunkBytes = TIKTOK_DEFAULT_MULTI_CHUNK_BYTES
): TikTokChunkPlan {
  if (!Number.isFinite(fileSize) || fileSize <= 0) {
    throw new Error(`Invalid TikTok video file size: ${fileSize}`)
  }
  if (fileSize <= maxSingleChunkBytes) {
    return {
      chunkSize: fileSize,
      totalChunkCount: 1,
      chunks: [{ index: 0, start: 0, end: fileSize - 1, size: fileSize }],
    }
  }
  const chunkSize = Math.max(5 * 1024 * 1024, Math.min(maxSingleChunkBytes, multiChunkBytes))
  const totalChunkCount = Math.max(1, Math.floor(fileSize / chunkSize))
  const chunks: TikTokChunkPlan["chunks"] = []
  for (let i = 0; i < totalChunkCount; i++) {
    const start = i * chunkSize
    const end = i === totalChunkCount - 1 ? fileSize - 1 : start + chunkSize - 1
    chunks.push({ index: i, start, end, size: end - start + 1 })
  }
  return { chunkSize, totalChunkCount, chunks }
}

export interface TikTokPostInfoInput {
  caption: string
  privacyLevel: string
  disableComment?: boolean
  disableDuet?: boolean
  disableStitch?: boolean
  isAigc?: boolean
  brandOrganicToggle?: boolean
  brandContentToggle?: boolean
}

export function buildTikTokPostInfo(input: TikTokPostInfoInput): Record<string, unknown> {
  const postInfo: Record<string, unknown> = {
    title: safeSlice(input.caption, 2200),
    privacy_level: input.privacyLevel,
    disable_comment: Boolean(input.disableComment),
    disable_duet: Boolean(input.disableDuet),
    disable_stitch: Boolean(input.disableStitch),
  }
  if (input.isAigc) {
    postInfo.is_aigc = true
  }
  if (input.brandOrganicToggle) {
    postInfo.brand_organic_toggle = true
  }
  if (input.brandContentToggle) {
    postInfo.brand_content_toggle = true
  }
  return postInfo
}

export function parseTikTokInitResponse(
  status: number,
  ok: boolean,
  bodyText: string
): { publish_id: string; upload_url: string } {
  let parsed: {
    data?: { publish_id?: string; upload_url?: string }
    error?: { code?: string; message?: string }
  }
  try {
    parsed = JSON.parse(bodyText)
  } catch {
    throw new Error(`TikTok init failed (${status}): non-JSON response: ${bodyText.slice(0, 240)}`)
  }
  if (!ok || !parsed.data?.upload_url || !parsed.data?.publish_id) {
    const errDetail = parsed.error?.message || parsed.error?.code || bodyText.slice(0, 240)
    throw new Error(`TikTok init failed (${status}): ${errDetail}`)
  }
  return { publish_id: parsed.data.publish_id, upload_url: parsed.data.upload_url }
}

async function run() {
  const root = join(import.meta.dir, "..")
  loadSocialEnv(root)

  const { flags, positional } = parseArgs(process.argv.slice(2))
  const id = positional[0]
  const isAuthOnly = Boolean(flags["auth-only"])

  if ((!id && !isAuthOnly) || flags.help || flags.h) {
    console.log(`
Usage: bun run upload:tt <projectId> [options]

Options:
  --caption "<text>"      Override TikTok caption & hashtags
  --inbox                 Send to TikTok Creator Inbox as a draft (default in safe mode when token is set)
  --publish               Publish directly to TikTok feed (instead of Creator Inbox draft / kit)
  --export-kit            Package MP4 + 9:16 cover + .srt + caption.txt into out/<id>-tiktok-kit/
                          (automatic fallback in safe mode when TikTok OAuth token is unset)
  --aigc / --no-aigc      Set TikTok post_info.is_aigc (auto-detected for realistic AI video/audio)
  --brand-organic         Set TikTok post_info.brand_organic_toggle=true (promoting your own brand/tool)
  --brand-content         Set TikTok post_info.brand_content_toggle=true (paid partnership / sponsor)
  --skip-policy           Skip pre-flight TikTok policy guardrails check
  --auth-only             Run TikTok Login Kit for Desktop (PKCE) OAuth flow and save .tiktok-token.json
  --non-interactive       Fail fast instead of opening a browser OAuth flow when token is missing/expired
  --scopes "<s1,s2>"      Override TikTok OAuth scopes for --auth-only (default: user.info.basic,video.upload)
  --dry-run               Validate credentials, files, and payload without uploading

Environment variables (.env or examples/tutorial/.env):
  TIKTOK_CLIENT_KEY       (TikTok Desktop app Client Key for OAuth PKCE + auto-refresh)
  TIKTOK_CLIENT_SECRET    (TikTok Desktop app Client Secret)
  TIKTOK_REDIRECT_URI     (Optional; defaults to http://127.0.0.1:8086/callback/)
  TIKTOK_SCOPES           (Optional; defaults to user.info.basic,video.upload)
  TIKTOK_ACCESS_TOKEN     (Optional static token override; otherwise uses .tiktok-token.json)

Examples:
  bun run upload:tt --auth-only
  bun run upload:tt --auth-only --scopes "user.info.basic,user.info.profile,user.info.stats,video.list,video.upload"
  bun run upload:tt time-zones --export-kit
  bun run upload:tt time-zones --dry-run
  bun run upload:tt time-zones --inbox
`)
    process.exit(0)
  }

  if (isAuthOnly) {
    const customScopes = typeof flags.scopes === "string" ? parseTikTokScopes(flags.scopes) : undefined
    const token = await runInteractiveTikTokDesktopAuth(root, { scopes: customScopes })
    console.log(`\n✅ TikTok OAuth token saved to: ${getTikTokTokenPath(root)}`)
    if (token.open_id) console.log(`🆔 Open ID: ${token.open_id}`)
    if (token.scope) console.log(`🔐 Granted Scopes: ${token.scope}`)
    return
  }

  const { config, projectDir } = loadSocialConfig(root, id)
  let tiktokToken = await getValidTikTokAccessToken(root)
  const clientCfg = loadTikTokClientConfig()
  const hasDesktopCreds = Boolean(clientCfg.clientKey && clientCfg.clientSecret)

  const relativeVideo = config.files?.verticalVideo || `out/${id}-vertical.mp4`
  const primaryVideoPath = join(projectDir, relativeVideo)
  const fallbackVideoPath = join(projectDir, `out/${id}.mp4`)
  const videoPath = existsSync(primaryVideoPath) ? primaryVideoPath : fallbackVideoPath

  if (!existsSync(videoPath)) {
    throw new Error(
      `Vertical video file not found at: ${primaryVideoPath}\n` +
        `TikTok requires a 9:16 vertical MP4.\n` +
        `Render it first using: bun run render ${id}-vertical`
    )
  }

  const fileSize = statSync(videoPath).size
  const caption = (typeof flags.caption === "string" && flags.caption) || config.tiktok?.caption || ""
  const privacyLevel = config.tiktok?.privacyLevel || "PUBLIC_TO_EVERYONE"
  const isPublish = Boolean(flags.publish)
  const explicitInbox = Boolean(flags.inbox)
  const isInbox = explicitInbox || (!isPublish && !flags["export-kit"])
  const autoExportKit =
    Boolean(flags["export-kit"]) ||
    (!flags["dry-run"] && !isPublish && !explicitInbox && !tiktokToken)
  const recommendedScheduleAt = typeof flags.schedule === "string" ? flags.schedule : undefined

  // Resolve TikTok policy flags (AIGC + commercial toggles) & run pre-flight policy check
  const policyInspection = inspectProjectForPolicy(id, {
    platforms: ["tt"],
    videoPathOverride: videoPath,
  })
  const sig = policyInspection.signals
  const explicitNoAigc = Boolean(flags["no-aigc"]) || config.tiktok?.isAigc === false
  const isAigc = flags["no-aigc"]
    ? false
    : flags.aigc
      ? true
      : typeof config.tiktok?.isAigc === "boolean"
        ? config.tiktok.isAigc
        : policyInspection.synthetic.containsSyntheticMedia
  const containsSyntheticMedia = explicitNoAigc
    ? false
    : Boolean(isAigc || policyInspection.synthetic.containsSyntheticMedia)
  const brandOrganicToggle = Boolean(flags["brand-organic"] || config.tiktok?.brandOrganicToggle)
  const brandContentToggle = Boolean(flags["brand-content"] || config.tiktok?.brandContentToggle)
  const isCommercial =
    sig.isCommercial ||
    detectCommercialPromo({
      projectId: id,
      caption,
      visualsCode: sig.visualsCode,
    })

  const ttPolicy = auditTikTokPolicy({
    projectId: id,
    caption,
    durationSec: policyInspection.durationSec,
    containsSyntheticMedia,
    isAigcConfigured: isAigc,
    brandOrganicToggle,
    brandContentToggle,
    privacyLevel: isInbox || autoExportKit ? undefined : privacyLevel,
    isCommercial,
    hasCompetitorWatermarkOverlay: sig.hasExplicitMultiPlatformCta,
    hasEngagementPrompts: sig.hasEngagementPrompts,
    hasVerticalVideoPath: existsSync(primaryVideoPath),
    isStandaloneAiMusic: sig.isStandaloneAiMusic,
    isTrademarkSpecAd: sig.isTrademarkSpecAd,
    hasLegacyUntrackedVoice: sig.hasLegacyVoiceFile && !sig.narration,
    scriptText: sig.scriptText,
  })

  // Locate optional 9:16 cover & .srt for export kit
  const coverCandidates = [
    config.files?.coverVertical ? join(projectDir, config.files.coverVertical) : "",
    join(projectDir, "out", `${id}-cover-vertical.png`),
  ].filter(Boolean)
  const coverPath = coverCandidates.find((p) => existsSync(p))

  const srtCandidates = [
    config.files?.srt ? join(projectDir, config.files.srt) : "",
    join(projectDir, "out", `${id}.srt`),
    join(root, "out", `${id}.srt`),
  ].filter(Boolean)
  const srtPath = srtCandidates.find((p) => existsSync(p))

  const ttHandleLabel = process.env.REMOTION_TIKTOK_HANDLE?.trim() || "TikTok"
  console.log(`\n======================================================`)
  console.log(`🎵 TikTok Creator Publishing (${ttHandleLabel}): ${id}`)
  console.log(`======================================================`)
  console.log(`📹 Video: ${videoPath} (${(fileSize / (1024 * 1024)).toFixed(2)} MB)`)
  console.log(`📝 Caption Length: ${caption.length} chars`)
  console.log(
    `🔖 Disclosure: is_aigc=${isAigc} · brand_organic=${brandOrganicToggle} · brand_content=${brandContentToggle}`
  )
  if (isInbox && isAigc) {
    console.log(
      `   ⚠️ Inbox draft mode does not send post_info.is_aigc — remember to enable the "AI-generated content" toggle in the TikTok app before posting!`
    )
  }
  if (recommendedScheduleAt) console.log(`⏰ Optimal Post Slot: ${recommendedScheduleAt}`)
  if (coverPath) console.log(`🖼️ 9:16 Cover: ${coverPath}`)
  if (srtPath) console.log(`💬 Subtitles: ${srtPath}`)

  if (!flags["skip-policy"]) {
    console.log(`\n${formatPlatformAuditReport(ttPolicy, id)}`)
    if (!ttPolicy.ok && isPublish && !flags["dry-run"]) {
      throw new Error(
        `TikTok policy guardrails blocked Direct Post (${ttPolicy.errors.map((e) => e.code).join(", ")}). ` +
          `Fix the issues above or pass --aigc / --skip-policy if intentional.`
      )
    }
  }

  if (autoExportKit) {
    const kitDir = join(projectDir, "out", `${id}-tiktok-kit`)
    mkdirSync(kitDir, { recursive: true })
    copyFileSync(videoPath, join(kitDir, `${id}-vertical.mp4`))
    if (coverPath) copyFileSync(coverPath, join(kitDir, `${id}-cover-vertical.png`))
    if (srtPath) copyFileSync(srtPath, join(kitDir, `${id}.srt`))
    writeFileSync(join(kitDir, "caption.txt"), caption)
    writeFileSync(
      join(kitDir, "manifest.json"),
      JSON.stringify(
        {
          id,
          handle: process.env.REMOTION_TIKTOK_HANDLE?.trim() || "",
          video: `${id}-vertical.mp4`,
          cover: coverPath ? `${id}-cover-vertical.png` : null,
          srt: srtPath ? `${id}.srt` : null,
          privacyLevel,
          isAigc,
          brandOrganicToggle,
          brandContentToggle,
          policyWarnings: ttPolicy.findings
            .filter((f) => f.severity !== "info")
            .map((w) => `[${w.code}] ${w.message}`),
          caption,
          ...(recommendedScheduleAt ? { recommendedScheduleAt } : {}),
        },
        null,
        2
      )
    )
    console.log(`\n📦 TikTok Creator Kit ready at: ${kitDir}`)
    console.log(`   Upload ${id}-vertical.mp4 + paste caption.txt on TikTok Studio or mobile app!`)
    if (isAigc) {
      console.log(`   ⚠️ Remember to enable the "AI-generated content" toggle in the TikTok app before posting!`)
    }
    return
  }

  const chunkPlan = planTikTokUploadChunks(fileSize)

  const endpoint = isInbox
    ? "https://open.tiktokapis.com/v2/post/publish/inbox/video/init/"
    : "https://open.tiktokapis.com/v2/post/publish/video/init/"

  const initPayload = isInbox
    ? {
        source_info: {
          source: "FILE_UPLOAD",
          video_size: fileSize,
          chunk_size: chunkPlan.chunkSize,
          total_chunk_count: chunkPlan.totalChunkCount,
        },
      }
    : {
        post_info: buildTikTokPostInfo({
          caption,
          privacyLevel,
          disableComment: Boolean(config.tiktok?.disableComment),
          disableDuet: Boolean(config.tiktok?.disableDuet),
          disableStitch: Boolean(config.tiktok?.disableStitch),
          isAigc,
          brandOrganicToggle,
          brandContentToggle,
        }),
        source_info: {
          source: "FILE_UPLOAD",
          video_size: fileSize,
          chunk_size: chunkPlan.chunkSize,
          total_chunk_count: chunkPlan.totalChunkCount,
        },
      }

  if (flags["dry-run"]) {
    console.log(`\n🔍 [DRY RUN] TikTok Content Posting API Payload:`)
    console.log({ endpoint, mode: isInbox ? "INBOX_DRAFT" : "DIRECT_POST", payload: initPayload })
    console.log(`\nCredentials check:`)
    console.log(
      `- TikTok Access Token (.tiktok-token.json / TIKTOK_ACCESS_TOKEN): ${tiktokToken ? "✅ Present (" + tiktokToken.slice(0, 10) + "...)" : "❌ Missing"}`
    )
    console.log(
      `- TikTok Desktop OAuth (TIKTOK_CLIENT_KEY + TIKTOK_CLIENT_SECRET): ${hasDesktopCreds ? "✅ Configured" : "⚠️ Not set (needed for --auth-only / auto-refresh)"}`
    )
    console.log(`\n✅ Dry-run complete.`)
    return
  }

  const nonInteractive =
    Boolean(flags["non-interactive"]) || (!process.stdin.isTTY && !process.stdout.isTTY)

  if (!tiktokToken && hasDesktopCreds && !nonInteractive) {
    console.log(`\n🔑 No valid TikTok access token found — starting Desktop OAuth PKCE login...`)
    const tokenFile = await runInteractiveTikTokDesktopAuth(root, {
      scopes: typeof flags.scopes === "string" ? parseTikTokScopes(flags.scopes) : undefined,
    })
    tiktokToken = tokenFile.access_token
  }

  if (!tiktokToken) {
    throw new Error(
      `TikTok OAuth token missing or expired!\n` +
        `Connect TikTok in Code Motion Studio (Channel Hub → TT) or run \`bun run upload:tt --auth-only\`,\n` +
        `or run \`bun run upload:tt ${id} --export-kit\` to bundle MP4 + cover + caption without API keys.`
    )
  }

  // 1. Initialize upload
  console.log(`\n[TikTok] 1/2 Initializing ${isInbox ? "Inbox Draft" : "Direct Post"} upload...`)
  const initRes = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${tiktokToken}`,
      "Content-Type": "application/json; charset=UTF-8",
    },
    body: JSON.stringify(initPayload),
  })
  const initText = await initRes.text()
  const { publish_id, upload_url } = parseTikTokInitResponse(initRes.status, initRes.ok, initText)
  console.log(`[TikTok] Publish ID: ${publish_id}`)

  // 2. Upload video binary in planned chunks
  const videoFile = Bun.file(videoPath)
  console.log(
    `[TikTok] 2/2 Uploading MP4 binary (${(fileSize / (1024 * 1024)).toFixed(2)} MB across ${chunkPlan.totalChunkCount} chunk${chunkPlan.totalChunkCount > 1 ? "s" : ""})...`
  )
  for (const chunk of chunkPlan.chunks) {
    const putRes = await fetch(upload_url, {
      method: "PUT",
      headers: {
        "Content-Type": "video/mp4",
        "Content-Length": String(chunk.size),
        "Content-Range": `bytes ${chunk.start}-${chunk.end}/${fileSize}`,
      },
      body: videoFile.slice(chunk.start, chunk.end + 1),
    })
    if (!putRes.ok) {
      const errText = await putRes.text()
      throw new Error(
        `TikTok binary upload failed on chunk ${chunk.index + 1}/${chunkPlan.totalChunkCount} (${putRes.status}): ${errText}`
      )
    }
  }

  console.log(`\n======================================================`)
  console.log(`🎉 TIKTOK SUBMISSION COMPLETE`)
  console.log(`======================================================`)
  console.log(`🆔 Publish ID: ${publish_id}`)
  console.log(`📱 Mode: ${isInbox ? "Sent to TikTok Inbox Drafts (finish in app)" : "Direct Publish queued"}`)
  console.log(`======================================================\n`)
}

if (import.meta.main) {
  run().catch((err) => {
    console.error(`\n❌ [ERROR] ${err.message}`)
    process.exit(1)
  })
}
