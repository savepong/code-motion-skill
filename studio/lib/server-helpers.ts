import { existsSync, realpathSync } from "node:fs"
import { extname, relative, resolve, sep } from "node:path"
import type { IdeaSuggestion, PlatformCode, ProjectOverride, ReviewChecklist, StudioDataFile, WorkflowStatus } from "./types"
import { ALL_PLATFORMS } from "./types"

export const ALLOWED_MEDIA_EXTENSIONS = new Set([
  ".mp4",
  ".webm",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".svg",
  ".html",
  ".mp3",
  ".wav",
  ".srt",
  ".vtt",
])

export const ALLOWED_PUBLIC_ASSET_EXTENSIONS = new Set([
  ".css",
  ".woff2",
  ".woff",
  ".ttf",
  ".otf",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".svg",
  ".gif",
  ".json",
  ".mp3",
  ".wav",
  ".ogg",
  ".m4a",
  ".mp4",
  ".webm",
  ".srt",
  ".vtt",
])

const VALID_AUDIENCES = new Set(["global", "th", "both"])

export const VALID_WORKFLOW_STATUSES: WorkflowStatus[] = [
  "draft",
  "in-progress",
  "ready-to-review",
  "scheduled",
  "published",
]

const VALID_PRIORITIES = new Set(["high", "medium", "low"])
const VALID_LANGS = new Set(["en", "th", "bilingual"])
const VALID_CHECKLIST_KEYS: Array<keyof ReviewChecklist> = [
  "hook3s",
  "lintClean",
  "audioNormalized",
  "captionsSynced",
  "thumbnailReady",
  "ctaAndSeries",
  "syntheticDisclosureReviewed",
  "originalVoiceAndScript",
  "channelUnique",
]

function hasHiddenSegment(relPath: string): boolean {
  return relPath
    .split(/[\\/]/)
    .some((seg) => seg.length > 0 && seg.startsWith("."))
}

function isWithinRoot(candidatePath: string, rootPath: string): boolean {
  const rel = relative(rootPath, candidatePath)
  return rel.length > 0 && !rel.startsWith("..") && !rel.startsWith(sep) && !rel.includes(":")
}

function containsBlockedSecretName(resolvedPath: string): boolean {
  const lower = resolvedPath.toLowerCase()
  return (
    lower.includes("/.env") ||
    lower.endsWith(".env") ||
    lower.includes("token.json") ||
    lower.includes("client_secrets")
  )
}

function isAllowedMediaExtension(filePath: string): boolean {
  const ext = extname(filePath).toLowerCase()
  return ext.length > 0 && ALLOWED_MEDIA_EXTENSIONS.has(ext)
}

/**
 * Validates that a media file requested via `/media/...` resides strictly inside
 * `projects/` or `examples/tutorial/`, uses an allowed media/preview extension,
 * has no hidden (dotfile/dotdir) segments, does not reference secrets, and does
 * not escape via symlinks.
 */
export function isAllowedMediaPath(repoRoot: string, fullPath: string): boolean {
  const projectsRoot = resolve(repoRoot, "projects")
  const tutorialRoot = resolve(repoRoot, "examples", "tutorial")
  const resolved = resolve(fullPath)

  const inProjects = isWithinRoot(resolved, projectsRoot)
  const inTutorial = isWithinRoot(resolved, tutorialRoot)
  if (!inProjects && !inTutorial) return false

  const relFromBase = inProjects ? relative(projectsRoot, resolved) : relative(tutorialRoot, resolved)
  if (
    hasHiddenSegment(relFromBase) ||
    containsBlockedSecretName(resolved) ||
    !isAllowedMediaExtension(resolved)
  ) {
    return false
  }

  // If the target exists on disk, also verify its realpath cannot escape via symlinks
  if (existsSync(resolved)) {
    try {
      const realTarget = realpathSync(resolved)
      const realProjects = existsSync(projectsRoot) ? realpathSync(projectsRoot) : projectsRoot
      const realTutorial = existsSync(tutorialRoot) ? realpathSync(tutorialRoot) : tutorialRoot
      const realInProjects = isWithinRoot(realTarget, realProjects)
      const realInTutorial = isWithinRoot(realTarget, realTutorial)
      if (!realInProjects && !realInTutorial) return false

      const realRel = realInProjects
        ? relative(realProjects, realTarget)
        : relative(realTutorial, realTarget)
      if (
        hasHiddenSegment(realRel) ||
        containsBlockedSecretName(realTarget) ||
        !isAllowedMediaExtension(realTarget)
      ) {
        return false
      }
    } catch {
      return false
    }
  }

  return true
}

