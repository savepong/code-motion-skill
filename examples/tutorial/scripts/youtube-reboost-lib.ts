import { existsSync, statSync } from "node:fs"
import { extname, isAbsolute, resolve } from "node:path"
import { safeSlice } from "./youtube-meta"

export const YOUTUBE_MAX_TITLE_CHARS = 100
export const YOUTUBE_MAX_DESC_CHARS = 5000
export const YOUTUBE_MAX_TAGS_TOTAL_CHARS = 500
export const YOUTUBE_MAX_THUMBNAIL_BYTES = 2 * 1024 * 1024 // 2 MB YouTube Data API v3 limit

const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/
const THAI_SCRIPT_RE = /[\u0E00-\u0E7F]/
const TIMESTAMP_LINE_RE = /(?:^|\n)\s*(?:\d{1,2}:)?\d{1,2}:\d{2}\s+\S/
const LEADING_EP_PREFIX_RE = /^(?:[A-Za-z0-9\s\-]{0,30}\bEP\.?\s*\d+\s*[:\-|])/i
const DATED_PROMO_RE = /(?:แล้วพบกัน|วัน(?:จันทร์|อังคาร|พุธ|พฤหัสบดี|ศุกร์|เสาร์|อาทิตย์)ที่\s*\d|ปี\s*20(?:1\d|2[0-4])|256[0-7]|ยุค\s*WFH)/i
const OBSOLETE_TECH_RE = /(?:migrate.*null\s*safety|sound\s*null\s*safety|setup\s+flutter\s+sdk.*202[0-2])/i

export interface ReboostVideoSpec {
  videoId: string
  label?: string
  title?: string
  description?: string
  tags?: string[]
  thumbnail?: string
  comment?: string
  defaultLanguage?: string
  categoryId?: string
}

export interface ReboostPlaylistCreateOrUpdate {
  /** Existing playlistId to rename/update, or omit when creating a new playlist */
  playlistId?: string
  title: string
  description?: string
  privacyStatus?: "public" | "private" | "unlisted"
}

export interface ReboostPlaylistMoveSpec {
  fromPlaylistId: string
  toPlaylistId?: string
  /** If toPlaylistId is omitted, matches a created playlist by title */
  toPlaylistTitle?: string
  videoIds: string[]
}

export interface ReboostManifest {
  channel?: string
  videos: ReboostVideoSpec[]
  playlists?: {
    create?: ReboostPlaylistCreateOrUpdate[]
    update?: ReboostPlaylistCreateOrUpdate[]
    move?: ReboostPlaylistMoveSpec[]
  }
}

export interface YouTubeVideoSnippet {
  title: string
  description: string
  tags?: string[]
  categoryId?: string
  defaultLanguage?: string
  defaultAudioLanguage?: string
}

export interface ReboostAuditInput {
  videoId: string
  title: string
  description: string
  tags?: string[]
  durationSec?: number
  views?: number
  publishedAt?: string
  hasCustomThumbnail?: boolean
  targetLang?: "th" | "en"
}

export interface ReboostAuditFinding {
  code:
    | "missing-custom-thumbnail"
    | "leading-ep-prefix"
    | "missing-thai-keywords"
    | "missing-chapters"
    | "dated-promo-copy"
    | "tag-issues"
    | "triple-spaces"
    | "obsolete-topic"
  severity: "high" | "medium" | "info"
  message: string
}

export interface ReboostAuditResult {
  videoId: string
  title: string
  views: number
  durationSec: number
  priority: "high" | "medium" | "skip"
  findings: ReboostAuditFinding[]
}

export function extractYouTubeVideoId(raw: string): string | null {
  const trimmed = raw.trim()
  if (VIDEO_ID_RE.test(trimmed)) return trimmed
  try {
    const u = new URL(trimmed)
    if (u.hostname === "youtu.be") {
      const seg = u.pathname.replace(/^\/+/, "").split("/")[0] || ""
      return VIDEO_ID_RE.test(seg) ? seg : null
    }
    const v = u.searchParams.get("v")
    if (v && VIDEO_ID_RE.test(v)) return v
    const m = u.pathname.match(/\/(?:shorts|embed|video)\/([A-Za-z0-9_-]{11})/)
    if (m?.[1]) return m[1]
  } catch {
    // Not a URL
  }
  return null
}

