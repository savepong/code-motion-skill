// bun run lint-stills <id> [t1 t2 ...] [--tv] [--4k | --1080p] [--no-captions] [--aspect 16:9|9:16|1:1 | --square] [--hook <id>] [--lang <code>]
// Renders a still per check time (default: half a second into every beat, and the last frame), records
// where every piece of canvas text landed, and reports:
//   error    text running off the canvas
//   warning  text outside the safe area that platform UI covers (src/lib/layout.js ZONES)
//   warning  text under the caption overlay
// Writes <outDir>/lint-<id>[-<variant>]/ with the stills, a contact sheet and report.json. Exits 1 on errors.
import { execFileSync } from "node:child_process"
import { mkdirSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { bundle } from "@remotion/bundler"
import { ensureBrowser, openBrowser, renderStill, selectComposition } from "@remotion/renderer"
import { brandEnvVariables } from "./brand-env"
import { evaluateFrames, type LintFrame } from "./lint-stills-lib"
import { hasNarration, loadSpec, root, validatePathSlug, variantMedia } from "./narration"
import { resolveProjectDir, syncProjectAssetsToPublic } from "./project-paths"
import { loadSocialEnv } from "./social-utils"
import { parseVariantArgs } from "./variant-args"

loadSocialEnv(root)

const { flags, positional, variant, suffix, mediaSuffix, dimensions, tvMode, disableCaptions, aiPlatformProp, key } = parseVariantArgs(
  process.argv.slice(2)
)
const [id, ...given] = positional
const safeMode = flags["safe-mode"] === "ad" ? "ad" : "organic"
if (aiPlatformProp && !process.env.REMOTION_AI_PLATFORM) {
  process.env.REMOTION_AI_PLATFORM = aiPlatformProp
}
if (!id)
  throw new Error(
    "Usage: bun run lint-stills <id> [t1 t2 ...] [--tv] [--4k | --1080p] [--no-captions] [--aspect 16:9|9:16|1:1 | --square] [--safe-mode organic|ad] [--hook <id>] [--lang <code>]"
  )
validatePathSlug(id, "video id")

// Remotion echoes every browser console line to the terminal; the LINT records are for us, not the reader.
for (const method of ["log", "info", "debug"] as const) {
  const original = console[method].bind(console)
  console[method] = (...args: unknown[]) => {
    if (!args.some((a) => typeof a === "string" && a.includes("LINT {"))) original(...args)
  }
}

const projectDir = resolveProjectDir(root, id)
if (projectDir) {
  syncProjectAssetsToPublic(root, projectDir)
}
const outBase = projectDir ? join(projectDir, "out") : join(root, "out")
const name = suffix ? `${id}-${suffix}` : id
const dir = join(outBase, `lint-${name}`)
rmSync(dir, { recursive: true, force: true })
mkdirSync(dir, { recursive: true })

const timeoutInMilliseconds = 10 * 60 * 1000
const envVariables = brandEnvVariables()
const serveUrl = await bundle({ entryPoint: join(root, "src/index.ts"), symlinkPublicDir: true })
const { captionsFile } = variantMedia(id, key, mediaSuffix, false) as { captionsFile?: string }
const inputProps = {
  id,
  withAudio: false,
  variant,
  lint: true,
  ...(disableCaptions ? { disableCaptions: true } : {}),
  ...(aiPlatformProp ? { aiPlatform: aiPlatformProp } : {}),
  ...(dimensions ?? {}),
  ...(captionsFile ? { captionsFile } : {}),
}

await ensureBrowser()
const puppeteerInstance = await openBrowser("chrome")

let errors = 0
try {
  const composition = await selectComposition({ serveUrl, id, inputProps, puppeteerInstance, envVariables, timeoutInMilliseconds })
  const { width: W, height: H, fps, durationInFrames } = composition
  const last = (durationInFrames - 1) / fps

  let times = given.map(Number)
  if (!times.length) {
    const starts = hasNarration(id) ? loadSpec(id, key).beats.map((b) => b.start) : Array.from({ length: 8 }, (_, i) => (i * last) / 8)
    times = [...starts.map((s) => s + 0.5), last]
  }
  times = [...new Set(times.map((t) => Math.round(Math.min(last, Math.max(0, t)) * 100) / 100))].sort((a, b) => a - b)

  // Same zones as LAYOUT.viewport in src/lib/layout.js (organic or paid-ad safe mode).
  const vertical = H > W * 1.1
  const square = !vertical && W <= H * 1.1

  const frames: (LintFrame & { t: number; png: string })[] = []
  for (const t of times) {
    let logged: LintFrame | null = null
    const png = join(dir, `${t.toFixed(2)}.png`)
    await renderStill({
      serveUrl,
      composition,
      frame: Math.round(t * fps),
      output: png,
      inputProps,
      puppeteerInstance,
      envVariables,
      timeoutInMilliseconds,
      onBrowserLog: (log) => {
        if (log.text.startsWith("LINT ")) logged = JSON.parse(log.text.slice(5)) as LintFrame
      },
    })
    if (!logged) throw new Error(`No LINT record at ${t}s; is the composition rendering through VideoCanvas?`)
    const f = logged as LintFrame
    frames.push({ ...f, t, png })
  }

  const evaluation = evaluateFrames(frames, { width: W, height: H, safeMode, tvMode })
  const { safe, issues: list, warnings, totalTexts, emptyTextWarning } = evaluation
  errors = evaluation.errors

  // Contact sheet: up to 6 stills per row, scaled down.
  const cols = Math.min(6, frames.length)
  const rows = Math.ceil(frames.length / cols)
  const sheet = join(dir, "sheet.png")
  const offset = (n: number, unit: string) => (n ? Array.from({ length: n }, () => unit).join("+") : "0")
  const tileWidth = vertical ? 270 : square ? 360 : 480
  const scaled = frames.map((_, i) => `[${i}]scale=${tileWidth}:-1[s${i}]`).join(";")
  const stack =
    frames.length === 1
      ? `${scaled};[s0]null`
      : `${scaled};${frames.map((_, i) => `[s${i}]`).join("")}xstack=inputs=${frames.length}:fill=black:layout=` +
        frames.map((_, i) => `${offset(i % cols, "w0")}_${offset(Math.floor(i / cols), "h0")}`).join("|")
  execFileSync("ffmpeg", ["-y", "-v", "error", ...frames.flatMap((f) => ["-i", f.png]), "-filter_complex", stack, sheet])

  writeFileSync(
    join(dir, "report.json"),
    JSON.stringify({ id, variant, size: [W, H], safe, times, totalTexts, emptyTextWarning, issues: list, frames }, null, 2)
  )

  console.log(`[lint-stills] ${name}: ${times.length} stills, ${errors} error(s), ${warnings} warning(s)  (${rows}x${cols} sheet)`)
  if (emptyTextWarning) {
    console.log("  note   0 canvas text calls recorded across all stills (offscreen canvas or non-text scene — verify sheet.png manually)")
  }
  for (const i of list) {
    const shown = i.text.length > 40 ? `${i.text.slice(0, 37)}...` : i.text
    console.log(`  ${i.level === "error" ? "ERROR" : "warn "}  "${shown}" ${i.rule} at ${i.times.map((t) => `${t}s`).join(", ")}`)
  }
  console.log(`Stills, sheet.png and report.json in ${dir}`)
} finally {
  await puppeteerInstance.close({ silent: false })
}
process.exit(errors ? 1 : 0)
