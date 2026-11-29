// bun run voiceover <id>: one TTS clip per beat, each placed at its beat start, mixed into
// public/<id>-voice.mp3 trimmed to the video length. Narration can't drift or run past the end.
//
// Reads src/videos/<id>/narration.json (or projects/<id>/narration.json):
//   { voice, rate?, gap?, duration, beats: [{ start, text }], elevenlabs?: { voice, model? } }
//
// Tries Edge TTS first (free, no key) with `voice` (an Edge voice name such as "th-TH-PremwadeeNeural").
// If Edge fails and ELEVENLABS_API_KEY is set, regenerates every beat with ElevenLabs so the video
// keeps one voice. Flags override the file: --engine edge|elevenlabs, --voice, --model, --force, --captions.
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { copyFileSync, createWriteStream, existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts"
import { resolveProjectDir } from "./project-paths"
import { loadSocialEnv, parseArgs } from "./social-utils"

const { flags, positional } = parseArgs(process.argv.slice(2))
const id = positional[0]
if (!id || flags.help || flags.h) {
  console.log("Usage: bun run voiceover <id> [--engine edge|elevenlabs] [--voice <name or id>] [--model <elevenlabs model>] [--force] [--captions]")
  process.exit(id ? 0 : 1)
}

const root = join(import.meta.dir, "..")
loadSocialEnv(root)

const projectDir = resolveProjectDir(root, id)
const candidateBuiltIn = join(root, `src/videos/${id}/narration.json`)
const candidateProject = projectDir ? join(projectDir, "narration.json") : join(root, `../../projects/${id}/narration.json`)
const specPath = existsSync(candidateBuiltIn) ? candidateBuiltIn : candidateProject
if (!existsSync(specPath)) {
  throw new Error(`Missing narration.json (checked ${candidateBuiltIn} and ${candidateProject})`)
}

interface NarrationSpec {
  voice?: string
  rate?: string
  gap?: number
  duration: number
  beats: { start: number; text: string }[]
  elevenlabs?: { voice?: string; model?: string }
}

const spec = JSON.parse(readFileSync(specPath, "utf8")) as NarrationSpec
if (typeof spec.duration !== "number" || spec.duration <= 0 || !Array.isArray(spec.beats) || spec.beats.length === 0) {
  throw new Error(`Invalid narration.json at ${specPath}: expected positive duration and non-empty beats array`)
}
for (const [idx, beat] of spec.beats.entries()) {
  if (typeof beat.start !== "number" || beat.start < 0 || typeof beat.text !== "string" || !beat.text.trim()) {
    throw new Error(`Invalid beat #${idx + 1} in ${specPath}: expected numeric start >= 0 and non-empty text`)
  }
}

const gap = spec.gap ?? 0.4
const forced = typeof flags.engine === "string" ? flags.engine : undefined
const hasKey = Boolean(process.env.ELEVENLABS_API_KEY)
if (forced === "elevenlabs" && !hasKey) throw new Error("ELEVENLABS_API_KEY is not set")
if (forced && forced !== "edge" && forced !== "elevenlabs") {
  throw new Error(`Unsupported --engine "${forced}". Expected "edge" or "elevenlabs".`)
}

let engine = forced ?? "edge"
const voiceFlag = typeof flags.voice === "string" ? flags.voice : undefined
const modelFlag = typeof flags.model === "string" ? flags.model : undefined
const voiceFor = (e: string, flag?: string) =>
  flag ?? (e === "elevenlabs" ? spec.elevenlabs?.voice ?? "JBFqnCBsd6RMkjVDRZzb" : spec.voice ?? "en-US-AriaNeural")
let voice = voiceFor(engine, voiceFlag)
const model = modelFlag ?? spec.elevenlabs?.model ?? "eleven_multilingual_v2"
const force = Boolean(flags.force)
const emitCaptions = Boolean(flags.captions)

const workDir = projectDir ? join(projectDir, "out", `voice-${id}`) : join(root, `out/voice-${id}`)
mkdirSync(workDir, { recursive: true })
mkdirSync(join(root, "public"), { recursive: true })

const cachePath = join(workDir, "cache.json")
interface BeatCacheEntry {
  hash: string
  words?: { word: string; start: number; end: number }[]
}
let beatCache: Record<string, BeatCacheEntry> = {}
if (existsSync(cachePath)) {
  try {
    beatCache = JSON.parse(readFileSync(cachePath, "utf8")) as Record<string, BeatCacheEntry>
  } catch {
    beatCache = {}
  }
}

const hashBeat = (curEngine: string, curVoice: string, text: string) =>
  createHash("sha256")
    .update(JSON.stringify({ engine: curEngine, voice: curVoice, rate: spec.rate ?? "", model: curEngine === "elevenlabs" ? model : "", text }))
    .digest("hex")
    .slice(0, 16)

const probe = (file: string) =>
  Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]).toString().trim())

