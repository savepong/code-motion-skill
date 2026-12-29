import { createHash } from "node:crypto"
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { join, relative, resolve, sep } from "node:path"
import { runInNewContext } from "node:vm"
import {
  buildTemplateBlueprint,
  compileNarrationJson,
  compileScoreJs,
  compileSocialJson,
  compileTimingJs,
  compileVisualsJs,
  type BlueprintBeat,
  type DiagramKind,
  registerProjectInIndex,
  STYLE_PALETTES,
  type VideoBlueprint,
  type VideoFormat,
} from "./generate-project"
import { resolveProjectDir, stripAspectSuffix } from "./project-paths"

export interface VideoMdSourceMeta {
  file: string
  url?: string
  sha256?: string
  duration: number
  size?: string
  fps?: number
  aspect?: string
}

export interface VideoMdCard {
  videomd: 1
  name: string
  description: string
  source: VideoMdSourceMeta
  shots: number
  lang: string
  made_mix?: Record<string, number>
  confidence?: number
  readers?: string[]
  open_questions?: number
  scenes?: number
  tracks?: {
    transcript?: string
    [key: string]: unknown
  }
  generator?: {
    name: string
    version?: string
  }
  [key: string]: unknown
}

export interface VideoMdMapEntry {
  path: string
  tokens: number | null
  about: string
}

export interface VideoMdTimelineShot {
  shot: number
  start: number
  end: number
  fields: Record<string, string>
  inferredKeys: string[]
}

export interface VideoMdShotFile {
  meta: {
    videomd: 1
    part: "shot"
    shot: number
    time: [number, number]
    tokens: number
    camera?: unknown
    overlays?: string[]
    inferred?: {
      made?: string
      p?: number
      alternatives?: Record<string, number>
      decided_by?: string
      real_material?: boolean
      [key: string]: unknown
    }
    flags?: string[]
    frames?: Record<string, string>
    [key: string]: unknown
  }
  body: string
}

export interface VttCue {
  start: number
  end: number
  text: string
  speaker?: string
}

export interface VideoMdPackage {
  root: string
  card: VideoMdCard
  overviewBody: string
  map: VideoMdMapEntry[]
  timeline: VideoMdTimelineShot[]
  shots: Record<number, VideoMdShotFile>
  topics: Record<string, { meta: Record<string, unknown>; body: string }>
  transcript: VttCue[]
}

const PACKAGE_NAME_RE = /^[a-z0-9]([a-z0-9-]{0,62}[a-z0-9])?$/
const SAFE_PART_IDS = new Set([
  "timeline",
  "scenes",
  "content",
  "cast",
  "sound",
  "look",
  "packaging",
  "remake",
  "shot",
])
const KNOWN_STYLES = new Set([
  ...Object.keys(STYLE_PALETTES),
  "manga",
  "voxel",
  "product-launch",
  "music-video",
  "editorial-map",
  "clay-iso",
  "watercolor",
  "whiteboard",
  "swiss-bauhaus",
  "news-journal",
  "brutalist",
  "circuit-pcb",
  "xray-scan",
  "pixel-rpg",
  "ukiyoe",
  "art-deco",
  "origami",
  "lithograph",
  "low-poly",
])

const STYLE_DETECTION_PATTERNS: [RegExp, string][] = [
  [/\bwindow\.MANGA\b|\bmanga\b/i, "manga"],
  [/\bwindow\.BP\b|\bblueprint\b/i, "blueprint"],
  [/\bwindow\.VOXEL\b|\bvoxel\b/i, "voxel"],
  [/\bwindow\.MV\b|\bmusic-video\b/i, "music-video"],
  [/\bwindow\.LAUNCH_STYLE\b|\bproduct-launch\b/i, "product-launch"],
  [/\bwindow\.FLAT_SCI\b|\bflat-science\b/i, "flat-science"],
  [/\bwindow\.TECH_GLOW\b|\btech-glow\b/i, "tech-glow"],
  [/\bwindow\.CHALK\b|\bchalkboard-math\b/i, "chalkboard-math"],
  [/\bwindow\.RISO\b|\brisograph\b/i, "risograph"],
  [/\bwindow\.CRT\b|\bretro-crt\b/i, "retro-crt"],
  [/\bwindow\.SYNTH\b|\bsynthwave\b/i, "synthwave"],
  [/\bwindow\.NOIR\b|\bfilm-noir\b/i, "film-noir"],
  [/\bwindow\.WB\b|\bwhiteboard\b/i, "whiteboard"],
  [/\bwindow\.WATERCOLOR\b|\bwatercolor\b/i, "watercolor"],
  [/\bwindow\.CLAY\b|\bclay-iso\b/i, "clay-iso"],
  [/\bwindow\.EDMAP\b|\beditorial-map\b/i, "editorial-map"],
  [/\bwindow\.SWISS\b|\bswiss-bauhaus\b/i, "swiss-bauhaus"],
  [/\bwindow\.NEWS\b|\bnews-journal\b/i, "news-journal"],
  [/\bwindow\.BRUTAL\b|\bbrutalist\b/i, "brutalist"],
  [/\bwindow\.PCB\b|\bcircuit-pcb\b/i, "circuit-pcb"],
  [/\bwindow\.XRAY\b|\bxray-scan\b/i, "xray-scan"],
  [/\bwindow\.PIXEL\b|\bpixel-rpg\b/i, "pixel-rpg"],
  [/\bwindow\.UKIYOE\b|\bukiyoe\b/i, "ukiyoe"],
  [/\bwindow\.ARTDECO\b|\bart-deco\b/i, "art-deco"],
  [/\bwindow\.ORIGAMI\b|\borigami\b/i, "origami"],
  [/\bwindow\.LITHO\b|\blithograph\b/i, "lithograph"],
  [/\bwindow\.WIRE\b|\bwireframe\b/i, "wireframe"],
  [/\bwindow\.LOWPOLY\b|\blow-poly\b/i, "low-poly"],
]

/** Estimate token count per VIDEO.md v1 spec section 3 (ASCII/4 + non-ASCII*0.75 + 1). */
export function estimateTokens(text: string): number {
  let ascii = 0
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) < 128) ascii++
  }
  const nonAscii = text.length - ascii
  return Math.floor(ascii / 4 + nonAscii * 0.75) + 1
}

/** Sanitize a string into a VIDEO.md v1 compliant package name (`^[a-z0-9]([a-z0-9-]{0,62}[a-z0-9])?$`). */
export function sanitizePackageName(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64)
    .replace(/-+$/, "")
  return cleaned || "video"
}

/** Validate a relative path inside a VIDEO.md package (must not start with `/` or contain `..`). */
export function isSafePackagePath(relPath: string): boolean {
  if (!relPath || relPath.startsWith("/") || relPath.startsWith("\\")) return false
  if (relPath.includes("\\")) return false
  const parts = relPath.split("/")
  return !parts.some((seg) => seg === "..")
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === "object" && val !== null && !Array.isArray(val)
}

/** Parse YAML text via Bun's built-in YAML parser and ensure a plain object result. */
export function parseYaml(yamlText: string): Record<string, unknown> {
  const bunYaml = (Bun as unknown as { YAML?: { parse(s: string): unknown } }).YAML
  if (!bunYaml || typeof bunYaml.parse !== "function") {
    throw new Error("Bun.YAML.parse is unavailable in this runtime")
  }
  const parsed = bunYaml.parse(yamlText)
  if (!isPlainObject(parsed)) {
    throw new Error("Expected YAML front matter to evaluate to a key-value mapping")
  }
  return parsed
}

function isSimpleYamlScalar(val: unknown): val is string | number | boolean | null {
  return val === null || typeof val === "string" || typeof val === "number" || typeof val === "boolean"
}

