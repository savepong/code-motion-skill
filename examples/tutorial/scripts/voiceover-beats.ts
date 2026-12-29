// bun run voiceover-beats <id> [--hook <id>] [--lang <code>] [--voice <name>] [--engine edge|elevenlabs|paxa|gemini|gcp|openai|local|say] [--force] [--no-fallback]
// One TTS clip per beat, each placed at its beat start, mixed into public/<id>-voice.mp3 trimmed to
// the video length. Narration can't drift or run past the end.
// Reads projects/<id>/narration.json or src/videos/<id>/narration.json (or narration-<lang>.json;
// --hook swaps the opening beat's text, see narration.ts), and suffixes every output with the variant's name.
// Engines: Edge TTS (free, default), ElevenLabs, Paxa Labs, Gemini TTS, Google Cloud Chirp 3: HD (`gcp`),
// OpenAI (`openai`), Self-Hosted Local (`local`), or macOS `say`. Caches beats by SHA-256 in workDir/cache.json
// (skip with --force) and automatically falls back across configured engines on 429/402/quota limits (skip with --no-fallback).
// Also writes word timings to <id>[-<variant>]-captions.json for the caption overlay (see captions-lib.ts).
import { execFileSync } from "node:child_process"
import { copyFileSync, createWriteStream, existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts"
import {
  buildTrack,
  type CaptionWord,
  type ClipWords,
  estimateWords,
  localeOf,
  parseEdgeMetadata,
  parseElevenAlignment,
  writeSidecar,
} from "./captions-lib"
import { DEFAULT_GEMINI_TTS_MODEL, DEFAULT_GEMINI_TTS_VOICE, synthesizeGeminiClip } from "./gemini-tts"
import { loadSpec, type NarrationSpec, root, validatePathSlug, variantFiles, variantName } from "./narration"
import { loadSocialEnv } from "./social-utils"
import {
  buildBeatCacheHash,
  DEFAULT_LOCAL_TTS_MODEL,
  DEFAULT_LOCAL_TTS_VOICE,
  DEFAULT_OPENAI_TTS_MODEL,
  DEFAULT_OPENAI_TTS_VOICE,
  fetchElevenLabsWithRetry,
  inferGcpLanguageCode,
  isQuotaOrRateLimitError,
  normalizeTtsEngineAlias,
  resolveCreatorVoicePreset,
  resolveDefaultGcpVoice,
  resolveTtsFallbackChain,
  synthesizeGcpClip,
  synthesizeLocalClip,
  synthesizeOpenAiClip,
} from "./tts-engines"
import { parseFlags } from "./variant-args"

export type VoiceoverBeatsEngine = "edge" | "elevenlabs" | "paxa" | "gemini" | "gcp" | "openai" | "local" | "say"

export const VALID_BEATS_ENGINES: readonly VoiceoverBeatsEngine[] = [
  "edge",
  "elevenlabs",
  "paxa",
  "gemini",
  "gcp",
  "openai",
  "local",
  "say",
]
const VALID_ENGINES = new Set<VoiceoverBeatsEngine>(VALID_BEATS_ENGINES)
// macOS voices by language, for --engine say.
const SAY_VOICES: Record<string, string> = { en: "Daniel", th: "Kanya", ja: "Kyoko", es: "Paulina", de: "Anna" }

/**
 * Resolves the TTS engine for `voiceover-beats`:
 * explicit `--engine` flag > `narration.json` `engine` > `"edge"` (free default).
 */
export function resolveVoiceoverBeatsEngine(
  spec: Pick<NarrationSpec, "engine">,
  flagEngine?: string
): VoiceoverBeatsEngine {
  const candidate = normalizeTtsEngineAlias(flagEngine ?? spec.engine ?? "edge")
  if (!VALID_ENGINES.has(candidate as VoiceoverBeatsEngine)) {
    throw new Error(
      `Unsupported voiceover engine "${candidate}". Expected ${VALID_BEATS_ENGINES.join(", ")}.`
    )
  }
  return candidate as VoiceoverBeatsEngine
}

export function resolveVoiceoverBeatsVoice(
  engine: VoiceoverBeatsEngine,
  spec: Pick<NarrationSpec, "voice" | "elevenlabs" | "paxa" | "gemini" | "gcp" | "openai" | "local">,
  locale: string,
  flagVoice?: string,
  sampleText?: string
): string {
  if (flagVoice) return flagVoice
  if (engine === "elevenlabs") {
    return spec.elevenlabs?.voice ?? "21m00Tcm4TlvDq8ikWAM"
  }
  if (engine === "paxa") {
    return spec.paxa?.voice ?? "khanomkrok"
  }
  if (engine === "gemini") {
    return spec.gemini?.voice ?? DEFAULT_GEMINI_TTS_VOICE
  }
  if (engine === "gcp") {
    return spec.gcp?.voice ?? resolveDefaultGcpVoice(spec.gcp?.languageCode ?? locale, sampleText)
  }
  if (engine === "openai") {
    return spec.openai?.voice ?? process.env.OPENAI_TTS_VOICE?.trim() ?? DEFAULT_OPENAI_TTS_VOICE
  }
  if (engine === "local") {
    return spec.local?.voice ?? process.env.LOCAL_TTS_VOICE?.trim() ?? DEFAULT_LOCAL_TTS_VOICE
  }
  if (engine === "say") {
    return SAY_VOICES[locale.slice(0, 2)] ?? "Samantha"
  }
  return spec.voice ?? "en-US-AriaNeural"
}

async function main() {
  loadSocialEnv(root)

  const { flags, positional } = parseFlags(process.argv.slice(2))
  const id = positional[0]
  if (!id) {
    console.log(
      "Usage: bun run voiceover-beats <id> [--preset creator] [--hook <id>] [--lang <code>] [--voice <name>] [--engine edge|elevenlabs|paxa|gemini|gcp|openai|local|say|creator] [--force] [--no-fallback]"
    )
    process.exit(1)
  }

  validatePathSlug(id, "video id")
  if (flags.hook) validatePathSlug(flags.hook, "--hook")
  if (flags.lang) validatePathSlug(flags.lang, "--lang")

  const key = { hook: flags.hook, lang: flags.lang }
  const spec = loadSpec(id, key)
  const files = variantFiles(id, variantName(id, key))
  const gap = spec.gap ?? 0.4 // seconds a clip must end before the next clip starts
  const force = Boolean(flags.force)
  const allowFallback = !Boolean(flags["no-fallback"])

  const locale = spec.locale ?? localeOf(spec.voice)
  const allBeatText = spec.beats.map((b) => b.text).join(" ")
  const explicitEngineFlag = flags.engine?.trim().toLowerCase()
  const useCreatorPreset =
    flags.preset?.trim().toLowerCase() === "creator" ||
    explicitEngineFlag === "creator" ||
    (!explicitEngineFlag && spec.engine?.trim().toLowerCase() === "creator")

  let creatorVoiceOverride: string | undefined
  let engine: VoiceoverBeatsEngine
  if (useCreatorPreset) {
    const preset = resolveCreatorVoicePreset({
      locale,
      sampleText: allBeatText,
    })
    engine = preset.engine
    creatorVoiceOverride = flags.voice ?? preset.voice
    if (preset.engine === "local") {
      spec.local = {
        ...spec.local,
        url: preset.localUrl ?? spec.local?.url,
        voice: flags.voice ?? preset.voice ?? spec.local?.voice,
        model: preset.model ?? spec.local?.model,
        refAudio: preset.refAudio ?? spec.local?.refAudio,
        refText: preset.refText ?? spec.local?.refText,
      }
    } else if (preset.engine === "elevenlabs") {
      spec.elevenlabs = {
        ...spec.elevenlabs,
        voice: flags.voice ?? preset.voice ?? spec.elevenlabs?.voice,
        model: preset.model ?? spec.elevenlabs?.model,
      }
    } else if (preset.engine === "gcp") {
      spec.gcp = {
        ...spec.gcp,
        voice: flags.voice ?? preset.voice ?? spec.gcp?.voice,
      }
    } else if (preset.engine === "openai") {
      spec.openai = {
        ...spec.openai,
        voice: flags.voice ?? preset.voice ?? spec.openai?.voice,
        model: preset.model ?? spec.openai?.model,
      }
    }
    console.log(`[voiceover-beats] 🎙️ Creator voice preset active: engine=${preset.engine}, voice=${creatorVoiceOverride} (${preset.source})`)
  } else {
    engine = resolveVoiceoverBeatsEngine(spec, flags.engine)
    if (engine === "edge") {
      console.log(`[voiceover-beats] ℹ️ Tip: Using stock Edge TTS. For monetized YouTube uploads, consider \`--preset creator\` (your own voice clone).`)
    }
  }
  const workDir = files.workDir
  mkdirSync(workDir, { recursive: true })
  mkdirSync(join(root, "public"), { recursive: true })

  const cachePath = join(workDir, "cache.json")
  interface BeatsCacheEntry {
    hash: string
    words?: ClipWords
  }
  let beatCache: Record<string, BeatsCacheEntry> = {}
  if (existsSync(cachePath)) {
    try {
      beatCache = JSON.parse(readFileSync(cachePath, "utf8")) as Record<string, BeatsCacheEntry>
    } catch {
      beatCache = {}
    }
  }
  const persistCache = () => {
    writeFileSync(cachePath, JSON.stringify(beatCache, null, 2))
  }

  const probe = (file: string) =>
    Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]).toString().trim())

  const isValidClip = (file: string) => {
    if (!existsSync(file)) return false
    try {
      return probe(file) > 0
    } catch {
      return false
    }
  }

  // Both engines return the word timings they reported (clip-relative), or [] if they reported none.
  async function edgeClip(text: string, out: string, voice: string): Promise<CaptionWord[]> {
    for (let attempt = 1; attempt <= 4; attempt++) {
      try {
        const tts = new MsEdgeTTS()
        await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3, { wordBoundaryEnabled: true })
        const { audioStream, metadataStream } = tts.toStream(text, spec.rate ? { rate: spec.rate } : undefined)
        const metadata: string[] = []
        metadataStream?.on("data", (chunk) => metadata.push(chunk.toString()))
        const file = createWriteStream(out)
        await new Promise<void>((resolve, reject) => {
          audioStream.pipe(file)
          file.on("finish", () => resolve())
          file.on("error", reject)
          audioStream.on("error", reject)
        })
        tts.close?.()
        if (probe(out) > 0.5) return parseEdgeMetadata(metadata)
        throw new Error("empty clip")
      } catch (err) {
        if (attempt === 4) throw err
        await new Promise((r) => setTimeout(r, 1500))
      }
    }
    return []
  }

  async function elevenClip(text: string, out: string, voice: string): Promise<CaptionWord[]> {
    const apiKey = process.env.ELEVENLABS_API_KEY?.trim()
    if (!apiKey) {
      throw new Error("ELEVENLABS_API_KEY is not set in .env.")
    }
    const modelId = spec.elevenlabs?.model ?? "eleven_multilingual_v2"
    const voiceSettings =
      modelId === "eleven_v3" ? { stability: 0.5 } : { stability: 0.55, similarity_boost: 0.8 }
    const res = await fetchElevenLabsWithRetry(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}/with-timestamps`,
      apiKey,
      { text, model_id: modelId, voice_settings: voiceSettings }
    )
    const data = (await res.json()) as { audio_base64: string; alignment?: Parameters<typeof parseElevenAlignment>[0] }
    writeFileSync(out, Buffer.from(data.audio_base64, "base64"))
    return data.alignment ? parseElevenAlignment(data.alignment) : []
  }

  async function paxaClip(text: string, out: string, voice: string): Promise<CaptionWord[]> {
    const apiKey = process.env.PAXALABS_API_KEY?.trim() || process.env.PAXA_API_KEY?.trim()
    if (!apiKey) {
      throw new Error("PAXALABS_API_KEY is not set in .env.")
    }
    const payload: Record<string, unknown> = {
      model: spec.paxa?.model ?? "paxa-tts-flash-v2",
      voice,
      input: text,
      response_format: "mp3",
    }
    if (typeof spec.paxa?.speed === "number") payload.speed = spec.paxa.speed
    for (let attempt = 1; attempt <= 7; attempt++) {
      const res = await fetch("https://api.paxalabs.com/v1/audio/speech", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      if (res.ok) {
        writeFileSync(out, Buffer.from(await res.arrayBuffer()))
        await new Promise((r) => setTimeout(r, 450))
        return []
      }
      const errText = await res.text()
      if ((res.status === 429 || res.status >= 500) && attempt < 7) {
        const retryHeader = Number(res.headers.get("retry-after") || "0")
        const waitMs = Math.max(retryHeader > 0 ? retryHeader * 1000 : 0, attempt * 3500)
        console.warn(`  [paxa] HTTP ${res.status} (attempt ${attempt}/7), waiting ${(waitMs / 1000).toFixed(1)}s...`)
        await new Promise((r) => setTimeout(r, waitMs))
        continue
      }
      throw new Error(`Paxa Labs ${res.status}: ${errText}`)
    }
    return []
  }

  // say speaks ~185 words a minute; Edge-style rates ("+12%") scale that. It reports no word timings.
  async function sayClip(text: string, out: string, voice: string): Promise<CaptionWord[]> {
    const pct = Number(/^([+-]?\d+)%$/.exec(spec.rate ?? "")?.[1] ?? 0)
    const aiff = out.replace(/\.mp3$/, ".aiff")
    execFileSync("say", ["-v", voice, "-r", String(Math.round(185 * (1 + pct / 100))), "-o", aiff, "--", text])
    execFileSync("ffmpeg", ["-y", "-v", "error", "-i", aiff, "-ar", "24000", "-ac", "1", "-b:a", "96k", out])
    return []
  }

  async function geminiClip(text: string, out: string, voice: string): Promise<CaptionWord[]> {
    await synthesizeGeminiClip({
      text,
      out,
      voice,
      model: spec.gemini?.model ?? process.env.GEMINI_TTS_MODEL?.trim() ?? DEFAULT_GEMINI_TTS_MODEL,
      style: spec.gemini?.style,
      languageCode: spec.gemini?.languageCode,
    })
    return []
  }

  async function gcpClip(text: string, out: string, voice: string): Promise<CaptionWord[]> {
    await synthesizeGcpClip({
      text,
      out,
      voice,
      languageCode: inferGcpLanguageCode(voice, spec.gcp?.languageCode ?? locale, text),
      speakingRate: spec.gcp?.speakingRate,
      pitch: spec.gcp?.pitch,
    })
    return []
  }

  async function openaiClip(text: string, out: string, voice: string): Promise<CaptionWord[]> {
    await synthesizeOpenAiClip({
      text,
      out,
      voice,
      model: spec.openai?.model ?? process.env.OPENAI_TTS_MODEL?.trim() ?? DEFAULT_OPENAI_TTS_MODEL,
      speed: spec.openai?.speed,
      instructions: spec.openai?.instructions ?? spec.gemini?.style,
    })
    return []
  }

  async function localClip(text: string, out: string, voice: string): Promise<CaptionWord[]> {
    await synthesizeLocalClip({
      text,
      out,
      url: spec.local?.url,
      voice,
      model: spec.local?.model ?? process.env.LOCAL_TTS_MODEL?.trim() ?? DEFAULT_LOCAL_TTS_MODEL,
      speed: spec.local?.speed,
      refAudio: spec.local?.refAudio,
      refText: spec.local?.refText,
    })
    return []
  }

  async function runEngine(activeEngine: VoiceoverBeatsEngine, text: string, out: string, voice: string): Promise<CaptionWord[]> {
    if (activeEngine === "elevenlabs") return elevenClip(text, out, voice)
    if (activeEngine === "paxa") return paxaClip(text, out, voice)
    if (activeEngine === "gemini") return geminiClip(text, out, voice)
    if (activeEngine === "gcp") return gcpClip(text, out, voice)
    if (activeEngine === "openai") return openaiClip(text, out, voice)
    if (activeEngine === "local") return localClip(text, out, voice)
    if (activeEngine === "say") return sayClip(text, out, voice)
    return edgeClip(text, out, voice)
  }

  function hashForBeat(activeEngine: VoiceoverBeatsEngine, voice: string, text: string): string {
    return buildBeatCacheHash({
      engine: activeEngine,
      voice,
      rate: spec.rate ?? "",
      elModel: activeEngine === "elevenlabs" ? (spec.elevenlabs?.model ?? "eleven_multilingual_v2") : "",
      paxaModel: activeEngine === "paxa" ? (spec.paxa?.model ?? "paxa-tts-flash-v2") : "",
      paxaSpeed: activeEngine === "paxa" ? (spec.paxa?.speed ?? "") : "",
      gemModel: activeEngine === "gemini" ? (spec.gemini?.model ?? process.env.GEMINI_TTS_MODEL?.trim() ?? DEFAULT_GEMINI_TTS_MODEL) : "",
      gemStyle: activeEngine === "gemini" ? (spec.gemini?.style ?? "") : "",
      gcpLang: activeEngine === "gcp" ? inferGcpLanguageCode(voice, spec.gcp?.languageCode ?? locale, text) : "",
      gcpRate: activeEngine === "gcp" ? (spec.gcp?.speakingRate ?? "") : "",
      gcpPitch: activeEngine === "gcp" ? (spec.gcp?.pitch ?? "") : "",
      oaModel: activeEngine === "openai" ? (spec.openai?.model ?? process.env.OPENAI_TTS_MODEL?.trim() ?? DEFAULT_OPENAI_TTS_MODEL) : "",
      oaSpeed: activeEngine === "openai" ? (spec.openai?.speed ?? "") : "",
      oaInstr: activeEngine === "openai" ? (spec.openai?.instructions ?? spec.gemini?.style ?? "") : "",
      localModel: activeEngine === "local" ? (spec.local?.model ?? process.env.LOCAL_TTS_MODEL?.trim() ?? DEFAULT_LOCAL_TTS_MODEL) : "",
      localSpeed: activeEngine === "local" ? (spec.local?.speed ?? "") : "",
      localRef: activeEngine === "local" ? (spec.local?.refAudio ?? "") : "",
      localRefText: activeEngine === "local" ? (spec.local?.refText ?? "") : "",
      text,
    })
  }

  async function synthesizeAll(initialEngine: VoiceoverBeatsEngine) {
    let activeEngine: VoiceoverBeatsEngine = initialEngine
    const exhaustedEngines = new Set<VoiceoverBeatsEngine>()
    const sampleText = allBeatText
    let voice = resolveVoiceoverBeatsVoice(activeEngine, spec, locale, creatorVoiceOverride ?? flags.voice, sampleText)
    console.log(`[voiceover-beats] ${id}: ${spec.beats.length} beats, engine=${activeEngine}, voice=${voice}`)
    const clips: { file: string; start: number; words: CaptionWord[] }[] = []
    let overruns = 0

    for (const [i, beat] of spec.beats.entries()) {
      const beatKey = `beat-${String(i + 1).padStart(2, "0")}`
      const file = join(workDir, `${beatKey}.mp3`)
      const hash = hashForBeat(activeEngine, voice, beat.text)
      const cached = beatCache[beatKey]
      const canReuse = !force && cached?.hash === hash && isValidClip(file) && Boolean(cached.words)

      let words: ClipWords
      if (canReuse && cached?.words) {
        words = cached.words
      } else {
        try {
          const reported = await runEngine(activeEngine, beat.text, file, voice)
          words = reported.length
            ? { source: activeEngine === "elevenlabs" ? "elevenlabs" : "edge", words: reported }
            : { source: "estimate", words: estimateWords(beat.text, file, locale) }
          beatCache[beatKey] = { hash, words }
          persistCache()
        } catch (err) {
          const shouldFallback =
            allowFallback &&
            (activeEngine === "edge" || activeEngine === "local" || isQuotaOrRateLimitError(err))
          const fallbacks = shouldFallback
            ? resolveTtsFallbackChain(activeEngine, VALID_BEATS_ENGINES).filter(
                (e) => e !== "say" && !exhaustedEngines.has(e)
              )
            : []
          if (fallbacks.length === 0) throw err

          exhaustedEngines.add(activeEngine)
          console.warn(
            `  [voiceover-beats] beat ${i + 1} hit limit/failure on ${activeEngine} (${err instanceof Error ? err.message : err}). Trying fallback chain: ${fallbacks.join(" -> ")}`
          )
          let succeeded = false
          let lastErr: unknown = err
          for (const fbEngine of fallbacks) {
            const fbVoice = resolveVoiceoverBeatsVoice(fbEngine, spec, locale, undefined, beat.text)
            const fbHash = hashForBeat(fbEngine, fbVoice, beat.text)
            try {
              const reported = await runEngine(fbEngine, beat.text, file, fbVoice)
              activeEngine = fbEngine
              voice = fbVoice
              words = reported.length
                ? { source: fbEngine === "elevenlabs" ? "elevenlabs" : "edge", words: reported }
                : { source: "estimate", words: estimateWords(beat.text, file, locale) }
              beatCache[beatKey] = { hash: fbHash, words }
              persistCache()
              succeeded = true
              console.warn(`  [voiceover-beats] switched fallback -> ${fbEngine} (${fbVoice})`)
              break
            } catch (fbErr) {
              lastErr = fbErr
              if (isQuotaOrRateLimitError(fbErr) || fbEngine === "edge") {
                exhaustedEngines.add(fbEngine)
              }
              console.warn(`  [voiceover-beats] fallback ${fbEngine} failed: ${fbErr instanceof Error ? fbErr.message : fbErr}`)
            }
          }
          if (!succeeded) throw lastErr
        }
      }

      writeSidecar(file, words!)
      const len = probe(file)
      const slotEnd = (spec.beats[i + 1]?.start ?? spec.duration) - gap
      const slot = slotEnd - beat.start
      const flag = len > slot ? "  ⚠ OVERRUNS SLOT" : ""
      if (len > slot) overruns++
      console.log(
        `  beat ${i + 1}${canReuse ? " (cached)" : ""}: ${beat.start.toFixed(1)}s → ends ${(beat.start + len).toFixed(2)}s (clip ${len.toFixed(2)}s / slot ${slot.toFixed(2)}s), ${words!.words.length} words (${words!.source})${flag}`
      )
      clips.push({ file, start: beat.start, words: words!.words })
    }
    persistCache()
    return { clips, overruns }
  }

  const result = await synthesizeAll(engine)

  const { clips, overruns } = result

  // Place every clip at its start time, mix (no level normalisation), and trim to the video length.
  const inputs = clips.flatMap((c) => ["-i", c.file])
  const delays = clips.map((c, i) => `[${i}:a]adelay=${Math.round(c.start * 1000)}:all=1[a${i}]`).join(";")
  const mix = `${clips.map((_, i) => `[a${i}]`).join("")}amix=inputs=${clips.length}:normalize=0,apad,atrim=0:${spec.duration}[out]`
  const publicVoice = join(root, "public", files.voice)
  const targetVoice = files.projectDir ? join(files.projectDir, files.voice) : publicVoice
  execFileSync("ffmpeg", ["-y", "-v", "error", ...inputs, "-filter_complex", `${delays};${mix}`, "-map", "[out]", "-ar", "48000", "-b:a", "128k", targetVoice])
  if (files.projectDir) {
    try {
      unlinkSync(publicVoice)
    } catch {}
    copyFileSync(targetVoice, publicVoice)
  }
  console.log(`Wrote ${targetVoice} (${probe(targetVoice).toFixed(2)}s)`)

  const captions = buildTrack(
    locale,
    clips.map((c, i) => ({ start: c.start, until: spec.beats[i + 1]?.start ?? spec.duration, words: c.words }))
  )
  const publicCaptions = join(root, "public", files.captions)
  const targetCaptions = files.projectDir ? join(files.projectDir, files.captions) : publicCaptions
  writeFileSync(targetCaptions, JSON.stringify(captions, null, 2))
  if (files.projectDir) {
    try {
      unlinkSync(publicCaptions)
    } catch {}
    copyFileSync(targetCaptions, publicCaptions)
  }
  console.log(`Wrote ${targetCaptions} (${captions.words.length} words)`)
  if (overruns) {
    console.error(`${overruns} clip(s) run longer than their slot. Shorten that text or move the next beat's start.`)
    process.exit(2)
  }
  process.exit(0)
}

if (import.meta.main) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err)
    process.exit(1)
  })
}
