import { randomBytes } from "node:crypto"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { isAbsolute, join } from "node:path"
import { type CaptionTrack, trackToSrt } from "./captions-lib"

export interface YouTubeSectionInput {
  /** Start time in seconds (number) or timestamp string ("0:00", "1:30", "1:02:05") */
  start: number | string
  /** Display title for this YouTube video section / chapter */
  title: string
}

export interface NormalizedYouTubeSection {
  startSec: number
  timestamp: string
  title: string
}

export interface YouTubeSectionsResult {
  sections: NormalizedYouTubeSection[]
  formattedBlock: string
  warnings: string[]
  validForYouTube: boolean
  source?: string
}

export interface YouTubeCaptionInput {
  /** BCP-47 language code (e.g. "th", "en", "ja", "zh-Hans", "ko", "es") */
  lang: string
  /** Relative (to projectDir) or absolute path to .srt, .vtt, or -captions.json */
  file: string
  /** Optional custom track name shown in YouTube CC menu */
  name?: string
  /** Whether to upload the track as draft (default: false) */
  isDraft?: boolean
}

export interface ResolvedYouTubeCaptionTrack {
  lang: string
  name: string
  isDraft: boolean
  content: string
  format: "srt" | "vtt"
  sourceLabel: string
}

const LANGUAGE_DISPLAY_NAMES: Record<string, string> = {
  th: "ไทย",
  en: "English",
  "en-us": "English (US)",
  "en-gb": "English (UK)",
  ja: "日本語",
  ko: "한국어",
  zh: "中文",
  "zh-hans": "中文（简体）",
  "zh-cn": "中文（简体）",
  "zh-hant": "中文（繁體）",
  "zh-tw": "中文（繁體）",
  es: "Español",
  fr: "Français",
  de: "Deutsch",
  it: "Italiano",
  pt: "Português",
  "pt-br": "Português (Brasil)",
  ru: "Русский",
  vi: "Tiếng Việt",
  id: "Bahasa Indonesia",
  ms: "Bahasa Melayu",
  tl: "Filipino",
  lo: "ລາວ",
  my: "မြန်မာ",
  km: "ខ្មែរ",
  hi: "हिन्दी",
  ar: "العربية",
}

const KNOWN_LANG_TOKENS = new Set(Object.keys(LANGUAGE_DISPLAY_NAMES))

// Non-language aspect / media suffixes that must never be mistaken for language codes
const IGNORED_SUFFIX_TOKENS = new Set([
  "vertical",
  "landscape",
  "square",
  "voice",
  "music",
  "audio",
  "thumb",
  "thumbnail",
  "captions",
  "cover",
  "full",
  "4k",
  "1080p",
  "720p",
  "draft",
  "final",
  "old",
  "bak",
  "alt",
  "raw",
  "tmp",
  "new",
  "tv",
])

/**
 * Truncates a string to at most `max` UTF-16 code units without bisecting a surrogate pair (e.g. emoji).
 */
export function safeSlice(str: string, max: number): string {
  if (str.length <= max) return str
  return str.slice(0, max).replace(/[\uD800-\uDBFF]$/, "")
}

/**
 * Normalizes a BCP-47 language tag (e.g. "zh_hans" -> "zh-Hans", "TH" -> "th", "en-us" -> "en-US").
 */
export function normalizeCaptionLanguage(raw: string): string {
  const cleaned = raw.trim().replace(/_/g, "-")
  if (!cleaned) return "en"
  const parts = cleaned.split("-").filter(Boolean)
  if (parts.length === 0) return "en"
  const primary = parts[0]!.toLowerCase()
  if (parts.length === 1) return primary
  const second = parts[1]!
  // Script subtag (4 letters like Hans/Hant) -> TitleCase; Region (2 letters) -> UPPERCASE
  const normSecond =
    second.length === 4
      ? second[0]!.toUpperCase() + second.slice(1).toLowerCase()
      : second.length === 2
        ? second.toUpperCase()
        : second.toLowerCase()
  const rest = parts.slice(2).map((p) => (p.length === 2 ? p.toUpperCase() : p.toLowerCase()))
  return [primary, normSecond, ...rest].join("-")
}

/**
 * Returns a clean human-readable display name for YouTube's CC language selector.
 */
export function captionLanguageDisplayName(lang: string, customName?: string): string {
  if (customName && customName.trim()) return customName.trim()
  const norm = normalizeCaptionLanguage(lang)
  const lower = norm.toLowerCase()
  if (LANGUAGE_DISPLAY_NAMES[lower]) return LANGUAGE_DISPLAY_NAMES[lower]!
  const primary = lower.split("-")[0]!
  if (LANGUAGE_DISPLAY_NAMES[primary]) return LANGUAGE_DISPLAY_NAMES[primary]!
  return norm.toUpperCase()
}

/**
 * Parses seconds or "M:SS" / "H:MM:SS" into numeric seconds.
 */