/**
 * Deduplicates tags (case-insensitive), trims whitespace, strips empty strings,
 * and caps total YouTube tag payload size to <= 500 characters (quoting multi-word tags as YouTube counts them).
 */
export function cleanYouTubeTags(rawTags: string[] | string | undefined): string[] {
  if (!rawTags) return []
  const list = Array.isArray(rawTags) ? rawTags : rawTags.split(",")
  const seen = new Set<string>()
  const result: string[] = []
  let totalChars = 0

  for (const item of list) {
    const cleaned = item.replace(/\s+/g, " ").trim()
    if (!cleaned) continue
    const key = cleaned.toLowerCase()
    if (seen.has(key)) continue
    // YouTube counts quotes around multi-word tags + comma separator toward the 500-char ceiling
    const tagCost = (cleaned.includes(" ") ? cleaned.length + 2 : cleaned.length) + (result.length > 0 ? 1 : 0)
    if (totalChars + tagCost > YOUTUBE_MAX_TAGS_TOTAL_CHARS) break
    seen.add(key)
    result.push(cleaned)
    totalChars += tagCost
  }
  return result
}

export function resolveThumbnailMimeType(filePath: string): "image/jpeg" | "image/png" | null {
  const ext = extname(filePath).toLowerCase()
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg"
  if (ext === ".png") return "image/png"
  return null
}

export interface ThumbnailValidationResult {
  valid: boolean
  path: string
  mimeType?: "image/jpeg" | "image/png"
  sizeBytes?: number
  error?: string
}

export function validateThumbnailFile(filePath: string): ThumbnailValidationResult {
  const resolved = resolve(filePath)
  const mimeType = resolveThumbnailMimeType(resolved)
  if (!mimeType) {
    return {
      valid: false,
      path: resolved,
      error: `Unsupported thumbnail extension "${extname(resolved)}" (must be .jpg, .jpeg, or .png).`,
    }
  }
  if (!existsSync(resolved)) {
    return {
      valid: false,
      path: resolved,
      mimeType,
      error: `Thumbnail file not found: ${resolved}`,
    }
  }
  const sizeBytes = statSync(resolved).size
  if (sizeBytes <= 0) {
    return {
      valid: false,
      path: resolved,
      mimeType,
      sizeBytes,
      error: `Thumbnail file is empty: ${resolved}`,
    }
  }
  if (sizeBytes > YOUTUBE_MAX_THUMBNAIL_BYTES) {
    return {
      valid: false,
      path: resolved,
      mimeType,
      sizeBytes,
      error: `Thumbnail exceeds YouTube's 2 MB limit (${(sizeBytes / (1024 * 1024)).toFixed(2)} MB): ${resolved}`,
    }
  }
  return { valid: true, path: resolved, mimeType, sizeBytes }
}

/**
 * Merges a partial re-boost update into an existing YouTube video snippet,
 * always preserving `categoryId` (required by YouTube `videos.update`).
 */
export function buildVideoSnippetUpdatePayload(
  videoId: string,
  existing: YouTubeVideoSnippet,
  patch: Pick<ReboostVideoSpec, "title" | "description" | "tags" | "defaultLanguage" | "categoryId">
): { id: string; snippet: YouTubeVideoSnippet } {
  const title = safeSlice((patch.title ?? existing.title).replace(/\s+/g, " ").trim(), YOUTUBE_MAX_TITLE_CHARS)
  const description = safeSlice((patch.description ?? existing.description).trim(), YOUTUBE_MAX_DESC_CHARS)
  const tags = patch.tags !== undefined ? cleanYouTubeTags(patch.tags) : existing.tags
  const categoryId = patch.categoryId || existing.categoryId || "28" // 28 = Science & Technology
  const defaultLanguage = patch.defaultLanguage || existing.defaultLanguage

  const snippet: YouTubeVideoSnippet = {
    title,
    description,
    categoryId,
    ...(tags && tags.length > 0 ? { tags } : {}),
    ...(defaultLanguage ? { defaultLanguage } : {}),
    ...(existing.defaultAudioLanguage ? { defaultAudioLanguage: existing.defaultAudioLanguage } : {}),
  }

  return { id: videoId, snippet }
}