function formatYamlScalar(val: string | number | boolean | null): string {
  if (val === null) return "null"
  if (typeof val === "boolean") return val ? "true" : "false"
  if (typeof val === "number") return Number.isFinite(val) ? String(val) : "0"
  const s = val
  if (s.length === 0) return '""'
  // Quote strings that could be misinterpreted by YAML 1.1/1.2 parsers (e.g. "9:16", numbers, booleans)
  const needsQuote =
    /^\s|\s$/.test(s) ||
    /^[-?:,[\]{}#&*!|>'"%@`]/.test(s) ||
    /:(?:\s|$|\d)/.test(s) ||
    /\s#/.test(s) ||
    /[\n\r\t"\\]/.test(s) ||
    /^(?:true|false|yes|no|on|off|null|~)$/i.test(s) ||
    /^-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(s)
  return needsQuote ? JSON.stringify(s) : s
}

function serializeYamlValue(val: unknown, indent: number): string[] {
  const pad = " ".repeat(indent)
  if (isSimpleYamlScalar(val)) {
    return [formatYamlScalar(val)]
  }
  if (Array.isArray(val)) {
    if (val.length === 0) return ["[]"]
    const allScalars = val.every(isSimpleYamlScalar)
    if (allScalars) {
      const inline = `[${val.map((v) => formatYamlScalar(v)).join(", ")}]`
      if (inline.length <= 100 && !inline.includes("\n")) return [inline]
    }
    const lines: string[] = []
    for (const item of val) {
      if (isSimpleYamlScalar(item)) {
        lines.push(`${pad}- ${formatYamlScalar(item)}`)
      } else if (isPlainObject(item)) {
        const entries = Object.entries(item).filter(([, v]) => v !== undefined)
        if (entries.length === 0) {
          lines.push(`${pad}- {}`)
        } else {
          const [firstKey, firstVal] = entries[0]!
          if (isSimpleYamlScalar(firstVal)) {
            lines.push(`${pad}- ${firstKey}: ${formatYamlScalar(firstVal)}`)
          } else {
            lines.push(`${pad}- ${firstKey}:`)
            for (const subLine of serializeYamlValue(firstVal, indent + 4)) {
              lines.push(subLine)
            }
          }
          for (const [k, v] of entries.slice(1)) {
            if (isSimpleYamlScalar(v)) {
              lines.push(`${pad}  ${k}: ${formatYamlScalar(v)}`)
            } else {
              lines.push(`${pad}  ${k}:`)
              for (const subLine of serializeYamlValue(v, indent + 4)) {
                lines.push(subLine)
              }
            }
          }
        }
      } else {
        lines.push(`${pad}- ${JSON.stringify(item)}`)
      }
    }
    return lines
  }
  if (isPlainObject(val)) {
    const entries = Object.entries(val).filter(([, v]) => v !== undefined)
    if (entries.length === 0) return ["{}"]
    const lines: string[] = []
    for (const [k, v] of entries) {
      if (isSimpleYamlScalar(v)) {
        lines.push(`${pad}${k}: ${formatYamlScalar(v)}`)
      } else if (Array.isArray(v) && (v.length === 0 || (v.every(isSimpleYamlScalar) && `[${v.map(formatYamlScalar).join(", ")}]`.length <= 100))) {
        const [inline] = serializeYamlValue(v, indent)
        lines.push(`${pad}${k}: ${inline}`)
      } else if (isPlainObject(v) && Object.entries(v).filter(([, sv]) => sv !== undefined).length === 0) {
        lines.push(`${pad}${k}: {}`)
      } else {
        lines.push(`${pad}${k}:`)
        for (const subLine of serializeYamlValue(v, indent + 2)) {
          lines.push(subLine)
        }
      }
    }
    return lines
  }
  return [JSON.stringify(val)]
}

/** Deterministically serialize a plain object as YAML front matter. */
export function serializeYaml(obj: Record<string, unknown>): string {
  return serializeYamlValue(obj, 0).join("\n")
}

/** Split leading `---` YAML front matter from Markdown body. */
export function parseFrontMatter(md: string): { meta: Record<string, unknown>; body: string } {
  const normalized = md.replace(/\r\n/g, "\n")
  const match = normalized.match(/^---\n([\s\S]*?)\n---(?:\n|$)([\s\S]*)$/)
  if (!match) {
    throw new Error("Missing or malformed YAML front matter delimiter (---)")
  }
  const meta = parseYaml(match[1]!)
  return { meta, body: match[2] ?? "" }
}

/** Format YAML front matter and Markdown body per VIDEO.md spec. */
export function formatFrontMatter(meta: Record<string, unknown>, body: string): string {
  const yaml = serializeYaml(meta).trim()
  const cleanBody = body.trim()
  return cleanBody ? `---\n${yaml}\n---\n\n${cleanBody}\n` : `---\n${yaml}\n---\n`
}

function buildSizedPartFile(meta: Record<string, unknown>, body: string): string {
  const cleanBody = body.trim()
  const tokens = estimateTokens(cleanBody)
  return formatFrontMatter({ ...meta, tokens }, cleanBody)
}

export function formatShotNumber(n: number, minWidth = 2): string {
  return String(Math.max(0, Math.floor(n))).padStart(minWidth, "0")
}

export function sanitizeTimelineValue(s: string): string {
  return String(s ?? "")
    .replace(/\s+/g, " ")
    .replace(/\s*\|\s*/g, " / ")
    .replace(/\|/g, "/")
    .trim()
}

function extractFencedBlock(md: string, infoString: string): string | null {
  const normalized = md.replace(/\r\n/g, "\n")
  const re = new RegExp(`^\`\`\`${infoString}\\s*\\n([\\s\\S]*?)\\n\`\`\`\\s*$`, "m")
  const m = normalized.match(re)
  return m ? m[1]! : null
}

/** Parse the `videomd-map` fenced block from VIDEO.md. */
export function parseMapBlock(md: string): VideoMdMapEntry[] {
  const block = extractFencedBlock(md, "videomd-map")
  if (block === null) return []
  const entries: VideoMdMapEntry[] = []
  for (const rawLine of block.split("\n")) {
    const line = rawLine.trim()
    if (!line) continue
    const parts = line.split(" | ")
    if (parts.length < 3) {
      throw new Error(`Malformed videomd-map line: "${line}"`)
    }
    const path = parts[0]!.trim()
    const rawTokens = parts[1]!.trim()
    const about = parts.slice(2).join(" | ").trim()
    const tokens = rawTokens === "-" ? null : Number(rawTokens)
    if (tokens !== null && (!Number.isInteger(tokens) || tokens < 0)) {
      throw new Error(`Invalid token count in videomd-map for "${path}": "${rawTokens}"`)
    }
    entries.push({ path, tokens, about })
  }
  return entries
}

/** Parse one or more `videomd-timeline` blocks into structured shot entries. */
export function parseTimelineBlock(md: string): VideoMdTimelineShot[] {
  const block = extractFencedBlock(md, "videomd-timeline")
  if (block === null) return []
  const shots: VideoMdTimelineShot[] = []
  for (const rawLine of block.split("\n")) {
    const line = rawLine.trim()
    if (!line) continue
    const segments = line.split(" | ").map((s) => s.trim())
    const head = segments[0] ?? ""
    const headMatch = head.match(/^#(\d+)\s+(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/)
    if (!headMatch) {
      throw new Error(`Malformed videomd-timeline header: "${head}"`)
    }
    const shot = Number(headMatch[1])
    const start = Number(headMatch[2])
    const end = Number(headMatch[3])
    const fields: Record<string, string> = {}
    const inferredKeys: string[] = []
    for (const seg of segments.slice(1)) {
      const m = seg.match(/^([a-z][a-z0-9_-]*)(~)?\s+(.+)$/)
      if (!m) continue
      const key = m[1]!
      const isInferred = Boolean(m[2])
      const val = m[3]!.trim()
      fields[key] = val
      if (isInferred && !inferredKeys.includes(key)) {
        inferredKeys.push(key)
      }
    }
    shots.push({ shot, start, end, fields, inferredKeys })
  }
  return shots
}

function parseVttTimestamp(raw: string): number {
  const clean = raw.trim().replace(",", ".")
  const parts = clean.split(":").map(Number)
  if (parts.some((n) => !Number.isFinite(n))) {
    throw new Error(`Invalid WebVTT timestamp: "${raw}"`)
  }
  if (parts.length === 3) {
    return parts[0]! * 3600 + parts[1]! * 60 + parts[2]!
  }
  if (parts.length === 2) {
    return parts[0]! * 60 + parts[1]!
  }
  throw new Error(`Invalid WebVTT timestamp: "${raw}"`)
}

function formatVttTimestamp(sec: number): string {
  const msTotal = Math.max(0, Math.round(sec * 1000))
  const hours = Math.floor(msTotal / 3600000)
  const mins = Math.floor((msTotal % 3600000) / 60000)
  const secs = Math.floor((msTotal % 60000) / 1000)
  const ms = msTotal % 1000
  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${String(ms).padStart(3, "0")}`
}

/** Parse WebVTT transcript cues, extracting optional `<v Speaker>` voice tags. */
export function parseWebVtt(vtt: string): VttCue[] {
  const blocks = vtt.replace(/\r\n/g, "\n").replace(/^\uFEFF/, "").split(/\n{2,}/)
  const cues: VttCue[] = []
  for (const block of blocks) {
    const lines = block
      .split("\n")
      .map((l) => l.trimEnd())
      .filter((l) => l.trim().length > 0)
    if (lines.length === 0) continue
    if (lines[0]!.startsWith("WEBVTT") || lines[0]!.startsWith("NOTE")) continue
    const tsIdx = lines.findIndex((l) => l.includes("-->"))
    if (tsIdx === -1) continue
    const tsLine = lines[tsIdx]!
    const m = tsLine.match(/(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{3})\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{3})/)
    if (!m) continue
    const start = parseVttTimestamp(m[1]!)
    const end = parseVttTimestamp(m[2]!)
    let text = lines
      .slice(tsIdx + 1)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim()
    let speaker: string | undefined
    const voiceMatch = text.match(/^<v\s+([^>]+)>([\s\S]*)$/i)
    if (voiceMatch) {
      speaker = voiceMatch[1]!.trim()
      text = voiceMatch[2]!.replace(/<\/v>$/i, "").trim()
    }
    text = text.replace(/<\/?[^>]+>/g, "").trim()
    if (text) {
      cues.push({ start, end, text, ...(speaker ? { speaker } : {}) })
    }
  }
  return cues
}

/** Format timed dialogue cues into valid WebVTT with optional `<v Speaker>` tags. */
export function formatWebVtt(cues: VttCue[]): string {
  const lines = ["WEBVTT", ""]
  for (const cue of cues) {
    const text = cue.text.replace(/\s+/g, " ").trim()
    if (!text) continue
    lines.push(`${formatVttTimestamp(cue.start)} --> ${formatVttTimestamp(Math.max(cue.start + 0.1, cue.end))}`)
    lines.push(cue.speaker ? `<v ${cue.speaker}>${text}` : text)
    lines.push("")
  }
  return lines.join("\n")
}

interface ExportBeatRow {
  index: number
  id: string
  start: number
  end: number
  dur: number
  at: number[]
  chapter?: string
  text?: string
  speaker?: string
}

function resolveProjectSourceDir(tutorialRoot: string, id: string): { sourceDir: string; baseId: string; isBuiltin: boolean } {
  const baseId = stripAspectSuffix(id)
  const localDir = resolveProjectDir(tutorialRoot, id)
  if (localDir) {
    return { sourceDir: localDir, baseId, isBuiltin: false }
  }
  const builtinDir = join(tutorialRoot, "src/videos", baseId)
  if (existsSync(builtinDir)) {
    return { sourceDir: builtinDir, baseId, isBuiltin: true }
  }
  throw new Error(`Project "${id}" not found in projects/ or src/videos/`)
}

function extractTimingData(
  timingPath: string,
  id: string,
  baseId: string
): { beats: { id: string; start: number; end: number; dur: number; at: number[] }[]; duration: number } | null {
  if (!existsSync(timingPath)) return null
  const code = readFileSync(timingPath, "utf8")
  const sandbox: { window: { TIMING?: Record<string, unknown> } } = { window: {} }
  // timing.js is the project's own generated source: its beat start/end times are computed
  // by code, so it has to run. It runs in an empty context with a timeout and no eval/wasm.
  runInNewContext(code, sandbox, { // NOSONAR typescript:S1523: trusted project file, sandboxed above
    filename: timingPath,
    timeout: 1000,
    contextCodeGeneration: { strings: false, wasm: false },
  })
  const registry = sandbox.window.TIMING ?? {}
  type RawTimingRow = { id?: string; start?: number; end?: number; dur?: number; at?: number[] }
  const entry = (registry[id] ?? registry[baseId] ?? Object.values(registry)[0]) as
    | {
        beats?: RawTimingRow[]
        pages?: RawTimingRow[]
        duration?: number
      }
    | undefined
  if (!entry) return null
  const rawRows: RawTimingRow[] = Array.isArray(entry.beats)
    ? entry.beats
    : Array.isArray(entry.pages)
      ? entry.pages
      : []
  const beats = rawRows.map((row, idx) => {
    const start = Number(row.start ?? 0)
    const end = Number(row.end ?? start + Number(row.dur ?? 5))
    const dur = Number(row.dur ?? Math.max(0.1, Number((end - start).toFixed(3))))
    const at = Array.isArray(row.at) ? row.at.map(Number).filter(Number.isFinite) : [start]
    return {
      id: String(row.id ?? `beat_${idx + 1}`),
      start,
      end,
      dur,
      at,
    }
  })
  const fallbackDur = beats.length > 0 ? beats[beats.length - 1]!.end : 0
  return {
    beats,
    duration: Number(entry.duration ?? fallbackDur),
  }
}

function detectAspectRatio(w: number, h: number): string {
  if (w === h) return "1:1"
  if (Math.abs(w / h - 16 / 9) < 0.03) return "16:9"
  if (Math.abs(w / h - 9 / 16) < 0.03) return "9:16"
  return `${w}:${h}`
}

function parseVisualsMetadata(visualsPath: string, id: string): {
  width: number
  height: number
  fps: number
  duration?: number
  lang?: string
  style: string
  captionTheme?: string
} {
  const isVerticalId = /-vertical$/i.test(id)
  const isSquareId = /-square$/i.test(id)
  const defaults = {
    width: isVerticalId || isSquareId ? 1080 : 1920,
    height: isVerticalId ? 1920 : 1080,
    fps: 60,
    style: "code-motion",
  }
  if (!existsSync(visualsPath)) return defaults
  const src = readFileSync(visualsPath, "utf8")
  const wMatch = src.match(/\b(?:WIDTH|width)\s*[:=]\s*(\d{3,4})\b/)
  const hMatch = src.match(/\b(?:HEIGHT|height)\s*[:=]\s*(\d{3,4})\b/)
  const fpsMatch = src.match(/\b(?:FPS|fps)\s*[:=]\s*(\d{2,3})\b/)
  const durMatch = src.match(/\b(?:DURATION|duration)\s*[:=]\s*(\d+(?:\.\d+)?)\b/)
  const langMatch = src.match(/\blang\s*[:=]\s*["']([a-z]{2})["']/i)
  const themeMatch = src.match(/\bcaptionTheme\s*[:=]\s*["']([a-z0-9-]+)["']/i)

  let style = "code-motion"
  for (const [re, name] of STYLE_DETECTION_PATTERNS) {
    if (re.test(src)) {
      style = name
      break
    }
  }

  let width = wMatch ? Number(wMatch[1]) : defaults.width
  let height = hMatch ? Number(hMatch[1]) : defaults.height
  if (isVerticalId) {
    width = 1080
    height = 1920
  } else if (isSquareId) {
    width = 1080
    height = 1080
  }

  return {
    width,
    height,
    fps: fpsMatch ? Number(fpsMatch[1]) : 60,
    duration: durMatch ? Number(durMatch[1]) : undefined,
    lang: langMatch ? langMatch[1]!.toLowerCase() : undefined,
    style,
    captionTheme: themeMatch ? themeMatch[1] : undefined,
  }
}

interface ScoreAudioCue {
  kind: string
  time: number
  detail?: string
}

function extractScoreCues(scorePath: string): { beds: string[]; musicPresets: string[]; sfx: ScoreAudioCue[] } {
  if (!existsSync(scorePath)) return { beds: [], musicPresets: [], sfx: [] }
  const src = readFileSync(scorePath, "utf8")
  const beds = new Set<string>()
  const musicPresets = new Set<string>()
  const sfx: ScoreAudioCue[] = []

  for (const m of src.matchAll(/\bk\.bed\(\s*["']([^"']+)["']/g)) {
    beds.add(m[1]!)
  }
  for (const m of src.matchAll(/\bk\.music\(\s*["']([^"']+)["']/g)) {
    musicPresets.add(m[1]!)
  }
  for (const m of src.matchAll(/\b(?:k\.)?sfx\.([a-zA-Z0-9_]+)\(\s*(\d+(?:\.\d+)?)/g)) {
    sfx.push({ kind: m[1]!, time: Number(m[2]) })
  }
  for (const m of src.matchAll(/\bk\.play\(\s*["']([^"']+)["']\s*,\s*(\d+(?:\.\d+)?)/g)) {
    sfx.push({ kind: m[1]!, time: Number(m[2]) })
  }
  return {
    beds: [...beds],
    musicPresets: [...musicPresets],
    sfx: sfx.sort((a, b) => a.time - b.time),
  }
}

function sha256File(filePath: string): string {
  const hash = createHash("sha256")
  hash.update(readFileSync(filePath))
  return hash.digest("hex")
}

function readJsonIfExists(filePath: string): Record<string, unknown> | null {
  if (!existsSync(filePath)) return null
  try {
    const parsed = JSON.parse(readFileSync(filePath, "utf8"))
    return isPlainObject(parsed) ? parsed : null
  } catch {
    return null
  }
}

/** Export a code-motion project (`projects/<id>` or `src/videos/<id>`) into a spec-compliant VIDEO.md v1 package. */
export function exportProjectToVideoMd(opts: {
  tutorialRoot: string
  id: string
  outDir?: string
}): {
  outDir: string
  entryPath: string
  shots: number
  filesWritten: string[]
  card: VideoMdCard
} {
  const { tutorialRoot, id } = opts
  const { sourceDir, baseId, isBuiltin } = resolveProjectSourceDir(tutorialRoot, id)
  const outDir = resolve(opts.outDir ?? join(sourceDir, "videomd"))
  const videoDir = join(outDir, "video")
  const shotsDir = join(videoDir, "shots")
  mkdirSync(shotsDir, { recursive: true })

  const timing = extractTimingData(join(sourceDir, "timing.js"), id, baseId)
  const narration = readJsonIfExists(join(sourceDir, "narration.json"))
  const social = readJsonIfExists(join(sourceDir, "social.json"))
  const music = readJsonIfExists(join(sourceDir, "music.json"))
  const visuals = parseVisualsMetadata(join(sourceDir, "visuals.js"), id)
  const scoreCues = extractScoreCues(join(sourceDir, "score.js"))

  const rawNarrationBeats = Array.isArray(narration?.beats)
    ? (narration.beats as Array<{ start?: number; chapter?: string; text?: string; speaker?: string }>)
    : []

  const ytMeta = isPlainObject(social?.youtube) ? social.youtube : null
  const narSocial = isPlainObject(narration?.social) ? narration.social : null
  const title = String(ytMeta?.title ?? narSocial?.title ?? baseId)
  const rawDescription = String(ytMeta?.description ?? narSocial?.description ?? "")
  const tags = Array.isArray(ytMeta?.tags)
    ? ytMeta.tags.map(String)
    : Array.isArray(narSocial?.tags)
      ? narSocial.tags.map(String)
      : []

  const lang = String(
    visuals.lang ??
      (ytMeta?.defaultLanguage === "th" || /[\u0E00-\u0E7F]/.test(title + rawDescription) ? "th" : "en")
  )
  const fps = visuals.fps || 60
  const duration = Number(
    timing?.duration ?? narration?.duration ?? visuals.duration ?? 30
  )

  // Build normalized shot list
  let shotRows: ExportBeatRow[] = []
  if (timing && timing.beats.length > 0) {
    shotRows = timing.beats.map((b, idx) => {
      const matchedNar = rawNarrationBeats.filter((nb) => {
        const s = Number(nb.start ?? -1)
        const tol = 0.45
        return s >= b.start - tol && (idx === timing.beats.length - 1 ? s <= b.end : s < b.end - tol)
      })
      const chapter = matchedNar.map((m) => m.chapter).find(Boolean)
      const text = matchedNar
        .map((m) => m.text?.trim())
        .filter(Boolean)
        .join(" ")
      const speaker = matchedNar.map((m) => m.speaker).find(Boolean)
      return {
        index: idx + 1,
        id: b.id,
        start: Number(b.start.toFixed(3)),
        end: Number(b.end.toFixed(3)),
        dur: Number(b.dur.toFixed(3)),
        at: b.at,
        ...(chapter ? { chapter } : {}),
        ...(text ? { text } : {}),
        ...(speaker ? { speaker } : {}),
      }
    })
  } else if (rawNarrationBeats.length > 0) {
    shotRows = rawNarrationBeats.map((nb, idx) => {
      const start = Number(nb.start ?? 0)
      const next = rawNarrationBeats[idx + 1]
      const end = next ? Math.max(start + 0.5, Number(next.start ?? start + 4)) : Math.max(start + 1, duration)
      return {
        index: idx + 1,
        id: sanitizePackageName(nb.chapter || `beat_${idx + 1}`).replace(/-/g, "_"),
        start: Number(start.toFixed(3)),
        end: Number(end.toFixed(3)),
        dur: Number((end - start).toFixed(3)),
        at: [Number(start.toFixed(3))],
        ...(nb.chapter ? { chapter: nb.chapter } : {}),
        ...(nb.text ? { text: nb.text } : {}),
        ...(nb.speaker ? { speaker: nb.speaker } : {}),
      }
    })
  } else {
    shotRows = [
      {
        index: 1,
        id: "main",
        start: 0,
        end: Number(duration.toFixed(3)),
        dur: Number(duration.toFixed(3)),
        at: [0],
      },
    ]
  }

  // Locate rendered MP4 for SHA-256 if available
  const mp4Candidates = [
    join(sourceDir, "out", `${id}.mp4`),
    join(sourceDir, "out", `${baseId}.mp4`),
    join(tutorialRoot, "out", `${id}.mp4`),
    join(tutorialRoot, "out", `${baseId}.mp4`),
  ]
  const mp4Path = mp4Candidates.find((p) => existsSync(p))
  const sha256 = mp4Path ? sha256File(mp4Path) : undefined

  const filesWritten: string[] = []
  const mapEntries: { path: string; tokens: number | null; about: string }[] = []

  // 1. video/timeline.md
  const padW = Math.max(2, String(shotRows.length).length)
  const timelineLines = shotRows.map((s) => {
    const label = sanitizeTimelineValue(s.chapter || s.id.replace(/_/g, " "))
    const seen = sanitizeTimelineValue(
      s.text
        ? `${visuals.style} motion scene "${label}" illustrating: ${s.text.slice(0, 110)}`
        : `${visuals.style} motion graphics scene "${label}" (${s.dur}s)`
    )
    const parts = [
      `#${formatShotNumber(s.index, padW)} ${s.start}-${s.end}`,
      `story ${label}`,
      `seen ${seen}`,
      ...(rawNarrationBeats.length > 0 ? [`overlay subtitle, caption_theme:${visuals.captionTheme || "default"}`] : []),
      `made~ code render 100%`,
      `remake code-motion ${visuals.style}`,
    ]
    return parts.join(" | ")
  })
  const timelineBody = [
    "# Timeline",
    "",
    "Keys ending in `~` are inferred; other keys are read directly from `timing.js`, `narration.json`, and `visuals.js`.",
    "",
    "```videomd-timeline",
    ...timelineLines,
    "```",
  ].join("\n")
  const timelinePath = join(videoDir, "timeline.md")
  const timelineDoc = buildSizedPartFile({ videomd: 1, part: "timeline", shots: shotRows.length }, timelineBody)
  writeFileSync(timelinePath, timelineDoc)
  filesWritten.push(timelinePath)
  mapEntries.push({
    path: "video/timeline.md",
    tokens: estimateTokens(timelineBody),
    about: "Timeline: one line per shot · beat timings, captions, style, and remake route",
  })

  // 2. video/rhythm.md
  const cpm = duration > 0 ? ((shotRows.length / duration) * 60).toFixed(1) : "0.0"
  const rhythmBody = [
    "# Rhythm & Frame Cues",
    "",
    `- **Frame rate**: ${fps} fps`,
    `- **Duration**: ${duration}s (${Math.round(duration * fps)} frames)`,
    `- **Shots / beats**: ${shotRows.length} (${cpm} cuts/min)`,
    "",
    "## Shot Boundaries & Beat Sub-Cues",
    "",
    ...shotRows.map((s) => {
      const f0 = Math.round(s.start * fps)
      const f1 = Math.round(s.end * fps)
      const sub = s.at.map((t) => `${t}s @${Math.round(t * fps)}`).join(", ")
      return `- **#${formatShotNumber(s.index, padW)} (${s.id})**: ${s.start}s @${f0} -> ${s.end}s @${f1} (${s.dur}s) · cues: ${sub || `${s.start}s @${f0}`}`
    }),
  ].join("\n")
  const rhythmPath = join(videoDir, "rhythm.md")
  writeFileSync(rhythmPath, buildSizedPartFile({ videomd: 1, part: "x-rhythm" }, rhythmBody))
  filesWritten.push(rhythmPath)
  mapEntries.push({
    path: "video/rhythm.md",
    tokens: estimateTokens(rhythmBody),
    about: "Rhythm and exact @frame timestamps from timing.js",
  })

  // 3. video/sound.md
  const soundSections = ["# Sound & Audio", ""]
  if (narration) {
    soundSections.push(
      "## Voiceover",
      `- Engine: \`${String(narration.engine ?? "edge")}\``,
      `- Voice: \`${String(narration.voice ?? "default")}\``,
      ...(narration.rate ? [`- Rate: \`${String(narration.rate)}\``] : []),
      ""
    )
  }
  if (music || scoreCues.beds.length > 0 || scoreCues.musicPresets.length > 0) {
    soundSections.push("## Music & Ambient Beds")
    if (music?.provider) soundSections.push(`- Provider: \`${String(music.provider)}\``)
    if (music?.preset) soundSections.push(`- Preset: \`${String(music.preset)}\``)
    if (music?.bpm) soundSections.push(`- BPM: ${String(music.bpm)}`)
    if (music?.mood) soundSections.push(`- Mood: ${String(music.mood)}`)
    if (scoreCues.beds.length > 0) soundSections.push(`- Procedural beds: ${scoreCues.beds.join(", ")}`)
    if (scoreCues.musicPresets.length > 0) soundSections.push(`- Procedural music: ${scoreCues.musicPresets.join(", ")}`)
    soundSections.push("")
  }
  if (scoreCues.sfx.length > 0) {
    soundSections.push(
      "## Synthesized Sound Effects (`score.js`)",
      ...scoreCues.sfx.slice(0, 60).map((c) => `- ${c.time.toFixed(2)}s (@${Math.round(c.time * fps)}): \`${c.kind}\``),
      ""
    )
  }
  if (soundSections.length > 2) {
    const soundBody = soundSections.join("\n").trim()
    const soundPath = join(videoDir, "sound.md")
    writeFileSync(soundPath, buildSizedPartFile({ videomd: 1, part: "sound" }, soundBody))
    filesWritten.push(soundPath)
    mapEntries.push({
      path: "video/sound.md",
      tokens: estimateTokens(soundBody),
      about: "Voiceover engine/voice, music bed/BPM, and synthesized SFX timestamps",
    })
  }

  // 4. video/content.md
  const contentLines = [`# ${title}`, ""]
  if (rawDescription.trim()) {
    contentLines.push(rawDescription.trim(), "")
  }
  if (tags.length > 0) {
    contentLines.push(`**Tags:** ${tags.join(", ")}`, "")
  }
  if (shotRows.some((s) => s.text || s.chapter)) {
    contentLines.push("## Beat Script", "")
    for (const s of shotRows) {
      const heading = s.chapter || s.id
      contentLines.push(`### #${formatShotNumber(s.index, padW)} ${heading} (${s.start}s–${s.end}s)`)
      contentLines.push(s.text ? (s.speaker ? `**${s.speaker}:** ${s.text}` : s.text) : "_Visual beat (no spoken line)._")
      contentLines.push("")
    }
  }
  const contentBody = contentLines.join("\n").trim()
  const contentPath = join(videoDir, "content.md")
  writeFileSync(contentPath, buildSizedPartFile({ videomd: 1, part: "content" }, contentBody))
  filesWritten.push(contentPath)
  mapEntries.push({
    path: "video/content.md",
    tokens: estimateTokens(contentBody),
    about: "Title, social description, tags, and beat-by-beat spoken script",
  })

  // 5. video/remake.md
  const remakeBody = [
    "# Remake Plan (`code-motion`)",
    "",
    `- **Engine**: \`code-motion\` deterministic Canvas 2D + Web Audio`,
    `- **Style**: \`${visuals.style}\``,
    `- **Resolution**: ${visuals.width}x${visuals.height} @ ${fps} fps (${detectAspectRatio(visuals.width, visuals.height)})`,
    `- **Source dir**: \`${isBuiltin ? `examples/tutorial/src/videos/${baseId}` : `projects/${baseId}`}\``,
    "",
    "## Commands",
    "",
    "```bash",
    ...(narration ? [`bun run voiceover-beats ${id}`] : []),
    ...(music ? [`bun run music ${id}`] : []),
    `bun run lint-stills ${id}`,
    `bun run render ${id}`,
    `bun run verify ${id}`,
    "```",
  ].join("\n")
  const remakePath = join(videoDir, "remake.md")
  writeFileSync(remakePath, buildSizedPartFile({ videomd: 1, part: "remake" }, remakeBody))
  filesWritten.push(remakePath)
  mapEntries.push({
    path: "video/remake.md",
    tokens: estimateTokens(remakeBody),
    about: "Executable code-motion CLI commands, style engine, and render parameters",
  })

  // 6. video/transcript.vtt
  let transcriptRel: string | undefined
  const vttCues: VttCue[] = rawNarrationBeats
    .map((nb, idx) => {
      const start = Number(nb.start ?? 0)
      const next = rawNarrationBeats[idx + 1]
      const end = next ? Math.max(start + 0.4, Number(next.start ?? start + 3) - 0.1) : Math.max(start + 0.8, duration)
      const text = String(nb.text ?? "").trim()
      return {
        start: Number(start.toFixed(3)),
        end: Number(end.toFixed(3)),
        text,
        ...(nb.speaker ? { speaker: String(nb.speaker) } : {}),
      }
    })
    .filter((c) => c.text.length > 0)
  if (vttCues.length > 0) {
    transcriptRel = "video/transcript.vtt"
    const vttContent = formatWebVtt(vttCues)
    const vttPath = join(outDir, transcriptRel)
    writeFileSync(vttPath, vttContent)
    filesWritten.push(vttPath)
    mapEntries.push({
      path: transcriptRel,
      tokens: estimateTokens(vttContent),
      about: "WebVTT transcript with timed voiceover cues",
    })
  }

  // 7. video/shots/<NN>.md
  let shotTokenTotal = 0
  for (const s of shotRows) {
    const numStr = formatShotNumber(s.index, padW)
    const shotBody = [
      "## Seen",
      s.text
        ? `Code-rendered \`${visuals.style}\` scene **${s.chapter || s.id}** (${s.start}s–${s.end}s). Spoken/captioned line: "${s.text}".`
        : `Code-rendered \`${visuals.style}\` scene **${s.chapter || s.id}** spanning ${s.dur}s.`,
      "",
      "## Inferred",
      `100% deterministic Canvas 2D \`draw(ctx, W, H, t)\` and Web Audio \`score(k)\` authored for \`code-motion\`.`,
      "",
      "## Remake",
      `- Timing beat id: \`${s.id}\` (${s.start}s -> ${s.end}s; cues @ frames: ${s.at.map((t) => Math.round(t * fps)).join(", ")})`,
      `- Target style: \`${visuals.style}\``,
    ].join("\n")
    const shotDoc = buildSizedPartFile(
      {
        videomd: 1,
        part: "shot",
        shot: s.index,
        time: [s.start, s.end],
        camera: "unknown",
        ...(vttCues.length > 0 ? { overlays: ["subtitle"] } : {}),
        inferred: {
          made: "code_render",
          p: 1.0,
          decided_by: "tools",
          real_material: false,
        },
      },
      shotBody
    )
    shotTokenTotal += estimateTokens(shotBody)
    const shotPath = join(shotsDir, `${numStr}.md`)
    writeFileSync(shotPath, shotDoc)
    filesWritten.push(shotPath)
  }
  mapEntries.push({
    path: "video/shots/*.md",
    tokens: Math.max(1, Math.round(shotTokenTotal / shotRows.length)),
    about: "Per-shot details (average tokens per file) · inspect one beat in full",
  })

  // 8. VIDEO.md (L0 Card + L1 Overview & Map)
  const cleanTitle = title.replace(/\s+/g, " ").trim()
  const summaryText = `A ${duration.toFixed(1)}-second ${visuals.style} code-rendered motion video (${shotRows.length} beats): ${cleanTitle}.`
  const description = summaryText.length <= 1024 ? summaryText : `${summaryText.slice(0, 1021)}...`

  const card: VideoMdCard = {
    videomd: 1,
    name: sanitizePackageName(id),
    description,
    source: {
      file: `${id}.mp4`,
      ...(sha256 ? { sha256 } : {}),
      duration: Number(duration.toFixed(3)),
      size: `${visuals.width}x${visuals.height}`,
      fps,
      aspect: detectAspectRatio(visuals.width, visuals.height),
    },
    shots: shotRows.length,
    lang,
    made_mix: { code_render: 1 },
    confidence: 1,
    readers: ["tools"],
    ...(transcriptRel ? { tracks: { transcript: transcriptRel } } : {}),
    generator: {
      name: "code-motion",
      version: "0.7.10",
    },
  }

  const overviewBody = [
    `# ${cleanTitle}`,
    "",
    `- **Verdict**: 100% deterministic code-rendered motion graphics (\`${visuals.style}\`, ${visuals.width}x${visuals.height} @ ${fps} fps).`,
    `- **Structure**: ${shotRows.length} beats across ${duration.toFixed(1)}s${vttCues.length > 0 ? ` with ${vttCues.length} timed voiceover cues` : ""}.`,
    `- **Remake**: Re-render natively via \`code-motion\` (\`bun run render ${id}\`) or import into a fresh project via \`bun run videomd import\`.`,
    "",
    "## Map",
    "",
    "```videomd-map",
    ...mapEntries.map((e) => `${e.path} | ${e.tokens ?? "-"} | ${sanitizeTimelineValue(e.about)}`),
    "```",
  ].join("\n")

  const entryPath = join(outDir, "VIDEO.md")
  writeFileSync(entryPath, formatFrontMatter(card, overviewBody))
  filesWritten.push(entryPath)

  return {
    outDir,
    entryPath,
    shots: shotRows.length,
    filesWritten,
    card,
  }
}