export function parseSectionTimestamp(raw: number | string): number {
  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw < 0) {
      throw new Error(`Invalid section timestamp: ${raw}`)
    }
    return Math.floor(raw)
  }
  const s = String(raw).trim()
  if (/^\d+(\.\d+)?$/.test(s)) {
    return Math.floor(Number(s))
  }
  const parts = s.split(":").map((p) => p.trim())
  if (parts.length < 2 || parts.length > 3 || parts.some((p) => !/^\d+$/.test(p))) {
    throw new Error(`Invalid section timestamp "${raw}" (expected seconds or M:SS / H:MM:SS)`)
  }
  if (parts.length === 2) {
    const mins = Number(parts[0])
    const secs = Number(parts[1])
    if (secs >= 60) throw new Error(`Invalid seconds in timestamp "${raw}"`)
    return mins * 60 + secs
  }
  const hrs = Number(parts[0])
  const mins = Number(parts[1])
  const secs = Number(parts[2])
  if (mins >= 60 || secs >= 60) throw new Error(`Invalid minutes/seconds in timestamp "${raw}"`)
  return hrs * 3600 + mins * 60 + secs
}

/**
 * Formats seconds into YouTube chapter timestamp format ("0:00", "12:05", or "1:02:05").
 */
export function formatSectionTimestamp(totalSec: number, forceHours = false): string {
  const s = Math.max(0, Math.floor(totalSec))
  const hrs = Math.floor(s / 3600)
  const mins = Math.floor((s % 3600) / 60)
  const secs = s % 60
  if (forceHours || hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`
  }
  return `${mins}:${String(secs).padStart(2, "0")}`
}

/**
 * Normalizes and validates YouTube Sections (Video Chapters) against YouTube's official rules:
 * 1) First section starts at 0:00
 * 2) At least 3 sections in ascending order
 * 3) Each section lasts at least 10 seconds
 */
export function buildYouTubeSections(
  rawSections: YouTubeSectionInput[],
  opts: { durationSec?: number; source?: string } = {}
): YouTubeSectionsResult {
  const warnings: string[] = []
  if (!Array.isArray(rawSections) || rawSections.length === 0) {
    return { sections: [], formattedBlock: "", warnings, validForYouTube: false, source: opts.source }
  }

  const parsed = rawSections
    .filter((item) => item && typeof item.title === "string" && item.title.trim().length > 0)
    .map((item) => ({
      startSec: parseSectionTimestamp(item.start),
      title: item.title.trim().replace(/\s+/g, " "),
    }))

  if (parsed.length === 0) {
    return { sections: [], formattedBlock: "", warnings, validForYouTube: false, source: opts.source }
  }

  // Sort chronologically if needed and warn if unsorted
  let wasUnsorted = false
  for (let i = 1; i < parsed.length; i++) {
    if (parsed[i]!.startSec < parsed[i - 1]!.startSec) {
      wasUnsorted = true
      break
    }
  }
  if (wasUnsorted) {
    warnings.push("Sections were not in ascending order; sorted chronologically.")
    parsed.sort((a, b) => a.startSec - b.startSec)
  }

  // Check duplicate timestamps
  const deduped: { startSec: number; title: string }[] = []
  for (const item of parsed) {
    if (deduped.length > 0 && deduped[deduped.length - 1]!.startSec === item.startSec) {
      warnings.push(`Duplicate section timestamp at ${formatSectionTimestamp(item.startSec)} ("${item.title}"); skipped.`)
      continue
    }
    deduped.push(item)
  }

  const maxSec = deduped[deduped.length - 1]!.startSec
  const forceHours = maxSec >= 3600 || (typeof opts.durationSec === "number" && opts.durationSec >= 3600)
  const sections: NormalizedYouTubeSection[] = deduped.map((item) => ({
    startSec: item.startSec,
    timestamp: formatSectionTimestamp(item.startSec, forceHours),
    title: item.title,
  }))

  let valid = true
  if (sections[0]!.startSec !== 0) {
    valid = false
    warnings.push(`First YouTube section must start at 0:00 (got ${sections[0]!.timestamp}).`)
  }
  if (sections.length < 3) {
    valid = false
    warnings.push(`YouTube requires at least 3 sections/chapters (got ${sections.length}).`)
  }
  for (let i = 0; i < sections.length; i++) {
    const nextStart = i + 1 < sections.length ? sections[i + 1]!.startSec : opts.durationSec
    if (typeof nextStart === "number" && nextStart - sections[i]!.startSec < 10) {
      valid = false
      warnings.push(
        `Section "${sections[i]!.title}" (${sections[i]!.timestamp}) is under 10 seconds (${Math.max(0, nextStart - sections[i]!.startSec)}s).`
      )
    }
  }

  const formattedBlock = sections.map((s) => `${s.timestamp} ${s.title}`).join("\n")
  return {
    sections,
    formattedBlock,
    warnings,
    validForYouTube: valid,
    source: opts.source,
  }
}

/**
 * Detects whether a description already contains a YouTube 0:00 chapters block.
 */
export function descriptionHasSections(description: string): boolean {
  const lines = description.split(/\r?\n/).map((l) => l.trim())
  const hasZero = lines.some((l) => /^(?:0?:)?00:00\s+\S/.test(l) || /^0:00\s+\S/.test(l))
  if (!hasZero) return false
  const stampLines = lines.filter((l) => /^(?:\d+:)?\d{1,2}:\d{2}\s+\S/.test(l))
  return stampLines.length >= 3
}

/**
 * Injects formatted YouTube sections cleanly into a description without duplicating existing chapters.
 * Places sections before trailing hashtag lines when present, and respects YouTube's 5,000-char limit.
 */
export function injectSectionsIntoDescription(
  description: string,
  sectionsBlock: string,
  opts: { heading?: string } = {}
): { description: string; injected: boolean; warning?: string } {
  const cleanBlock = sectionsBlock.trim()
  if (!cleanBlock) return { description, injected: false }
  if (descriptionHasSections(description)) {
    return { description, injected: false }
  }

  const blockWithHeading = opts.heading?.trim() ? `${opts.heading.trim()}\n${cleanBlock}` : cleanBlock
  const trimmedDesc = description.trim()
  if (!trimmedDesc) {
    return { description: blockWithHeading, injected: true }
  }

  // Insert before trailing hashtag-only paragraph if present
  const paragraphs = trimmedDesc.split(/\n{2,}/)
  const lastPara = paragraphs[paragraphs.length - 1]!.trim()
  const isTrailingHashtags = lastPara.length > 0 && lastPara.split(/\s+/).every((tok) => tok.startsWith("#"))

  let merged: string
  if (isTrailingHashtags && paragraphs.length >= 1) {
    const before = paragraphs.slice(0, -1)
    merged = [...before, blockWithHeading, lastPara].filter(Boolean).join("\n\n")
  } else {
    merged = `${trimmedDesc}\n\n${blockWithHeading}`
  }

  if (merged.length > 5000) {
    return {
      description: safeSlice(merged, 5000),
      injected: true,
      warning: `Description with sections exceeded YouTube's 5,000-character limit (${merged.length} chars) and was truncated.`,
    }
  }
  return { description: merged, injected: true }
}