interface WordBoundary {
  word: string
  start: number
  end: number
}

async function edgeClip(text: string, out: string): Promise<WordBoundary[]> {
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const tts = new MsEdgeTTS()
      await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3, {
        wordBoundaryEnabled: emitCaptions,
      })
      const { audioStream, metadataStream } = tts.toStream(text, spec.rate ? { rate: spec.rate } : undefined)
      const file = createWriteStream(out)
      const words: WordBoundary[] = []
      let settled = false

      // msedge-tts 2.1.0 raises "Expected 101 status code" from a WebSocket error event that
      // no stream listener sees, so catch it specifically without clobbering other listeners.
      await new Promise<void>((resolve, reject) => {
        const fail = (err: unknown) => {
          if (settled) return
          settled = true
          reject(err)
        }
        const onUncaught = (err: Error) => fail(err)
        process.once("uncaughtException", onUncaught)

        const cleanup = () => {
          process.off("uncaughtException", onUncaught)
          tts.close?.()
        }

        if (metadataStream) {
          metadataStream.on("data", (chunk: Buffer) => {
            try {
              const parsed = JSON.parse(chunk.toString()) as {
                Metadata?: { Type?: string; Data?: { Offset?: number; Duration?: number; text?: { Text?: string } } }[]
              }
              for (const item of parsed.Metadata ?? []) {
                if (item.Type === "WordBoundary" && item.Data?.text?.Text) {
                  const start = (item.Data.Offset ?? 0) / 1e7
                  const dur = (item.Data.Duration ?? 0) / 1e7
                  words.push({ word: item.Data.text.Text, start, end: start + dur })
                }
              }
            } catch {
              // Ignore partial/malformed metadata chunks
            }
          })
        }

        audioStream.pipe(file)
        file.on("finish", () => {
          cleanup()
          if (!settled) {
            settled = true
            resolve()
          }
        })
        file.on("error", (err) => {
          cleanup()
          fail(err)
        })
        audioStream.on("error", (err) => {
          cleanup()
          fail(err)
        })
      })

      if (probe(out) > 0.35) return words
      throw new Error("empty clip")
    } catch (err) {
      if (attempt === 4) throw err
      await new Promise((r) => setTimeout(r, 1500))
    }
  }
  return []
}