function listFilesRecursive(dir: string, baseDir = dir): string[] {
  if (!existsSync(dir)) return []
  const results: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      results.push(...listFilesRecursive(full, baseDir))
    } else {
      results.push(relative(baseDir, full).split(sep).join("/"))
    }
  }
  return results
}

function globToRegex(pattern: string): RegExp {
  const escaped = pattern
    .replace(/[.+^${}()|]/g, "\\$&")
    .replace(/\*\*/g, "__DOUBLE_STAR__")
    .replace(/\*/g, "[^/]*")
    .replace(/__DOUBLE_STAR__/g, ".*")
    .replace(/\?/g, "[^/]")
  return new RegExp(`^${escaped}$`)
}

function isGlobPattern(pathStr: string): boolean {
  return /[*?[\]]/.test(pathStr)
}

/** Validate a directory against the VIDEO.md v1 specification. Empty list means compliant. */
export function validateVideoMdPackage(pkgDir: string): string[] {
  const errors: string[] = []
  const root = resolve(pkgDir)
  const entryPath = join(root, "VIDEO.md")
  if (!existsSync(entryPath)) {
    return ["Missing required VIDEO.md at package root"]
  }

  let cardMeta: Record<string, unknown> = {}
  let entryBody = ""
  try {
    const parsed = parseFrontMatter(readFileSync(entryPath, "utf8"))
    cardMeta = parsed.meta
    entryBody = parsed.body
  } catch (err) {
    return [`VIDEO.md front matter error: ${(err as Error).message}`]
  }

  if (cardMeta.videomd !== 1) errors.push("VIDEO.md front matter must have `videomd: 1`")
  if (typeof cardMeta.name !== "string" || !PACKAGE_NAME_RE.test(cardMeta.name)) {
    errors.push(`VIDEO.md \`name\` must match ${PACKAGE_NAME_RE.source}`)
  }
  if (typeof cardMeta.description !== "string" || cardMeta.description.trim().length === 0 || cardMeta.description.length > 1024) {
    errors.push("VIDEO.md `description` must be a non-empty string <= 1024 characters")
  }
  if (!isPlainObject(cardMeta.source)) {
    errors.push("VIDEO.md `source` must be an object with `file` and `duration`")
  } else {
    if (typeof cardMeta.source.file !== "string" || !isSafePackagePath(cardMeta.source.file)) {
      errors.push("VIDEO.md `source.file` must be a non-empty safe relative path")
    }
    if (typeof cardMeta.source.duration !== "number" || !Number.isFinite(cardMeta.source.duration) || cardMeta.source.duration < 0) {
      errors.push("VIDEO.md `source.duration` must be a non-negative number")
    }
    if (cardMeta.source.sha256 !== undefined && (typeof cardMeta.source.sha256 !== "string" || !/^[a-f0-9]{64}$/i.test(cardMeta.source.sha256))) {
      errors.push("VIDEO.md `source.sha256` must be a 64-character hex SHA-256 digest")
    }
  }
  const declaredShots = Number(cardMeta.shots)
  if (!Number.isInteger(declaredShots) || declaredShots < 1) {
    errors.push("VIDEO.md `shots` must be an integer >= 1")
  }
  if (typeof cardMeta.lang !== "string" || cardMeta.lang.trim().length === 0) {
    errors.push("VIDEO.md `lang` must be a non-empty language code")
  }

  // Validate tracks.transcript if present
  if (isPlainObject(cardMeta.tracks) && cardMeta.tracks.transcript !== undefined) {
    const tr = cardMeta.tracks.transcript
    if (typeof tr !== "string" || !isSafePackagePath(tr)) {
      errors.push("VIDEO.md `tracks.transcript` must be a safe relative path")
    } else {
      const trFull = join(root, tr)
      if (!existsSync(trFull)) {
        errors.push(`VIDEO.md \`tracks.transcript\` file not found: ${tr}`)
      } else if (!readFileSync(trFull, "utf8").trimStart().startsWith("WEBVTT")) {
        errors.push(`VIDEO.md \`tracks.transcript\` must be valid WebVTT starting with WEBVTT: ${tr}`)
      }
    }
  }

  // Validate videomd-map block
  const allFiles = listFilesRecursive(root)
  let mapEntries: VideoMdMapEntry[] = []
  try {
    mapEntries = parseMapBlock(entryBody)
    if (mapEntries.length === 0) {
      errors.push("VIDEO.md body must contain a non-empty ```videomd-map block")
    }
  } catch (err) {
    errors.push((err as Error).message)
  }

  for (const entry of mapEntries) {
    if (!isSafePackagePath(entry.path)) {
      errors.push(`Map entry uses unsafe path: ${entry.path}`)
      continue
    }
    if (isGlobPattern(entry.path)) {
      const re = globToRegex(entry.path)
      if (!allFiles.some((f) => re.test(f))) {
        errors.push(`Map glob pattern matched no files: ${entry.path}`)
      }
    } else if (entry.path.endsWith("/")) {
      const dirFull = join(root, entry.path.slice(0, -1))
      if (!existsSync(dirFull) || !statSync(dirFull).isDirectory()) {
        errors.push(`Map directory path does not exist: ${entry.path}`)
      }
    } else {
      const fileFull = join(root, entry.path)
      if (!existsSync(fileFull) || !statSync(fileFull).isFile()) {
        errors.push(`Map file path does not exist: ${entry.path}`)
      }
    }
  }

  // Every .md directly under video/ must be covered by the map & have valid front matter
  const videoDir = join(root, "video")
  if (existsSync(videoDir)) {
    for (const dirent of readdirSync(videoDir, { withFileTypes: true })) {
      if (!dirent.isFile() || !dirent.name.endsWith(".md")) continue
      const rel = `video/${dirent.name}`
      const covered = mapEntries.some((m) => (isGlobPattern(m.path) ? globToRegex(m.path).test(rel) : m.path === rel))
      if (!covered) {
        errors.push(`File ${rel} is not covered by videomd-map in VIDEO.md`)
      }
      try {
        const { meta } = parseFrontMatter(readFileSync(join(videoDir, dirent.name), "utf8"))
        if (meta.videomd !== 1) errors.push(`${rel} must declare videomd: 1`)
        const part = String(meta.part ?? "")
        if (!SAFE_PART_IDS.has(part) && !/^x-[a-z0-9_-]+$/.test(part)) {
          errors.push(`${rel} has invalid part "${part}"`)
        }
        if (typeof meta.tokens !== "number" || !Number.isInteger(meta.tokens) || meta.tokens < 0) {
          errors.push(`${rel} must declare non-negative integer \`tokens\``)
        }
      } catch (err) {
        errors.push(`${rel} front matter error: ${(err as Error).message}`)
      }
    }
  }

  // Validate video/timeline.md (inline or split video/timeline/*.md)
  const timelinePath = join(videoDir, "timeline.md")
  let timelineShots: VideoMdTimelineShot[] = []
  if (!existsSync(timelinePath)) {
    errors.push("Missing required video/timeline.md")
  } else {
    try {
      const { meta, body } = parseFrontMatter(readFileSync(timelinePath, "utf8"))
      if (meta.part !== "timeline") errors.push("video/timeline.md must have `part: timeline`")
      const inlineBlock = extractFencedBlock(body, "videomd-timeline")
      const splitDir = join(videoDir, "timeline")
      const splitFiles = existsSync(splitDir)
        ? readdirSync(splitDir)
            .filter((f) => f.endsWith(".md"))
            .sort()
        : []

      if (inlineBlock !== null && splitFiles.length > 0) {
        errors.push("Package MUST NOT have both an inline videomd-timeline block and split video/timeline/*.md files")
      } else if (inlineBlock !== null) {
        timelineShots = parseTimelineBlock(body)
      } else if (splitFiles.length > 0) {
        for (const sf of splitFiles) {
          const splitRaw = readFileSync(join(splitDir, sf), "utf8")
          const splitParsed = parseFrontMatter(splitRaw)
          if (splitParsed.meta.videomd !== 1 || splitParsed.meta.part !== "timeline") {
            errors.push(`video/timeline/${sf} must declare videomd: 1 and part: timeline`)
          }
          timelineShots.push(...parseTimelineBlock(splitParsed.body))
        }
      } else {
        errors.push("video/timeline.md has no videomd-timeline block and no split video/timeline/*.md files")
      }
    } catch (err) {
      errors.push(`video/timeline.md error: ${(err as Error).message}`)
    }
  }

  // Verify strictly increasing shot numbers, valid time ranges, and matching shot files
  let prevShot = 0
  for (const ts of timelineShots) {
    if (!Number.isInteger(ts.shot) || ts.shot <= prevShot) {
      errors.push(`Timeline shot #${ts.shot} is not strictly increasing (previous #${prevShot})`)
    }
    prevShot = ts.shot
    if (ts.end < ts.start) {
      errors.push(`Timeline shot #${ts.shot} has end (${ts.end}) < start (${ts.start})`)
    }
  }
  if (Number.isInteger(declaredShots) && timelineShots.length > 0 && timelineShots.length !== declaredShots) {
    errors.push(`Timeline shot count (${timelineShots.length}) does not match VIDEO.md shots (${declaredShots})`)
  }

  // Validate shot files under video/shots/
  const shotsDir = join(videoDir, "shots")
  if (!existsSync(shotsDir)) {
    errors.push("Missing required video/shots/ directory")
  } else {
    const padWidth = Math.max(2, String(Math.max(declaredShots || 1, timelineShots.length || 1)).length)
    for (const ts of timelineShots) {
      const candidates = [
        join(shotsDir, `${formatShotNumber(ts.shot, padWidth)}.md`),
        join(shotsDir, `${formatShotNumber(ts.shot, 2)}.md`),
      ]
      const shotFile = candidates.find((p) => existsSync(p))
      if (!shotFile) {
        errors.push(`Missing shot file for #${ts.shot} (expected video/shots/${formatShotNumber(ts.shot, padWidth)}.md)`)
        continue
      }
      try {
        const { meta } = parseFrontMatter(readFileSync(shotFile, "utf8"))
        if (meta.videomd !== 1) errors.push(`${relative(root, shotFile)} must declare videomd: 1`)
        if (meta.part !== "shot") errors.push(`${relative(root, shotFile)} must declare part: shot`)
        if (meta.shot !== ts.shot) {
          errors.push(`${relative(root, shotFile)} shot (${String(meta.shot)}) does not match #${ts.shot}`)
        }
        if (
          !Array.isArray(meta.time) ||
          meta.time.length !== 2 ||
          typeof meta.time[0] !== "number" ||
          typeof meta.time[1] !== "number" ||
          meta.time[1] < meta.time[0]
        ) {
          errors.push(`${relative(root, shotFile)} must have valid \`time: [start, end]\``)
        }
        if (typeof meta.tokens !== "number" || !Number.isInteger(meta.tokens) || meta.tokens < 0) {
          errors.push(`${relative(root, shotFile)} must declare non-negative integer \`tokens\``)
        }
      } catch (err) {
        errors.push(`${relative(root, shotFile)} parse error: ${(err as Error).message}`)
      }
    }
  }

  return errors
}