/**
 * Validates that a font file requested via `/fonts/...` stays strictly inside `fontsDir`
 * (including after symlink resolution) and has no hidden segments.
 */
export function isAllowedFontPath(fontsDir: string, fullPath: string): boolean {
  const base = resolve(fontsDir)
  const resolved = resolve(fullPath)
  if (!isWithinRoot(resolved, base)) return false
  if (hasHiddenSegment(relative(base, resolved))) return false
  if (existsSync(resolved)) {
    try {
      const realBase = existsSync(base) ? realpathSync(base) : base
      const realTarget = realpathSync(resolved)
      if (!isWithinRoot(realTarget, realBase)) return false
      if (hasHiddenSegment(relative(realBase, realTarget))) return false
    } catch {
      return false
    }
  }
  return true
}

/**
 * Validates that a Remotion `staticFile(...)` asset requested from `examples/tutorial/public/`
 * stays strictly inside `publicDir`, has an allowed asset extension, no hidden segments,
 * no secret filenames, and does not escape via symlinks.
 */
export function isAllowedPublicAssetPath(publicDir: string, fullPath: string): boolean {
  const base = resolve(publicDir)
  const resolved = resolve(fullPath)
  if (!isWithinRoot(resolved, base)) return false
  const ext = extname(resolved).toLowerCase()
  if (!ext || !ALLOWED_PUBLIC_ASSET_EXTENSIONS.has(ext)) return false
  if (hasHiddenSegment(relative(base, resolved)) || containsBlockedSecretName(resolved)) {
    return false
  }
  if (existsSync(resolved)) {
    try {
      const realBase = existsSync(base) ? realpathSync(base) : base
      const realTarget = realpathSync(resolved)
      if (!isWithinRoot(realTarget, realBase)) return false
      const realExt = extname(realTarget).toLowerCase()
      if (!realExt || !ALLOWED_PUBLIC_ASSET_EXTENSIONS.has(realExt)) return false
      if (
        hasHiddenSegment(relative(realBase, realTarget)) ||
        containsBlockedSecretName(realTarget)
      ) {
        return false
      }
    } catch {
      return false
    }
  }
  return true
}

const ALLOWED_GALLERY_FONT_EXTENSIONS = new Set([".css", ".woff2", ".woff", ".ttf", ".otf"])

function isValidStyleGalleryRelative(rel: string): boolean {
  const norm = rel.replace(/\\/g, "/")
  if (!norm || hasHiddenSegment(norm)) return false
  if (norm === "style-gallery.html") return true
  if (norm.startsWith("src/style/") && norm.endsWith(".js") && norm.split("/").length === 3) {
    return true
  }
  if (norm.startsWith("src/lib/") && norm.endsWith(".js") && norm.split("/").length === 3) {
    return true
  }
  if (norm.startsWith("public/fonts/")) {
    const ext = extname(norm).toLowerCase()
    return ext.length > 0 && ALLOWED_GALLERY_FONT_EXTENSIONS.has(ext)
  }
  return false
}

/**
 * Validates that a Style Gallery asset requested via `/style-gallery/...` resolves strictly
 * inside `examples/tutorial/` to `style-gallery.html`, `src/style/*.js`, `src/lib/*.js`, or
 * `public/fonts/*` (including after symlink resolution).
 */
