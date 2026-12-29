import { createServer } from "node:http"
import { chmodSync, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { execFile, execFileSync } from "node:child_process"
import { randomBytes } from "node:crypto"
import { loadSocialConfig, loadSocialEnv, parseArgs, resolveContentLanguage } from "./social-utils"
import { inspectProjectForPolicy } from "./lint-policy"
import {
  buildYouTubeCaptionMultipart,
  buildYouTubeUploadUrl,
  injectSectionsIntoDescription,
  mergeYouTubeLocalizations,
  normalizeCaptionLanguage,
  parseCliCaptionSpecs,
  resolveYouTubeCaptionTracks,
  resolveYouTubeChannelProfile,
  resolveYouTubeLocalizations,
  resolveYouTubeSections,
  resolveYouTubeThumbnailPath,
  resolveYouTubeTokenPath,
} from "./youtube-meta"
import {
  acquireYouTubeUploadLock,
  auditTvGlobalReadiness,
  auditYouTubePolicy,
  checkSameChannelDuplicate,
  computeFileSha256,
  formatPolicyAuditReport,
  formatTvReadinessReport,
  getUploadLedgerPath,
  injectProvenanceIntoDescription,
  loadYouTubeUploadLedger,
  recordYouTubeUpload,
  resolveSyntheticMediaDisclosure,
  saveYouTubeUploadLedger,
} from "./youtube-policy"

const root = join(import.meta.dir, "..")
const repoRoot = join(root, "..", "..")
loadSocialEnv(root)

const { flags, positional } = parseArgs(process.argv.slice(2))
const id = positional[0]
const isAuthOnly = Boolean(flags["auth-only"])

if ((!id && !isAuthOnly) || flags.help || flags.h) {
  console.log(`
Usage: bun run upload:yt <projectId> [options]

Options:
  --channel <profile>  YouTube channel profile & token (default: default; pass a custom slug for secondary channels)
  --no-notify          Disable subscriber feed notifications (notifySubscribers=false; great for off-niche tests)
  --thumbnail <file>   Override custom thumbnail path (otherwise prefers out/<id>-thumb.png over raw frame stills)
  --vertical           Upload vertical 9:16 video (default: true for Shorts)
  --landscape          Upload 16:9 landscape video
  --tv                 Upload 16:9 Connected TV master (prefers out/<id>-tv.mp4) and run TV/8m+ readiness checks
  --square             Upload 1:1 square video
  --schedule <time>    Schedule release time (ISO 8601, e.g. 2026-10-26T15:30:00Z)
  --title "<title>"    Override title
  --desc "<text>"      Override description
  --comment "<text>"   Post an automatic first engagement comment after upload
  --lang <en|th>       Override YouTube defaultLanguage (auto-detected if omitted)
  --sections <file>    Load YouTube Sections/Chapters from a JSON file (auto-detected from social.json / narration.json)
  --no-sections        Skip injecting YouTube Sections/Chapters timestamps into description
  --cc <lang:file>     Upload Closed Captions (repeatable or comma-separated, e.g. --cc th:out/a.th.srt,en:out/a.en.srt)
  --cc-langs <list>    Filter auto-discovered CC languages (e.g. --cc-langs th,en,ja)
  --no-cc / --no-srt   Skip uploading native Closed Captions (.srt / .vtt)
  --locales <list>     Filter multi-language title/description localizations (e.g. --locales en,th,es,ja)
  --localize-file <f>  Load extra multi-language localizations from a JSON file
  --no-localizations   Skip sending YouTube multi-language title/description localizations
  --update-localizations <videoId>
                       Update/merge localizations on an already-uploaded YouTube video without re-uploading MP4
  --no-comment         Skip posting the automatic first comment
  --synthetic          Set YouTube Data API status.containsSyntheticMedia=true (realistic altered/synthetic media)
  --no-synthetic       Explicitly set status.containsSyntheticMedia=false
  --no-provenance      Skip injecting human-authorship provenance footer in description
  --allow-duplicate    Allow uploading even if project/MP4 was already uploaded to the same or another YouTube channel
  --skip-policy        Skip pre-flight YouTube policy guardrails check
  --privacy <status>   private | public | unlisted (must be private if scheduled)
  --publish            Publish as public immediately (default safe mode is private or scheduled)
  --dry-run            Validate credentials, files, and payload without uploading
  --auth-only          Run OAuth authorization flow and save token only (combine with --channel <profile>)

Examples:
  bun run upload:yt --auth-only --channel shorts
  bun run upload:yt my-video --channel shorts --dry-run
  bun run upload:yt time-zones --no-notify --dry-run
  bun run upload:yt saphan-nam --landscape --cc th:out/saphan-nam.th.srt,en:out/saphan-nam.en.srt --dry-run
  bun run upload:yt time-zones --schedule "2026-10-26T15:30:00Z"
`)
  process.exit(0)
}

function writeYouTubeTokenFile(tokenPath: string, tokens: Record<string, unknown>) {
  writeFileSync(tokenPath, JSON.stringify(tokens, null, 2), { mode: 0o600 })
  try {
    chmodSync(tokenPath, 0o600)
  } catch {
    // Ignore on filesystems without POSIX chmod
  }
}

// Load OAuth Client Credentials
let clientId = process.env.YOUTUBE_CLIENT_ID
let clientSecret = process.env.YOUTUBE_CLIENT_SECRET
const redirectUri = process.env.YOUTUBE_REDIRECT_URI || "http://localhost:8085/oauth2callback"

// Check for client_secrets.json fallback
const clientSecretsPath = join(root, "client_secrets.json")
if ((!clientId || !clientSecret) && existsSync(clientSecretsPath)) {
  try {
    const raw = JSON.parse(readFileSync(clientSecretsPath, "utf8"))
    const creds = raw.installed || raw.web || raw
    clientId = creds.client_id
    clientSecret = creds.client_secret
  } catch (err) {
    console.warn(`[WARN] Failed to read ${clientSecretsPath}:`, err)
  }
}

async function getValidAccessToken(channelArg?: string): Promise<string> {
  const channelProfile = resolveYouTubeChannelProfile(channelArg, process.env)
  const tokenPath = resolveYouTubeTokenPath(root, channelProfile.id, process.env)
  if (!clientId || !clientSecret) {
    throw new Error(
      `YouTube OAuth credentials missing!\n` +
      `Please set YOUTUBE_CLIENT_ID and YOUTUBE_CLIENT_SECRET in examples/tutorial/.env\n` +
      `or place client_secrets.json in examples/tutorial/\n\n` +
      `To generate credentials: Go to https://console.cloud.google.com/apis/credentials\n` +
      `Create OAuth 2.0 Client ID (Application type: Desktop App or Web App with redirect URI ${redirectUri}).`
    )
  }

  // 1. Check existing token file
  if (existsSync(tokenPath)) {
    try {
      const tokenData = JSON.parse(readFileSync(tokenPath, "utf8"))
      const now = Date.now()
      // If valid for at least 60 seconds
      if (tokenData.access_token && tokenData.expiry_date && tokenData.expiry_date > now + 60000) {
        return tokenData.access_token
      }

      // If refresh token exists, refresh
      if (tokenData.refresh_token) {
        console.log(`[YouTube:${channelProfile.id}] Refreshing expired access token...`)
        const refreshRes = await fetch("https://oauth2.googleapis.com/token", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            client_id: clientId,
            client_secret: clientSecret,
            refresh_token: tokenData.refresh_token,
            grant_type: "refresh_token",
          }).toString(),
        })

        if (refreshRes.ok) {
          const fresh = await refreshRes.json()
          tokenData.access_token = fresh.access_token
          tokenData.expiry_date = Date.now() + fresh.expires_in * 1000
          writeYouTubeTokenFile(tokenPath, tokenData)
          console.log(`[YouTube:${channelProfile.id}] Token refreshed successfully.`)
          return tokenData.access_token
        } else {
          const errText = await refreshRes.text()
          console.warn(`[YouTube:${channelProfile.id}] Token refresh failed (${errText}), re-authenticating...`)
        }
      }
    } catch (err) {
      console.warn(`[YouTube:${channelProfile.id}] Existing token invalid, re-authenticating...`)
    }
  }

  // 2. Interactive OAuth Flow
  console.log(`\n======================================================`)
  console.log(`🔑 YouTube Studio OAuth 2.0 Authorization Required`)
  console.log(`   Channel Profile: ${channelProfile.id} (${channelProfile.handle})`)
  console.log(`   Token File:      ${channelProfile.tokenFileName}`)
  console.log(`   👉 Select your "${channelProfile.handle}" Brand Channel in Google's account picker!`)
  console.log(`======================================================`)

  const scopes = [
    "https://www.googleapis.com/auth/youtube.upload",
    "https://www.googleapis.com/auth/youtube",
    "https://www.googleapis.com/auth/youtube.force-ssl",
    // Lets Code Motion Studio read per-video retention (average view duration / %).
    "https://www.googleapis.com/auth/yt-analytics.readonly",
  ]
  const state = randomBytes(16).toString("hex")
  const authUrl =
    `https://accounts.google.com/o/oauth2/v2/auth?` +
    new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: scopes.join(" "),
      access_type: "offline",
      prompt: "consent",
      state,
    }).toString()

  let parsedRedirect: URL
  try {
    parsedRedirect = new URL(redirectUri)
  } catch {
    throw new Error(`Invalid YOUTUBE_REDIRECT_URI: "${redirectUri}"`)
  }
  if (parsedRedirect.protocol !== "http:") {
    throw new Error(`YouTube CLI loopback listener requires an http:// redirect URI (got "${redirectUri}").`)
  }
  const listenHost = parsedRedirect.hostname === "localhost" ? "127.0.0.1" : parsedRedirect.hostname
  const listenPort = Number(parsedRedirect.port) || 8085
  const callbackPath = parsedRedirect.pathname.replace(/\/+$/, "") || "/oauth2callback"

  return new Promise<string>((resolve, reject) => {
    const timeoutMs = 180_000
    let settled = false

    function finish(err: Error | null, accessToken?: string) {
      if (settled) return
      settled = true
      clearTimeout(timer)
      server.close()
      if (err) reject(err)
      else resolve(accessToken!)
    }

    const server = createServer(async (req, res) => {
      try {
        const reqUrl = new URL(req.url || "/", `http://${listenHost}:${listenPort}`)
        const reqPath = reqUrl.pathname.replace(/\/+$/, "") || "/"
        if (reqPath !== callbackPath) {
          res.writeHead(404, { "Content-Type": "text/plain" })
          res.end("Not Found")
          return
        }

        const oauthError = reqUrl.searchParams.get("error")
        if (oauthError) {
          res.writeHead(400, { "Content-Type": "text/plain" })
          res.end(`YouTube authorization cancelled: ${oauthError}`)
          finish(new Error(`YouTube OAuth error: ${oauthError}`))
          return
        }

        const code = reqUrl.searchParams.get("code")
        const returnedState = reqUrl.searchParams.get("state")
        if (!code || returnedState !== state) {
          res.writeHead(400, { "Content-Type": "text/plain" })
          res.end("Missing auth code or invalid OAuth state.")
          return
        }

        console.log(`[YouTube] Exchanging authorization code for tokens...`)
        const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            code,
            client_id: clientId!,
            client_secret: clientSecret!,
            redirect_uri: redirectUri,
            grant_type: "authorization_code",
          }).toString(),
        })

        if (!tokenRes.ok) {
          const err = await tokenRes.text()
          res.writeHead(500, { "Content-Type": "text/plain" })
          res.end(`Failed to exchange token: ${err}`)
          finish(new Error(err))
          return
        }

        const tokens = (await tokenRes.json()) as Record<string, unknown> & {
          access_token: string
          expires_in: number
        }
        tokens.expiry_date = Date.now() + tokens.expires_in * 1000
        writeYouTubeTokenFile(tokenPath, tokens)

        const escapeHtml = (s: string) =>
          s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
        res.end(`
          <html>
            <body style="font-family: system-ui, sans-serif; text-align: center; padding: 60px; background: #0f0f0f; color: #fff;">
              <h1 style="color: #4ade80;">🎉 Authorization Successful!</h1>
              <p style="font-size: 18px; color: #aaa;">YouTube channel profile <strong>${escapeHtml(channelProfile.handle)}</strong> saved to <code>${escapeHtml(channelProfile.tokenFileName)}</code>.</p>
              <p>You can close this tab and return to your terminal.</p>
            </body>
          </html>
        `)
        console.log(`[YouTube:${channelProfile.id}] ✅ Authorization complete. Tokens saved to ${channelProfile.tokenFileName}\n`)
        finish(null, tokens.access_token)
      } catch (e) {
        finish(e instanceof Error ? e : new Error(String(e)))
      }
    })

    const timer = setTimeout(() => {
      finish(new Error(`YouTube OAuth timed out after ${Math.round(timeoutMs / 1000)}s.`))
    }, timeoutMs)

    server.on("error", (err) => {
      finish(new Error(`Failed to start local YouTube callback server on ${listenHost}:${listenPort}: ${err.message}`))
    })

    server.listen(listenPort, listenHost, () => {
      console.log(`\n👉 Authorize here:\n${authUrl}\n`)
      console.log(`Attempting to open your default browser automatically...`)
      if (process.platform === "darwin") {
        execFile("open", [authUrl], () => {})
      } else if (process.platform === "win32") {
        execFile("cmd", ["/c", "start", "", authUrl], () => {})
      } else {
        execFile("xdg-open", [authUrl], () => {})
      }
    })
  })
}