/** Read a VIDEO.md v1 package into memory (L0 card, L1 map, L2 timeline/topics, L3 shots, L4 VTT). */
export function readVideoMdPackage(pkgDir: string): VideoMdPackage {
  const root = resolve(pkgDir)
  const entryPath = join(root, "VIDEO.md")
  if (!existsSync(entryPath)) {
    throw new Error(`VIDEO.md not found in ${root}`)
  }
  const { meta: cardRaw, body: overviewBody } = parseFrontMatter(readFileSync(entryPath, "utf8"))
  const card = cardRaw as unknown as VideoMdCard
  const map = parseMapBlock(overviewBody)

  const videoDir = join(root, "video")
  const timelinePath = join(videoDir, "timeline.md")
  let timeline: VideoMdTimelineShot[] = []
  if (existsSync(timelinePath)) {
    const { body } = parseFrontMatter(readFileSync(timelinePath, "utf8"))
    const inline = extractFencedBlock(body, "videomd-timeline")
    if (inline !== null) {
      timeline = parseTimelineBlock(body)
    } else {
      const splitDir = join(videoDir, "timeline")
      if (existsSync(splitDir)) {
        for (const f of readdirSync(splitDir).filter((x) => x.endsWith(".md")).sort()) {
          const part = parseFrontMatter(readFileSync(join(splitDir, f), "utf8"))
          timeline.push(...parseTimelineBlock(part.body))
        }
      }
    }
  }

  const shots: Record<number, VideoMdShotFile> = {}
  const shotsDir = join(videoDir, "shots")
  if (existsSync(shotsDir)) {
    for (const f of readdirSync(shotsDir).filter((x) => x.endsWith(".md")).sort()) {
      const { meta, body } = parseFrontMatter(readFileSync(join(shotsDir, f), "utf8"))
      const shotNum = Number(meta.shot)
      if (Number.isInteger(shotNum)) {
        shots[shotNum] = { meta: meta as VideoMdShotFile["meta"], body }
      }
    }
  }

  const topics: Record<string, { meta: Record<string, unknown>; body: string }> = {}
  if (existsSync(videoDir)) {
    for (const dirent of readdirSync(videoDir, { withFileTypes: true })) {
      if (!dirent.isFile() || !dirent.name.endsWith(".md") || dirent.name === "timeline.md") continue
      const stem = dirent.name.replace(/\.md$/, "")
      topics[stem] = parseFrontMatter(readFileSync(join(videoDir, dirent.name), "utf8"))
    }
  }

  let transcript: VttCue[] = []
  const relTranscript = typeof card.tracks?.transcript === "string" ? card.tracks.transcript : "video/transcript.vtt"
  if (isSafePackagePath(relTranscript)) {
    const trFull = join(root, relTranscript)
    if (existsSync(trFull)) {
      transcript = parseWebVtt(readFileSync(trFull, "utf8"))
    }
  }

  return {
    root,
    card,
    overviewBody,
    map,
    timeline,
    shots,
    topics,
    transcript,
  }
}