export function isAllowedStyleGalleryAssetPath(tutorialRoot: string, fullPath: string): boolean {
  const base = resolve(tutorialRoot)
  const resolved = resolve(fullPath)
  if (!isWithinRoot(resolved, base)) return false
  const rel = relative(base, resolved)
  if (!isValidStyleGalleryRelative(rel) || containsBlockedSecretName(resolved)) {
    return false
  }
  if (existsSync(resolved)) {
    try {
      const realBase = existsSync(base) ? realpathSync(base) : base
      const realTarget = realpathSync(resolved)
      if (!isWithinRoot(realTarget, realBase)) return false
      const realRel = relative(realBase, realTarget)
      if (!isValidStyleGalleryRelative(realRel) || containsBlockedSecretName(realTarget)) {
        return false
      }
    } catch {
      return false
    }
  }
  return true
}

/**
 * Validates that a prompt template requested via `/style-gallery/prompts/<name>.md`
 * resolves strictly to a flat `.md` file inside `<repoRoot>/prompts/` (including
 * after symlink resolution) with no hidden segments or traversal.
 */
export function isAllowedPromptFilePath(repoRoot: string, fullPath: string): boolean {
  const promptsRoot = resolve(repoRoot, "prompts")
  const resolved = resolve(fullPath)
  if (!isWithinRoot(resolved, promptsRoot)) return false
  const rel = relative(promptsRoot, resolved).replace(/\\/g, "/")
  if (!rel || rel.includes("/") || hasHiddenSegment(rel) || !rel.toLowerCase().endsWith(".md")) {
    return false
  }
  if (containsBlockedSecretName(resolved)) return false
  if (existsSync(resolved)) {
    try {
      const realRoot = existsSync(promptsRoot) ? realpathSync(promptsRoot) : promptsRoot
      const realTarget = realpathSync(resolved)
      if (!isWithinRoot(realTarget, realRoot)) return false
      const realRel = relative(realRoot, realTarget).replace(/\\/g, "/")
      if (
        !realRel ||
        realRel.includes("/") ||
        hasHiddenSegment(realRel) ||
        !realRel.toLowerCase().endsWith(".md") ||
        containsBlockedSecretName(realTarget)
      ) {
        return false
      }
    } catch {
      return false
    }
  }
  return true
}

/**
 * Parses an HTTP `Range: bytes=start-end` header against a known file size.
 * Returns `{ ok: true, start, end }`, `{ ok: false }` for unsatisfiable 416, or `null` if header is not a byte range.
 */
export function parseByteRange(
  rangeHeader: string,
  size: number
): { ok: true; start: number; end: number } | { ok: false } | null {
  const match = rangeHeader.match(/bytes=(\d*)-(\d*)/)
  if (!match) return null
  if (!match[1] && !match[2]) return { ok: false }
  if (size <= 0) return { ok: false }

  let start: number
  let end: number
  if (!match[1] && match[2]) {
    // Suffix byte range: bytes=-500
    const suffix = Number(match[2])
    if (!Number.isFinite(suffix) || suffix <= 0) return { ok: false }
    start = Math.max(0, size - suffix)
    end = size - 1
  } else {
    start = Number(match[1])
    end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1
  }

  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= size || start > end) {
    return { ok: false }
  }
  return { ok: true, start, end }
}

/**
 * Whitelists and validates fields accepted by `PATCH /api/projects/:id`.
 * Prevents arbitrary keys or protected internal properties from being written into `.studio-data.json`.
 */
