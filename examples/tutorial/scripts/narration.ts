// Narration specs and variant naming, shared by voiceover-beats, render, stills, variants, lint-stills and social.
//
// Resolves specs from either `projects/<id>/` (local gitignored projects) or `src/videos/<id>/` (built-in examples):
//   narration.json          the base cut
//   narration-<lang>.json   a translation: same shape, same beat starts, its own voice
//   {
//     voice, locale?, rate?, gap?, duration,
//     beats: [{ start, text, chapter? }],      chapter titles become YouTube chapters (bun run social)
//     hooks?: [{ id, text }],                   alternative texts for the first beat, for A/B openings
//     social?: { title, description, tags }
//   }
//
// A variant is { hook?, lang? }. Its name ("th-shock", "shock", "th") suffixes every file it produces:
//   public/<id>-<name>-voice.mp3, public/<id>-<name>-captions.json, public/<id>-<name>.wav,
//   out/voice-<id>-<name>/, out/<id>-<name>.mp4 (under projects/<id>/out/ for local projects)
// and the visuals and score receive the same { hook, lang } as their `variant` argument.
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import type { GeminiTtsConfig } from "./gemini-tts"
import { resolveProjectDir, stripAspectSuffix, syncProjectAssetsToPublic } from "./project-paths"
import type { GcpTtsConfig, LocalTtsConfig, OpenAiTtsConfig } from "./tts-engines"

export type Beat = { start: number; text: string; chapter?: string }
export type Hook = { id: string; text: string }
export type Social = {
  title?: string
  description?: string
  tags?: string[]
  channel?: string
  containsSyntheticMedia?: boolean
  provenance?: boolean | string
}
export type NarrationSpec = {
  engine?: "edge" | "elevenlabs" | "paxa" | "gemini" | "gcp" | "openai" | "local" | "say" | "creator"
  voice?: string
  locale?: string
  rate?: string
  gap?: number
  duration: number
  beats: Beat[]
  hooks?: Hook[]
  social?: Social
  elevenlabs?: { voice?: string; model?: string }
  paxa?: { voice?: string; model?: string; speed?: number }
  gemini?: GeminiTtsConfig
  gcp?: GcpTtsConfig
  openai?: OpenAiTtsConfig
  local?: LocalTtsConfig
}
export type VariantKey = { hook?: string; lang?: string }

export const root = join(import.meta.dir, "..")

const PATH_SLUG_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/

export function validatePathSlug(value: string, label: string): string {
  const trimmed = value.trim()
  if (!trimmed || !PATH_SLUG_RE.test(trimmed) || trimmed.includes("..")) {
    throw new Error(
      `Invalid ${label} "${value}": must start with a letter or digit and contain only letters, digits, '.', '_' or '-' (no '..' or path separators).`
    )
  }
  return trimmed
}

function resolveSpecPath(id: string, lang?: string): string {
  const safeId = validatePathSlug(id, "video id")
  const safeLang = lang ? validatePathSlug(lang, "lang") : undefined
  const filename = `narration${safeLang ? `-${safeLang}` : ""}.json`
  const builtIn = join(root, "src/videos", safeId, filename)
  if (existsSync(builtIn)) return builtIn
  const baseId = stripAspectSuffix(safeId)
  if (baseId !== safeId) {
    const builtInBase = join(root, "src/videos", baseId, filename)
    if (existsSync(builtInBase)) return builtInBase
  }
  const projectDir = resolveProjectDir(root, safeId)
  if (projectDir) {
    const local = join(projectDir, filename)
    if (existsSync(local)) return local
  }
  return projectDir ? join(projectDir, filename) : builtIn
}

export const hasNarration = (id: string) => existsSync(resolveSpecPath(id))

// The base spec's own language ("en" for en-GB) needs no translation file.
export const baseLang = (spec: NarrationSpec) => (spec.locale ?? spec.voice ?? "").slice(0, 2).toLowerCase() || undefined

export function loadSpec(id: string, key: VariantKey = {}): NarrationSpec {
  const safeId = validatePathSlug(id, "video id")
  const safeLang = key.lang ? validatePathSlug(key.lang, "lang") : undefined
  const safeHook = key.hook ? validatePathSlug(key.hook, "hook") : undefined
  const base = resolveSpecPath(safeId)
  if (!existsSync(base)) throw new Error(`Missing ${base}`)
  const baseSpec = JSON.parse(readFileSync(base, "utf8")) as NarrationSpec
  let spec = baseSpec
  if (safeLang && safeLang !== baseLang(baseSpec)) {
    const translated = resolveSpecPath(safeId, safeLang)
    if (!existsSync(translated)) throw new Error(`Missing ${translated}: translate narration.json into "${safeLang}" first`)
    spec = JSON.parse(readFileSync(translated, "utf8")) as NarrationSpec
  }
  if (!safeHook) return spec
  const hook = spec.hooks?.find((h) => h.id === safeHook)
  if (!hook) {
    throw new Error(
      `No hook "${safeHook}" in ${safeId}${safeLang ? ` (${safeLang})` : ""}; have: ${spec.hooks?.map((h) => h.id).join(", ") || "none"}`
    )
  }
  // The hook replaces the opening beat's words; its timing and everything after it stay the same.
  return { ...spec, beats: [{ ...spec.beats[0]!, text: hook.text }, ...spec.beats.slice(1)] }
}

// Base language counts as no language, so the base cut keeps its unsuffixed file names.
export function variantName(id: string, key: VariantKey): string | undefined {
  const safeId = validatePathSlug(id, "video id")
  const safeLang = key.lang ? validatePathSlug(key.lang, "lang") : undefined
  const safeHook = key.hook ? validatePathSlug(key.hook, "hook") : undefined
  const lang = safeLang && hasNarration(safeId) && safeLang === baseLang(loadSpec(safeId)) ? undefined : safeLang
  return [lang, safeHook].filter(Boolean).join("-") || undefined
}

// inputProps that point VideoCanvas at a hook/lang variant's own voice and captions instead of the base cut's.
// Throws when the video narrates but this variant's voice hasn't been generated, rather than
// silently rendering the base language's voice under it.
export function variantMedia(id: string, key: VariantKey, name: string | undefined, narrated: boolean) {
  if (!name || !(key.hook || key.lang)) return {}
  const projectDir = resolveProjectDir(root, id)
  if (projectDir) syncProjectAssetsToPublic(root, projectDir)
  const files = variantFiles(id, name)
  const flags = [key.hook && `--hook ${key.hook}`, key.lang && `--lang ${key.lang}`].filter(Boolean).join(" ")
  if (narrated && !existsSync(join(root, "public", files.voice))) {
    throw new Error(`Missing public/${files.voice}. Run \`bun run voiceover-beats ${id} ${flags}\` first.`)
  }
  return { ...(narrated ? { voiceAudio: files.voice } : {}), captionsFile: files.captions }
}

export function variantFiles(id: string, name: string | undefined) {
  const safeId = validatePathSlug(id, "video id")
  const safeName = name ? validatePathSlug(name, "variant name") : undefined
  const stem = safeName ? `${safeId}-${safeName}` : safeId
  const projectDir = resolveProjectDir(root, safeId)
  const outDir = projectDir ? join(projectDir, "out") : join(root, "out")
  return {
    stem,
    projectDir,
    outDir,
    voice: `${stem}-voice.mp3`,
    captions: `${stem}-captions.json`,
    score: `${stem}.wav`,
    workDir: join(outDir, `voice-${stem}`),
    mp4: join(outDir, `${stem}.mp4`),
  }
}