function readSectionsFromJsonFile(filePath: string): { items: YouTubeSectionInput[]; durationSec?: number } {
  const parsed = JSON.parse(readFileSync(filePath, "utf8")) as unknown
  if (Array.isArray(parsed)) {
    return { items: parsed as YouTubeSectionInput[] }
  }
  if (parsed && typeof parsed === "object") {
    const obj = parsed as Record<string, unknown>
    const arr = (obj.sections ?? obj.chapters) as YouTubeSectionInput[] | undefined
    const durationSec = typeof obj.duration === "number" ? obj.duration : undefined
    if (Array.isArray(arr)) return { items: arr, durationSec }
  }
  throw new Error(`No sections/chapters array found in ${filePath}`)
}

/**
 * Resolves YouTube sections from CLI file, social.json config, generated .social.json, or narration.json.
 */
export function resolveYouTubeSections(opts: {
  id: string
  root: string
  projectDir: string
  sectionsFileFlag?: string
  configSections?: YouTubeSectionInput[]
  configChapters?: YouTubeSectionInput[]
}): YouTubeSectionsResult {
  const { id, root, projectDir, sectionsFileFlag, configSections, configChapters } = opts

  // 1. Explicit CLI --sections <path>
  if (sectionsFileFlag && sectionsFileFlag.trim()) {
    const resolved = isAbsolute(sectionsFileFlag)
      ? sectionsFileFlag
      : existsSync(join(projectDir, sectionsFileFlag))
        ? join(projectDir, sectionsFileFlag)
        : join(root, sectionsFileFlag)
    if (!existsSync(resolved)) {
      throw new Error(`Sections file not found: ${resolved}`)
    }
    const { items, durationSec } = readSectionsFromJsonFile(resolved)
    return buildYouTubeSections(items, { durationSec, source: resolved })
  }

  // 2. social.json youtube.sections or youtube.chapters
  const inline = configSections?.length ? configSections : configChapters
  if (inline && inline.length > 0) {
    return buildYouTubeSections(inline, { source: "social.json" })
  }

  // 3. Generated out/<id>.social.json from `bun run social <id>`
  const generatedSocialCandidates = [
    join(projectDir, "out", `${id}.social.json`),
    join(root, "out", `${id}.social.json`),
  ]
  for (const cand of generatedSocialCandidates) {
    if (!existsSync(cand)) continue
    try {
      const { items, durationSec } = readSectionsFromJsonFile(cand)
      if (items.length > 0) {
        return buildYouTubeSections(items, { durationSec, source: cand })
      }
    } catch {
      // Ignore malformed generated manifest
    }
  }

  // 4. narration.json beats with `chapter` or `section`
  const narrationPath = join(projectDir, "narration.json")
  if (existsSync(narrationPath)) {
    try {
      const raw = JSON.parse(readFileSync(narrationPath, "utf8")) as {
        duration?: number
        beats?: { start: number; chapter?: string; section?: string }[]
      }
      const marked = (raw.beats ?? []).filter((b) => (b.chapter || b.section)?.trim())
      if (marked.length > 0) {
        const items: YouTubeSectionInput[] = marked.map((b, i) => ({
          start: i === 0 ? 0 : b.start,
          title: (b.chapter || b.section)!.trim(),
        }))
        return buildYouTubeSections(items, { durationSec: raw.duration, source: narrationPath })
      }
    } catch {
      // Ignore malformed narration.json
    }
  }

  return { sections: [], formattedBlock: "", warnings: [], validForYouTube: false }
}