export function sanitizeProjectPatch(
  raw: Record<string, unknown>
): { ok: true; patch: Partial<ProjectOverride> } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "Request body must be a JSON object." }
  }

  const patch: Partial<ProjectOverride> = {}

  if ("status" in raw && raw.status !== undefined) {
    if (
      typeof raw.status !== "string" ||
      !VALID_WORKFLOW_STATUSES.includes(raw.status as WorkflowStatus)
    ) {
      return { ok: false, error: "Invalid workflow status" }
    }
    patch.status = raw.status as WorkflowStatus
  }

  if ("title" in raw && typeof raw.title === "string") {
    const t = raw.title.trim()
    if (t) patch.title = t
  }
  if ("topic" in raw && typeof raw.topic === "string") {
    const t = raw.topic.trim()
    if (t) patch.topic = t
  }
  if ("style" in raw && typeof raw.style === "string") {
    const s = raw.style.trim()
    if (s) patch.style = s
  }
  if ("lang" in raw && raw.lang !== undefined) {
    if (typeof raw.lang !== "string" || !VALID_LANGS.has(raw.lang)) {
      return { ok: false, error: "Invalid language (expected en, th, or bilingual)." }
    }
    patch.lang = raw.lang as "en" | "th" | "bilingual"
  }
  if ("series" in raw) {
    if (raw.series === undefined || raw.series === null || raw.series === "") {
      patch.series = undefined
    } else if (typeof raw.series === "string") {
      patch.series = raw.series.trim() || undefined
    }
  }
  if ("episode" in raw) {
    if (raw.episode === undefined || raw.episode === null || raw.episode === "") {
      patch.episode = undefined
    } else {
      const ep = Number(raw.episode)
      if (!Number.isFinite(ep) || ep < 0) {
        return { ok: false, error: "Invalid episode number." }
      }
      patch.episode = Math.round(ep)
    }
  }
  if ("hookText" in raw) {
    if (raw.hookText === undefined || raw.hookText === null || raw.hookText === "") {
      patch.hookText = undefined
    } else if (typeof raw.hookText === "string") {
      patch.hookText = raw.hookText.trim() || undefined
    }
  }
  if ("notes" in raw && typeof raw.notes === "string") {
    patch.notes = raw.notes
  }
  if ("priority" in raw && raw.priority !== undefined) {
    if (typeof raw.priority !== "string" || !VALID_PRIORITIES.has(raw.priority)) {
      return { ok: false, error: "Invalid priority (expected high, medium, or low)." }
    }
    patch.priority = raw.priority as "high" | "medium" | "low"
  }
  if ("targetDate" in raw) {
    if (raw.targetDate === undefined || raw.targetDate === null || raw.targetDate === "") {
      patch.targetDate = undefined
    } else if (typeof raw.targetDate === "string") {
      const trimmed = raw.targetDate.trim()
      if (!trimmed) {
        patch.targetDate = undefined
      } else if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed) && Number.isNaN(Date.parse(trimmed))) {
        return { ok: false, error: "Invalid targetDate (expected YYYY-MM-DD or ISO timestamp)." }
      } else {
        patch.targetDate = trimmed.slice(0, 10)
      }
    } else {
      return { ok: false, error: "targetDate must be a string or null." }
    }
  }
  if ("scheduledAt" in raw) {
    if (raw.scheduledAt === undefined || raw.scheduledAt === null || raw.scheduledAt === "") {
      patch.scheduledAt = undefined
    } else if (typeof raw.scheduledAt === "string") {
      const trimmed = raw.scheduledAt.trim()
      if (!trimmed) {
        patch.scheduledAt = undefined
      } else if (Number.isNaN(Date.parse(trimmed))) {
        return { ok: false, error: "Invalid scheduledAt timestamp." }
      } else {
        patch.scheduledAt = trimmed
      }
    } else {
      return { ok: false, error: "scheduledAt must be an ISO timestamp string or null." }
    }
  }
  if ("scheduledPlatforms" in raw) {
    if (raw.scheduledPlatforms === undefined || raw.scheduledPlatforms === null) {
      patch.scheduledPlatforms = undefined
    } else if (Array.isArray(raw.scheduledPlatforms)) {
      const filtered = raw.scheduledPlatforms.filter(
        (p): p is PlatformCode => typeof p === "string" && ALL_PLATFORMS.includes(p as PlatformCode)
      )
      patch.scheduledPlatforms = filtered.length > 0 ? Array.from(new Set(filtered)) : undefined
    } else {
      return { ok: false, error: "scheduledPlatforms must be an array of platform codes." }
    }
  }
  if ("scheduleNotes" in raw) {
    if (raw.scheduleNotes === undefined || raw.scheduleNotes === null || raw.scheduleNotes === "") {
      patch.scheduleNotes = undefined
    } else if (typeof raw.scheduleNotes === "string") {
      patch.scheduleNotes = raw.scheduleNotes.trim().slice(0, 500) || undefined
    } else {
      return { ok: false, error: "scheduleNotes must be a string or null." }
    }
  }
  if ("tags" in raw && Array.isArray(raw.tags)) {
    patch.tags = raw.tags
      .filter((t): t is string => typeof t === "string")
      .map((t) => t.trim())
      .filter(Boolean)
  }
  if ("targetPlatforms" in raw && Array.isArray(raw.targetPlatforms)) {
    patch.targetPlatforms = raw.targetPlatforms.filter(
      (p): p is PlatformCode => typeof p === "string" && ALL_PLATFORMS.includes(p as PlatformCode)
    )
  }
  if ("checklist" in raw && raw.checklist && typeof raw.checklist === "object" && !Array.isArray(raw.checklist)) {
    const cleanChecklist: Partial<ReviewChecklist> = {}
    const src = raw.checklist as Record<string, unknown>
    for (const key of VALID_CHECKLIST_KEYS) {
      if (key in src && typeof src[key] === "boolean") {
        cleanChecklist[key] = src[key] as boolean
      }
    }
    patch.checklist = cleanChecklist
  }

  return { ok: true, patch }
}