export function parseReboostManifest(raw: unknown, baseDir?: string): ReboostManifest {
  if (!raw || typeof raw !== "object") {
    throw new Error("Re-boost manifest must be a JSON object.")
  }
  const obj = raw as Record<string, unknown>
  const rawVideos = Array.isArray(obj.videos) ? obj.videos : []
  const videos: ReboostVideoSpec[] = []

  for (const [idx, entry] of rawVideos.entries()) {
    if (!entry || typeof entry !== "object") {
      throw new Error(`Manifest videos[${idx}] must be an object.`)
    }
    const v = entry as Record<string, unknown>
    const rawId = typeof v.videoId === "string" ? v.videoId : typeof v.url === "string" ? v.url : ""
    const videoId = extractYouTubeVideoId(rawId)
    if (!videoId) {
      throw new Error(`Manifest videos[${idx}] has invalid or missing videoId ("${rawId}").`)
    }
    let thumbnail: string | undefined
    if (typeof v.thumbnail === "string" && v.thumbnail.trim()) {
      const t = v.thumbnail.trim()
      thumbnail = baseDir && !isAbsolute(t) ? resolve(baseDir, t) : t
    }
    const tags =
      Array.isArray(v.tags)
        ? cleanYouTubeTags(v.tags.map((x) => String(x)))
        : typeof v.tags === "string"
          ? cleanYouTubeTags(v.tags)
          : undefined

    videos.push({
      videoId,
      ...(typeof v.label === "string" && v.label.trim() ? { label: v.label.trim() } : {}),
      ...(typeof v.title === "string" && v.title.trim() ? { title: v.title.trim() } : {}),
      ...(typeof v.description === "string" ? { description: v.description.trim() } : {}),
      ...(tags ? { tags } : {}),
      ...(thumbnail ? { thumbnail } : {}),
      ...(typeof v.comment === "string" && v.comment.trim() ? { comment: v.comment.trim() } : {}),
      ...(typeof v.defaultLanguage === "string" && v.defaultLanguage.trim()
        ? { defaultLanguage: v.defaultLanguage.trim() }
        : {}),
      ...(typeof v.categoryId === "string" && v.categoryId.trim() ? { categoryId: v.categoryId.trim() } : {}),
    })
  }

  const manifest: ReboostManifest = {
    ...(typeof obj.channel === "string" && obj.channel.trim() ? { channel: obj.channel.trim() } : {}),
    videos,
  }

  if (obj.playlists && typeof obj.playlists === "object") {
    const p = obj.playlists as Record<string, unknown>
    manifest.playlists = {}
    if (Array.isArray(p.create)) {
      manifest.playlists.create = p.create.map((c: any, idx: number) => {
        if (!c?.title || typeof c.title !== "string") {
          throw new Error(`Manifest playlists.create[${idx}] requires a title.`)
        }
        return {
          title: c.title.trim(),
          ...(typeof c.description === "string" ? { description: c.description.trim() } : {}),
          privacyStatus:
            c.privacyStatus === "private" || c.privacyStatus === "unlisted" ? c.privacyStatus : "public",
        }
      })
    }
    if (Array.isArray(p.update)) {
      manifest.playlists.update = p.update.map((u: any, idx: number) => {
        if (!u?.playlistId || !u?.title) {
          throw new Error(`Manifest playlists.update[${idx}] requires playlistId and title.`)
        }
        return {
          playlistId: String(u.playlistId).trim(),
          title: String(u.title).trim(),
          ...(typeof u.description === "string" ? { description: u.description.trim() } : {}),
          ...(u.privacyStatus === "public" || u.privacyStatus === "private" || u.privacyStatus === "unlisted"
            ? { privacyStatus: u.privacyStatus }
            : {}),
        }
      })
    }
    if (Array.isArray(p.move)) {
      manifest.playlists.move = p.move.map((m: any, idx: number) => {
        if (!m?.fromPlaylistId || !Array.isArray(m.videoIds)) {
          throw new Error(`Manifest playlists.move[${idx}] requires fromPlaylistId and videoIds[].`)
        }
        const ids = m.videoIds
          .map((rawId: unknown) => extractYouTubeVideoId(String(rawId)))
          .filter((x: string | null): x is string => Boolean(x))
        return {
          fromPlaylistId: String(m.fromPlaylistId).trim(),
          ...(typeof m.toPlaylistId === "string" && m.toPlaylistId.trim()
            ? { toPlaylistId: m.toPlaylistId.trim() }
            : {}),
          ...(typeof m.toPlaylistTitle === "string" && m.toPlaylistTitle.trim()
            ? { toPlaylistTitle: m.toPlaylistTitle.trim() }
            : {}),
          videoIds: ids,
        }
      })
    }
  }

  return manifest
}