/**
 * Parses CLI `--cc` values from raw argv (supports repeated `--cc` and comma-separated `lang:path[:name]`).
 * Example: `--cc th:out/movie.th.srt,en:out/movie.en.srt --cc ja:out/movie.ja.srt:日本語`
 */
export function parseCliCaptionSpecs(rawArgv: string[]): YouTubeCaptionInput[] {
  const rawValues: string[] = []
  for (let i = 0; i < rawArgv.length; i++) {
    const arg = rawArgv[i]!
    if (arg === "--cc" && i + 1 < rawArgv.length) {
      rawValues.push(rawArgv[i + 1]!)
      i++
    } else if (arg.startsWith("--cc=")) {
      rawValues.push(arg.slice(5))
    }
  }

  const specs: YouTubeCaptionInput[] = []
  for (const group of rawValues) {
    for (const entry of group.split(",").map((s) => s.trim()).filter(Boolean)) {
      const firstColon = entry.indexOf(":")
      if (firstColon <= 0) {
        throw new Error(`Invalid --cc specification "${entry}". Expected "<lang>:<file>" or "<lang>:<file>:<name>".`)
      }
      const lang = entry.slice(0, firstColon).trim()
      const rest = entry.slice(firstColon + 1).trim()
      // Support Windows drive letters or optional :name suffix carefully
      const lastColon = rest.lastIndexOf(":")
      let file = rest
      let name: string | undefined
      if (lastColon > 1 && !rest.slice(lastColon + 1).includes("/") && !rest.slice(lastColon + 1).includes("\\")) {
        file = rest.slice(0, lastColon).trim()
        name = rest.slice(lastColon + 1).trim() || undefined
      }
      if (!file) {
        throw new Error(`Missing caption file path in --cc "${entry}".`)
      }
      specs.push({ lang, file, name })
    }
  }
  return specs
}

function loadCaptionFileContent(filePath: string): { content: string; format: "srt" | "vtt"; label: string } | null {
  if (!existsSync(filePath)) return null
  const lower = filePath.toLowerCase()
  if (lower.endsWith(".json")) {
    try {
      const track = JSON.parse(readFileSync(filePath, "utf8")) as CaptionTrack
      if (!Array.isArray(track?.words) || track.words.length === 0) return null
      return { content: trackToSrt(track), format: "srt", label: `${filePath} (converted to SRT)` }
    } catch {
      return null
    }
  }
  const content = readFileSync(filePath, "utf8").trim()
  if (!content) return null
  const format: "srt" | "vtt" = lower.endsWith(".vtt") || content.startsWith("WEBVTT") ? "vtt" : "srt"
  return { content, format, label: filePath }
}