/**
 * Validates that a URL uses an explicit `http:` or `https:` scheme.
 */
export function isSafeHttpUrl(raw: string | undefined | null): boolean {
  if (!raw || typeof raw !== "string") return false
  const trimmed = raw.trim()
  if (!trimmed) return false
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === "http:" || parsed.protocol === "https:"
  } catch {
    return false
  }
}

function getAllowedHosts(boundHost: string, port: number): Set<string> {
  const hosts = new Set<string>([
    `127.0.0.1:${port}`,
    `localhost:${port}`,
    `[::1]:${port}`,
  ])
  if (boundHost && boundHost !== "0.0.0.0") {
    const normalized = boundHost.includes(":") && !boundHost.startsWith("[") ? `[${boundHost}]` : boundHost
    hosts.add(`${normalized.toLowerCase()}:${port}`)
  }
  return hosts
}

function getAllowedOrigins(boundHost: string, port: number): Set<string> {
  const origins = new Set<string>()
  for (const host of getAllowedHosts(boundHost, port)) {
    origins.add(`http://${host}`)
  }
  return origins
}

/**
 * Validates the HTTP `Host` header against local Studio hostnames to block DNS rebinding.
 */
export function isAllowedHostHeader(
  hostHeader: string | null,
  boundHost: string,
  port: number
): boolean {
  if (!hostHeader) return false
  const normalized = hostHeader.trim().toLowerCase()
  if (!normalized) return false
  return getAllowedHosts(boundHost, port).has(normalized)
}

/**
 * Returns true if a hostname refers to a loopback, link-local, or private RFC1918/ULA address.
 * Used to guard outbound SSRF targets such as cloud storage test endpoints.
 */
export function isPrivateOrLoopbackHost(rawHost: string): boolean {
  const host = rawHost.trim().toLowerCase().replace(/^\[|\]$/g, "")
  if (!host) return true
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "0.0.0.0" ||
    host === "::" ||
    host === "::1"
  ) {
    return true
  }
  if (host.includes(":")) {
    if (
      host.startsWith("fc") ||
      host.startsWith("fd") ||
      host.startsWith("fe8") ||
      host.startsWith("fe9") ||
      host.startsWith("fea") ||
      host.startsWith("feb") ||
      host.startsWith("::ffff:127.") ||
      host.startsWith("::ffff:10.") ||
      host.startsWith("::ffff:192.168.") ||
      host.startsWith("::ffff:169.254.") ||
      /^::ffff:172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return true
    }
  }
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])]
    if (a === 0 || a === 10 || a === 127) return true
    if (a === 169 && b === 254) return true
    if (a === 172 && b >= 16 && b <= 31) return true
    if (a === 192 && b === 168) return true
    if (a === 100 && b >= 64 && b <= 127) return true
  }
  return false
}

