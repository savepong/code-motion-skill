// bun run upload:li <projectId> [--landscape|--vertical|--square] [--caption "<text>"] [--title "<text>"] [--visibility PUBLIC|CONNECTIONS] [--publish] [--dry-run]
// Uploads a video to LinkedIn via the official Videos API (/rest/videos) and creates a post via Posts API (/rest/posts).
// Safe mode default: submits as DRAFT for organization pages, or writes a reviewable draft bundle (out/<id>-linkedin-draft.json)
// for personal profiles unless --publish is passed.
import { closeSync, existsSync, mkdirSync, openSync, readSync, statSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { loadSocialConfig, loadSocialEnv, parseArgs } from "./social-utils"

export const LINKEDIN_DEFAULT_API_VERSION = "202504"
export const LINKEDIN_MAX_COMMENTARY_CHARS = 3000

export interface LinkedInPostPayloadInput {
  authorUrn: string
  videoUrn: string
  commentary: string
  title?: string
  visibility: "PUBLIC" | "CONNECTIONS"
  lifecycleState: "PUBLISHED" | "DRAFT"
}

export function isOrganizationUrn(urn?: string): boolean {
  return Boolean(urn?.trim().startsWith("urn:li:organization:"))
}

export function buildLinkedInPostPayload(input: LinkedInPostPayloadInput) {
  return {
    author: input.authorUrn,
    commentary: input.commentary.slice(0, LINKEDIN_MAX_COMMENTARY_CHARS),
    visibility: input.visibility,
    distribution: {
      feedDistribution: "MAIN_FEED",
      targetEntities: [],
      thirdPartyDistributionChannels: [],
    },
    content: {
      media: {
        id: input.videoUrn,
        ...(input.title ? { title: input.title.slice(0, 200) } : {}),
      },
    },
    lifecycleState: input.lifecycleState,
    isReshareDisabledByAuthor: false,
  }
}

function readRange(filePath: string, firstByte: number, lastByte: number): Buffer {
  const length = lastByte - firstByte + 1
  const fd = openSync(filePath, "r")
  try {
    const buf = Buffer.alloc(length)
    const bytesRead = readSync(fd, buf, 0, length, firstByte)
    return bytesRead === length ? buf : buf.subarray(0, bytesRead)
  } finally {
    closeSync(fd)
  }
}

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function main() {
  const root = join(import.meta.dir, "..")
  loadSocialEnv(root)

  const { flags, positional } = parseArgs(process.argv.slice(2))
  const id = positional[0]

  if (!id || flags.help || flags.h) {
    console.log(`
Usage: bun run upload:li <projectId> [options]

Options:
  --landscape                Upload 16:9 landscape MP4 (recommended for LinkedIn feed)
  --vertical                 Upload 9:16 vertical MP4 (default if 16:9 is absent)
  --square                   Upload 1:1 square MP4
  --caption "<text>"         Override LinkedIn post commentary
  --title "<text>"           Override video title
  --visibility <mode>        PUBLIC | CONNECTIONS (default: CONNECTIONS in safe mode, PUBLIC with --publish)
  --publish                  Publish live immediately on LinkedIn (default is safe draft mode)
  --dry-run                  Validate credentials, files, and payload without uploading

Environment variables (examples/tutorial/.env):
  LINKEDIN_ACCESS_TOKEN      OAuth 2.0 token (w_member_social or w_organization_social)
  LINKEDIN_AUTHOR_URN        urn:li:person:<id> or urn:li:organization:<id>
  LINKEDIN_API_VERSION       Optional YYYYMM header (default: ${LINKEDIN_DEFAULT_API_VERSION})

Examples:
  bun run upload:li knight-capital-bug-v2 --dry-run
  bun run upload:li knight-capital-bug-v2                 # Safe draft mode
  bun run upload:li knight-capital-bug-v2 --publish       # Publish live to LinkedIn
`)
    process.exit(0)
  }

  const { config, projectDir } = loadSocialConfig(root, id)
  const accessToken = process.env.LINKEDIN_ACCESS_TOKEN?.trim()
  const authorUrn = process.env.LINKEDIN_AUTHOR_URN?.trim()
  const apiVersion = process.env.LINKEDIN_API_VERSION?.trim() || LINKEDIN_DEFAULT_API_VERSION

  const isSquare = Boolean(flags.square)
  const isVertical = Boolean(flags.vertical)
  const isLandscape = Boolean(flags.landscape)

  // Prefer landscape/square on LinkedIn if not explicitly requested and landscape exists, else vertical
  let relativeVideo: string
  let aspectLabel: string
  if (isSquare) {
    relativeVideo = config.files?.squareVideo || `out/${id}-square.mp4`
    aspectLabel = "1:1 Square"
  } else if (isVertical) {
    relativeVideo = config.files?.verticalVideo || `out/${id}-vertical.mp4`
    aspectLabel = "9:16 Vertical"
  } else if (isLandscape) {
    relativeVideo = config.files?.landscapeVideo || `out/${id}.mp4`
    aspectLabel = "16:9 Landscape"
  } else {
    const landscapeCandidate = config.files?.landscapeVideo || `out/${id}.mp4`
    if (existsSync(join(projectDir, landscapeCandidate))) {
      relativeVideo = landscapeCandidate
      aspectLabel = "16:9 Landscape"
    } else {
      relativeVideo = config.files?.verticalVideo || `out/${id}-vertical.mp4`
      aspectLabel = "9:16 Vertical"
    }
  }

  const videoPath = join(projectDir, relativeVideo)
  if (!existsSync(videoPath)) {
    throw new Error(
      `Video file not found at: ${videoPath}\n` +
        `Please render it first using: bun run render ${id}${aspectLabel.startsWith("9:16") ? "-vertical" : ""}`
    )
  }

  const fileSize = statSync(videoPath).size
  const commentary = ((typeof flags.caption === "string" && flags.caption) || config.linkedin?.commentary || "").slice(
    0,
    LINKEDIN_MAX_COMMENTARY_CHARS
  )
  const title = (typeof flags.title === "string" && flags.title) || config.linkedin?.title || config.youtube?.title || id
  const recommendedScheduleAt = typeof flags.schedule === "string" ? flags.schedule : undefined
  const isPublish = Boolean(flags.publish)
  const isOrg = isOrganizationUrn(authorUrn)
  const rawVis = typeof flags.visibility === "string" ? flags.visibility.toUpperCase() : undefined
  const visibility: "PUBLIC" | "CONNECTIONS" =
    rawVis === "PUBLIC" || rawVis === "CONNECTIONS"
      ? rawVis
      : isPublish
        ? config.linkedin?.visibility || "PUBLIC"
        : "CONNECTIONS"
  const lifecycleState: "PUBLISHED" | "DRAFT" = isPublish ? "PUBLISHED" : "DRAFT"

  console.log(`\n======================================================`)
  console.log(`💼 LinkedIn Video Submission: ${id}`)
  console.log(`======================================================`)
  console.log(`📹 Video: ${videoPath} (${(fileSize / (1024 * 1024)).toFixed(2)} MB)`)
  console.log(`📐 Aspect: ${aspectLabel}`)
  console.log(`🏷️ Title: "${title}"`)
  console.log(`✍️ Commentary (${commentary.length}/${LINKEDIN_MAX_COMMENTARY_CHARS} chars): ${commentary.slice(0, 90).replace(/\n/g, " ")}...`)
  if (recommendedScheduleAt) console.log(`⏰ Optimal Post Slot: ${recommendedScheduleAt}`)
  console.log(`🛡️ Mode: ${isPublish ? `LIVE PUBLISH (${visibility})` : isOrg ? "SAFE NATIVE ORG DRAFT" : "SAFE DRAFT EXPORT (pass --publish to post live)"}`)
  console.log(`🔑 Credentials: Token=${accessToken ? "✅ Present" : "❌ Missing"}, AuthorURN=${authorUrn ? `✅ ${authorUrn}` : "❌ Missing"}`)

  const previewPayload = buildLinkedInPostPayload({
    authorUrn: authorUrn || "urn:li:person:<MISSING>",
    videoUrn: "urn:li:video:<UPLOADED_VIDEO_URN>",
    commentary,
    title,
    visibility,
    lifecycleState,
  })

  if (flags["dry-run"]) {
    console.log(`\n🔍 [DRY RUN] Planned LinkedIn Posts API Payload:`)
    console.log(JSON.stringify(previewPayload, null, 2))
    console.log(`\n✅ Dry-run complete.`)
    return
  }

  // Personal LinkedIn profiles do not support API lifecycleState=DRAFT; export reviewable draft unless --publish is given
  if (!isPublish && !isOrg) {
    const outDir = join(projectDir, "out")
    mkdirSync(outDir, { recursive: true })
    const draftPath = join(outDir, `${id}-linkedin-draft.json`)
    writeFileSync(
      draftPath,
      JSON.stringify(
        {
          platform: "linkedin",
          projectId: id,
          mode: "safe-draft",
          videoPath,
          fileSizeBytes: fileSize,
          title,
          commentary,
          visibility,
          ...(recommendedScheduleAt ? { recommendedScheduleAt } : {}),
          createdAt: new Date().toISOString(),
        },
        null,
        2
      )
    )
    console.log(`\n🛡️ [SAFE MODE] Personal LinkedIn profiles do not support API-created drafts.`)
    console.log(`📦 Saved reviewable draft bundle to: ${draftPath}`)
    console.log(`👉 Re-run with --publish to post live (or set an organization URN for native LinkedIn drafts).`)
    return
  }

  if (!accessToken || !authorUrn) {
    throw new Error(
      `LinkedIn API credentials missing!\n` +
        `Please set LINKEDIN_ACCESS_TOKEN and LINKEDIN_AUTHOR_URN in examples/tutorial/.env.`
    )
  }

  const restHeaders = {
    Authorization: `Bearer ${accessToken}`,
    "Content-Type": "application/json",
    "Linkedin-Version": apiVersion,
    "X-Restli-Protocol-Version": "2.0.0",
  }

  // 1. Initialize video upload
  console.log(`\n[LinkedIn] 1/4 Initializing video upload...`)
  const initRes = await fetch("https://api.linkedin.com/rest/videos?action=initializeUpload", {
    method: "POST",
    headers: restHeaders,
    body: JSON.stringify({
      initializeUploadRequest: {
        owner: authorUrn,
        fileSizeBytes: fileSize,
        uploadCaptions: false,
        uploadThumbnail: false,
      },
    }),
  })
  if (!initRes.ok) {
    throw new Error(`LinkedIn initializeUpload failed (${initRes.status}): ${await initRes.text()}`)
  }
  const initData = (await initRes.json()) as {
    value: {
      video: string
      uploadToken: string
      uploadInstructions: { uploadUrl: string; firstByte: number; lastByte: number }[]
    }
  }
  const { video: videoUrn, uploadToken, uploadInstructions } = initData.value

  // 2. Upload parts
  console.log(`[LinkedIn] 2/4 Uploading ${uploadInstructions.length} video part(s)...`)
  const uploadedPartIds: string[] = []
  for (let i = 0; i < uploadInstructions.length; i++) {
    const instr = uploadInstructions[i]!
    const chunk = readRange(videoPath, instr.firstByte, instr.lastByte)
    const putRes = await fetch(instr.uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": "application/octet-stream" },
      body: new Uint8Array(chunk),
    })
    if (!putRes.ok) {
      throw new Error(`LinkedIn part ${i} upload failed (${putRes.status}): ${await putRes.text()}`)
    }
    const etag = putRes.headers.get("etag")
    if (etag) uploadedPartIds.push(etag)
  }

  // 3. Finalize video upload
  console.log(`[LinkedIn] 3/4 Finalizing video upload & waiting for processing...`)
  const finRes = await fetch("https://api.linkedin.com/rest/videos?action=finalizeUpload", {
    method: "POST",
    headers: restHeaders,
    body: JSON.stringify({
      finalizeUploadRequest: {
        video: videoUrn,
        uploadToken: uploadToken || "",
        uploadedPartIds,
      },
    }),
  })
  if (!finRes.ok) {
    throw new Error(`LinkedIn finalizeUpload failed (${finRes.status}): ${await finRes.text()}`)
  }

  let isAvailable = false
  let lastStatus = "UNKNOWN"
  for (let attempt = 1; attempt <= 24; attempt++) {
    await sleep(5000)
    const statusRes = await fetch(`https://api.linkedin.com/rest/videos/${encodeURIComponent(videoUrn)}`, {
      headers: restHeaders,
    })
    if (!statusRes.ok) continue
    const statusData = (await statusRes.json()) as { status?: string }
    lastStatus = statusData.status || "UNKNOWN"
    console.log(`[LinkedIn] Video status (${attempt}/24): ${lastStatus}`)
    if (lastStatus === "AVAILABLE") {
      isAvailable = true
      break
    }
    if (lastStatus === "PROCESSING_FAILED") {
      throw new Error(`LinkedIn video processing failed for ${videoUrn}`)
    }
  }
  if (!isAvailable) {
    throw new Error(`Timed out waiting for LinkedIn video ${videoUrn} to become AVAILABLE (last status: ${lastStatus}).`)
  }

  // 4. Create Post
  console.log(`[LinkedIn] 4/4 Creating LinkedIn post (${lifecycleState}, ${visibility})...`)
  const postPayload = buildLinkedInPostPayload({
    authorUrn,
    videoUrn,
    commentary,
    title,
    visibility,
    lifecycleState,
  })
  const postRes = await fetch("https://api.linkedin.com/rest/posts", {
    method: "POST",
    headers: restHeaders,
    body: JSON.stringify(postPayload),
  })
  if (!postRes.ok) {
    throw new Error(`LinkedIn create post failed (${postRes.status}): ${await postRes.text()}`)
  }
  const postUrn = postRes.headers.get("x-restli-id") || "(created)"

  console.log(`\n======================================================`)
  console.log(`🎉 LINKEDIN SUBMISSION COMPLETE`)
  console.log(`======================================================`)
  console.log(`🎬 Video URN: ${videoUrn}`)
  console.log(`📝 Post URN:  ${postUrn}`)
  console.log(`🛡️ State:     ${lifecycleState} (${visibility})`)
  console.log(`======================================================\n`)
}

if (import.meta.main) {
  main().catch((err) => {
    console.error(`\n❌ [ERROR] ${err.message}`)
    process.exit(1)
  })
}