export function looksLikeLanguageCode(token: string): boolean {
  const lower = token.toLowerCase().replace(/_/g, "-")
  if (!lower || IGNORED_SUFFIX_TOKENS.has(lower)) return false
  if (KNOWN_LANG_TOKENS.has(lower)) return true
  // Standard BCP-47 pattern: 2-letter ISO-639-1 with optional 2-letter region or 4-letter script
  return /^[a-z]{2}(?:-[a-z]{2}|-[a-z]{4})?$/.test(lower)
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

/**
 * Resolves all Closed Caption (CC) tracks across multiple languages for YouTube upload.
 * Priority:
 *   1. CLI `--cc <lang:path[:name]>` specs
 *   2. `social.json` -> `youtube.captions` array
 *   3. `social.json` -> `files.captions` record ({ lang: path })
 *   4. Auto-discovered `<id>.<lang>.srt|vtt`, `<id>-<lang>.srt|vtt`, `<id>-<lang>-captions.json`
 *   5. Default single-track `files.srt` / `<id>.srt` / `<id>-captions.json` mapped to `defaultLanguage`
 */
export function resolveYouTubeCaptionTracks(opts: {
  id: string
  root: string
  projectDir: string
  defaultLanguage: string
  cliSpecs?: YouTubeCaptionInput[]
  configCaptions?: YouTubeCaptionInput[]
  configFilesCaptions?: Record<string, string>
  configDefaultSrt?: string
  filterLangs?: string[]
}): ResolvedYouTubeCaptionTrack[] {
  const {
    id,
    root,
    projectDir,
    defaultLanguage,
    cliSpecs = [],
    configCaptions = [],
    configFilesCaptions = {},
    configDefaultSrt,
    filterLangs,
  } = opts

  const allowedSet =
    filterLangs && filterLangs.length > 0
      ? new Set(filterLangs.map((l) => normalizeCaptionLanguage(l).toLowerCase()))
      : null

  const byLang = new Map<string, ResolvedYouTubeCaptionTrack>()

  const resolvePath = (p: string) => {
    if (isAbsolute(p)) return p
    const inProject = join(projectDir, p)
    if (existsSync(inProject)) return inProject
    const inRoot = join(root, p)
    if (existsSync(inRoot)) return inRoot
    return inProject
  }

  const addSpec = (spec: YouTubeCaptionInput, strict = false) => {
    const normLang = normalizeCaptionLanguage(spec.lang)
    const key = normLang.toLowerCase()
    if (allowedSet && !allowedSet.has(key) && !allowedSet.has(key.split("-")[0]!)) {
      return
    }
    if (byLang.has(key)) return

    const fullPath = resolvePath(spec.file)
    const loaded = loadCaptionFileContent(fullPath)
    if (!loaded) {
      if (strict) {
        throw new Error(`Caption file not found or empty for language "${normLang}": ${fullPath}`)
      }
      return
    }
    byLang.set(key, {
      lang: normLang,
      name: captionLanguageDisplayName(normLang, spec.name),
      isDraft: Boolean(spec.isDraft),
      content: loaded.content,
      format: loaded.format,
      sourceLabel: loaded.label,
    })
  }

  // 1. Explicit CLI --cc flags (strict: fail if user explicitly pointed to a missing file)
  for (const spec of cliSpecs) addSpec(spec, true)

  // 2. social.json youtube.captions[]
  for (const spec of configCaptions) addSpec(spec, false)

  // 3. social.json files.captions map
  for (const [lang, file] of Object.entries(configFilesCaptions)) {
    if (typeof file === "string" && file.trim()) {
      addSpec({ lang, file }, false)
    }
  }

  // 4. Auto-discover multi-language caption files in project and root dirs
  const scanDirs = [
    join(projectDir, "out"),
    join(projectDir, "captions"),
    projectDir,
    join(root, "out"),
    join(root, "public"),
  ]
  const idPat = escapeRegExp(id)
  const srtRe = new RegExp(`^${idPat}[._-]([a-zA-Z]{2}(?:[_-][a-zA-Z]{2,4})?)\\.(srt|vtt)$`, "i")
  const jsonRe = new RegExp(`^${idPat}[._-]([a-zA-Z]{2}(?:[_-][a-zA-Z]{2,4})?)[._-]captions\\.json$`, "i")

  for (const dir of scanDirs) {
    if (!existsSync(dir)) continue
    let entries: string[]
    try {
      entries = readdirSync(dir).sort()
    } catch {
      continue
    }
    // Pass 1: prefer native .srt / .vtt files over json conversions
    for (const name of entries) {
      const m = srtRe.exec(name)
      if (m && looksLikeLanguageCode(m[1]!)) {
        addSpec({ lang: m[1]!, file: join(dir, name) }, false)
      }
    }
    // Pass 2: -<lang>-captions.json fallback
    for (const name of entries) {
      const m = jsonRe.exec(name)
      if (m && looksLikeLanguageCode(m[1]!)) {
        addSpec({ lang: m[1]!, file: join(dir, name) }, false)
      }
    }
  }

  // 5. Fallback default single-language caption track (<id>.srt or <id>-captions.json)
  const defaultKey = normalizeCaptionLanguage(defaultLanguage).toLowerCase()
  if (!byLang.has(defaultKey)) {
    const defaultCandidates = [
      configDefaultSrt ? resolvePath(configDefaultSrt) : "",
      join(projectDir, "out", `${id}.srt`),
      join(projectDir, "out", `${id}.vtt`),
      join(root, "out", `${id}.srt`),
      join(projectDir, `${id}-captions.json`),
      join(root, "public", `${id}-captions.json`),
    ].filter(Boolean)
    for (const cand of defaultCandidates) {
      if (existsSync(cand)) {
        addSpec({ lang: defaultLanguage, file: cand }, false)
        if (byLang.has(defaultKey)) break
      }
    }
  }

  // Sort: default language first, then alphabetical by language code
  return [...byLang.values()].sort((a, b) => {
    const aDef = a.lang.toLowerCase() === defaultKey ? 0 : 1
    const bDef = b.lang.toLowerCase() === defaultKey ? 0 : 1
    if (aDef !== bDef) return aDef - bDef
    return a.lang.localeCompare(b.lang)
  })
}

/**
 * Builds the multipart/related payload for YouTube Data API v3 captions.insert.
 */
export function buildYouTubeCaptionMultipart(videoId: string, track: ResolvedYouTubeCaptionTrack): {
  boundary: string
  contentType: string
  body: string
} {
  const boundary = `code_motion_${randomBytes(8).toString("hex")}`
  const metaPart = JSON.stringify({
    snippet: {
      videoId,
      language: track.lang,
      name: track.name,
      isDraft: track.isDraft,
    },
  })
  const mediaType = track.format === "vtt" ? "text/vtt; charset=UTF-8" : "application/octet-stream"
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${metaPart}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${mediaType}\r\n\r\n` +
    `${track.content}\r\n` +
    `--${boundary}--\r\n`

  return {
    boundary,
    contentType: `multipart/related; boundary=${boundary}`,
    body,
  }
}

// ============================================================================
// High-CTR Thumbnail Priority, Multi-Channel Routing & Upload URL Helpers
// ============================================================================

const RAW_FRAME_STILL_RE = /(?:^|[/\\])[^/\\]+-\d+\.png$/i

export interface ResolvedYouTubeThumbnail {
  path?: string
  source?: "cli" | "config-custom" | "generated-thumb" | "config-raw-frame" | "fallback-frame"
  isRawFrame: boolean
  warning?: string
}

export function isRawFrameStillPath(filePath: string): boolean {
  return RAW_FRAME_STILL_RE.test(filePath.trim())
}

/**
 * Resolves the YouTube custom thumbnail with high-CTR priority:
 * 1) Explicit CLI `--thumbnail <path>`
 * 2) Non-raw-frame custom `config.files.thumbnail` (e.g. `out/<id>-thumb.png` or bespoke art)
 * 3) Dedicated `bun run thumbnail` outputs (`out/<id>-thumb.png`, `out/<id>-thumb-a.png`)
 * 4) Raw frame still (`out/<id>-0.png` or `out/<id>-4.png`) as last resort with a warning
 */
export function resolveYouTubeThumbnailPath(params: {
  projectDir: string
  id: string
  cliThumbnail?: string
  configThumbnail?: string
}): ResolvedYouTubeThumbnail {
  const { projectDir, id, cliThumbnail, configThumbnail } = params
  const resolveFile = (p: string) => (isAbsolute(p) ? p : join(projectDir, p))

  if (cliThumbnail?.trim()) {
    const abs = resolveFile(cliThumbnail.trim())
    if (!existsSync(abs)) {
      throw new Error(`Explicit --thumbnail file not found: ${abs}`)
    }
    const raw = isRawFrameStillPath(abs)
    return {
      path: abs,
      source: "cli",
      isRawFrame: raw,
      warning: raw ? `Explicit thumbnail "${cliThumbnail}" looks like a raw frame still rather than a high-CTR cover.` : undefined,
    }
  }

  const configAbs = configThumbnail?.trim() ? resolveFile(configThumbnail.trim()) : undefined
  const configIsRaw = configAbs ? isRawFrameStillPath(configAbs) : false

  // Custom non-raw-frame config thumbnail takes priority over auto-discovered ones
  if (configAbs && !configIsRaw && existsSync(configAbs)) {
    return { path: configAbs, source: "config-custom", isRawFrame: false }
  }

  // Dedicated high-CTR `bun run thumbnail` outputs beat stale raw-frame config paths (like `-0.png`)
  const generatedCandidates = [
    join(projectDir, "out", `${id}-thumb.png`),
    join(projectDir, "out", `${id}-thumb-a.png`),
  ]
  for (const cand of generatedCandidates) {
    if (existsSync(cand)) {
      return {
        path: cand,
        source: "generated-thumb",
        isRawFrame: false,
        warning:
          configIsRaw && configThumbnail
            ? `Preferred high-CTR "${id}-thumb.png" over raw frame "${configThumbnail}" in social.json.`
            : undefined,
      }
    }
  }

  // Fall back to raw-frame config path or frame 4 still with a clear CTR warning
  if (configAbs && existsSync(configAbs)) {
    return {
      path: configAbs,
      source: "config-raw-frame",
      isRawFrame: true,
      warning: `Using raw video frame "${configThumbnail}" as thumbnail. Run \`bun run thumbnail ${id}\` for a high-CTR cover.`,
    }
  }

  const fallback4 = join(projectDir, "out", `${id}-4.png`)
  if (existsSync(fallback4)) {
    return {
      path: fallback4,
      source: "fallback-frame",
      isRawFrame: true,
      warning: `Falling back to raw frame "out/${id}-4.png". Run \`bun run thumbnail ${id}\` for a high-CTR cover.`,
    }
  }

  return { isRawFrame: false }
}

