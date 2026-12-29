import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { inspectProjectForPolicy } from "./lint-policy"
import { auditMetaPolicy, detectCommercialPromo, formatPlatformAuditReport } from "./social-policy"
import { loadSocialConfig, loadSocialEnv, parseArgs } from "./social-utils"

const root = join(import.meta.dir, "..")
loadSocialEnv(root)

const { flags, positional } = parseArgs(process.argv.slice(2))
const id = positional[0]

if (!id || flags.help || flags.h) {
  console.log(`
Usage: bun run upload:ig <projectId> [options]

Options:
  --square                Upload 1:1 square feed video (default: 9:16 vertical Reel)
  --caption "<text>"      Override caption with custom hashtags
  --schedule <time>       Schedule publish time (ISO 8601, e.g. 2026-10-26T15:30:00Z)
  --thumb-offset <ms>     Thumbnail frame offset in milliseconds (default: 4000)
  --synthetic             Mark video as realistic AI media (adds Meta "AI Info" label warning/reminder)
  --no-synthetic          Override auto-detected realistic AI media flag
  --skip-policy           Skip pre-flight Instagram Reels policy guardrails check
  --publish               Publish live immediately when no --schedule is set (default safe mode exports draft)
  --dry-run               Validate credentials, files, and payload without uploading

Examples:
  bun run upload:ig time-zones --dry-run
  bun run upload:ig time-zones --schedule "2026-10-26T15:30:00Z"
`)
  process.exit(0)
}

const { config, projectDir } = loadSocialConfig(root, id)