/**
 * Protects mutating Studio API routes (`POST`, `PATCH`, `PUT`, `DELETE`) against CSRF
 * and cross-origin simple requests (e.g. `text/plain` `fetch` with `mode: "no-cors"`).
 */
export function validateMutatingRequest(
  req: Request,
  boundHost: string,
  port: number
): { ok: true } | { ok: false; status: number; error: string } {
  const hostHeader = req.headers.get("host")
  if (!isAllowedHostHeader(hostHeader, boundHost, port)) {
    return { ok: false, status: 403, error: "Forbidden host header." }
  }

  const allowedOrigins = getAllowedOrigins(boundHost, port)
  const origin = req.headers.get("origin")
  if (origin !== null) {
    if (!allowedOrigins.has(origin.trim().toLowerCase())) {
      return { ok: false, status: 403, error: "Cross-origin mutating requests are not allowed." }
    }
  } else {
    const referer = req.headers.get("referer")
    if (referer) {
      try {
        const refOrigin = new URL(referer).origin.toLowerCase()
        if (!allowedOrigins.has(refOrigin)) {
          return { ok: false, status: 403, error: "Cross-origin referer is not allowed." }
        }
      } catch {
        return { ok: false, status: 403, error: "Invalid referer header." }
      }
    }
  }

  const hasStudioHeader = req.headers.get("x-studio-request") === "1"
  const contentType = (req.headers.get("content-type") || "").toLowerCase()
  const isJsonContentType = contentType.startsWith("application/json")
  if (!hasStudioHeader && !isJsonContentType) {
    return {
      ok: false,
      status: 403,
      error: "Mutating API requests require Content-Type: application/json or X-Studio-Request: 1.",
    }
  }

  return { ok: true }
}

/**
 * Whitelists and validates fields accepted by `PATCH /api/goals`.
 */
export function sanitizeGoalsPatch(
  raw: unknown
): { ok: true; patch: Partial<StudioDataFile["channelGoals"]> } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "Request body must be a JSON object." }
  }
  const src = raw as Record<string, unknown>
  const patch: Partial<StudioDataFile["channelGoals"]> = {}

  if ("targetFollowers" in src && src.targetFollowers !== undefined) {
    const n = Number(src.targetFollowers)
    if (!Number.isFinite(n) || n < 0 || n > 1_000_000_000) {
      return { ok: false, error: "Invalid targetFollowers value." }
    }
    patch.targetFollowers = Math.round(n)
  }
  if ("weeklyUploadsTarget" in src && src.weeklyUploadsTarget !== undefined) {
    const n = Number(src.weeklyUploadsTarget)
    if (!Number.isFinite(n) || n < 0 || n > 100) {
      return { ok: false, error: "Invalid weeklyUploadsTarget value." }
    }
    patch.weeklyUploadsTarget = Math.round(n)
  }
  if ("primaryNiche" in src && src.primaryNiche !== undefined) {
    if (typeof src.primaryNiche !== "string") {
      return { ok: false, error: "primaryNiche must be a string." }
    }
    patch.primaryNiche = src.primaryNiche.trim().slice(0, 240)
  }
  if ("targetAudience" in src && src.targetAudience !== undefined) {
    if (typeof src.targetAudience !== "string" || !VALID_AUDIENCES.has(src.targetAudience)) {
      return { ok: false, error: "Invalid targetAudience (expected global, th, or both)." }
    }
    patch.targetAudience = src.targetAudience as "global" | "th" | "both"
  }

  return { ok: true, patch }
}