export interface YouTubeChannelProfile {
  /** Normalized channel profile slug ("default" | custom slug) */
  id: string
  /** Channel handle (e.g. "@yourchannel") */
  handle: string
  /** Channel URL (e.g. "https://www.youtube.com/@yourchannel") */
  url: string
  /** OAuth token filename inside examples/tutorial/ */
  tokenFileName: string
  /** Optional aligned TikTok handle when mirroring a TikTok channel identity */
  alignedTikTok?: string
}

/**
 * Normalizes a YouTube channel profile name or handle into a safe slug.
 * Aliases:
 * - empty / "default" / "legacy" / "main" / "primary" -> "default"
 * - any other profile or handle -> sanitized lowercase slug (e.g. "@my.studio" -> "my-studio")
 */
export function normalizeYouTubeChannelProfile(raw?: string): string {
  const cleaned = (raw ?? "").trim().toLowerCase().replace(/^@+/, "")
  if (!cleaned || ["default", "legacy", "main", "primary"].includes(cleaned)) {
    return "default"
  }
  if (cleaned.includes("..") || cleaned.includes("/") || cleaned.includes("\\")) {
    throw new Error(`Invalid YouTube channel profile "${raw}": path separators are not allowed.`)
  }
  const slug = cleaned.replace(/[^a-z0-9._-]+/g, "-").replace(/\.+/g, "-").replace(/^-+|-+$/g, "")
  if (!slug) {
    throw new Error(`Invalid YouTube channel profile "${raw}".`)
  }
  return slug
}