// Credentials
const igUserId = process.env.INSTAGRAM_USER_ID
const igAccessToken = process.env.INSTAGRAM_ACCESS_TOKEN

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function run() {
  // 1. Resolve Video (9:16 vertical Reel by default, or 1:1 square with --square)
  const isSquare = Boolean(flags.square)
  const relativeVideo = isSquare
    ? config.files?.squareVideo || `out/${id}-square.mp4`
    : config.files?.verticalVideo || `out/${id}-vertical.mp4`
  const primaryVideoPath = join(projectDir, relativeVideo)
  const fallbackVideoPath = !isSquare ? join(projectDir, `out/${id}.mp4`) : primaryVideoPath
  const videoPath = existsSync(primaryVideoPath) ? primaryVideoPath : fallbackVideoPath

  if (!existsSync(videoPath)) {
    throw new Error(
      `${isSquare ? "Square" : "Vertical"} video file not found at: ${primaryVideoPath}\n` +
      `Instagram ${isSquare ? "1:1 feed video" : "Reels"} requires a ${isSquare ? "1:1 square" : "9:16 vertical"} video.\n` +
      `Please render it first using: bun run render ${id}-${isSquare ? "square" : "vertical"}`
    )
  }

  const fileSize = statSync(videoPath).size
  const caption = (flags.caption as string) || config.instagram?.caption || ""
  const scheduleTime = (flags.schedule as string) || config.instagram?.scheduledPublishTime
  const thumbOffsetMs = Number(flags["thumb-offset"] || config.instagram?.thumbOffsetMs || 4000)

  const policyInspection = inspectProjectForPolicy(id, {
    platforms: ["ig"],
    videoPathOverride: videoPath,
  })
  const sig = policyInspection.signals
  const containsSyntheticMedia = flags["no-synthetic"]
    ? false
    : flags.synthetic
      ? true
      : (config.instagram?.containsSyntheticMedia ?? policyInspection.synthetic.containsSyntheticMedia)
  const igPolicy = auditMetaPolicy({
    platform: "ig",
    projectId: id,
    caption,
    durationSec: policyInspection.durationSec,
    containsSyntheticMedia,
    isCommercial:
      config.instagram?.isCommercial ??
      (sig.isCommercial || detectCommercialPromo({ projectId: id, caption, visualsCode: sig.visualsCode })),
    hasCompetitorWatermarkOverlay: sig.hasExplicitMultiPlatformCta,
    hasEngagementPrompts: sig.hasEngagementPrompts,
    hasVerticalVideoPath: isSquare ? true : existsSync(primaryVideoPath),
    isTrademarkSpecAd: sig.isTrademarkSpecAd,
    hasLegacyUntrackedVoice: sig.hasLegacyVoiceFile && !sig.narration,
    isTemplateRiskSeries: sig.isTemplateRiskSeries,
    scriptText: sig.scriptText,
  })

  let scheduledUnixSeconds: number | undefined
  if (scheduleTime) {
    const scheduledDate = new Date(scheduleTime)
    if (Number.isNaN(scheduledDate.getTime())) {
      throw new Error(`Invalid scheduled timestamp: ${scheduleTime}`)
    }
    scheduledUnixSeconds = Math.floor(scheduledDate.getTime() / 1000)
    const nowSeconds = Math.floor(Date.now() / 1000)
    const diffSeconds = scheduledUnixSeconds - nowSeconds

    // Instagram API constraints: 15 minutes <= diff <= 75 days
    if (diffSeconds < 15 * 60) {
      console.warn(`[WARN] Scheduled time is less than 15 minutes in the future (${Math.round(diffSeconds / 60)}m).`)
    }
    if (diffSeconds > 75 * 24 * 3600) {
      throw new Error(`Scheduled time cannot exceed 75 days in the future.`)
    }
  }

  console.log(`\n======================================================`)
  console.log(`📸 Instagram Reels Submission & Scheduling: ${id}`)
  console.log(`======================================================`)
  console.log(`📹 Video: ${videoPath} (${(fileSize / (1024 * 1024)).toFixed(2)} MB)`)
  console.log(`📐 Aspect: ${isSquare ? "1:1 Square" : "9:16 Vertical (Reels)"}`)
  console.log(`📝 Caption Length: ${caption.length} chars`)
  console.log(`🔖 Meta AI Info Label Required: ${containsSyntheticMedia ? "YES (add in IG app / Business Suite)" : "No (stylized animation)"}`)
  if (scheduledUnixSeconds) {
    console.log(`⏰ Scheduled Publish Time: ${new Date(scheduledUnixSeconds * 1000).toISOString()}`)
    console.log(`   (Unix Timestamp: ${scheduledUnixSeconds})`)
    console.log(`   (Local Time: ${new Date(scheduledUnixSeconds * 1000).toLocaleString()})`)
  }

  if (!flags["skip-policy"]) {
    console.log(`\n${formatPlatformAuditReport(igPolicy, id)}`)
    if (!igPolicy.ok && (flags.publish || scheduledUnixSeconds) && !flags["dry-run"]) {
      throw new Error(
        `Instagram Reels policy guardrails blocked upload (${igPolicy.errors.map((e) => e.code).join(", ")}). ` +
        `Resolve the issue above, export a draft via safe mode, or pass --skip-policy if intentional.`
      )
    }
  }

  if (flags["dry-run"]) {
    console.log(`\n🔍 [DRY RUN] Instagram Request Parameters:`)
    console.log({
      media_type: "REELS",
      upload_type: "resumable",
      caption_preview: caption.slice(0, 120) + "...",
      scheduled_publish_time: scheduledUnixSeconds,
      thumb_offset: thumbOffsetMs,
    })
    console.log(`\nCredentials check:`)
    console.log(`- INSTAGRAM_USER_ID: ${igUserId ? "✅ Present (" + igUserId + ")" : "❌ Missing"}`)
    console.log(`- INSTAGRAM_ACCESS_TOKEN: ${igAccessToken ? "✅ Present (" + igAccessToken.slice(0, 10) + "...)" : "❌ Missing"}`)
    console.log(`\n✅ Dry-run complete. Everything is configured and ready for live upload.`)
    return
  }

  if (!scheduledUnixSeconds && !flags.publish) {
    const outDir = join(projectDir, "out")
    mkdirSync(outDir, { recursive: true })
    const draftPath = join(outDir, `${id}-instagram-draft.json`)
    writeFileSync(
      draftPath,
      JSON.stringify(
        {
          platform: "instagram",
          projectId: id,
          mode: "safe-draft",
          videoPath,
          fileSizeBytes: fileSize,
          caption,
          thumbOffsetMs,
          requiresAiInfoLabel: containsSyntheticMedia,
          policyWarnings: igPolicy.findings.filter((f) => f.severity !== "info").map((f) => `[${f.code}] ${f.message}`),
          createdAt: new Date().toISOString(),
        },
        null,
        2
      )
    )
    console.log(`\n🛡️ [SAFE MODE] No --schedule time set and --publish was not passed.`)
    console.log(`📦 Saved reviewable draft bundle to: ${draftPath}`)
    console.log(`👉 Re-run with --schedule "<ISO>" to schedule or --publish to post live immediately.`)
    return
  }

  if (!igUserId || !igAccessToken) {
    throw new Error(
      `Instagram API credentials missing!\n` +
      `Please set INSTAGRAM_USER_ID and INSTAGRAM_ACCESS_TOKEN in examples/tutorial/.env\n` +
      `Generate them via Meta Graph API Explorer: https://developers.facebook.com/tools/explorer/\n` +
      `Required permissions: instagram_basic, instagram_content_publish`
    )
  }

  // 2. Initialize Resumable Session
  console.log(`\n[Instagram] 1/4 Initializing resumable Reel container on IG User ${igUserId}...`)
  const initParams = new URLSearchParams({
    media_type: "REELS",
    upload_type: "resumable",
    caption,
    access_token: igAccessToken,
  })

  if (scheduledUnixSeconds) {
    initParams.append("scheduled_publish_time", String(scheduledUnixSeconds))
  }
  if (thumbOffsetMs > 0) {
    initParams.append("thumb_offset", String(thumbOffsetMs))
  }

  const initRes = await fetch(
    `https://graph.facebook.com/v21.0/${encodeURIComponent(igUserId)}/media`,
    {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: initParams.toString(),
  })

  if (!initRes.ok) {
    const errorBody = await initRes.text()
    throw new Error(`Failed to create Instagram media container: ${initRes.status} ${initRes.statusText}\n${errorBody}`)
  }

  const initData = (await initRes.json()) as { id: string; uri: string }
  const containerId = initData.id
  const uploadUri = initData.uri
  console.log(`[Instagram] ✅ Container created. Container ID: ${containerId}`)
  console.log(`[Instagram] Upload URI endpoint received.`)

  // 3. Upload Binary Video to rupload.facebook.com
  console.log(`[Instagram] 2/4 Uploading video bytes to Meta upload server (${(fileSize / (1024 * 1024)).toFixed(2)} MB)...`)

  const uploadRes = await fetch(uploadUri, {
    method: "POST",
    headers: {
      Authorization: `OAuth ${igAccessToken}`, // Meta requires OAuth scheme here
      offset: "0",
      file_size: String(fileSize),
      "Content-Type": "application/octet-stream",
    },
    body: Bun.file(videoPath),
  })

  if (!uploadRes.ok) {
    const errorBody = await uploadRes.text()
    throw new Error(`Failed to upload video to Meta rupload server: ${uploadRes.status} ${uploadRes.statusText}\n${errorBody}`)
  }

  console.log(`[Instagram] ✅ Video binary transfer complete.`)

  // 4. Poll Processing Status
  console.log(`[Instagram] 3/4 Waiting for Instagram video processing...`)
  let attempts = 0
  const maxAttempts = 30 // ~2.5 minutes max
  let isReady = false

  while (attempts < maxAttempts) {
    attempts++
    await sleep(5000)

    const statusRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(containerId)}?fields=status_code,status`,
      { headers: { Authorization: `Bearer ${igAccessToken}` } }
    )

    if (statusRes.ok) {
      const statusData = (await statusRes.json()) as { status_code: string; status?: string }
      console.log(`[Instagram] Processing check #${attempts}: status_code=${statusData.status_code}`)

      if (statusData.status_code === "FINISHED") {
        isReady = true
        break
      } else if (statusData.status_code === "ERROR") {
        throw new Error(`Instagram video processing failed: ${statusData.status || "Unknown error"}`)
      } else if (statusData.status_code === "EXPIRED") {
        throw new Error(`Instagram container expired before publishing.`)
      }
    } else {
      console.warn(`[Instagram] Status check returned ${statusRes.status}, retrying...`)
    }
  }

  if (!isReady) {
    throw new Error(`Timed out waiting for Instagram to process video container ${containerId}.`)
  }

  // 5. Finalize Publish / Schedule
  console.log(`[Instagram] 4/4 Publishing/Scheduling container ${containerId}...`)
  const publishRes = await fetch(
    `https://graph.facebook.com/v21.0/${encodeURIComponent(igUserId)}/media_publish`,
    {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      creation_id: containerId,
      access_token: igAccessToken,
    }).toString(),
  })

  if (!publishRes.ok) {
    const errorBody = await publishRes.text()
    throw new Error(`Failed to publish/schedule Instagram Reel: ${publishRes.status} ${publishRes.statusText}\n${errorBody}`)
  }

  const publishData = (await publishRes.json()) as { id: string }
  const mediaId = publishData.id

  console.log(`\n======================================================`)
  console.log(`🎉 INSTAGRAM REEL SUBMISSION COMPLETE`)
  console.log(`======================================================`)
  console.log(`📱 Instagram Media ID: ${mediaId}`)
  if (scheduledUnixSeconds) {
    console.log(`📅 Scheduled for:      ${new Date(scheduledUnixSeconds * 1000).toISOString()}`)
    console.log(`🔒 Status:             Queued for automated publication`)
  } else {
    console.log(`🚀 Status:             Published Live!`)
  }
  console.log(`======================================================\n`)
}

run().catch((err) => {
  console.error(`\n❌ [ERROR] ${err.message}`)
  process.exit(1)
})