/**
 * Returns a non-colliding project slug for imported channel/YouTube posts so imports
 * never overwrite existing local/canonical projects or overrides.
 */
export function resolveUniqueProjectId(
  baseId: string,
  existingIds: Set<string>,
  fallbackSuffix: string
): string {
  const cleanSuffix = fallbackSuffix.toLowerCase().replace(/[^a-z0-9]/g, "").slice(-8) || "imp"
  if (!existingIds.has(baseId)) return baseId

  const withSuffix = `${baseId.slice(0, 46)}-${cleanSuffix}`.replace(/-+/g, "-").replace(/^-|-$/g, "")
  if (!existingIds.has(withSuffix)) return withSuffix

  for (let n = 2; n <= 999; n++) {
    const candidate = `${baseId.slice(0, 48)}-${n}`
    if (!existingIds.has(candidate)) return candidate
  }
  return `${baseId.slice(0, 40)}-${Date.now().toString(36)}`
}

const VALID_IDEA_LANGS = new Set(["en", "th", "bilingual"])
const VALID_IDEA_SOURCES = new Set(["heuristic", "remake", "ai"])

/**
 * Whitelists and validates an `IdeaSuggestion` payload for `POST /api/ideas/save`
 * and `POST /api/ideas/promote`, preventing arbitrary client keys or oversized fields
 * from being persisted to `.studio-data.json`.
 */
export function sanitizeIdeaSuggestion(
  raw: unknown
): { ok: true; idea: IdeaSuggestion } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "Idea payload must be a JSON object." }
  }
  const src = raw as Record<string, unknown>
  const title = typeof src.title === "string" ? src.title.trim().slice(0, 240) : ""
  if (!title) {
    return { ok: false, error: "Idea title required" }
  }

  const str = (key: string, max: number, fallback = ""): string =>
    typeof src[key] === "string" ? (src[key] as string).trim().slice(0, max) : fallback

  const optStr = (key: string, max: number): string | undefined => {
    const v = str(key, max)
    return v ? v : undefined
  }

  const clampNum = (key: string, min: number, max: number, fallback: number): number => {
    const n = Number(src[key])
    return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback
  }

  const rawLang = str("lang", 20, "en")
  const lang = (VALID_IDEA_LANGS.has(rawLang) ? rawLang : "en") as "en" | "th" | "bilingual"

  const rawSource = str("source", 20, "heuristic")
  const source = (VALID_IDEA_SOURCES.has(rawSource) ? rawSource : "heuristic") as
    | "heuristic"
    | "remake"
    | "ai"

  const rawPlatforms = Array.isArray(src.platforms)
    ? Array.from(
        new Set(
          src.platforms.filter(
            (p): p is PlatformCode => typeof p === "string" && ALL_PLATFORMS.includes(p as PlatformCode)
          )
        )
      )
    : []

  const id = str("id", 120) || `idea-${Date.now().toString(36)}`
  const style = str("style", 64, "tech-glow") || "tech-glow"

  const idea: IdeaSuggestion = {
    id,
    title,
    hook: str("hook", 400),
    pillar: str("pillar", 120, "General") || "General",
    style,
    styleName: str("styleName", 120, style) || style,
    lang,
    targetDurationSec: clampNum("targetDurationSec", 5, 7200, 45),
    series: optStr("series", 120),
    pollPrompt: optStr("pollPrompt", 400),
    rationale: str("rationale", 1000),
    followerAngle: str("followerAngle", 600),
    viralScore: clampNum("viralScore", 0, 100, 70),
    followerScore: clampNum("followerScore", 0, 100, 70),
    source,
    remakeOf: optStr("remakeOf", 120),
    platforms: rawPlatforms.length > 0 ? rawPlatforms : ["yt", "tt", "ig"],
    saved: typeof src.saved === "boolean" ? src.saved : true,
    promotedProjectId: optStr("promotedProjectId", 120),
  }

  return { ok: true, idea }
}