function inferStyleFromPackage(pkg: VideoMdPackage, format: VideoFormat): string {
  const haystack = `${pkg.card.description ?? ""} ${pkg.topics.remake?.body ?? ""}`.toLowerCase()
  for (const style of KNOWN_STYLES) {
    if (haystack.includes(style)) return style
  }
  return format === "ad" ? "product-launch" : "flat-science"
}

function inferDiagramForShot(
  idx: number,
  total: number,
  format: VideoFormat,
  text: string
): DiagramKind {
  if (idx === 0) return "hero"
  if (idx === total - 1 && total >= 2) return format === "ad" ? "offer" : "outro"
  if (format === "ad") {
    if (/before|after|vs|problem|pain|ก่อน|หลัง/i.test(text)) return "beforeAfter"
    if (/price|cost|\$|฿|บาท|off|discount|ลด/i.test(text)) return "price"
    if (/review|star|rating|customer|รีวิว|ดาว/i.test(text)) return "review"
    const cycle: DiagramKind[] = ["packshot", "beforeAfter", "price", "review"]
    return cycle[idx % cycle.length]!
  }
  if (/vs|compare|difference|than|เทียบ/i.test(text)) return "compare"
  if (/step|first|then|next|phase|timeline|ขั้นตอน/i.test(text)) return "timeline"
  if (/\d+%|\d+x|\d+\s*(?:ms|s|fps|k|m|b)\b/i.test(text)) return "metric"
  return idx % 2 === 1 ? "bars" : "metric"
}

