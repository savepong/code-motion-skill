// bun run mapcast <id>: renders declarative mapcast JSON scenes (maps.json) into
// public/maps/<id>/<name>.<ext> (and projects/<id>/maps/<id>/ for local projects)
// with content-hash caching and automatic satellite attribution capture.
//
// Reads src/videos/<id>/maps.json or projects/<id>/maps.json (and maps-vertical.json / maps-square.json for -vertical / -square):
//   {
//     "defaults": { "width": 1280, "height": 720, "fps": 60, "basemap": "satellite" },
//     "clips": [
//       {
//         "name": "globe-india",
//         "format": "mp4",
//         "from": 0,
//         "duration": 6,
//         "scene": { "camera": "globe", "highlights": [{ "country": "India", "style": "flag" }] }
//       }
//     ]
//   }
//
// Flags: --force, --dry-run, --only <name>, --bin <cmd-or-js-path>, --help
import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { FPS, HEIGHT, SQUARE_SIZE, WIDTH } from "../src/config"
import { resolveProjectDir, stripAspectSuffix } from "./project-paths"
import { loadSocialEnv, parseArgs } from "./social-utils"

export type MapcastFormat = "mp4" | "png" | "jpg" | "gif"
export type MapcastScene = Record<string, unknown>

export interface MapcastClipSpec {
  name: string
  format?: MapcastFormat
  at?: number
  from?: number
  duration?: number
  startFrom?: number
  opacity?: number
  fit?: "cover" | "contain" | "fill"
  fadeIn?: number
  fadeOut?: number
  scene: MapcastScene
}

export interface MapcastManifest {
  defaults?: MapcastScene
  clips: MapcastClipSpec[]
}

export interface MapcastCacheEntry {
  hash: string
  format: MapcastFormat
  output: string
  attribution?: string | null
  updatedAt: string
}

export type MapcastCache = Record<string, MapcastCacheEntry>

const VALID_FORMATS = new Set<MapcastFormat>(["mp4", "png", "jpg", "gif"])
const CLIP_NAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/

export function sanitizeClipName(name: string): string {
  const trimmed = name.trim()
  if (!trimmed || !CLIP_NAME_RE.test(trimmed)) {
    throw new Error(
      `Invalid mapcast clip name "${name}": must start with alphanumeric and contain only letters, digits, "-" or "_"`
    )
  }
  return trimmed
}

export function parseMapcastManifest(raw: unknown): { defaults: MapcastScene; clips: MapcastClipSpec[] } {
  let defaults: MapcastScene = {}
  let rawClips: unknown

  if (Array.isArray(raw)) {
    rawClips = raw
  } else if (raw && typeof raw === "object") {
    const obj = raw as Record<string, unknown>
    if (obj.defaults !== undefined) {
      if (!obj.defaults || typeof obj.defaults !== "object" || Array.isArray(obj.defaults)) {
        throw new Error("maps.json: 'defaults' must be an object")
      }
      defaults = obj.defaults as MapcastScene
    }
    rawClips = obj.clips
  }

  if (!Array.isArray(rawClips) || rawClips.length === 0) {
    throw new Error("maps.json must contain a non-empty 'clips' array (or be a non-empty array of clip specs)")
  }

  const seen = new Set<string>()
  const clips: MapcastClipSpec[] = rawClips.map((entry, idx) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      throw new Error(`maps.json clip[${idx}] must be an object`)
    }
    const rec = entry as Record<string, unknown>
    if (typeof rec.name !== "string") {
      throw new Error(`maps.json clip[${idx}] is missing a string 'name'`)
    }
    const name = sanitizeClipName(rec.name)
    if (seen.has(name)) {
      throw new Error(`maps.json contains duplicate clip name "${name}"`)
    }
    seen.add(name)

    const format = (rec.format ?? "mp4") as MapcastFormat
    if (!VALID_FORMATS.has(format)) {
      throw new Error(`maps.json clip "${name}" has unsupported format "${String(rec.format)}" (expected mp4, png, jpg, gif)`)
    }
    if (!rec.scene || typeof rec.scene !== "object" || Array.isArray(rec.scene)) {
      throw new Error(`maps.json clip "${name}" is missing a 'scene' object`)
    }
    if (rec.at !== undefined && (typeof rec.at !== "number" || Number.isNaN(rec.at) || rec.at < 0)) {
      throw new Error(`maps.json clip "${name}" has invalid 'at' timestamp`)
    }

    return {
      ...(rec as unknown as MapcastClipSpec),
      name,
      format,
      scene: rec.scene as MapcastScene,
    }
  })

  return { defaults, clips }
}

