// bun run upload:x <projectId> [--vertical|--landscape|--square] [--text "<text>"] [--reply "<text>"] [--publish] [--dry-run]
// Uploads a video to X (Twitter) via official chunked Media Upload + X API v2 POST /2/tweets.
// Supports OAuth 2.0 User Context (X_ACCESS_TOKEN) or OAuth 1.0a (X_API_KEY, X_API_SECRET, X_OAUTH1_TOKEN, X_OAUTH1_TOKEN_SECRET).
// Safe mode default: exports a reviewable draft bundle (out/<id>-x-draft.json) unless --publish is explicitly passed.
import { createHmac, randomBytes } from "node:crypto"
import { existsSync, mkdirSync, openSync, closeSync, readSync, statSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { loadSocialConfig, loadSocialEnv, parseArgs, truncateForX } from "./social-utils"

export const X_MAX_VIDEO_BYTES = 512 * 1024 * 1024 // 512 MB official X video limit
export const X_CHUNK_BYTES = 4 * 1024 * 1024 // 4 MB chunks
export const X_MAX_POST_CHARS = 280
const X_MAX_POLL_ATTEMPTS = 40

export interface XOAuth1Creds {
  apiKey: string
  apiSecret: string
  token: string
  tokenSecret: string
}

export type XAuthMode =
  | { type: "oauth2"; accessToken: string }
  | { type: "oauth1"; creds: XOAuth1Creds }
  | { type: "none" }

export function percentEncode(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
}

export function buildOAuth1Header(
  method: string,
  url: string,
  creds: XOAuth1Creds,
  extraParams: Record<string, string> = {},
  nonce = randomBytes(16).toString("hex"),
  timestamp = String(Math.floor(Date.now() / 1000))
): string {
  const parsed = new URL(url)
  const baseUrl = `${parsed.origin}${parsed.pathname}`
  const oauthParams: Record<string, string> = {
    oauth_consumer_key: creds.apiKey,
    oauth_nonce: nonce,
    oauth_signature_method: "HMAC-SHA1",
    oauth_timestamp: timestamp,
    oauth_token: creds.token,
    oauth_version: "1.0",
  }

  const allPairs: [string, string][] = []
  for (const [k, v] of parsed.searchParams.entries()) allPairs.push([k, v])
  for (const [k, v] of Object.entries(extraParams)) allPairs.push([k, v])
  for (const [k, v] of Object.entries(oauthParams)) allPairs.push([k, v])

  const encodedPairs = allPairs
    .map(([k, v]) => [percentEncode(k), percentEncode(v)] as [string, string])
    .sort(([a1, b1], [a2, b2]) => (a1 === a2 ? b1.localeCompare(b2) : a1.localeCompare(a2)))
    .map(([k, v]) => `${k}=${v}`)
    .join("&")

  const baseString = [method.toUpperCase(), percentEncode(baseUrl), percentEncode(encodedPairs)].join("&")
  const signingKey = `${percentEncode(creds.apiSecret)}&${percentEncode(creds.tokenSecret)}`
  const signature = createHmac("sha1", signingKey).update(baseString).digest("base64")

  const headerParams: Record<string, string> = {
    ...oauthParams,
    oauth_signature: signature,
  }
  const serialized = Object.keys(headerParams)
    .sort()
    .map((k) => `${percentEncode(k)}="${percentEncode(headerParams[k]!)}"`)
    .join(", ")

  return `OAuth ${serialized}`
}

export function resolveXAuth(env: NodeJS.ProcessEnv = process.env): XAuthMode {
  const oauth2Token = env.X_ACCESS_TOKEN?.trim()
  const apiKey = env.X_API_KEY?.trim()
  const apiSecret = env.X_API_SECRET?.trim()
  const token = env.X_OAUTH1_TOKEN?.trim()
  const tokenSecret = env.X_OAUTH1_TOKEN_SECRET?.trim()

  if (oauth2Token) {
    return { type: "oauth2", accessToken: oauth2Token }
  }
  if (apiKey && apiSecret && token && tokenSecret) {
    return { type: "oauth1", creds: { apiKey, apiSecret, token, tokenSecret } }
  }
  return { type: "none" }
}

export function planByteChunks(totalBytes: number, chunkSize = X_CHUNK_BYTES): { segmentIndex: number; offset: number; length: number }[] {
  const chunks: { segmentIndex: number; offset: number; length: number }[] = []
  let offset = 0
  let segmentIndex = 0
  while (offset < totalBytes) {
    const length = Math.min(chunkSize, totalBytes - offset)
    chunks.push({ segmentIndex, offset, length })
    offset += length
    segmentIndex++
  }
  return chunks
}

function readChunk(filePath: string, offset: number, length: number): Buffer {
  const fd = openSync(filePath, "r")
  try {
    const buf = Buffer.alloc(length)
    const bytesRead = readSync(fd, buf, 0, length, offset)
    return bytesRead === length ? buf : buf.subarray(0, bytesRead)
  } finally {
    closeSync(fd)
  }
}

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function uploadMediaOAuth2(videoPath: string, fileSize: number, accessToken: string): Promise<string> {
  const endpoint = "https://api.x.com/2/media/upload"
  console.log(`[X] 1/4 Initializing chunked media upload (OAuth 2.0)...`)
  const initRes = await fetch(`${endpoint}/initialize`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      total_bytes: fileSize,
      media_type: "video/mp4",
      media_category: "tweet_video",
    }),
  })
  if (!initRes.ok) {
    throw new Error(`X media INIT failed (${initRes.status}): ${await initRes.text()}`)
  }
  const initJson = (await initRes.json()) as { data?: { id?: string }; id?: string }
  const mediaId = initJson.data?.id || initJson.id
  if (!mediaId) {
    throw new Error(`X media INIT did not return a media id: ${JSON.stringify(initJson)}`)
  }

  const chunks = planByteChunks(fileSize)
  console.log(`[X] 2/4 Uploading ${chunks.length} chunk(s) (${(fileSize / (1024 * 1024)).toFixed(2)} MB)...`)
  for (const chunk of chunks) {
    const slice = readChunk(videoPath, chunk.offset, chunk.length)
    const form = new FormData()
    form.append("segment_index", String(chunk.segmentIndex))
    form.append("media", new Blob([new Uint8Array(slice)], { type: "video/mp4" }), `chunk-${chunk.segmentIndex}.mp4`)

    const appendRes = await fetch(`${endpoint}/${mediaId}/append`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
      body: form,
    })
    if (!appendRes.ok) {
      throw new Error(`X media APPEND chunk ${chunk.segmentIndex} failed (${appendRes.status}): ${await appendRes.text()}`)
    }
  }

  console.log(`[X] 3/4 Finalizing media upload & awaiting transcoding...`)
  const finRes = await fetch(`${endpoint}/${mediaId}/finalize`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (!finRes.ok) {
    throw new Error(`X media FINALIZE failed (${finRes.status}): ${await finRes.text()}`)
  }
  const finJson = (await finRes.json()) as {
    data?: { processing_info?: { state?: string; check_after_secs?: number; error?: unknown } }
  }
  let proc = finJson.data?.processing_info
  let pollAttempts = 0
  while (proc && proc.state !== "succeeded") {
    if (proc.state === "failed") {
      throw new Error(`X video transcoding failed: ${JSON.stringify(proc.error ?? proc)}`)
    }
    if (++pollAttempts > X_MAX_POLL_ATTEMPTS) {
      throw new Error(`Timed out waiting for X video transcoding after ${X_MAX_POLL_ATTEMPTS} checks (media_id=${mediaId}, state=${proc.state}).`)
    }
    const waitSec = Math.max(2, Math.min(30, Number(proc.check_after_secs || 5)))
    console.log(`[X] Video processing (${proc.state}, check ${pollAttempts}/${X_MAX_POLL_ATTEMPTS})... checking again in ${waitSec}s`)
    await sleep(waitSec * 1000)
    const statusRes = await fetch(`${endpoint}?command=STATUS&media_id=${encodeURIComponent(mediaId)}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    if (!statusRes.ok) {
      throw new Error(`X media STATUS poll failed (${statusRes.status}): ${await statusRes.text()}`)
    }
    const statusJson = (await statusRes.json()) as {
      data?: { processing_info?: { state?: string; check_after_secs?: number; error?: unknown } }
    }
    proc = statusJson.data?.processing_info
  }
  return mediaId
}

async function uploadMediaOAuth1(videoPath: string, fileSize: number, creds: XOAuth1Creds): Promise<string> {
  const endpoint = "https://upload.twitter.com/1.1/media/upload.json"
  console.log(`[X] 1/4 Initializing chunked media upload (OAuth 1.0a)...`)
  const initParams = {
    command: "INIT",
    total_bytes: String(fileSize),
    media_type: "video/mp4",
    media_category: "tweet_video",
  }
  const initRes = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: buildOAuth1Header("POST", endpoint, creds, initParams),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(initParams).toString(),
  })
  if (!initRes.ok) {
    throw new Error(`X media INIT failed (${initRes.status}): ${await initRes.text()}`)
  }
  const initJson = (await initRes.json()) as { media_id_string?: string }
  const mediaId = initJson.media_id_string
  if (!mediaId) {
    throw new Error(`X media INIT did not return media_id_string: ${JSON.stringify(initJson)}`)
  }

  const chunks = planByteChunks(fileSize)
  console.log(`[X] 2/4 Uploading ${chunks.length} chunk(s) (${(fileSize / (1024 * 1024)).toFixed(2)} MB)...`)
  for (const chunk of chunks) {
    const slice = readChunk(videoPath, chunk.offset, chunk.length)
    const form = new FormData()
    form.append("command", "APPEND")
    form.append("media_id", mediaId)
    form.append("segment_index", String(chunk.segmentIndex))
    form.append("media", new Blob([new Uint8Array(slice)], { type: "video/mp4" }), `chunk-${chunk.segmentIndex}.mp4`)

    const appendRes = await fetch(endpoint, {
      method: "POST",
      headers: { Authorization: buildOAuth1Header("POST", endpoint, creds) },
      body: form,
    })
    if (!appendRes.ok) {
      throw new Error(`X media APPEND chunk ${chunk.segmentIndex} failed (${appendRes.status}): ${await appendRes.text()}`)
    }
  }

  console.log(`[X] 3/4 Finalizing media upload & awaiting transcoding...`)
  const finParams = { command: "FINALIZE", media_id: mediaId }
  const finRes = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: buildOAuth1Header("POST", endpoint, creds, finParams),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(finParams).toString(),
  })
  if (!finRes.ok) {
    throw new Error(`X media FINALIZE failed (${finRes.status}): ${await finRes.text()}`)
  }
  const finJson = (await finRes.json()) as {
    processing_info?: { state?: string; check_after_secs?: number; error?: unknown }
  }
  let proc = finJson.processing_info
  let pollAttempts = 0
  while (proc && proc.state !== "succeeded") {
    if (proc.state === "failed") {
      throw new Error(`X video transcoding failed: ${JSON.stringify(proc.error ?? proc)}`)
    }
    if (++pollAttempts > X_MAX_POLL_ATTEMPTS) {
      throw new Error(`Timed out waiting for X video transcoding after ${X_MAX_POLL_ATTEMPTS} checks (media_id=${mediaId}, state=${proc.state}).`)
    }
    const waitSec = Math.max(2, Math.min(30, Number(proc.check_after_secs || 5)))
    console.log(`[X] Video processing (${proc.state}, check ${pollAttempts}/${X_MAX_POLL_ATTEMPTS})... checking again in ${waitSec}s`)
    await sleep(waitSec * 1000)
    const statusUrl = `${endpoint}?command=STATUS&media_id=${encodeURIComponent(mediaId)}`
    const statusRes = await fetch(statusUrl, {
      headers: { Authorization: buildOAuth1Header("GET", statusUrl, creds) },
    })
    if (!statusRes.ok) {
      throw new Error(`X media STATUS poll failed (${statusRes.status}): ${await statusRes.text()}`)
    }
    const statusJson = (await statusRes.json()) as {
      processing_info?: { state?: string; check_after_secs?: number; error?: unknown }
    }
    proc = statusJson.processing_info
  }
  return mediaId
}

async function createTweet(auth: Exclude<XAuthMode, { type: "none" }>, body: Record<string, unknown>): Promise<string> {
  const url = "https://api.x.com/2/tweets"
  const authHeader =
    auth.type === "oauth2" ? `Bearer ${auth.accessToken}` : buildOAuth1Header("POST", url, auth.creds)

  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: authHeader,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    throw new Error(`X POST /2/tweets failed (${res.status}): ${await res.text()}`)
  }
  const json = (await res.json()) as { data?: { id?: string } }
  const tweetId = json.data?.id
  if (!tweetId) {
    throw new Error(`X POST /2/tweets returned no tweet id: ${JSON.stringify(json)}`)
  }
  return tweetId
}

async function main() {
  const root = join(import.meta.dir, "..")
  loadSocialEnv(root)

  const { flags, positional } = parseArgs(process.argv.slice(2))
  const id = positional[0]

  if (!id || flags.help || flags.h) {
    console.log(`
Usage: bun run upload:x <projectId> [options]

Options:
  --vertical           Upload 9:16 vertical MP4 (default)
  --landscape          Upload 16:9 landscape MP4
  --square             Upload 1:1 square MP4
  --text "<text>"      Override X post copy (default from social.json, max 280 chars)
  --reply "<text>"     Optional follow-up reply tweet (e.g. YouTube link / poll CTA)
  --publish            Publish live immediately on X (default is safe draft export)
  --dry-run            Validate credentials, files, and payload without uploading

Environment variables (examples/tutorial/.env):
  Option A (OAuth 2.0 User Context):
    X_ACCESS_TOKEN         (scopes: tweet.write media.write users.read offline.access)
  Option B (OAuth 1.0a):
    X_API_KEY, X_API_SECRET, X_OAUTH1_TOKEN, X_OAUTH1_TOKEN_SECRET

Examples:
  bun run upload:x knight-capital-bug-v2 --dry-run
  bun run upload:x knight-capital-bug-v2                   # Safe mode: writes out/<id>-x-draft.json
  bun run upload:x knight-capital-bug-v2 --publish         # Live publish via official X API
`)
    process.exit(0)
  }

  const { config, projectDir } = loadSocialConfig(root, id)
  const auth = resolveXAuth()

  const isSquare = Boolean(flags.square)
  const isLandscape = Boolean(flags.landscape)
  const isVertical = Boolean(flags.vertical) || (!isLandscape && !isSquare)
  const relativeVideo = isSquare
    ? config.files?.squareVideo || `out/${id}-square.mp4`
    : isLandscape
      ? config.files?.landscapeVideo || `out/${id}.mp4`
      : config.files?.verticalVideo || `out/${id}-vertical.mp4`
  const videoPath = join(projectDir, relativeVideo)

  if (!existsSync(videoPath)) {
    throw new Error(
      `Video file not found at: ${videoPath}\n` +
        `Please render it first using: bun run render ${id}${isSquare ? "-square" : isVertical ? "-vertical" : ""}`
    )
  }

  const fileSize = statSync(videoPath).size
  if (fileSize > X_MAX_VIDEO_BYTES) {
    throw new Error(`Video exceeds X 512 MB limit (${(fileSize / (1024 * 1024)).toFixed(2)} MB).`)
  }

  const rawText = (typeof flags.text === "string" && flags.text) || config.x?.text || ""
  const text = truncateForX(rawText, X_MAX_POST_CHARS)
  const replyText =
    (typeof flags.reply === "string" && flags.reply.trim()) || config.x?.replyText?.trim() || undefined
  const recommendedScheduleAt = typeof flags.schedule === "string" ? flags.schedule : undefined
  const isPublish = Boolean(flags.publish)

  console.log(`\n======================================================`)
  console.log(`𝕏  X (Twitter) Video Submission: ${id}`)
  console.log(`======================================================`)
  console.log(`📹 Video: ${videoPath} (${(fileSize / (1024 * 1024)).toFixed(2)} MB)`)
  console.log(`📐 Aspect: ${isSquare ? "1:1 Square" : isLandscape ? "16:9 Landscape" : "9:16 Vertical"}`)
  console.log(`✍️ Text (${text.length}/${X_MAX_POST_CHARS} chars): ${text.replace(/\n/g, " | ")}`)
  if (recommendedScheduleAt) console.log(`⏰ Optimal Post Slot: ${recommendedScheduleAt}`)
  console.log(`🛡️ Mode: ${isPublish ? "LIVE PUBLISH (--publish)" : "SAFE DRAFT (pass --publish to post live)"}`)
  console.log(`🔑 Auth: ${auth.type === "none" ? "❌ Missing" : `✅ ${auth.type.toUpperCase()}`}`)

  const draftPayload = {
    platform: "x",
    projectId: id,
    mode: isPublish ? "publish" : "safe-draft",
    videoPath,
    fileSizeBytes: fileSize,
    text,
    replyText,
    ...(recommendedScheduleAt ? { recommendedScheduleAt } : {}),
    createdAt: new Date().toISOString(),
  }

  if (flags["dry-run"]) {
    console.log(`\n🔍 [DRY RUN] Planned X API v2 Payload:`)
    console.log(JSON.stringify({ text, media: { media_ids: ["<uploaded_media_id>"] }, replyText }, null, 2))
    console.log(`\n✅ Dry-run complete.`)
    return
  }

  if (!isPublish) {
    const outDir = join(projectDir, "out")
    mkdirSync(outDir, { recursive: true })
    const draftPath = join(outDir, `${id}-x-draft.json`)
    writeFileSync(draftPath, JSON.stringify(draftPayload, null, 2))
    console.log(`\n🛡️ [SAFE MODE] X API does not support native draft tweets.`)
    console.log(`📦 Saved reviewable draft bundle to: ${draftPath}`)
    console.log(`👉 Re-run with --publish once you want to post live to X.`)
    return
  }

  if (auth.type === "none") {
    throw new Error(
      `X API credentials missing!\n` +
        `Set X_ACCESS_TOKEN (OAuth 2.0 User Context) OR X_API_KEY + X_API_SECRET + X_OAUTH1_TOKEN + X_OAUTH1_TOKEN_SECRET in examples/tutorial/.env.`
    )
  }

  const mediaId =
    auth.type === "oauth2"
      ? await uploadMediaOAuth2(videoPath, fileSize, auth.accessToken)
      : await uploadMediaOAuth1(videoPath, fileSize, auth.creds)

  console.log(`[X] 4/4 Publishing post with media_id=${mediaId}...`)
  const tweetId = await createTweet(auth, { text, media: { media_ids: [mediaId] } })
  console.log(`[X] ✅ Post published! Tweet ID: ${tweetId}`)

  let replyId: string | undefined
  if (replyText) {
    console.log(`[X] Posting follow-up thread reply...`)
    replyId = await createTweet(auth, {
      text: truncateForX(replyText, X_MAX_POST_CHARS),
      reply: { in_reply_to_tweet_id: tweetId },
    })
    console.log(`[X] ✅ Reply published! Tweet ID: ${replyId}`)
  }

  console.log(`\n======================================================`)
  console.log(`🎉 X SUBMISSION COMPLETE`)
  console.log(`======================================================`)
  console.log(`🔗 Post URL: https://x.com/i/web/status/${tweetId}`)
  if (replyId) console.log(`💬 Reply URL: https://x.com/i/web/status/${replyId}`)
  console.log(`======================================================\n`)
}

if (import.meta.main) {
  main().catch((err) => {
    console.error(`\n❌ [ERROR] ${err.message}`)
    process.exit(1)
  })
}