export function resolveYouTubeChannelProfile(
  explicit?: string,
  env: NodeJS.ProcessEnv = process.env
): YouTubeChannelProfile {
  const id = normalizeYouTubeChannelProfile(explicit ?? env.REMOTION_YOUTUBE_CHANNEL)
  if (id === "default") {
    const rawHandle = env.REMOTION_YOUTUBE_HANDLE?.trim() || ""
    const handle = rawHandle ? (rawHandle.startsWith("@") ? rawHandle : `@${rawHandle}`) : ""
    const bare = handle.replace(/^@+/, "")
    const url = env.REMOTION_YOUTUBE_URL?.trim() || (bare ? `https://www.youtube.com/@${bare}` : "")
    return {
      id: "default",
      handle,
      url,
      tokenFileName: ".youtube-token.json",
    }
  }
  const envKeyBase = `REMOTION_YOUTUBE_${id.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}`
  const explicitHandle =
    env[`${envKeyBase}_HANDLE`]?.trim() ||
    env.REMOTION_YOUTUBE_ALT_HANDLE?.trim() ||
    env.REMOTION_YOUTUBE_MOTION_HANDLE?.trim() ||
    ""
  const tiktokHandle = env.REMOTION_TIKTOK_HANDLE?.trim() || ""
  const rawHandle = explicitHandle || `@${id}`
  const handle = rawHandle.startsWith("@") ? rawHandle : `@${rawHandle}`
  const bareHandle = handle.replace(/^@+/, "")
  const url =
    env[`${envKeyBase}_URL`]?.trim() ||
    env.REMOTION_YOUTUBE_ALT_URL?.trim() ||
    env.REMOTION_YOUTUBE_MOTION_URL?.trim() ||
    `https://www.youtube.com/@${bareHandle}`
  return {
    id,
    handle,
    url,
    tokenFileName: `.youtube-token.${id}.json`,
    ...(tiktokHandle ? { alignedTikTok: tiktokHandle } : {}),
  }
}

export function resolveYouTubeTokenPath(
  tutorialRoot: string,
  explicitChannel?: string,
  env: NodeJS.ProcessEnv = process.env
): string {
  const profile = resolveYouTubeChannelProfile(explicitChannel, env)
  return join(tutorialRoot, profile.tokenFileName)
}

/**
 * Builds the YouTube Data API v3 resumable video upload URL.
 * Passing `notifySubscribers: false` prevents blasting unrelated subscribers on mixed-topic tests.
 * Passing `hasLocalizations: true` adds `localizations` to the `part` query parameter.
 */
export function buildYouTubeUploadUrl(opts?: {
  notifySubscribers?: boolean
  hasLocalizations?: boolean
}): string {
  const parts = ["snippet", "status"]
  if (opts?.hasLocalizations) parts.push("localizations")
  const params = new URLSearchParams({
    uploadType: "resumable",
    part: parts.join(","),
  })
  if (opts?.notifySubscribers === false) {
    params.set("notifySubscribers", "false")
  }
  return `https://www.googleapis.com/upload/youtube/v3/videos?${params.toString()}`
}

// ============================================================================
// Multi-Language Localizations (YouTube Data API v3 `localizations` resource)
// ============================================================================

export interface YouTubeLocalizationEntry {
  title: string
  description: string
}

export type YouTubeLocalizationsMap = Record<string, YouTubeLocalizationEntry>

export interface ResolvedYouTubeLocalizations {
  localizations: YouTubeLocalizationsMap
  languages: string[]
  count: number
  sources: Record<string, string>
  warnings: string[]
}

const YOUTUBE_TITLE_MAX = 100
const YOUTUBE_DESC_MAX = 5000

function clampYouTubeTitle(raw: string): { title: string; truncated: boolean } {
  const clean = raw.replace(/[\r\n]+/g, " ").trim()
  if (clean.length <= YOUTUBE_TITLE_MAX) return { title: clean, truncated: false }
  return { title: `${safeSlice(clean, YOUTUBE_TITLE_MAX - 1).trimEnd()}…`, truncated: true }
}

function clampYouTubeDescription(raw: string): { description: string; truncated: boolean } {
  const clean = raw.trim()
  if (clean.length <= YOUTUBE_DESC_MAX) return { description: clean, truncated: false }
  return { description: `${safeSlice(clean, YOUTUBE_DESC_MAX - 1).trimEnd()}…`, truncated: true }
}

/**
 * Resolves multi-language YouTube titles & descriptions from:
 * 1) `config.youtube.localizations` in `social.json`
 * 2) Auto-discovered `narration-<lang>.json` (`social.title` / `social.description`) in `projectDir`
 * 3) Optional `--localize-file <json>` override
 */
