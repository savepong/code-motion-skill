// bun run render <id>: renders the score to public/<id>.wav, then the video to out/<id>.mp4.
import { mkdirSync, unlinkSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { bundle } from "@remotion/bundler"
import { ensureBrowser, openBrowser, renderMedia, selectComposition } from "@remotion/renderer"
import { resolveProjectDir, syncProjectAssetsToPublic } from "./project-paths"

const args = process.argv.slice(2)
const id = args.find((a) => !a.startsWith("-"))
if (!id) throw new Error("Usage: bun run render <id> [--audio]")
const audioOnly = args.includes("--audio")

const root = join(import.meta.dir, "..")
const entryPoint = join(root, "src/index.ts")
// A pen-heavy score or complex canvas scene can take longer than Remotion's 28 s default.
const timeoutInMilliseconds = 10 * 60 * 1000

const projectDir = resolveProjectDir(root, id)
if (projectDir) {
  syncProjectAssetsToPublic(root, projectDir)
}

await ensureBrowser()
const puppeteerInstance = await openBrowser("chrome")

try {
  // symlinkPublicDir keeps public/ live inside the throwaway bundle so a newly written WAV
  // is served immediately without bundling Webpack a second time.
  const serveUrl = await bundle({ entryPoint, symlinkPublicDir: true })
  let hasSynthesizedAudio = false

  try {
    const audio = await selectComposition({
      serveUrl,
      id: `${id}-audio`,
      puppeteerInstance,
      timeoutInMilliseconds,
    })
    const { pcm, sampleRate } = audio.props as { pcm: string; sampleRate: number }
    if (pcm && pcm.length > 0) {
      const data = Buffer.from(pcm, "base64")
      const header = Buffer.alloc(44)
      header.write("RIFF", 0)
      header.writeUInt32LE(36 + data.length, 4)
      header.write("WAVEfmt ", 8)
      header.writeUInt32LE(16, 16)
      header.writeUInt16LE(1, 20) // PCM
      header.writeUInt16LE(2, 22) // stereo
      header.writeUInt32LE(sampleRate, 24)
      header.writeUInt32LE(sampleRate * 4, 28)
      header.writeUInt16LE(4, 32)
      header.writeUInt16LE(16, 34)
      header.write("data", 36)
      header.writeUInt32LE(data.length, 40)
      const wavBuffer = Buffer.concat([header, data])
      const publicWav = join(root, `public/${id}.wav`)
      try {
        unlinkSync(publicWav)
      } catch {}
      writeFileSync(publicWav, wavBuffer)
      if (projectDir) {
        writeFileSync(join(projectDir, `${id}.wav`), wavBuffer)
      }
      hasSynthesizedAudio = true
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    // Only ignore missing -audio composition when the video intentionally omits a score.
    if (!msg.includes("Could not find composition")) {
      throw err
    }
  }

  if (audioOnly) {
    console.log(hasSynthesizedAudio ? `Synthesized audio ready for ${id}` : `No synthesized audio score for ${id}`)
    process.exit(0)
  }

  const composition = await selectComposition({
    serveUrl,
    id,
    puppeteerInstance,
    timeoutInMilliseconds,
  })
  const outDir = projectDir ? join(projectDir, "out") : join(root, "out")
  mkdirSync(outDir, { recursive: true })
  const outputLocation = join(outDir, `${id}.mp4`)
  await renderMedia({
    serveUrl,
    composition,
    codec: "h264",
    outputLocation,
    puppeteerInstance,
    timeoutInMilliseconds,
  })
  console.log(`Rendered: ${outputLocation}`)
} finally {
  await puppeteerInstance.close({ silent: false })
}
