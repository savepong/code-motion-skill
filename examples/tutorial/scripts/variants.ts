// bun run variants <id> [--hooks all|a,b] [--langs en,th,ja] [--aspects all|9:16,1:1,16:9] [--engine edge|elevenlabs|say] [--skip-voice] [--stills-only t1,t2]
// Every hook × language × aspect combination of a video: narration once per (hook, lang), then the MP4/stills per aspect.
//   --hooks       hook ids from narration.json, or "all" (default: all hooks, or none if it has none)
//   --langs       language codes; the base language (e.g. "en" for en-GB) uses narration.json itself
//                 (default: just the base language)
//   --aspects     comma-separated aspect ratios (9:16,1:1,16:9) or "all" (default: native composition size)
//   --skip-voice  reuse narration a previous run already generated
//   --stills-only render PNGs at these times instead of MP4s, for comparing openings side by side
import { execFileSync } from "node:child_process"
import { existsSync } from "node:fs"
import { join } from "node:path"
import { ASPECT_PRESETS, type AspectRatio, parseAspectRatio } from "../src/config"
import { baseLang, loadSpec, root, variantFiles, variantName } from "./narration"
import { parseFlags } from "./variant-args"

export const ALL_ASPECTS: AspectRatio[] = ["9:16", "1:1", "16:9"]

export interface VariantCombo {
  hook?: string
  lang?: string
  aspects: (AspectRatio | undefined)[]
}

export function parseAspectsFlag(raw: string | undefined): (AspectRatio | undefined)[] {
  if (!raw) return [undefined]
  if (raw.trim().toLowerCase() === "all") return [...ALL_ASPECTS]
  const out: AspectRatio[] = []
  for (const token of raw.split(",").map((s) => s.trim()).filter(Boolean)) {
    const parsed = parseAspectRatio(token)
    if (!parsed) {
      throw new Error(`Unsupported aspect "${token}" in --aspects: expected 16:9, 9:16, 1:1, or all`)
    }
    if (!out.includes(parsed)) out.push(parsed)
  }
  return out.length > 0 ? out : [undefined]
}

export function buildVariantMatrix(input: {
  langs: (string | undefined)[]
  hooksByLang: Record<string, string[]>
  aspects: (AspectRatio | undefined)[]
}): VariantCombo[] {
  const combos: VariantCombo[] = []
  for (const lang of input.langs) {
    const hooks = input.hooksByLang[lang ?? ""] ?? []
    for (const hook of hooks.length ? hooks : [undefined]) {
      combos.push({ hook, lang, aspects: input.aspects })
    }
  }
  return combos
}

export function resolveOutputStem(id: string, key: { hook?: string; lang?: string }, aspect?: AspectRatio): string {
  const media = key.hook || key.lang ? variantName(id, key) : undefined
  const aspectSuffix =
    aspect && ASPECT_PRESETS[aspect].suffix && !id.toLowerCase().endsWith(`-${ASPECT_PRESETS[aspect].suffix}`)
      ? ASPECT_PRESETS[aspect].suffix
      : undefined
  const suffix = [media, aspectSuffix].filter(Boolean).join("-")
  return suffix ? `${id}-${suffix}` : id
}

function main() {
  const { flags, positional } = parseFlags(process.argv.slice(2))
  const id = positional[0]
  if (!id) {
    console.log(
      "Usage: bun run variants <id> [--hooks all|a,b] [--langs en,th] [--aspects all|9:16,1:1,16:9] [--engine say] [--skip-voice] [--stills-only t1,t2]"
    )
    process.exit(1)
  }

  const base = loadSpec(id)
  const langs: (string | undefined)[] = flags.langs
    ? flags.langs.split(",").map((s) => s.trim()).filter(Boolean)
    : [baseLang(base)]
  const aspects = parseAspectsFlag(flags.aspects)
  const hooksByLang: Record<string, string[]> = {}
  for (const lang of langs) {
    const spec = loadSpec(id, { lang })
    const all = spec.hooks?.map((h) => h.id) ?? []
    hooksByLang[lang ?? ""] =
      !flags.hooks || flags.hooks === "all"
        ? all
        : flags.hooks.split(",").map((s) => s.trim()).filter(Boolean)
  }

  const combos = buildVariantMatrix({ langs, hooksByLang, aspects })
  const totalRenders = combos.reduce((n, c) => n + c.aspects.length, 0)

  const run = (script: string, args: string[]) =>
    execFileSync("bun", [join(root, "scripts", script), ...args], { stdio: "inherit", cwd: root })

  console.log(`[variants] ${id}: ${combos.length} voice track(s) × ${aspects.length} aspect(s) = ${totalRenders} render(s)`)
  const made: string[] = []

  for (const combo of combos) {
    const key = { hook: combo.hook, lang: combo.lang }
    const name = variantName(id, key)
    const files = variantFiles(id, name)
    const baseArgs = [id, ...(key.hook ? ["--hook", key.hook] : []), ...(key.lang ? ["--lang", key.lang] : [])]
    console.log(`\n=== ${files.stem} ===`)
    const hasVoice =
      existsSync(join(root, "public", files.voice)) || (files.projectDir && existsSync(join(files.projectDir, files.voice)))
    if (!flags["skip-voice"] || !hasVoice) {
      try {
        run("voiceover-beats.ts", [...baseArgs, ...(flags.engine ? ["--engine", flags.engine] : [])])
      } catch (err) {
        // Exit code 2 means a clip overran its slot: the narration exists, so keep going and say so.
        if ((err as { status?: number }).status !== 2) throw err
        console.warn(`  ${files.stem}: narration overruns a beat slot (see above)`)
      }
    }

    for (const aspect of combo.aspects) {
      const aspectArgs = aspect ? [...baseArgs, "--aspect", aspect] : baseArgs
      const stem = resolveOutputStem(id, key, aspect)
      if (flags["stills-only"]) {
        const times = flags["stills-only"].split(",")
        run("stills.ts", [...aspectArgs, ...times])
        made.push(...times.map((t) => join(files.outDir, `${stem}-${t}.png`)))
      } else {
        run("render.ts", aspectArgs)
        made.push(join(files.outDir, `${stem}.mp4`))
      }
    }
  }
  console.log(`\n[variants] done:\n  ${made.join("\n  ")}`)
}

if (import.meta.main) {
  main()
}
