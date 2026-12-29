// bun run verify [<id>] [--margin 64] [--ignore x,y,w,h]
// Runs TypeScript checks, unit tests, font/CSS integrity, and (when <id> is given) audio/still checks.
import { execFileSync, spawnSync } from "node:child_process"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { resolveProjectDir } from "./project-paths"
import { parseArgs } from "./social-utils"

const root = join(import.meta.dir, "..")
const { flags, positional } = parseArgs(process.argv.slice(2), new Set(["help", "h"]))
const id = positional[0]

if (flags.help || flags.h) {
  console.log("Usage: bun run verify [<id>] [--margin <px>] [--ignore <x,y,w,h>]")
  process.exit(0)
}

function step(label: string, fn: () => void) {
  console.log(`\n==> ${label}`)
  fn()
}

step("TypeScript check", () => {
  execFileSync("bunx", ["tsc", "--noEmit"], { cwd: root, stdio: "inherit" })
})

step("Unit tests", () => {
  execFileSync("bun", ["test"], { cwd: root, stdio: "inherit" })
})

step("Font asset & CSS integrity", () => {
  const cssPath = join(root, "public/fonts/fonts.css")
  const css = readFileSync(cssPath, "utf8")
  const urls = [...css.matchAll(/url\(['"]?([^'")]+)['"]?\)/g)].map((m) => m[1]!)
  for (const file of urls) {
    const full = join(root, "public/fonts", file)
    if (!existsSync(full)) {
      throw new Error(`fonts.css references missing font file: ${full}`)
    }
  }
  const faces = [...css.matchAll(/@font-face\s*\{[\s\S]*?\}/g)].map((m) => m[0])
  if (new Set(faces).size !== faces.length) {
    throw new Error("Duplicate @font-face block detected in public/fonts/fonts.css")
  }
  console.log(`Verified ${urls.length} font file references (${faces.length} @font-face rules).`)
})

if (id) {
  const projectDir = resolveProjectDir(root, id)
  const outDir = projectDir ? join(projectDir, "out") : join(root, "out")
  const margin = typeof flags.margin === "string" ? flags.margin : "64"

  step(`Still safe-margin check (${id})`, () => {
    if (!existsSync(outDir)) {
      console.log(`No out directory at ${outDir}; skipping stills check.`)
      return
    }
    const pngs = readdirSync(outDir)
      .filter((f) => f.startsWith(`${id}-`) && f.endsWith(".png"))
      .map((f) => join(outDir, f))
    if (pngs.length === 0) {
      console.log(`No stills matching ${id}-*.png in ${outDir}; skipping inkbox.`)
      return
    }
    const ignoreArgs = typeof flags.ignore === "string" ? ["--ignore", flags.ignore] : []
    execFileSync("bun", ["scripts/inkbox.ts", margin, ...pngs, ...ignoreArgs], {
      cwd: root,
      stdio: "inherit",
    })
  })

  step(`Audio level & silence check (${id})`, () => {
    const mp4 = join(outDir, `${id}.mp4`)
    if (!existsSync(mp4)) {
      console.log(`No rendered MP4 at ${mp4}; skipping ffmpeg audio checks.`)
      return
    }
    const vol = spawnSync(
      "ffmpeg",
      ["-v", "info", "-i", mp4, "-vn", "-af", "volumedetect", "-f", "null", "-"],
      { encoding: "utf8" }
    )
    const volLines = `${vol.stdout ?? ""}\n${vol.stderr ?? ""}`
      .split("\n")
      .filter((l) => l.includes("max_volume") || l.includes("mean_volume"))
    if (volLines.length === 0) {
      throw new Error(`ffmpeg volumedetect produced no volume summary for ${mp4}`)
    }
    for (const l of volLines) console.log(l.trim())
    const maxLine = volLines.find((l) => l.includes("max_volume"))
    const maxMatch = maxLine?.match(/max_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/)
    if (maxMatch && Number(maxMatch[1]) >= 0) {
      throw new Error(`Audio clipping detected in ${mp4}: max_volume=${maxMatch[1]} dB`)
    }

    const sil = spawnSync(
      "ffmpeg",
      ["-v", "info", "-i", mp4, "-vn", "-af", "silencedetect=noise=-50dB:d=1", "-f", "null", "-"],
      { encoding: "utf8" }
    )
    const silLines = `${sil.stdout ?? ""}\n${sil.stderr ?? ""}`
      .split("\n")
      .filter((l) => l.includes("silence_"))
    if (silLines.length === 0) {
      console.log("No silent stretches >= 1.0s detected.")
    } else {
      console.log("Detected silent stretches >= 1.0s (confirm these are planned):")
      for (const l of silLines) console.log(" ", l.trim())
    }
  })
}