function trimToMax(s: string, maxLen: number): string {
  const clean = s.replace(/\s+/g, " ").trim()
  if (clean.length <= maxLen) return clean
  return `${clean.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`
}

function extractShotVisualBullets(shot: VideoMdTimelineShot, shotFile?: VideoMdShotFile): string[] {
  const bullets: string[] = []
  if (shot.fields.seen) bullets.push(trimToMax(shot.fields.seen, 58))
  if (shot.fields.camera && shot.fields.camera !== "unknown") {
    bullets.push(`Camera: ${trimToMax(shot.fields.camera, 44)}`)
  }
  if (shot.fields.remake) bullets.push(`Route: ${trimToMax(shot.fields.remake, 48)}`)
  if (bullets.length === 0 && shotFile?.body) {
    const firstLine = shotFile.body
      .split("\n")
      .map((l) => l.replace(/^#+\s*/, "").trim())
      .find((l) => l.length > 0)
    if (firstLine) bullets.push(trimToMax(firstLine, 58))
  }
  return bullets.slice(0, 3)
}

/** Convert a read VIDEO.md package into an executable code-motion `VideoBlueprint`. */
export function videoMdToBlueprint(
  pkg: VideoMdPackage,
  opts: {
    id?: string
    style?: string
    lang?: "en" | "th"
    format?: VideoFormat
    voiceEngine?: string
    topic?: string
  } = {}
): VideoBlueprint {
  const format: VideoFormat = opts.format === "ad" ? "ad" : "explainer"
  const cardLang = String(pkg.card.lang ?? "").toLowerCase()
  const lang: "en" | "th" =
    opts.lang ??
    (cardLang.startsWith("th") || /[\u0E00-\u0E7F]/.test(pkg.card.description ?? "") ? "th" : "en")
  const targetId = sanitizePackageName(opts.id?.trim() || pkg.card.name || "videomd-remake")
  const style = opts.style?.trim().toLowerCase() || inferStyleFromPackage(pkg, format)
  const topic = opts.topic?.trim() || pkg.card.description || pkg.card.name

  const base = buildTemplateBlueprint({
    topic,
    id: targetId,
    format,
    style,
    lang,
    voiceEngine: opts.voiceEngine,
  })

  const timeline = pkg.timeline.length > 0
    ? pkg.timeline
    : [
        {
          shot: 1,
          start: 0,
          end: Math.max(1, Number(pkg.card.source?.duration ?? 10)),
          fields: { story: topic, seen: pkg.card.description },
          inferredKeys: [],
        },
      ]

  const beats: BlueprintBeat[] = timeline.map((shot, idx) => {
    const shotFile = pkg.shots[shot.shot]
    const timePair = shotFile?.meta.time
    const start = Array.isArray(timePair) && typeof timePair[0] === "number" ? timePair[0] : shot.start
    const end = Array.isArray(timePair) && typeof timePair[1] === "number" ? timePair[1] : shot.end
    const dur = Math.max(0.5, Number((end - start).toFixed(2)))

    // Match WebVTT transcript cues whose midpoint falls within [start, end]
    const spoken = pkg.transcript
      .filter((cue) => {
        const mid = (cue.start + cue.end) / 2
        return mid >= start - 0.05 && mid <= end + 0.05
      })
      .map((c) => c.text)
      .join(" ")
      .trim()

    const story = shot.fields.story?.trim()
    const seen = shot.fields.seen?.trim()
    const chapter = trimToMax(story || `Shot ${formatShotNumber(shot.shot)}`, 36)
    const headlineSource = story || seen || spoken || `Shot ${shot.shot}`
    const headline = trimToMax(headlineSource, 52)
    const narration = spoken || seen || story || headline
    const statMatch = `${story ?? ""} ${seen ?? ""} ${narration}`.match(/(\d+(?:\.\d+)?%|\$\d[\d,.]*|฿\d[\d,.]*|\d+x)/)

    return {
      id: `shot_${formatShotNumber(shot.shot)}`,
      chapter,
      kicker: `SHOT ${formatShotNumber(shot.shot)}`,
      headline,
      ...(statMatch ? { stat: statMatch[1], statLabel: shot.fields["made"] || "EXTRACTED" } : {}),
      bullets: extractShotVisualBullets(shot, shotFile),
      diagram: inferDiagramForShot(idx, timeline.length, format, `${story ?? ""} ${seen ?? ""} ${narration}`),
      narration,
      dur,
    }
  })

  return {
    ...base,
    id: targetId,
    format,
    style,
    lang,
    title: trimToMax(pkg.card.name.replace(/-/g, " ").toUpperCase(), 48),
    subtitle: trimToMax(pkg.card.description, 88),
    beats,
  }
}

/** Scaffold a runnable code-motion project (`timing.js`, `narration.json`, `visuals.js`, `score.js`, `social.json`) from a VIDEO.md package. */
export function importVideoMdToProject(opts: {
  repoRoot: string
  pkgDir: string
  id?: string
  style?: string
  lang?: "en" | "th"
  format?: VideoFormat
  voiceEngine?: string
  outDir?: string
  force?: boolean
  register?: boolean
}): {
  id: string
  projectDir: string
  blueprint: VideoBlueprint
  createdFiles: string[]
  registered: boolean
} {
  const pkg = readVideoMdPackage(opts.pkgDir)
  const blueprint = videoMdToBlueprint(pkg, {
    id: opts.id,
    style: opts.style,
    lang: opts.lang,
    format: opts.format,
    voiceEngine: opts.voiceEngine,
  })
  const projectDir = resolve(opts.outDir ?? join(opts.repoRoot, "projects", blueprint.id))
  if (existsSync(join(projectDir, "visuals.js")) && !opts.force) {
    throw new Error(`Project already exists at ${projectDir}. Pass --force to overwrite.`)
  }
  mkdirSync(projectDir, { recursive: true })

  const provenance = {
    importedFrom: resolve(opts.pkgDir),
    name: pkg.card.name,
    sha256: pkg.card.source?.sha256 ?? null,
    shots: pkg.card.shots,
    duration: pkg.card.source?.duration ?? null,
    made_mix: pkg.card.made_mix ?? null,
    importedAt: new Date().toISOString(),
  }

  const files: [string, string][] = [
    ["timing.js", compileTimingJs(blueprint)],
    ["narration.json", compileNarrationJson(blueprint)],
    ["visuals.js", compileVisualsJs(blueprint)],
    ["score.js", compileScoreJs(blueprint)],
    ["social.json", compileSocialJson(blueprint)],
    ["videomd-source.json", JSON.stringify(provenance, null, 2) + "\n"],
  ]

  const createdFiles: string[] = []
  for (const [name, content] of files) {
    const filePath = join(projectDir, name)
    writeFileSync(filePath, content)
    createdFiles.push(filePath)
  }

  const shouldRegister = opts.register !== false && !opts.outDir
  const registered = shouldRegister ? registerProjectInIndex(opts.repoRoot, blueprint.id) : false

  return {
    id: blueprint.id,
    projectDir,
    blueprint,
    createdFiles,
    registered,
  }
}