export function resolveMapcastScene(
  clip: MapcastClipSpec,
  defaults: MapcastScene,
  id: string
): MapcastScene {
  const isVertical = /-vertical$/i.test(id)
  const isSquare = /-square$/i.test(id)
  const defaultEffects =
    defaults.effects && typeof defaults.effects === "object" && !Array.isArray(defaults.effects)
      ? (defaults.effects as Record<string, unknown>)
      : undefined
  const clipEffects =
    clip.scene.effects && typeof clip.scene.effects === "object" && !Array.isArray(clip.scene.effects)
      ? (clip.scene.effects as Record<string, unknown>)
      : undefined

  const merged: MapcastScene = {
    ...defaults,
    ...clip.scene,
  }

  if (defaultEffects || clipEffects) {
    merged.effects = {
      ...(defaultEffects ?? {}),
      ...(clipEffects ?? {}),
    }
  }

  // Match code-motion's default 60 fps unless explicitly overridden in scene/defaults.
  if (merged.fps === undefined) {
    merged.fps = FPS
  }

  // Forward clip-level timeline duration if scene.duration wasn't explicitly set.
  if (merged.duration === undefined && typeof clip.duration === "number" && clip.duration > 0) {
    merged.duration = clip.duration
  }

  // Default explicit pixel dimensions so landscape (1280x720), vertical (1080x1920), and square (1080x1080)
  // align pixel-for-pixel with code-motion compositions when neither aspect nor size is set.
  const hasExplicitSize = merged.width !== undefined || merged.height !== undefined
  const hasExplicitAspect = merged.aspect !== undefined
  if (!hasExplicitSize && !hasExplicitAspect) {
    merged.width = isVertical ? 1080 : isSquare ? SQUARE_SIZE : WIDTH
    merged.height = isVertical ? 1920 : isSquare ? SQUARE_SIZE : HEIGHT
  } else if ((isVertical || isSquare) && !hasExplicitSize && defaults.width === undefined && clip.scene.aspect === undefined) {
    // When a shared maps.json sets defaults.aspect = "16:9", flip to 9:16 for -vertical or 1:1 for -square
    // unless the individual clip explicitly locked its aspect.
    merged.aspect = isVertical ? "9:16" : "1:1"
  }

  return merged
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map((v) => stableStringify(v)).join(",")}]`
  const keys = Object.keys(value as Record<string, unknown>).sort()
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify((value as Record<string, unknown>)[k])}`).join(",")}}`
}

export function hashMapcastRequest(scene: MapcastScene, format: MapcastFormat, at?: number): string {
  return createHash("sha256")
    .update(stableStringify({ format, at: at ?? null, scene }))
    .digest("hex")
    .slice(0, 16)
}

export function extractAttribution(output: string): string | null {
  for (const line of output.split(/\r?\n/)) {
    const match = line.match(/^\s*credit:\s*(.+?)\s*$/i)
    if (match?.[1]) return match[1]
  }
  return null
}

export function resolveMapsSpecPath(root: string, id: string, projectDir: string | null): string | null {
  const isVertical = /-vertical$/i.test(id)
  const isSquare = /-square$/i.test(id)
  const variantFilename = isVertical ? "maps-vertical.json" : isSquare ? "maps-square.json" : null
  const baseId = stripAspectSuffix(id)
  const candidates: string[] = [join(root, `src/videos/${id}/maps.json`)]
  if (variantFilename) {
    candidates.push(join(root, `src/videos/${baseId}/${variantFilename}`))
  }
  if (projectDir) {
    if (variantFilename) {
      candidates.push(join(projectDir, variantFilename))
    }
    candidates.push(join(projectDir, "maps.json"))
  } else {
    if (variantFilename) {
      candidates.push(join(root, `../../projects/${baseId}/${variantFilename}`))
    }
    candidates.push(join(root, `../../projects/${baseId}/maps.json`))
  }
  if (variantFilename) {
    candidates.push(join(root, `src/videos/${baseId}/maps.json`))
  }

  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate
  }
  return null
}

export function buildMapcastCommand(
  outPath: string,
  opts?: { bin?: string; at?: number }
): { cmd: string; args: string[] } {
  const renderArgs = ["render", "-", "-o", outPath]
  if (opts?.at !== undefined) {
    renderArgs.push("--at", String(opts.at))
  }
  const bin = opts?.bin?.trim()
  if (bin) {
    if (/\.(?:m?js|cjs)$/i.test(bin)) {
      return { cmd: "node", args: [bin, ...renderArgs] }
    }
    return { cmd: bin, args: renderArgs }
  }
  return { cmd: "npx", args: ["-y", "mapcast", ...renderArgs] }
}

function readCache(cachePath: string): MapcastCache {
  if (!existsSync(cachePath)) return {}
  try {
    const parsed = JSON.parse(readFileSync(cachePath, "utf8"))
    return parsed && typeof parsed === "object" ? (parsed as MapcastCache) : {}
  } catch {
    return {}
  }
}

async function main() {
  const { flags, positional } = parseArgs(process.argv.slice(2), new Set(["force", "dry-run", "help", "h"]))
  const id = positional[0]
  if (!id || flags.help || flags.h) {
    console.log(
      "Usage: bun run mapcast <id> [--only <clip-name>] [--force] [--dry-run] [--bin <mapcast-bin-or-js>]"
    )
    process.exit(flags.help || flags.h ? 0 : 1)
  }

  const root = join(import.meta.dir, "..")
  loadSocialEnv(root)

  const projectDir = resolveProjectDir(root, id)
  const specPath = resolveMapsSpecPath(root, id, projectDir)
  if (!specPath) {
    throw new Error(
      `No maps.json found for "${id}". Checked src/videos/${id}/maps.json and projects/${stripAspectSuffix(id)}/maps.json`
    )
  }

  const rawSpec = JSON.parse(readFileSync(specPath, "utf8"))
  const { defaults, clips } = parseMapcastManifest(rawSpec)
  const only = typeof flags.only === "string" ? flags.only.trim() : undefined
  const force = Boolean(flags.force)
  const dryRun = Boolean(flags["dry-run"])
  const bin = typeof flags.bin === "string" ? flags.bin : process.env.MAPCAST_BIN

  const selected = only ? clips.filter((c) => c.name === only) : clips
  if (only && selected.length === 0) {
    throw new Error(`Clip "${only}" not found in ${specPath} (available: ${clips.map((c) => c.name).join(", ")})`)
  }

  const publicOutDir = join(root, "public/maps", id)
  const projectOutDir = projectDir ? join(projectDir, "maps", id) : null
  const cachePath = join(projectOutDir ?? publicOutDir, ".mapcast-cache.json")

  if (!dryRun) {
    mkdirSync(publicOutDir, { recursive: true })
    if (projectOutDir) mkdirSync(projectOutDir, { recursive: true })
  }

  const cache = readCache(cachePath)
  const credits = new Set<string>()
  const renderedPaths: { name: string; relPath: string; format: MapcastFormat; from?: number; duration?: number }[] = []

  console.log(`[mapcast] ${id}: ${selected.length} clip(s) from ${specPath}`)

  for (const clip of selected) {
    const format = clip.format ?? "mp4"
    const scene = resolveMapcastScene(clip, defaults, id)
    const hash = hashMapcastRequest(scene, format, clip.at)
    const filename = `${clip.name}.${format}`
    const relPath = `maps/${id}/${filename}`
    const publicTarget = join(publicOutDir, filename)
    const projectTarget = projectOutDir ? join(projectOutDir, filename) : null
    const renderTarget = projectTarget ?? publicTarget

    const cached = cache[clip.name]
    const isFresh = !force && cached?.hash === hash && existsSync(renderTarget)

    renderedPaths.push({ name: clip.name, relPath, format, from: clip.from, duration: clip.duration })

    if (dryRun) {
      const dims = scene.width && scene.height ? `${scene.width}x${scene.height}` : String(scene.aspect ?? "default")
      console.log(
        `  [dry-run] ${clip.name} -> public/${relPath} (${dims}, fps=${scene.fps}, camera=${String(scene.camera ?? "push-in")}, basemap=${String(scene.basemap ?? "satellite")}) ${isFresh ? "[cached]" : "[render]"}`
      )
      if (cached?.attribution) credits.add(cached.attribution)
      continue
    }

    if (isFresh) {
      if (projectTarget && projectTarget !== publicTarget) {
        copyFileSync(projectTarget, publicTarget)
      }
      if (cached?.attribution) credits.add(cached.attribution)
      console.log(`  [cached] ${clip.name} -> public/${relPath}`)
      continue
    }

    const { cmd, args } = buildMapcastCommand(renderTarget, { bin, at: clip.at })
    console.log(`  [render] ${clip.name} -> ${renderTarget}`)
    const res = spawnSync(cmd, args, {
      input: JSON.stringify(scene),
      encoding: "utf8",
      maxBuffer: 10 * 1024 * 1024,
    })

    if (res.error) {
      throw new Error(`Failed to launch "${cmd}" for clip "${clip.name}": ${res.error.message}`)
    }
    if (res.status !== 0) {
      const errOut = [res.stderr, res.stdout].filter(Boolean).join("\n").trim()
      throw new Error(`mapcast failed for clip "${clip.name}" (exit ${res.status}):\n${errOut}`)
    }

    const combinedOut = `${res.stdout ?? ""}\n${res.stderr ?? ""}`
    const attribution = extractAttribution(combinedOut)
    if (attribution) credits.add(attribution)

    if (projectTarget && projectTarget !== publicTarget) {
      copyFileSync(projectTarget, publicTarget)
    }

    cache[clip.name] = {
      hash,
      format,
      output: relPath,
      attribution,
      updatedAt: new Date().toISOString(),
    }
    writeFileSync(cachePath, `${JSON.stringify(cache, null, 2)}\n`)

    const summaryLine = (res.stdout ?? "")
      .split(/\r?\n/)
      .find((l) => l.trim().startsWith("wrote "))
    if (summaryLine) console.log(`    ${summaryLine.trim()}`)
  }

  if (credits.size > 0) {
    console.log("\nMap imagery attribution (include via brand.attribution or video credits):")
    for (const c of credits) {
      console.log(`  ${c}`)
    }
  }

  console.log("\nAssets ready for window.VIDEOS:")
  for (const item of renderedPaths) {
    const field = item.format === "mp4" ? "clips" : "images"
    const timing = item.from !== undefined || item.duration !== undefined ? ` (from=${item.from ?? 0}s, duration=${item.duration ?? "?"}s)` : ""
    console.log(`  [${field}] "${item.relPath}"${timing}`)
  }
}

if (import.meta.main) {
  main().catch((err) => {
    console.error(`[mapcast] ${err instanceof Error ? err.message : String(err)}`)
    process.exit(1)
  })
}
