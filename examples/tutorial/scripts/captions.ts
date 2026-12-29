// bun run captions <id> [--hook <id>] [--lang <code>] [--estimate]: rebuilds the caption track from the
// clips that voiceover-beats left in out/voice-<id>[-<variant>]/, without calling TTS again. Uses each
// clip's beat-NN.words.json when it has one; --estimate ignores those and re-estimates from the audio.
import { copyFileSync, existsSync, mkdirSync, unlinkSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { buildTrack, estimateWords, localeOf, readSidecar, trackToSrt, writeSidecar } from "./captions-lib"
import { loadSpec, root, variantFiles, variantName } from "./narration"
import { parseFlags } from "./variant-args"

const { flags, positional } = parseFlags(process.argv.slice(2))
const id = positional[0]
if (!id) {
  console.log("Usage: bun run captions <id> [--hook <id>] [--lang <code>] [--estimate]")
  process.exit(1)
}
const key = { hook: flags.hook, lang: flags.lang }
const spec = loadSpec(id, key)
const files = variantFiles(id, variantName(id, key))
const locale = spec.locale ?? localeOf(spec.voice)
const voiceFlags = [key.hook && `--hook ${key.hook}`, key.lang && `--lang ${key.lang}`].filter(Boolean).join(" ")

const clips = spec.beats.map((beat, i) => {
  const file = join(files.workDir, `beat-${String(i + 1).padStart(2, "0")}.mp3`)
  if (!existsSync(file)) throw new Error(`Missing ${file}. Run \`bun run voiceover-beats ${id} ${voiceFlags}\` first.`)
  let words = flags.estimate ? null : readSidecar(file)
  if (!words) {
    words = { source: "estimate", words: estimateWords(beat.text, file, locale) }
    writeSidecar(file, words)
  }
  console.log(`  beat ${i + 1}: ${words.words.length} words (${words.source})`)
  return { start: beat.start, until: spec.beats[i + 1]?.start ?? spec.duration, words: words.words }
})

mkdirSync(join(root, "public"), { recursive: true })
const track = buildTrack(locale, clips)
const payload = JSON.stringify(track, null, 2)
const publicOut = join(root, "public", files.captions)
const targetOut = files.projectDir ? join(files.projectDir, files.captions) : publicOut
writeFileSync(targetOut, payload)
if (files.projectDir) {
  try {
    unlinkSync(publicOut)
  } catch {}
  copyFileSync(targetOut, publicOut)
}
console.log(`Wrote ${targetOut} (${track.words.length} words, ${locale})`)

// Also write standard .srt for native YouTube/TikTok/Facebook caption upload & SEO
mkdirSync(files.outDir, { recursive: true })
const srtOut = join(files.outDir, `${files.stem}.srt`)
writeFileSync(srtOut, trackToSrt(track))
console.log(`Wrote ${srtOut}`)
