// Shared CLI flags for render, stills and lint-stills. Accepts `--flag value` and `--flag=value`.
//   --hook <id>          opening hook from narration.json's hooks[]   } both land in the variant as
//   --lang <code>        translation from narration-<code>.json       } { hook, lang } and name its files
//   --aspect <ratio>     canvas aspect override: 16:9, 9:16, or 1:1 (aliases: --landscape, --vertical, --square)
//   --ai-platform <id>   override "Build with AI" logo & hashtag badge (gemini|claude|codex|cursor|...|auto|none)
//   --props <json>       extra variant fields for draw(..., variant) and score(k, variant)
//   --suffix <name>      overrides the file name suffix: public/<id>-<name>.wav, out/<id>-<name>.mp4
// Everything that isn't a flag is returned as a positional argument.
import { ASPECT_PRESETS, type AspectRatio, parseAspectRatio } from "../src/config"
import { detectAiPlatform } from "../src/lib/aiPlatform"
import { validatePathSlug, variantName } from "./narration"

const BOOLEAN = new Set([
  "audio",
  "estimate",
  "skip-voice",
  "square",
  "vertical",
  "landscape",
  "tv",
  "no-captions",
  "captions",
  "no-normalize",
  "loop",
  "srt",
  "4k",
  "1080p",
  "force",
  "no-fallback",
])

export function parseFlags(argv: string[]) {
  const flags: Record<string, string> = {}
  const positional: string[] = []
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!
    if (!arg.startsWith("--")) {
      positional.push(arg)
      continue
    }
    const eq = arg.indexOf("=")
    const key = eq !== -1 ? arg.slice(2, eq) : arg.slice(2)
    if (eq !== -1) flags[key] = arg.slice(eq + 1)
    else if (!BOOLEAN.has(key) && argv[i + 1] !== undefined && !argv[i + 1]!.startsWith("--")) flags[key] = argv[++i]!
    else flags[key] = "true"
  }
  return { flags, positional }
}

export function resolveAspectFlag(flags: Record<string, string>): AspectRatio | undefined {
  if (flags.aspect) {
    const parsed = parseAspectRatio(flags.aspect)
    if (!parsed) {
      throw new Error(`Unsupported --aspect "${flags.aspect}": expected 16:9, 9:16, or 1:1`)
    }
    return parsed
  }
  if (flags.square === "true") return "1:1"
  if (flags.vertical === "true") return "9:16"
  if (flags.landscape === "true") return "16:9"
  return undefined
}

export function parseVariantArgs(argv: string[]) {
  const { flags, positional } = parseFlags(argv)

  let variant: Record<string, unknown> = {}
  if (flags.props) {
    try {
      variant = JSON.parse(flags.props)
    } catch {
      throw new Error(`--props is not valid JSON: ${flags.props}`)
    }
    if (typeof variant !== "object" || variant === null || Array.isArray(variant)) {
      throw new Error(`--props must be a JSON object, got: ${flags.props}`)
    }
  }
  if (flags.hook) {
    validatePathSlug(flags.hook, "--hook")
    variant.hook = flags.hook
  }
  if (flags.lang) {
    validatePathSlug(flags.lang, "--lang")
    variant.lang = flags.lang
  }

  const id = positional[0]
  if (id) {
    validatePathSlug(id, "video id")
  }
  const tvMode = flags.tv === "true"
  const explicitAspect = resolveAspectFlag(flags)
  if (tvMode && (flags.vertical === "true" || flags.square === "true" || (explicitAspect && explicitAspect !== "16:9"))) {
    throw new Error(
      `--tv is a 16:9 Connected TV preset and cannot be combined with vertical/square aspect.`
    )
  }
  const aspect = explicitAspect ?? (tvMode ? "16:9" : undefined)
  const disableCaptions =
    flags["no-captions"] === "true" || (tvMode && flags.captions !== "true")
  if (tvMode) {
    variant.tv = true
  }
  if (disableCaptions) {
    variant.hideCaptions = true
  }

  let dimensions = aspect ? { width: ASPECT_PRESETS[aspect].width, height: ASPECT_PRESETS[aspect].height } : undefined
  if (flags["4k"] === "true") {
    dimensions = { width: 3840, height: 2160 }
  } else if (flags["1080p"] === "true" || tvMode) {
    dimensions = { width: 1920, height: 1080 }
  }
  if (flags.width && flags.height) {
    const w = Number(flags.width)
    const h = Number(flags.height)
    if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
      dimensions = { width: Math.round(w), height: Math.round(h) }
    }
  }
  const mediaSuffix = id && (flags.hook || flags.lang) ? variantName(id, { hook: flags.hook, lang: flags.lang }) : undefined
  const aspectSuffix =
    tvMode && !flags.square && !flags.vertical
      ? "tv"
      : aspect && ASPECT_PRESETS[aspect].suffix && (!id || !id.toLowerCase().endsWith(`-${ASPECT_PRESETS[aspect].suffix}`))
        ? ASPECT_PRESETS[aspect].suffix
        : undefined
  const autoSuffix = [mediaSuffix, aspectSuffix].filter(Boolean).join("-") || undefined
  const suffix = flags.suffix ?? autoSuffix
  if (suffix) validatePathSlug(suffix, "--suffix")

  const rawAiFlag = flags["ai-platform"]
  const detectedAi = detectAiPlatform({ override: rawAiFlag, cwd: process.cwd() })
  const aiPlatformProp =
    rawAiFlag && ["none", "false", "off", "0", "disabled"].includes(rawAiFlag.trim().toLowerCase())
      ? "none"
      : detectedAi?.id

  return {
    flags,
    positional,
    variant,
    suffix,
    mediaSuffix,
    aspect,
    tvMode,
    disableCaptions,
    dimensions,
    aiPlatform: detectedAi,
    aiPlatformProp,
    key: { hook: flags.hook, lang: flags.lang },
  }
}