async function elevenClip(text: string, out: string): Promise<WordBoundary[]> {
  // eleven_v3 only accepts stability 0, 0.5 or 1.
  const voice_settings = model === "eleven_v3" ? { stability: 0.5 } : { stability: 0.55, similarity_boost: 0.8 }
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}`, {
    method: "POST",
    headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY!, "Content-Type": "application/json", Accept: "audio/mpeg" },
    body: JSON.stringify({ text, model_id: model, voice_settings }),
  })
  if (res.status === 402) {
    throw new Error(`ElevenLabs 402 (voice ${voice} needs a paid plan, pick a premade voice): ${await res.text()}`)
  }
  if (!res.ok) throw new Error(`ElevenLabs ${res.status}: ${await res.text()}`)
  writeFileSync(out, Buffer.from(await res.arrayBuffer()))
  return []
}

const isValidClip = (file: string) => {
  if (!existsSync(file)) return false
  try {
    return probe(file) > 0
  } catch {
    return false
  }
}

async function makeClips(regenerate = force) {
  console.log(`[voiceover] ${id}: ${spec.beats.length} beats, engine=${engine}, voice=${voice}${engine === "elevenlabs" ? `, model=${model}` : ""}`)
  const clips: { file: string; start: number }[] = []
  const allWords: WordBoundary[] = []
  let overruns = 0

  for (const [i, beat] of spec.beats.entries()) {
    const key = `beat-${String(i + 1).padStart(2, "0")}`
    const file = join(workDir, `${key}.mp3`)
    const hash = hashBeat(engine, voice, beat.text)
    const cached = beatCache[key]
    const canReuse = !regenerate && cached?.hash === hash && isValidClip(file) && (!emitCaptions || Array.isArray(cached.words))

    let words: WordBoundary[] = []
    if (canReuse) {
      words = cached?.words ?? []
    } else if (engine === "elevenlabs") {
      words = await elevenClip(beat.text, file)
      beatCache[key] = { hash, words }
    } else {
      try {
        words = await edgeClip(beat.text, file)
        beatCache[key] = { hash, words }
      } catch (err) {
        throw new Error(`beat ${i + 1} after 4 attempts: ${err instanceof Error ? err.message : err}`)
      }
    }

    for (const w of words) {
      allWords.push({
        word: w.word,
        start: Number((beat.start + w.start).toFixed(3)),
        end: Number((beat.start + w.end).toFixed(3)),
      })
    }

    const len = probe(file)
    const slotEnd = (spec.beats[i + 1]?.start ?? spec.duration) - gap
    const slot = slotEnd - beat.start
    const flag = len > slot ? "  OVERRUNS SLOT" : ""
    if (len > slot) overruns++
    console.log(`  beat ${i + 1}: ${beat.start.toFixed(1)}s -> ends ${(beat.start + len).toFixed(2)}s (clip ${len.toFixed(2)}s / slot ${slot.toFixed(2)}s)${flag}`)
    clips.push({ file, start: beat.start })
  }

  writeFileSync(cachePath, JSON.stringify(beatCache, null, 2))
  return { clips, overruns, allWords }
}

let result: Awaited<ReturnType<typeof makeClips>>
try {
  result = await makeClips()
} catch (err) {
  if (engine !== "edge") throw err
  console.error(`[voiceover] Edge TTS failed on ${err instanceof Error ? err.message : err}`)
  if (forced || !hasKey) {
    console.error("[voiceover] Edge TTS may be refusing the connection. Retry later, or set ELEVENLABS_API_KEY in .env.")
    process.exit(1)
  }
  console.error("[voiceover] Falling back to ElevenLabs for every beat.")
  engine = "elevenlabs"
  voice = voiceFor(engine)
  result = await makeClips(true)
}
const { clips, overruns, allWords } = result

// Place every clip at its start time, mix (no level normalisation), and trim to the video length.
const inputs = clips.flatMap((c) => ["-i", c.file])
const delays = clips.map((c, i) => `[${i}:a]adelay=${Math.round(c.start * 1000)}:all=1[a${i}]`).join(";")
const mix = `${clips.map((_, i) => `[a${i}]`).join("")}amix=inputs=${clips.length}:normalize=0,apad,atrim=0:${spec.duration}[out]`
const publicVoice = join(root, `public/${id}-voice.mp3`)
const targetVoice = projectDir ? join(projectDir, `${id}-voice.mp3`) : publicVoice

execFileSync("ffmpeg", ["-y", "-v", "error", ...inputs, "-filter_complex", `${delays};${mix}`, "-map", "[out]", "-ar", "48000", "-b:a", "128k", targetVoice])
if (projectDir) {
  // Remotion serves concrete files cleanly (symlinks return 404 in Studio and serve-handler).
  try {
    unlinkSync(publicVoice)
  } catch {}
  copyFileSync(targetVoice, publicVoice)
}
console.log(`Wrote ${targetVoice} (${probe(targetVoice).toFixed(2)}s)`)

if (emitCaptions && allWords.length > 0) {
  const captionsOut = projectDir ? join(projectDir, `${id}-captions.json`) : join(root, `public/${id}-captions.json`)
  writeFileSync(captionsOut, JSON.stringify(allWords, null, 2))
  if (projectDir) {
    copyFileSync(captionsOut, join(root, `public/${id}-captions.json`))
  }
  console.log(`Wrote ${captionsOut} (${allWords.length} word timings)`)
}

if (overruns) {
  console.error(`${overruns} clip(s) run longer than their slot. Shorten that text or move the next beat's start.`)
  process.exit(2)
}
process.exit(0)