async function run() {
  const cliChannel = typeof flags.channel === "string" ? flags.channel : undefined
  if (isAuthOnly) {
    const profile = resolveYouTubeChannelProfile(cliChannel, process.env)
    console.log(
      `[YouTube] Running authorization-only flow for channel "${profile.id}"${profile.handle ? ` (${profile.handle})` : ""}...`
    )
    await getValidAccessToken(profile.id)
    console.log(`[YouTube] Authorization verified and token ready (${profile.tokenFileName}).`)
    process.exit(0)
  }

  const { config, projectDir } = loadSocialConfig(root, id!)
  const channelProfile = resolveYouTubeChannelProfile(cliChannel ?? config.youtube?.channel, process.env)
  const tokenPath = resolveYouTubeTokenPath(root, channelProfile.id, process.env)
  const notifySubscribers = flags["no-notify"] ? false : config.youtube?.notifySubscribers !== false
  const resolvedThumb = resolveYouTubeThumbnailPath({
    projectDir,
    id: id!,
    cliThumbnail: typeof flags.thumbnail === "string" ? flags.thumbnail : undefined,
    configThumbnail: config.files?.thumbnail,
  })

  // 1. Resolve Video File Path (optional when running --update-localizations <videoId>)
  if (flags["update-localizations"] !== undefined) {
    if (typeof flags["update-localizations"] !== "string" || !flags["update-localizations"].trim()) {
      throw new Error(
        `--update-localizations requires a YouTube <videoId> (e.g. \`bun run upload:yt ${id} --update-localizations dQw4w9WgXcQ\`).`
      )
    }
  }
  const updateLocalizationsVideoId =
    typeof flags["update-localizations"] === "string" ? flags["update-localizations"].trim() : undefined
  const isTvMode = Boolean(flags.tv)
  const isSquare = Boolean(flags.square)
  const isLandscape = Boolean(flags.landscape) || isTvMode
  const isVertical = Boolean(flags.vertical) || (!isLandscape && !isSquare)
  const tvVideoCandidate = `out/${id}-tv.mp4`
  const relativeVideo = isSquare
    ? config.files?.squareVideo || `out/${id}-square.mp4`
    : isVertical
      ? config.files?.verticalVideo || `out/${id}-vertical.mp4`
      : isTvMode && existsSync(join(projectDir, tvVideoCandidate))
        ? tvVideoCandidate
        : config.files?.landscapeVideo || `out/${id}.mp4`

  const videoPath = join(projectDir, relativeVideo)
  if (!updateLocalizationsVideoId && !existsSync(videoPath)) {
    const renderHint = isTvMode
      ? `${id} --tv`
      : `${id}${isSquare ? "-square" : isVertical ? "-vertical" : ""}`
    throw new Error(
      `Video file not found at: ${videoPath}\n` +
      `Please render the video first using: bun run render ${renderHint}`
    )
  }

  const fileSize = existsSync(videoPath) ? statSync(videoPath).size : 0

  // 2. Resolve Metadata, YouTube Sections (Chapters) & Multi-Language CC Captions
  const title = (flags.title as string) || config.youtube?.title || `${id} #shorts`
  let description = (flags.desc as string) || (flags.description as string) || config.youtube?.description || ""
  const tags = flags.tags ? (flags.tags as string).split(",").map((s) => s.trim()) : config.youtube?.tags || []
  const categoryId = config.youtube?.categoryId || "27"
  const scheduleTime = (flags.schedule as string) || config.youtube?.publishAt
  const defaultLanguage = resolveContentLanguage(
    `${title} ${description}`,
    (typeof flags.lang === "string" ? flags.lang : undefined) ?? config.youtube?.defaultLanguage
  )
  const firstComment =
    flags["no-comment"]
      ? undefined
      : (typeof flags.comment === "string" && flags.comment.trim()) || config.youtube?.pinnedComment?.trim()

  // Resolve YouTube Video Sections / Chapters BEFORE provenance so trailing hashtags stay at the bottom
  const sectionsResult = flags["no-sections"]
    ? { sections: [], formattedBlock: "", warnings: [], validForYouTube: false, source: undefined }
    : resolveYouTubeSections({
        id: id!,
        root,
        projectDir,
        sectionsFileFlag: typeof flags.sections === "string" ? flags.sections : undefined,
        configSections: config.youtube?.sections,
        configChapters: config.youtube?.chapters,
      })

  let sectionsInjected = false
  if (sectionsResult.sections.length > 0) {
    const merged = injectSectionsIntoDescription(description, sectionsResult.formattedBlock, {
      heading: config.youtube?.sectionsHeading,
    })
    description = merged.description
    sectionsInjected = merged.injected
    if (merged.warning) sectionsResult.warnings.push(merged.warning)
  }

  // Inject human-authorship provenance footer (enabled by default on secondary channels)
  const provenanceResult = injectProvenanceIntoDescription(description, {
    channel: channelProfile.id,
    lang: defaultLanguage,
    provenance: config.youtube?.provenance,
    disabledByCli: Boolean(flags["no-provenance"]),
  })
  description = provenanceResult.description

  const aspectLabel: "9:16" | "16:9" | "1:1" = isSquare ? "1:1" : isVertical ? "9:16" : "16:9"
  const projectInspection = inspectProjectForPolicy(id!, {
    channel: channelProfile.id,
    aspect: aspectLabel,
    tv: isTvMode,
    platforms: [],
    skipSha256: true,
  })

  // Resolve YouTube Data API v3 `status.containsSyntheticMedia` disclosure (including shoot*.py / visuals.js cues)
  const syntheticDisclosure = resolveSyntheticMediaDisclosure({
    cliSynthetic: Boolean(flags.synthetic),
    cliNoSynthetic: Boolean(flags["no-synthetic"]),
    configValue: config.youtube?.containsSyntheticMedia,
    description,
    tags,
    extraContext: projectInspection.signals.extraSyntheticContext,
  })

  // Resolve Multi-Language Closed Captions (CC) tracks
  const skipCaptions = Boolean(flags["no-srt"] || flags["no-cc"])
  const cliCaptionSpecs = skipCaptions ? [] : parseCliCaptionSpecs(process.argv.slice(2))
  const filterLangs =
    typeof flags["cc-langs"] === "string"
      ? flags["cc-langs"].split(",").map((s) => s.trim()).filter(Boolean)
      : undefined
  const captionTracks = skipCaptions
    ? []
    : resolveYouTubeCaptionTracks({
        id: id!,
        root,
        projectDir,
        defaultLanguage,
        cliSpecs: cliCaptionSpecs,
        configCaptions: config.youtube?.captions,
        configFilesCaptions: config.files?.captions,
        configDefaultSrt: config.files?.srt,
        filterLangs,
      })

  const filterLocales =
    typeof flags.locales === "string"
      ? flags.locales.split(",").map((s) => s.trim()).filter(Boolean)
      : undefined
  const locResult = flags["no-localizations"]
    ? { localizations: {}, languages: [], count: 0, sources: {}, warnings: [] }
    : resolveYouTubeLocalizations({
        projectDir,
        root,
        defaultLanguage,
        defaultTitle: title,
        defaultDescription: description,
        configLocalizations: config.youtube?.localizations,
        localizeFileFlag: typeof flags["localize-file"] === "string" ? flags["localize-file"] : undefined,
        filterLocales,
      })

  const uploadEndpoint = buildYouTubeUploadUrl({
    notifySubscribers,
    hasLocalizations: locResult.count > 0,
  })

  // Retroactive localization update mode (--update-localizations <videoId>)
  if (updateLocalizationsVideoId) {
    console.log(`\n======================================================`)
    console.log(`🌍 YouTube Multi-Language Localizations Update: ${id}`)
    console.log(`======================================================`)
    console.log(`📺 Channel:  ${channelProfile.handle} (profile: ${channelProfile.id})`)
    console.log(`🎬 Video ID: ${updateLocalizationsVideoId}`)
    console.log(`🗣️ Default:  ${defaultLanguage}`)
    console.log(`🌐 Locales (${locResult.count}): ${locResult.languages.join(", ") || "none"}`)
    for (const lang of locResult.languages) {
      console.log(`   • [${lang}] "${locResult.localizations[lang]!.title}" (${locResult.sources[lang]})`)
    }
    for (const w of locResult.warnings) {
      console.warn(`   ⚠️ ${w}`)
    }
    if (locResult.count === 0) {
      throw new Error(
        `No localizations found for "${id}". Run \`bun run localize:yt ${id}\` first or add youtube.localizations to social.json.`
      )
    }
    if (flags["dry-run"]) {
      console.log(`\n🔍 [DRY RUN] Would merge & update localizations via videos.update (part=snippet,localizations).`)
      return
    }
    const accessToken = await getValidAccessToken(channelProfile.id)
    const getRes = await fetch(
      `https://www.googleapis.com/youtube/v3/videos?part=snippet,localizations&id=${encodeURIComponent(updateLocalizationsVideoId)}`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    )
    if (!getRes.ok) {
      throw new Error(`Failed to fetch existing video ${updateLocalizationsVideoId}: ${getRes.status} ${await getRes.text()}`)
    }
    const existingData = (await getRes.json()) as {
      items?: Array<{ snippet?: Record<string, any>; localizations?: Record<string, { title: string; description: string }> }>
    }
    const currentItem = existingData.items?.[0]
    if (!currentItem?.snippet) {
      throw new Error(`YouTube video "${updateLocalizationsVideoId}" not found or inaccessible under channel ${channelProfile.handle}.`)
    }
    const mergedLocalizations = mergeYouTubeLocalizations(currentItem.localizations, locResult.localizations)
    const effectiveDefaultLang = currentItem.snippet.defaultLanguage || defaultLanguage
    const effectiveDefaultNorm = normalizeCaptionLanguage(effectiveDefaultLang).toLowerCase()
    for (const key of Object.keys(mergedLocalizations)) {
      if (normalizeCaptionLanguage(key).toLowerCase() === effectiveDefaultNorm) {
        delete mergedLocalizations[key]
      }
    }
    const updateSnippet: Record<string, unknown> = {
      title: currentItem.snippet.title || title,
      description: currentItem.snippet.description ?? description,
      categoryId: currentItem.snippet.categoryId || categoryId,
      defaultLanguage: effectiveDefaultLang,
    }
    if (Array.isArray(currentItem.snippet.tags) && currentItem.snippet.tags.length > 0) {
      updateSnippet.tags = currentItem.snippet.tags
    }
    if (currentItem.snippet.defaultAudioLanguage) {
      updateSnippet.defaultAudioLanguage = currentItem.snippet.defaultAudioLanguage
    }
    const updRes = await fetch("https://www.googleapis.com/youtube/v3/videos?part=snippet,localizations", {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json; charset=UTF-8",
      },
      body: JSON.stringify({
        id: updateLocalizationsVideoId,
        snippet: updateSnippet,
        localizations: mergedLocalizations,
      }),
    })
    if (!updRes.ok) {
      throw new Error(`Failed to update YouTube localizations: ${updRes.status} ${await updRes.text()}`)
    }
    console.log(
      `\n✅ Updated ${Object.keys(mergedLocalizations).length} language localizations on https://youtu.be/${updateLocalizationsVideoId}`
    )
    return
  }

  let privacyStatus =
    (flags.privacy as "public" | "private" | "unlisted") ||
    (flags.publish ? "public" : config.youtube?.privacyStatus || "private")
  if (scheduleTime) {
    // YouTube API requirement: scheduled videos must be private
    privacyStatus = "private"
  }

  const snippet = {
    title,
    description,
    tags,
    categoryId,
    defaultLanguage,
    defaultAudioLanguage: defaultLanguage,
  }

  const status: Record<string, any> = {
    privacyStatus,
    selfDeclaredMadeForKids: Boolean(config.youtube?.selfDeclaredMadeForKids),
    containsSyntheticMedia: syntheticDisclosure.containsSyntheticMedia,
  }

  if (scheduleTime) {
    status.publishAt = new Date(scheduleTime).toISOString()
  }

  // Pre-flight YouTube Policy Guardrails (cross-channel duplicates, generic Edge TTS, YMYL, template bursts, AI music)
  const ledgerPath = getUploadLedgerPath(repoRoot)
  const uploadLedger = loadYouTubeUploadLedger(ledgerPath)
  const videoSha256 = flags["skip-policy"] ? undefined : computeFileSha256(videoPath)

  let policyAudit: ReturnType<typeof auditYouTubePolicy> | null = null
  if (!flags["skip-policy"]) {
    const sig = projectInspection.signals
    policyAudit = auditYouTubePolicy({
      projectId: id!,
      channel: channelProfile.id,
      aspect: aspectLabel,
      blockSameChannelDuplicate: true,
      title,
      description,
      style: sig.inferredStyle,
      lang: defaultLanguage,
      narration: sig.narration,
      hasNarration: Boolean(sig.narration),
      hasLegacyVoiceFile: sig.hasLegacyVoiceFile,
      hasLyrics: sig.hasLyrics,
      musicSource: sig.musicSource,
      storyboardText: sig.storyboardText,
      multipleFullMovieVariants: sig.multipleFullMovieVariants,
      containsSyntheticMedia: syntheticDisclosure.containsSyntheticMedia,
      videoSha256,
      ledger: uploadLedger,
      publishAt: status.publishAt,
    })
  }

  const payload: Record<string, unknown> = {
    snippet,
    status,
    ...(locResult.count > 0 ? { localizations: locResult.localizations } : {}),
  }

  console.log(`\n======================================================`)
  console.log(`🎬 YouTube Studio Submission & Scheduling: ${id}`)
  console.log(`======================================================`)
  console.log(
    `📺 Channel: ${channelProfile.handle} (profile: ${channelProfile.id}${channelProfile.alignedTikTok ? `, aligned with TikTok ${channelProfile.alignedTikTok}` : ""})`
  )
  console.log(`📹 Video: ${videoPath} (${(fileSize / (1024 * 1024)).toFixed(2)} MB)`)
  console.log(`📐 Aspect: ${isSquare ? "1:1 Square" : isVertical ? "9:16 Vertical (Shorts)" : "16:9 Landscape"}`)
  console.log(`🏷️ Title: "${title}"`)
  console.log(`🔔 Notify Subscribers: ${notifySubscribers ? "yes" : "no (--no-notify / notifySubscribers=false)"}`)
  console.log(
    `🖼️ Thumbnail: ${resolvedThumb.path ? `${resolvedThumb.path} [${resolvedThumb.source}]` : "— (none; run `bun run thumbnail " + id + "`)"}`
  )
  if (resolvedThumb.warning) {
    console.warn(`   ⚠️ ${resolvedThumb.warning}`)
  }
  console.log(`🔒 Privacy: ${privacyStatus}`)
  console.log(
    `🏷️ Synthetic Disclosure: containsSyntheticMedia=${syntheticDisclosure.containsSyntheticMedia} (${syntheticDisclosure.source}: ${syntheticDisclosure.reason})`
  )
  if (provenanceResult.injected) {
    console.log(`🎨 Provenance Footer: injected into description`)
  }
  if (status.publishAt) {
    console.log(`⏰ Scheduled Publish Time: ${status.publishAt}`)
    const localDate = new Date(status.publishAt).toLocaleString()
    console.log(`   (Local Time: ${localDate})`)
  }

  if (policyAudit) {
    console.log(`\n${formatPolicyAuditReport(policyAudit, id!, channelProfile.handle)}`)
    const blockingErrors = policyAudit.errors.filter(
      (e) =>
        !(
          flags["allow-duplicate"] &&
          (e.code === "CROSS_CHANNEL_DUPLICATE" || e.code === "SAME_CHANNEL_DUPLICATE")
        )
    )
    if (blockingErrors.length > 0 && !flags["dry-run"]) {
      throw new Error(
        `Upload blocked by YouTube Policy Guardrails (${blockingErrors.map((e) => e.code).join(", ")}). ` +
        `Resolve the issue above or pass --allow-duplicate (for duplicate overrides) / --skip-policy.`
      )
    }
  }

  if (isTvMode) {
    let probedWidth: number | undefined
    let probedHeight: number | undefined
    let probedDur: number | undefined
    try {
      const probeJson = JSON.parse(
        execFileSync("ffprobe", [
          "-v",
          "error",
          "-select_streams",
          "v:0",
          "-show_entries",
          "stream=width,height:format=duration",
          "-of",
          "json",
          videoPath,
        ]).toString()
      ) as { streams?: Array<{ width?: number; height?: number }>; format?: { duration?: string } }
      probedWidth = probeJson.streams?.[0]?.width
      probedHeight = probeJson.streams?.[0]?.height
      probedDur = probeJson.format?.duration ? Number(probeJson.format.duration) : undefined
    } catch {}
    const narrationPath = join(projectDir, "narration.json")
    const narrationForTv = existsSync(narrationPath)
      ? (() => {
          try {
            return JSON.parse(readFileSync(narrationPath, "utf8"))
          } catch {
            return null
          }
        })()
      : null
    const tvAudit = auditTvGlobalReadiness({
      projectId: id!,
      width: probedWidth,
      height: probedHeight,
      durationSec: probedDur ?? narrationForTv?.duration,
      title,
      narration: narrationForTv,
      localizationCount: locResult.count,
      captionTrackCount: captionTracks.length,
    })
    console.log(`\n${formatTvReadinessReport(tvAudit, id!)}`)
  }

  if (flags["dry-run"]) {
    console.log(`\n🔍 [DRY RUN] Request Payload:`)
    console.log(JSON.stringify(payload, null, 2))
    console.log(`- Detected Language: ${defaultLanguage}`)
    if (sectionsResult.sections.length > 0) {
      const statusTag = sectionsResult.validForYouTube ? "✅ Valid for YouTube Chapters" : "⚠️ Warning (check YouTube rules)"
      console.log(
        `- Video Sections (${sectionsResult.sections.length}): ${statusTag} [${sectionsInjected ? "injected" : "already in description"}] (source: ${sectionsResult.source})`
      )
      for (const sec of sectionsResult.sections) {
        console.log(`    ${sec.timestamp}  ${sec.title}`)
      }
      for (const w of sectionsResult.warnings) {
        console.warn(`    ⚠️ ${w}`)
      }
    } else {
      console.log(`- Video Sections: — (none configured)`)
    }
    if (captionTracks.length > 0) {
      console.log(`- Closed Captions / CC (${captionTracks.length} language${captionTracks.length > 1 ? "s" : ""}):`)
      for (const track of captionTracks) {
        console.log(`    ✅ [${track.lang}] ${track.name} (${track.format.toUpperCase()}) <- ${track.sourceLabel}`)
      }
    } else {
      console.log(`- Closed Captions / CC: ⚠️ None found`)
    }
    if (locResult.count > 0) {
      console.log(`- Multi-Language Localizations (${locResult.count} language${locResult.count > 1 ? "s" : ""}):`)
      for (const lang of locResult.languages) {
        console.log(`    🌐 [${lang}] "${locResult.localizations[lang]!.title}" <- ${locResult.sources[lang]}`)
      }
      for (const w of locResult.warnings) {
        console.warn(`    ⚠️ ${w}`)
      }
    } else {
      console.log(`- Multi-Language Localizations: — (run \`bun run localize:yt ${id}\` to unlock global search & CTR)`)
    }
    console.log(`- Upload Endpoint: ${uploadEndpoint}`)
    console.log(`- Auto First Comment: ${firstComment ? `✅ "${firstComment}"` : "— (none configured)"}`)
    console.log(`\nOAuth Credentials check:`)
    console.log(`- Channel Profile: ${channelProfile.id} (${channelProfile.handle})`)
    console.log(`- Client ID: ${clientId ? "✅ Present (" + clientId.slice(0, 12) + "...)" : "❌ Missing"}`)
    console.log(`- Client Secret: ${clientSecret ? "✅ Present" : "❌ Missing"}`)
    console.log(
      `- Stored Token: ${existsSync(tokenPath) ? `✅ Present (${channelProfile.tokenFileName})` : `⚠️ Not yet generated (run \`bun run upload:yt --auth-only --channel ${channelProfile.id}\`)`}`
    )
    console.log(`\n✅ Dry-run complete. Everything is configured and ready for live upload.`)
    return
  }

  // 3. Acquire per-(channel, projectId, aspect) atomic lock + re-check ledger to prevent concurrent duplicates
  const uploadLock = acquireYouTubeUploadLock(ledgerPath, {
    channel: channelProfile.id,
    projectId: id!,
    aspect: aspectLabel,
  })
  let videoId: string
  try {
    if (!flags["skip-policy"] && !flags["allow-duplicate"]) {
      const freshLedger = loadYouTubeUploadLedger(ledgerPath)
      const raceDup = checkSameChannelDuplicate(freshLedger, {
        projectId: id!,
        channel: channelProfile.id,
        aspect: aspectLabel,
        sha256: videoSha256,
      })
      if (raceDup.isDuplicate && raceDup.message) {
        throw new Error(
          `Upload blocked by YouTube Policy Guardrails (SAME_CHANNEL_DUPLICATE): ${raceDup.message} ` +
            `Pass --allow-duplicate only if intentionally re-uploading.`
        )
      }
    }

    // 4. Authenticate
    const accessToken = await getValidAccessToken(channelProfile.id)

    // 5. Initiate Resumable Upload
    console.log(`\n[YouTube:${channelProfile.id}] 1/3 Initializing resumable upload session...`)
    const initRes = await fetch(uploadEndpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Length": String(fileSize),
        "X-Upload-Content-Type": "video/mp4",
      },
      body: JSON.stringify(payload),
    })

    if (!initRes.ok) {
      const errorBody = await initRes.text()
      throw new Error(`Failed to initiate YouTube upload session: ${initRes.status} ${initRes.statusText}\n${errorBody}`)
    }

    const uploadUrl = initRes.headers.get("location")
    if (!uploadUrl) {
      throw new Error(`YouTube did not return a resumable upload location header.`)
    }

    // 6. Stream Video File
    console.log(`[YouTube] 2/3 Uploading video binary (${(fileSize / (1024 * 1024)).toFixed(2)} MB)...`)
    const uploadRes = await fetch(uploadUrl, {
      method: "PUT",
      headers: {
        "Content-Length": String(fileSize),
        "Content-Type": "video/mp4",
      },
      body: Bun.file(videoPath),
    })

    if (!uploadRes.ok) {
      const errorBody = await uploadRes.text()
      throw new Error(`Failed to upload video binary: ${uploadRes.status} ${uploadRes.statusText}\n${errorBody}`)
    }

    const videoData = await uploadRes.json()
    videoId = videoData.id
    console.log(`[YouTube] ✅ Video uploaded successfully! Video ID: ${videoId}`)

    // Record upload in ledger immediately while lock is still held
    try {
      const latestLedger = loadYouTubeUploadLedger(ledgerPath)
      const updatedLedger = recordYouTubeUpload(latestLedger, {
        projectId: id!,
        channel: channelProfile.id,
        videoId,
        aspect: aspectLabel,
        sha256: videoSha256 ?? computeFileSha256(videoPath),
        title,
        ...(status.publishAt ? { publishAt: status.publishAt } : {}),
      })
      saveYouTubeUploadLedger(ledgerPath, updatedLedger)
    } catch (ledgerErr) {
      console.warn(`[YouTube] ⚠️ Failed to update upload ledger (${ledgerPath}):`, ledgerErr)
    }

    // 7. Upload Custom Thumbnail (prefers dedicated `bun run thumbnail` cover over raw frame stills)
    const thumbPath = resolvedThumb.path
    if (thumbPath) {
      console.log(`[YouTube:${channelProfile.id}] 3/5 Uploading custom thumbnail from ${thumbPath} [${resolvedThumb.source}]...`)
      if (resolvedThumb.warning) {
        console.warn(`[YouTube:${channelProfile.id}] ⚠️ ${resolvedThumb.warning}`)
      }
      try {
        const thumbBuffer = readFileSync(thumbPath)
        const thumbRes = await fetch(`https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${videoId}&uploadType=media`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "image/png",
          },
          body: thumbBuffer,
        })
        if (thumbRes.ok) {
          console.log(`[YouTube] ✅ Thumbnail uploaded successfully.`)
        } else {
          const thumbErr = await thumbRes.text()
          console.warn(`[YouTube] ⚠️ Thumbnail upload returned ${thumbRes.status}: ${thumbErr}`)
        }
      } catch (tErr) {
        console.warn(`[YouTube] ⚠️ Thumbnail upload error:`, tErr)
      }
    } else {
      console.log(`[YouTube] 3/5 No custom thumbnail found (run \`bun run thumbnail ${id}\` to create one).`)
    }

    // 8. Upload Multi-Language Native Closed Captions (SRT / VTT) for YouTube SEO & Accessibility
    if (captionTracks.length > 0) {
      console.log(`[YouTube] 4/5 Uploading ${captionTracks.length} Closed Caption (CC) track${captionTracks.length > 1 ? "s" : ""}...`)
      for (const [idx, track] of captionTracks.entries()) {
        try {
          const { contentType, body } = buildYouTubeCaptionMultipart(videoId, track)
          const capRes = await fetch("https://www.googleapis.com/upload/youtube/v3/captions?uploadType=multipart&part=snippet", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": contentType,
            },
            body,
          })
          if (capRes.ok) {
            console.log(`[YouTube]   ✅ (${idx + 1}/${captionTracks.length}) [${track.lang}] ${track.name} (${track.format.toUpperCase()}) uploaded.`)
          } else {
            const capErr = await capRes.text()
            console.warn(`[YouTube]   ⚠️ (${idx + 1}/${captionTracks.length}) [${track.lang}] returned ${capRes.status}: ${capErr}`)
          }
        } catch (cErr) {
          console.warn(`[YouTube]   ⚠️ (${idx + 1}/${captionTracks.length}) [${track.lang}] upload error:`, cErr)
        }
      }
    } else {
      console.log(`[YouTube] 4/5 No CC caption tracks found, skipping native captions.`)
    }

    // 9. Post Automatic First Engagement Comment (if configured)
    if (firstComment) {
      console.log(`[YouTube] 5/5 Posting first engagement comment...`)
      try {
        const commentRes = await fetch("https://www.googleapis.com/youtube/v3/commentThreads?part=snippet", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json; charset=UTF-8",
          },
          body: JSON.stringify({
            snippet: {
              videoId,
              topLevelComment: {
                snippet: { textOriginal: firstComment },
              },
            },
          }),
        })
        if (commentRes.ok) {
          console.log(`[YouTube] ✅ First engagement comment posted (pin it in YouTube Studio).`)
        } else {
          const commentErr = await commentRes.text()
          console.warn(`[YouTube] ⚠️ First comment returned ${commentRes.status}: ${commentErr}`)
        }
      } catch (cmErr) {
        console.warn(`[YouTube] ⚠️ First comment error:`, cmErr)
      }
    } else {
      console.log(`[YouTube] 5/5 No pinnedComment configured, skipping auto first comment.`)
    }
  } finally {
    uploadLock.release()
  }

  // 7. Output Final Summary
  console.log(`\n======================================================`)
  console.log(`🎉 YOUTUBE SUBMISSION COMPLETE`)
  console.log(`======================================================`)
  console.log(`🔗 Watch URL:   https://youtu.be/${videoId}`)
  if (isVertical) {
    console.log(`📱 Shorts URL:  https://youtube.com/shorts/${videoId}`)
  }
  console.log(`⚙️ Studio Edit: https://studio.youtube.com/video/${videoId}/edit`)
  if (status.publishAt) {
    console.log(`📅 Scheduled for: ${status.publishAt}`)
    console.log(`🔒 Current Privacy: private (will switch to public automatically)`)
  }
  console.log(`======================================================\n`)
}

run().catch((err) => {
  console.error(`\n❌ [ERROR] ${err.message}`)
  process.exit(1)
})
