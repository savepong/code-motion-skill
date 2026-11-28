// bun run stills <id> <t1> <t2> ...: one PNG per time (seconds), for storyboards and checks.
import { mkdirSync } from "node:fs"
import { join } from "node:path"
import { bundle } from "@remotion/bundler"
import { ensureBrowser, openBrowser, renderStill, selectComposition } from "@remotion/renderer"
import { resolveProjectDir, syncProjectAssetsToPublic } from "./project-paths"

const args = process.argv.slice(2).filter((a) => !a.startsWith("-"))
const [id, ...rawTimes] = args
const times = rawTimes.map((t) => ({ label: t, sec: Number(t) }))

if (!id || times.length === 0 || times.some((t) => Number.isNaN(t.sec) || t.sec < 0)) {
  throw new Error("Usage: bun run stills <id> <t1> <t2> ...")
}

const root = join(import.meta.dir, "..")
const projectDir = resolveProjectDir(root, id)
if (projectDir) {
  syncProjectAssetsToPublic(root, projectDir)
}
const outDir = projectDir ? join(projectDir, "out") : join(root, "out")
mkdirSync(outDir, { recursive: true })

const timeoutInMilliseconds = 10 * 60 * 1000
const inputProps = { id, withAudio: false }
const serveUrl = await bundle({ entryPoint: join(root, "src/index.ts"), symlinkPublicDir: true })

await ensureBrowser()
const puppeteerInstance = await openBrowser("chrome")
try {
  const composition = await selectComposition({
    serveUrl,
    id,
    inputProps,
    puppeteerInstance,
    timeoutInMilliseconds,
  })
  for (const t of times) {
    const frame = Math.min(composition.durationInFrames - 1, Math.round(t.sec * composition.fps))
    const output = join(outDir, `${id}-${t.label}.png`)
    await renderStill({
      serveUrl,
      composition,
      frame,
      output,
      inputProps,
      puppeteerInstance,
      timeoutInMilliseconds,
    })
    console.log(output)
  }
} finally {
  await puppeteerInstance.close({ silent: false })
}