/**
 * Diagnoses an older YouTube video to prioritize re-boost actions vs skipping obsolete content.
 */
export function auditVideoForReboost(input: ReboostAuditInput): ReboostAuditResult {
  const findings: ReboostAuditFinding[] = []
  const targetLang = input.targetLang ?? "th"
  const durationSec = input.durationSec ?? 0
  const views = input.views ?? 0
  const combined = `${input.title}\n${input.description}`

  const isObsolete = OBSOLETE_TECH_RE.test(combined)
  if (isObsolete) {
    findings.push({
      code: "obsolete-topic",
      severity: "info",
      message: "Topic appears version-locked or obsolete (skip re-boost or remake with a fresh pinned redirect).",
    })
  }

  if (input.hasCustomThumbnail === false) {
    findings.push({
      code: "missing-custom-thumbnail",
      severity: "high",
      message: "No custom thumbnail detected — replace raw frame with a high-contrast 1280x720 branded cover.",
    })
  }

  if (LEADING_EP_PREFIX_RE.test(input.title)) {
    findings.push({
      code: "leading-ep-prefix",
      severity: "high",
      message: "Title starts with an episode prefix (e.g. 'EPx:') — move EP tag to the end and lead with the outcome.",
    })
  }

  if (/\s{2,}/.test(input.title)) {
    findings.push({
      code: "triple-spaces",
      severity: "medium",
      message: "Title contains consecutive whitespace — normalize spacing.",
    })
  }

  if (targetLang === "th" && !THAI_SCRIPT_RE.test(input.title)) {
    findings.push({
      code: "missing-thai-keywords",
      severity: "high",
      message: "English-only title on a Thai-target channel — add Thai search intent keywords before the English term.",
    })
  }

  if (durationSec >= 600 && !TIMESTAMP_LINE_RE.test(input.description)) {
    findings.push({
      code: "missing-chapters",
      severity: "medium",
      message: `Long video (${Math.round(durationSec / 60)}m) lacks YouTube Chapters (00:00 timestamps) in description.`,
    })
  }

  if (DATED_PROMO_RE.test(combined)) {
    findings.push({
      code: "dated-promo-copy",
      severity: "medium",
      message: "Title or description contains dated event/year/WFH promo copy — reframe as evergreen.",
    })
  }

  const tags = input.tags ?? []
  if (tags.length === 0 || tags.length < 5) {
    findings.push({
      code: "tag-issues",
      severity: "medium",
      message: `Only ${tags.length} tags set — expand to 8–12 clean bilingual search tags.`,
    })
  }

  const highCount = findings.filter((f) => f.severity === "high").length
  const priority: ReboostAuditResult["priority"] = isObsolete
    ? "skip"
    : highCount > 0 || (views >= 300 && findings.length > 0)
      ? "high"
      : "medium"

  return {
    videoId: input.videoId,
    title: input.title,
    views,
    durationSec,
    priority,
    findings,
  }
}

export function formatReboostAuditReport(results: ReboostAuditResult[]): string {
  const lines: string[] = []
  lines.push(`=== YouTube Old-Video Re-Boost Audit (${results.length} videos) ===`)
  for (const r of results) {
    const mins = Math.floor(r.durationSec / 60)
    const secs = String(r.durationSec % 60).padStart(2, "0")
    const badge = r.priority === "high" ? "🔥 HIGH" : r.priority === "skip" ? "⏭️ SKIP" : "📌 MEDIUM"
    lines.push(`\n[${badge}] ${r.videoId} (${r.views} views · ${mins}:${secs}) — ${r.title}`)
    if (r.findings.length === 0) {
      lines.push(`  ✅ Packaging looks clean.`)
    } else {
      for (const f of r.findings) {
        const icon = f.severity === "high" ? "❗" : f.severity === "medium" ? "⚠️" : "ℹ️"
        lines.push(`  ${icon} [${f.code}] ${f.message}`)
      }
    }
  }
  return lines.join("\n")
}
