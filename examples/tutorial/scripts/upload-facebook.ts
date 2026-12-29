// bun run upload:fb <projectId> [--caption "<text>"] [--schedule "<ISO>"] [--dry-run]
// Uploads or schedules a 9:16 vertical Reel to a Facebook Page via Meta Graph API v21.0.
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
Usage: bun run upload:fb <projectId> [options]

Options:
  --caption "<text>"      Override Reel description & hashtags
  --schedule <time>       Schedule publish time (ISO 8601, 10m to 29d in the future)
  --synthetic             Mark video as realistic AI media (adds Meta "AI Info" label warning/reminder)
  --no-synthetic          Override auto-detected realistic AI media flag
  --skip-policy           Skip pre-flight Facebook Reels policy guardrails check
  --publish               Publish live immediately when no --schedule is set (default safe mode exports draft)
  --dry-run               Validate credentials, files, and payload without uploading

Environment variables (examples/tutorial/.env):
  FACEBOOK_PAGE_ID
  FACEBOOK_PAGE_ACCESS_TOKEN   (requires pages_manage_posts, pages_read_engagement)

Examples:
  bun run upload:fb time-zones --dry-run
  bun run upload:fb isan-ghost-ep01 --schedule "2026-12-06T12:00:00Z"
`)
  process.exit(0)
}

const { config, projectDir } = loadSocialConfig(root, id)
const pageId = process.env.FACEBOOK_PAGE_ID?.trim()
const pageToken = process.env.FACEBOOK_PAGE_ACCESS_TOKEN?.trim()

async function parseFacebookJson<T>(res: Response, step: string): Promise<T> {
  const bodyText = await res.text()
  let parsed: T
  try {
    parsed = JSON.parse(bodyText) as T
  } catch {
    throw new Error(`Facebook Reels ${step} failed (${res.status}): non-JSON response: ${bodyText.slice(0, 240)}`)
  }
  if (!res.ok) {
    throw new Error(`Facebook Reels ${step} failed (${res.status}): ${JSON.stringify(parsed)}`)
  }
  return parsed
}

async function run() {
  const relativeVideo = config.files?.verticalVideo || `out/${id}-vertical.mp4`
  const primaryVideoPath = join(projectDir, relativeVideo)
  const fallbackVideoPath = join(projectDir, `out/${id}.mp4`)
  const videoPath = existsSync(primaryVideoPath) ? primaryVideoPath : fallbackVideoPath

  if (!existsSync(videoPath)) {
    throw new Error(
      `Vertical video file not found at: ${primaryVideoPath}\n` +
        `Facebook Reels requires a 9:16 vertical MP4.\n` +
        `Render it first using: bun run render ${id}-vertical`
    )
  }

  const fileSize = statSync(videoPath).size
  const description = (typeof flags.caption === "string" && flags.caption) || config.facebook?.description || ""
  const scheduleTime = (typeof flags.schedule === "string" && flags.schedule) || config.facebook?.scheduledPublishTime

  const policyInspection = inspectProjectForPolicy(id, {
    platforms: ["fb"],
    videoPathOverride: videoPath,
  })
  const sig = policyInspection.signals
  const containsSyntheticMedia = flags["no-synthetic"]
    ? false
    : flags.synthetic
      ? true
      : (config.facebook?.containsSyntheticMedia ?? policyInspection.synthetic.containsSyntheticMedia)
  const fbPolicy = auditMetaPolicy({
    platform: "fb",
    projectId: id,
    caption: description,
    durationSec: policyInspection.durationSec,
    containsSyntheticMedia,
    isCommercial:
      config.facebook?.isCommercial ??
      (sig.isCommercial || detectCommercialPromo({ projectId: id, caption: description, visualsCode: sig.visualsCode })),
    hasCompetitorWatermarkOverlay: sig.hasExplicitMultiPlatformCta,
    hasEngagementPrompts: sig.hasEngagementPrompts,
    hasVerticalVideoPath: existsSync(primaryVideoPath),
    isTrademarkSpecAd: sig.isTrademarkSpecAd,
    hasLegacyUntrackedVoice: sig.hasLegacyVoiceFile && !sig.narration,
    isTemplateRiskSeries: sig.isTemplateRiskSeries,
    scriptText: sig.scriptText,
  })

  let scheduledUnix: number | undefined
  if (scheduleTime) {
    const dt = new Date(scheduleTime)
    if (Number.isNaN(dt.getTime())) {
      throw new Error(`Invalid scheduled timestamp: ${scheduleTime}`)
    }
    scheduledUnix = Math.floor(dt.getTime() / 1000)
    const diffSec = scheduledUnix - Math.floor(Date.now() / 1000)
    if (diffSec < 10 * 60) {
      console.warn(`[WARN] Facebook Reels scheduling usually requires at least 10 minutes in the future.`)
    }
    if (diffSec > 29 * 24 * 3600) {
      throw new Error(`Facebook Reels scheduled time cannot exceed 29 days in the future.`)
    }
  }

  console.log(`\n======================================================`)
  console.log(`📘 Facebook Page Reels Submission: ${id}`)
  console.log(`======================================================`)
  console.log(`📹 Video: ${videoPath} (${(fileSize / (1024 * 1024)).toFixed(2)} MB)`)
  console.log(`📝 Description Length: ${description.length} chars`)
  console.log(`🔖 Meta AI Info Label Required: ${containsSyntheticMedia ? "YES (add in Meta Business Suite / FB app)" : "No (stylized animation)"}`)
  if (scheduledUnix) {
    console.log(`⏰ Scheduled Publish Time: ${new Date(scheduledUnix * 1000).toISOString()}`)
  }

  if (!flags["skip-policy"]) {
    console.log(`\n${formatPlatformAuditReport(fbPolicy, id)}`)
    if (!fbPolicy.ok && (flags.publish || scheduledUnix) && !flags["dry-run"]) {
      throw new Error(
        `Facebook Reels policy guardrails blocked upload (${fbPolicy.errors.map((e) => e.code).join(", ")}). ` +
        `Resolve the issue above, export a draft via safe mode, or pass --skip-policy if intentional.`
      )
    }
  }

  if (flags["dry-run"]) {
    console.log(`\n🔍 [DRY RUN] Facebook Reels Payload:`)
    console.log({
      endpoint: `https://graph.facebook.com/v21.0/${pageId || "<FACEBOOK_PAGE_ID>"}/video_reels`,
      video_state: scheduledUnix ? "SCHEDULED" : "PUBLISHED",
      scheduled_publish_time: scheduledUnix,
      description_preview: description.slice(0, 140) + (description.length > 140 ? "..." : ""),
    })
    console.log(`\nCredentials check:`)
    console.log(`- FACEBOOK_PAGE_ID: ${pageId ? "✅ Present (" + pageId + ")" : "❌ Missing"}`)
    console.log(
      `- FACEBOOK_PAGE_ACCESS_TOKEN: ${pageToken ? "✅ Present (" + pageToken.slice(0, 10) + "...)" : "❌ Missing"}`
    )
    console.log(`\n✅ Dry-run complete.`)
    return
  }

  if (!scheduledUnix && !flags.publish) {
    const outDir = join(projectDir, "out")
    mkdirSync(outDir, { recursive: true })
    const draftPath = join(outDir, `${id}-facebook-draft.json`)
    writeFileSync(
      draftPath,
      JSON.stringify(
        {
          platform: "facebook",
          projectId: id,
          mode: "safe-draft",
          videoPath,
          fileSizeBytes: fileSize,
          description,
          requiresAiInfoLabel: containsSyntheticMedia,
          policyWarnings: fbPolicy.findings.filter((f) => f.severity !== "info").map((f) => `[${f.code}] ${f.message}`),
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

  if (!pageId || !pageToken) {
    throw new Error(
      `Facebook Reels credentials missing!\n` +
        `Please set FACEBOOK_PAGE_ID and FACEBOOK_PAGE_ACCESS_TOKEN in examples/tutorial/.env.`
    )
  }

  // 1. Start upload session
  console.log(`\n[Facebook] 1/3 Initializing Facebook Reels upload session...`)
  const startRes = await fetch(
    `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/video_reels`,
    {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      upload_phase: "start",
      access_token: pageToken,
    }),
  })
  const startData = await parseFacebookJson<{ video_id?: string; upload_url?: string; error?: unknown }>(startRes, "start")
  if (!startData.video_id) {
    throw new Error(`Facebook Reels start failed: missing video_id (${JSON.stringify(startData)})`)
  }
  const videoId = startData.video_id
  const uploadUrl = startData.upload_url || `https://rupload.facebook.com/video-upload/v21.0/${videoId}`
  console.log(`[Facebook] Session ready. Video ID: ${videoId}`)

  // 2. Upload MP4 binary
  console.log(`[Facebook] 2/3 Uploading video binary (${(fileSize / (1024 * 1024)).toFixed(2)} MB)...`)
  const uploadRes = await fetch(uploadUrl, {
    method: "POST",
    headers: {
      Authorization: `OAuth ${pageToken}`,
      offset: "0",
      file_size: String(fileSize),
    },
    body: Bun.file(videoPath),
  })
  await parseFacebookJson<Record<string, unknown>>(uploadRes, "binary upload")

  // 3. Finish & publish/schedule
  console.log(`[Facebook] 3/3 Finalizing and ${scheduledUnix ? "scheduling" : "publishing"} Reel...`)
  const finishBody: Record<string, string | number> = {
    upload_phase: "finish",
    video_id: videoId,
    video_state: scheduledUnix ? "SCHEDULED" : "PUBLISHED",
    description,
    access_token: pageToken,
  }
  if (scheduledUnix) {
    finishBody.scheduled_publish_time = scheduledUnix
  }

  const finishRes = await fetch(
    `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/video_reels`,
    {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(finishBody),
  })
  await parseFacebookJson<Record<string, unknown>>(finishRes, "finish")

  console.log(`\n======================================================`)
  console.log(`🎉 FACEBOOK REELS SUBMISSION COMPLETE`)
  console.log(`======================================================`)
  console.log(`🆔 Video ID: ${videoId}`)
  console.log(`🔗 Reel URL: https://www.facebook.com/reel/${videoId}`)
  console.log(`======================================================\n`)
}

run().catch((err) => {
  console.error(`\n❌ [ERROR] ${err.message}`)
  process.exit(1)
})