export function resolveYouTubeLocalizations(params: {
  projectDir: string
  root?: string
  defaultLanguage: string
  defaultTitle?: string
  defaultDescription?: string
  configLocalizations?: Record<string, { title?: string; description?: string }>
  localizeFileFlag?: string
  filterLocales?: string[]
}): ResolvedYouTubeLocalizations {
  const localizations: YouTubeLocalizationsMap = {}
  const sources: Record<string, string> = {}
  const warnings: string[] = []
  const defaultNorm = normalizeCaptionLanguage(params.defaultLanguage).toLowerCase()
  const filterSet = params.filterLocales?.length
    ? new Set(params.filterLocales.map((l) => normalizeCaptionLanguage(l).toLowerCase()))
    : null

  const addEntry = (rawLang: string, rawTitle: string | undefined, rawDesc: string | undefined, sourceLabel: string) => {
    const lang = normalizeCaptionLanguage(rawLang)
    const langLower = lang.toLowerCase()
    if (filterSet && !filterSet.has(langLower) && !filterSet.has(langLower.split("-")[0]!)) {
      return
    }
    const titleVal = (rawTitle ?? "").trim()
    const descVal = (rawDesc ?? params.defaultDescription ?? "").trim()
    if (!titleVal) {
      warnings.push(`Skipped localization "${lang}" (${sourceLabel}): missing title.`)
      return
    }
    // YouTube Data API v3 rejects `localizations` entries matching `snippet.defaultLanguage`
    if (langLower === defaultNorm) {
      if (params.defaultTitle && titleVal !== params.defaultTitle.trim()) {
        warnings.push(
          `Skipped localization "${lang}" (${sourceLabel}): matches defaultLanguage "${params.defaultLanguage}" (update snippet.title/description directly instead).`
        )
      }
      return
    }

    const clampedTitle = clampYouTubeTitle(titleVal)
    if (clampedTitle.truncated) {
      warnings.push(`Localization "${lang}" title exceeded ${YOUTUBE_TITLE_MAX} chars and was trimmed.`)
    }
    const clampedDesc = clampYouTubeDescription(descVal)
    if (clampedDesc.truncated) {
      warnings.push(`Localization "${lang}" description exceeded ${YOUTUBE_DESC_MAX} chars and was trimmed.`)
    }

    localizations[lang] = {
      title: clampedTitle.title,
      description: clampedDesc.description,
    }
    sources[lang] = sourceLabel
  }

  // 1. Auto-discover translated narration-<lang>.json files (lowest precedence)
  if (existsSync(params.projectDir)) {
    try {
      for (const fname of readdirSync(params.projectDir)) {
        const m = fname.match(/^narration-([a-z]{2,3}(?:-[A-Za-z0-9]{2,4})?)\.json$/i)
        if (!m) continue
        const lang = m[1]!
        if (!looksLikeLanguageCode(lang)) continue
        try {
          const parsed = JSON.parse(readFileSync(join(params.projectDir, fname), "utf8")) as {
            social?: { title?: string; description?: string }
          }
          if (parsed.social?.title) {
            addEntry(lang, parsed.social.title, parsed.social.description, fname)
          }
        } catch {
          warnings.push(`Could not parse ${fname} for localizations.`)
        }
      }
    } catch {}
  }

  // 2. social.json youtube.localizations (overrides narration-<lang>.json)
  if (params.configLocalizations) {
    for (const [lang, entry] of Object.entries(params.configLocalizations)) {
      if (!entry || typeof entry !== "object") continue
      addEntry(lang, entry.title, entry.description, "social.json")
    }
  }

  // 3. Explicit --localize-file override (highest precedence)
  if (params.localizeFileFlag?.trim()) {
    const flagPath = params.localizeFileFlag.trim()
    const filePath = isAbsolute(flagPath)
      ? flagPath
      : existsSync(join(params.projectDir, flagPath))
        ? join(params.projectDir, flagPath)
        : params.root
          ? join(params.root, flagPath)
          : join(params.projectDir, flagPath)
    if (!existsSync(filePath)) {
      throw new Error(`Localization file not found: ${filePath}`)
    }
    const raw = JSON.parse(readFileSync(filePath, "utf8")) as unknown
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      throw new Error(`Invalid localization file "${filePath}": expected a JSON object.`)
    }
    const obj = raw as Record<string, unknown>
    const map =
      "localizations" in obj && obj.localizations && typeof obj.localizations === "object" && !Array.isArray(obj.localizations)
        ? (obj.localizations as Record<string, { title?: string; description?: string }>)
        : (obj as Record<string, { title?: string; description?: string }>)
    for (const [lang, entry] of Object.entries(map)) {
      if (!entry || typeof entry !== "object") continue
      addEntry(lang, entry.title, entry.description, flagPath)
    }
  }

  const languages = Object.keys(localizations).sort()
  return {
    localizations,
    languages,
    count: languages.length,
    sources,
    warnings,
  }
}

/**
 * Safely merges incoming localizations into existing YouTube video localizations
 * (prevents YouTube Data API v3's `videos.update` replacement rule from wiping existing languages).
 */
export function mergeYouTubeLocalizations(
  existing: YouTubeLocalizationsMap | undefined,
  incoming: YouTubeLocalizationsMap
): YouTubeLocalizationsMap {
  const merged: YouTubeLocalizationsMap = {}
  for (const [lang, entry] of Object.entries(existing ?? {})) {
    if (entry?.title) {
      merged[normalizeCaptionLanguage(lang)] = {
        title: entry.title,
        description: entry.description ?? "",
      }
    }
  }
  for (const [lang, entry] of Object.entries(incoming)) {
    if (entry?.title) {
      merged[normalizeCaptionLanguage(lang)] = {
        title: entry.title,
        description: entry.description ?? "",
      }
    }
  }
  return merged
}
