// bun run voiceover <id>: one TTS clip per beat, each placed at its beat start, mixed into
// public/<id>-voice.mp3 trimmed to the video length. Narration can't drift or run past the end.
//
// Reads src/videos/<id>/narration.json (or projects/<id>/narration.json):
//   {
//     engine?: "edge" | "elevenlabs" | "paxa" | "gemini",
//     voice?, rate?, pitch?, gap?, duration,
//     cast?: {
//       [speaker]: string | {
//         engine?, voice?, rate?, pitch?, volume?, effect?,
//         elevenlabs?: { voice?, model? },
//         paxa?: { voice?, model?, speed? },
//         gemini?: { voice?, model?, style?, languageCode? }
//       }
//     },
//     beats: [{ start, text, speaker?, engine?, voice?, rate?, pitch?, volume?, effect?, elevenlabs?, paxa?, gemini? }],
//     elevenlabs?: { voice?, model? },
//     paxa?: { voice?, model?, speed? },
//     gemini?: { voice?, model?, style?, languageCode? }
//   }
//
// Supports seven engines:
//   - edge: free Microsoft Edge TTS (default unless spec.engine or --engine is set)
//   - elevenlabs: ElevenLabs API via ELEVENLABS_API_KEY (use eleven_v3 for Thai; auto-retries 429/5xx)
//   - paxa: Paxa Labs API via PAXALABS_API_KEY (native Thai/Isan/multilingual voices)
//   - gemini: Google Gemini TTS via GEMINI_API_KEY (free tier supported; default model gemini-3.8-flash-tts)
//   - gcp: Google Cloud TTS Chirp 3: HD via GOOGLE_CLOUD_TTS_API_KEY (1M chars/mo free, 200 RPM)
//   - openai: OpenAI TTS via OPENAI_API_KEY (gpt-4o-mini-tts, 50-500 RPM, steerable Thai/EN)
//   - local: Self-hosted local OpenAI-compatible TTS via LOCAL_TTS_URL (F5-TTS-TH-V2 + mlx-audio, $0 unlimited)
// Flags override the file: --engine edge|elevenlabs|paxa|gemini|gcp|openai|local, --voice, --model, --force, --captions, --no-fallback.
import { execFileSync } from "node:child_process"
import { copyFileSync, createWriteStream, existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts"
import {
  DEFAULT_GEMINI_TTS_MODEL,
  DEFAULT_GEMINI_TTS_VOICE,
  type GeminiTtsConfig,
  synthesizeGeminiClip,
} from "./gemini-tts"
import { validatePathSlug } from "./narration"
import { resolveProjectDir, stripAspectSuffix } from "./project-paths"
import { loadSocialEnv, parseArgs } from "./social-utils"
import {
  buildBeatCacheHash,
  DEFAULT_LOCAL_TTS_MODEL,
  DEFAULT_LOCAL_TTS_VOICE,
  DEFAULT_OPENAI_TTS_MODEL,
  DEFAULT_OPENAI_TTS_VOICE,
  fetchElevenLabsWithRetry,
  type GcpTtsConfig,
  inferGcpLanguageCode,
  isQuotaOrRateLimitError,
  type LocalTtsConfig,
  normalizeTtsEngineAlias,
  type OpenAiTtsConfig,
  resolveCreatorVoicePreset,
  resolveDefaultGcpVoice,
  resolveTtsFallbackChain,
  synthesizeGcpClip,
  synthesizeLocalClip,
  synthesizeOpenAiClip,
} from "./tts-engines"

export type VoiceEngine = "edge" | "elevenlabs" | "paxa" | "gemini" | "gcp" | "openai" | "local"
export const VALID_VOICE_ENGINES: readonly VoiceEngine[] = ["edge", "elevenlabs", "paxa", "gemini", "gcp", "openai", "local"]
export type VoiceEffect = "ghost" | "whisper" | "phone" | "echo"

export const EFFECT_FILTERS: Record<VoiceEffect, string> = {
  ghost: "highpass=f=220,lowpass=f=3200,aecho=0.8:0.7:70|160:0.45|0.28,volume=1.15",
  whisper: "highpass=f=450,lowpass=f=4500,aecho=0.8:0.5:45:0.25,volume=0.95",
  phone: "highpass=f=300,lowpass=f=3000,acompressor=threshold=-18dB:ratio=4",
  echo: "aecho=0.8:0.8:120|260:0.4|0.22",
}

export interface CastProfile {
  engine?: VoiceEngine
  voice?: string
  rate?: string
  pitch?: string
  volume?: string
  effect?: VoiceEffect
  elevenlabs?: { voice?: string; model?: string }
  paxa?: { voice?: string; model?: string; speed?: number }
  gemini?: GeminiTtsConfig
  gcp?: GcpTtsConfig
  openai?: OpenAiTtsConfig
  local?: LocalTtsConfig
}

export interface NarrationBeat {
  start: number
  text: string
  speaker?: string
  engine?: VoiceEngine
  voice?: string
  rate?: string
  pitch?: string
  volume?: string
  effect?: VoiceEffect
  elevenlabs?: { voice?: string; model?: string }
  paxa?: { voice?: string; model?: string; speed?: number }
  gemini?: GeminiTtsConfig
  gcp?: GcpTtsConfig
  openai?: OpenAiTtsConfig
  local?: LocalTtsConfig
}

export interface NarrationSpec {
  engine?: VoiceEngine | "creator"
  voice?: string
  locale?: string
  rate?: string
  pitch?: string
  volume?: string
  gap?: number
  duration: number
  cast?: Record<string, CastProfile | string>
  beats: NarrationBeat[]
  elevenlabs?: { voice?: string; model?: string }
  paxa?: { voice?: string; model?: string; speed?: number }
  gemini?: GeminiTtsConfig
  gcp?: GcpTtsConfig
  openai?: OpenAiTtsConfig
  local?: LocalTtsConfig
}

export interface ResolvedBeatVoice {
  engine: VoiceEngine
  speaker: string
  voice: string
  model: string
  rate?: string
  pitch?: string
  volume?: string
  speed?: number
  style?: string
  languageCode?: string
  instructions?: string
  gcpPitch?: number
  localUrl?: string
  refAudio?: string
  refText?: string
  effect?: VoiceEffect
}

export function resolveBeatVoice(
  spec: NarrationSpec,
  beat: NarrationBeat,
  defaultEngine: VoiceEngine,
  overrides?: { engine?: VoiceEngine; voice?: string; model?: string }
): ResolvedBeatVoice {
  const rawCast = beat.speaker ? spec.cast?.[beat.speaker] : undefined
  if (beat.speaker && spec.cast && rawCast === undefined) {
    throw new Error(`Unknown speaker "${beat.speaker}" (available cast: ${Object.keys(spec.cast).join(", ")})`)
  }
  const profile: CastProfile = typeof rawCast === "string" ? { voice: rawCast } : rawCast ?? {}
  const engine: VoiceEngine = overrides?.engine ?? beat.engine ?? profile.engine ?? defaultEngine
  const effect = beat.effect ?? profile.effect
  if (effect && !(effect in EFFECT_FILTERS)) {
    throw new Error(`Unsupported voice effect "${effect}" (expected ${Object.keys(EFFECT_FILTERS).join(", ")})`)
  }

  let model = ""
  let voice = ""
  if (engine === "elevenlabs") {
    model = overrides?.model ?? beat.elevenlabs?.model ?? profile.elevenlabs?.model ?? spec.elevenlabs?.model ?? "eleven_multilingual_v2"
    voice = overrides?.voice ?? beat.elevenlabs?.voice ?? profile.elevenlabs?.voice ?? spec.elevenlabs?.voice ?? "JBFqnCBsd6RMkjVDRZzb"
  } else if (engine === "paxa") {
    model = overrides?.model ?? beat.paxa?.model ?? profile.paxa?.model ?? spec.paxa?.model ?? "paxa-tts-flash-v2"
    voice = overrides?.voice ?? beat.paxa?.voice ?? profile.paxa?.voice ?? spec.paxa?.voice ?? "khanomkrok"
  } else if (engine === "gemini") {
    model =
      overrides?.model ??
      beat.gemini?.model ??
      profile.gemini?.model ??
      spec.gemini?.model ??
      process.env.GEMINI_TTS_MODEL?.trim() ??
      DEFAULT_GEMINI_TTS_MODEL
    voice =
      overrides?.voice ??
      beat.gemini?.voice ??
      profile.gemini?.voice ??
      spec.gemini?.voice ??
      DEFAULT_GEMINI_TTS_VOICE
  } else if (engine === "gcp") {
    const langHint =
      beat.gcp?.languageCode ?? profile.gcp?.languageCode ?? spec.gcp?.languageCode ?? spec.locale ?? spec.voice
    voice =
      overrides?.voice ??
      beat.gcp?.voice ??
      profile.gcp?.voice ??
      spec.gcp?.voice ??
      resolveDefaultGcpVoice(langHint, beat.text)
    model = /chirp3/i.test(voice) ? "chirp3-hd" : "gcp-tts"
  } else if (engine === "openai") {
    model =
      overrides?.model ??
      beat.openai?.model ??
      profile.openai?.model ??
      spec.openai?.model ??
      process.env.OPENAI_TTS_MODEL?.trim() ??
      DEFAULT_OPENAI_TTS_MODEL
    voice =
      overrides?.voice ??
      beat.openai?.voice ??
      profile.openai?.voice ??
      spec.openai?.voice ??
      process.env.OPENAI_TTS_VOICE?.trim() ??
      DEFAULT_OPENAI_TTS_VOICE
  } else if (engine === "local") {
    model =
      overrides?.model ??
      beat.local?.model ??
      profile.local?.model ??
      spec.local?.model ??
      process.env.LOCAL_TTS_MODEL?.trim() ??
      DEFAULT_LOCAL_TTS_MODEL
    voice =
      overrides?.voice ??
      beat.local?.voice ??
      profile.local?.voice ??
      spec.local?.voice ??
      beat.speaker ??
      process.env.LOCAL_TTS_VOICE?.trim() ??
      DEFAULT_LOCAL_TTS_VOICE
  } else {
    voice = overrides?.voice ?? beat.voice ?? profile.voice ?? spec.voice ?? "en-US-AriaNeural"
  }

  return {
    engine,
    speaker: beat.speaker ?? "default",
    voice,
    model,
    rate: beat.rate ?? profile.rate ?? spec.rate,
    pitch: beat.pitch ?? profile.pitch ?? spec.pitch,
    volume: beat.volume ?? profile.volume ?? spec.volume,
    speed:
      engine === "gcp"
        ? (beat.gcp?.speakingRate ?? profile.gcp?.speakingRate ?? spec.gcp?.speakingRate)
        : engine === "openai"
          ? (beat.openai?.speed ?? profile.openai?.speed ?? spec.openai?.speed)
          : engine === "local"
            ? (beat.local?.speed ?? profile.local?.speed ?? spec.local?.speed)
            : (beat.paxa?.speed ?? profile.paxa?.speed ?? spec.paxa?.speed),
    style: beat.gemini?.style ?? profile.gemini?.style ?? spec.gemini?.style,
    languageCode:
      engine === "gcp"
        ? inferGcpLanguageCode(
            voice,
            beat.gcp?.languageCode ?? profile.gcp?.languageCode ?? spec.gcp?.languageCode,
            beat.text
          )
        : (beat.gemini?.languageCode ?? profile.gemini?.languageCode ?? spec.gemini?.languageCode),
    instructions:
      beat.openai?.instructions ??
      profile.openai?.instructions ??
      spec.openai?.instructions ??
      beat.gemini?.style ??
      profile.gemini?.style ??
      spec.gemini?.style,
    gcpPitch: beat.gcp?.pitch ?? profile.gcp?.pitch ?? spec.gcp?.pitch,
    localUrl: beat.local?.url ?? profile.local?.url ?? spec.local?.url,
    refAudio: beat.local?.refAudio ?? profile.local?.refAudio ?? spec.local?.refAudio,
    refText: beat.local?.refText ?? profile.local?.refText ?? spec.local?.refText,
    effect,
  }
}

export function buildMixFilter(clips: { start: number; effect?: VoiceEffect }[], duration: number): string {
  const chains = clips.map((c, i) => {
    const fx = c.effect ? `${EFFECT_FILTERS[c.effect]},` : ""
    return `[${i}:a]${fx}adelay=${Math.round(c.start * 1000)}:all=1[a${i}]`
  })
  const mix = `${clips.map((_, i) => `[a${i}]`).join("")}amix=inputs=${clips.length}:normalize=0,apad,atrim=0:${duration}[out]`
  return `${chains.join(";")};${mix}`
}

async function main() {
  const { flags, positional } = parseArgs(process.argv.slice(2))
  const id = positional[0]
  if (!id || flags.help || flags.h) {
    console.log(
      "Usage: bun run voiceover <id> [--preset creator] [--engine edge|elevenlabs|paxa|gemini|gcp|openai|local|creator] [--voice <name or id>] [--model <model>] [--force] [--captions] [--no-fallback]"
    )
    process.exit(id ? 0 : 1)
  }
  validatePathSlug(id, "video id")

  const root = join(import.meta.dir, "..")
  loadSocialEnv(root)

  const projectDir = resolveProjectDir(root, id)
  const baseId = stripAspectSuffix(id)
  const candidateBuiltIn = join(root, `src/videos/${id}/narration.json`)
  const candidateBuiltInBase = join(root, `src/videos/${baseId}/narration.json`)
  const candidateProject = projectDir ? join(projectDir, "narration.json") : join(root, `../../projects/${baseId}/narration.json`)
  const specPath = existsSync(candidateBuiltIn)
    ? candidateBuiltIn
    : existsSync(candidateBuiltInBase)
      ? candidateBuiltInBase
      : candidateProject
  if (!existsSync(specPath)) {
    throw new Error(`Missing narration.json (checked ${candidateBuiltIn} and ${candidateProject})`)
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
  const presetFlag = typeof flags.preset === "string" ? flags.preset.trim().toLowerCase() : undefined
  const forcedRaw = typeof flags.engine === "string" ? flags.engine.trim().toLowerCase() : undefined
  const specRaw = typeof spec.engine === "string" ? spec.engine.trim().toLowerCase() : undefined
  const useCreatorPreset =
    presetFlag === "creator" ||
    forcedRaw === "creator" ||
    (!forcedRaw && specRaw === "creator")

  const explicitVoiceFlag = typeof flags.voice === "string" ? flags.voice : undefined
  const explicitModelFlag = typeof flags.model === "string" ? flags.model : undefined

  let creatorPreset: ReturnType<typeof resolveCreatorVoicePreset> | undefined
  if (useCreatorPreset) {
    const allBeatText = spec.beats.map((b) => b.text).join(" ")
    creatorPreset = resolveCreatorVoicePreset({
      locale: spec.locale ?? spec.voice?.slice(0, 5),
      sampleText: allBeatText,
    })
    console.log(
      `[voiceover] 🎙️ Creator voice preset active: engine=${creatorPreset.engine}, voice=${explicitVoiceFlag ?? creatorPreset.voice} (${creatorPreset.source})`
    )
    if (creatorPreset.engine === "local") {
      spec.local = {
        ...spec.local,
        url: creatorPreset.localUrl ?? spec.local?.url,
        voice: explicitVoiceFlag ?? creatorPreset.voice ?? spec.local?.voice,
        model: explicitModelFlag ?? creatorPreset.model ?? spec.local?.model,
        refAudio: creatorPreset.refAudio ?? spec.local?.refAudio,
        refText: creatorPreset.refText ?? spec.local?.refText,
      }
    } else if (creatorPreset.engine === "elevenlabs") {
      spec.elevenlabs = {
        ...spec.elevenlabs,
        voice: explicitVoiceFlag ?? creatorPreset.voice ?? spec.elevenlabs?.voice,
        model: explicitModelFlag ?? creatorPreset.model ?? spec.elevenlabs?.model,
      }
    } else if (creatorPreset.engine === "gcp") {
      spec.gcp = {
        ...spec.gcp,
        voice: explicitVoiceFlag ?? creatorPreset.voice ?? spec.gcp?.voice,
      }
    } else if (creatorPreset.engine === "openai") {
      spec.openai = {
        ...spec.openai,
        voice: explicitVoiceFlag ?? creatorPreset.voice ?? spec.openai?.voice,
        model: explicitModelFlag ?? creatorPreset.model ?? spec.openai?.model,
      }
    }
  }

  const normalizeEngine = (e?: string): VoiceEngine | undefined => {
    if (!e) return undefined
    return normalizeTtsEngineAlias(e) as VoiceEngine
  }
  const forced = useCreatorPreset ? creatorPreset!.engine : normalizeEngine(forcedRaw)
  const specEngine = specRaw === "creator" ? undefined : normalizeEngine(spec.engine)
  if (forced && !VALID_VOICE_ENGINES.includes(forced)) {
    throw new Error(`Unsupported --engine "${forced}". Expected ${VALID_VOICE_ENGINES.join(", ")}.`)
  }
  if (specEngine && !VALID_VOICE_ENGINES.includes(specEngine)) {
    throw new Error(`Unsupported spec.engine "${specEngine}". Expected ${VALID_VOICE_ENGINES.join(", ")}.`)
  }

  let defaultEngine: VoiceEngine = forced ?? specEngine ?? "edge"
  const voiceFlag = explicitVoiceFlag ?? creatorPreset?.voice
  const modelFlag = explicitModelFlag ?? creatorPreset?.model
  if (defaultEngine === "edge") {
    console.log(`[voiceover] ℹ️ Tip: Using stock Edge TTS. For monetized YouTube uploads, consider \`--preset creator\` (your own voice clone).`)
  }
  const force = Boolean(flags.force)
  const emitCaptions = Boolean(flags.captions)
  const allowFallback = !Boolean(flags["no-fallback"])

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

  const hashBeat = (resolved: ResolvedBeatVoice, text: string) =>
    buildBeatCacheHash({
      engine: resolved.engine,
      voice: resolved.voice,
      rate: resolved.rate ?? "",
      pitch: resolved.pitch ?? "",
      volume: resolved.volume ?? "",
      speed: resolved.speed ?? "",
      style: resolved.style ?? "",
      languageCode: resolved.languageCode ?? "",
      instructions: resolved.instructions ?? "",
      gcpPitch: resolved.gcpPitch ?? "",
      refAudio: resolved.refAudio ?? "",
      refText: resolved.refText ?? "",
      model: resolved.model,
      text,
    })

  const probe = (file: string) =>
    Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]).toString().trim())

  interface WordBoundary {
    word: string
    start: number
    end: number
  }

  async function edgeClip(text: string, out: string, resolved: ResolvedBeatVoice): Promise<WordBoundary[]> {
    const prosody: { rate?: string; pitch?: string; volume?: string } = {}
    if (resolved.rate) prosody.rate = resolved.rate
    if (resolved.pitch) prosody.pitch = resolved.pitch
    if (resolved.volume) prosody.volume = resolved.volume
    const hasProsody = Object.keys(prosody).length > 0

    for (let attempt = 1; attempt <= 4; attempt++) {
      try {
        const tts = new MsEdgeTTS()
        await tts.setMetadata(resolved.voice, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3, {
          wordBoundaryEnabled: emitCaptions,
        })
        const { audioStream, metadataStream } = tts.toStream(text, hasProsody ? prosody : undefined)
        const file = createWriteStream(out)
        const words: WordBoundary[] = []
        let settled = false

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

  async function elevenClip(text: string, out: string, resolved: ResolvedBeatVoice): Promise<WordBoundary[]> {
    const key = process.env.ELEVENLABS_API_KEY?.trim()
    if (!key) throw new Error("ELEVENLABS_API_KEY is not set")
    // eleven_v3 only accepts stability 0, 0.5 or 1.
    const voice_settings = resolved.model === "eleven_v3" ? { stability: 0.5 } : { stability: 0.55, similarity_boost: 0.8 }
    const res = await fetchElevenLabsWithRetry(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(resolved.voice)}`,
      key,
      { text, model_id: resolved.model, voice_settings },
      "audio/mpeg"
    )
    writeFileSync(out, Buffer.from(await res.arrayBuffer()))
    return []
  }

  async function paxaClip(text: string, out: string, resolved: ResolvedBeatVoice): Promise<WordBoundary[]> {
    const key = process.env.PAXALABS_API_KEY || process.env.PAXA_API_KEY
    if (!key) throw new Error("PAXALABS_API_KEY is not set")
    const payload: Record<string, unknown> = {
      model: resolved.model || "paxa-tts-flash-v2",
      voice: resolved.voice || "khanomkrok",
      input: text,
      response_format: "mp3",
    }
    if (typeof resolved.speed === "number") payload.speed = resolved.speed

    for (let attempt = 1; attempt <= 7; attempt++) {
      const res = await fetch("https://api.paxalabs.com/v1/audio/speech", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      if (res.ok) {
        writeFileSync(out, Buffer.from(await res.arrayBuffer()))
        // Gentle inter-request pacing to avoid hitting Paxa burst rate limits on long multi-beat scripts
        await new Promise((r) => setTimeout(r, 450))
        return []
      }
      const errText = await res.text()
      if ((res.status === 429 || res.status >= 500) && attempt < 7) {
        const retryHeader = Number(res.headers.get("retry-after") || "0")
        const waitMs = Math.max(retryHeader > 0 ? retryHeader * 1000 : 0, attempt * 3500)
        console.warn(`  [paxa] HTTP ${res.status} (attempt ${attempt}/7), waiting ${(waitMs / 1000).toFixed(1)}s before retry...`)
        await new Promise((r) => setTimeout(r, waitMs))
        continue
      }
      throw new Error(`Paxa Labs ${res.status}: ${errText}`)
    }
    return []
  }

  async function geminiClip(text: string, out: string, resolved: ResolvedBeatVoice): Promise<WordBoundary[]> {
    await synthesizeGeminiClip({
      text,
      out,
      voice: resolved.voice,
      model: resolved.model,
      style: resolved.style,
      languageCode: resolved.languageCode,
    })
    return []
  }

  async function gcpClip(text: string, out: string, resolved: ResolvedBeatVoice): Promise<WordBoundary[]> {
    await synthesizeGcpClip({
      text,
      out,
      voice: resolved.voice,
      languageCode: resolved.languageCode,
      speakingRate: resolved.speed,
      pitch: resolved.gcpPitch,
    })
    return []
  }

  async function openaiClip(text: string, out: string, resolved: ResolvedBeatVoice): Promise<WordBoundary[]> {
    await synthesizeOpenAiClip({
      text,
      out,
      voice: resolved.voice,
      model: resolved.model,
      speed: resolved.speed,
      instructions: resolved.instructions,
    })
    return []
  }

  async function localClip(text: string, out: string, resolved: ResolvedBeatVoice): Promise<WordBoundary[]> {
    await synthesizeLocalClip({
      text,
      out,
      url: resolved.localUrl,
      voice: resolved.voice,
      model: resolved.model,
      speed: resolved.speed,
      refAudio: resolved.refAudio,
      refText: resolved.refText,
    })
    return []
  }

  async function runEngineForBeat(text: string, out: string, resolved: ResolvedBeatVoice): Promise<WordBoundary[]> {
    if (resolved.engine === "elevenlabs") return elevenClip(text, out, resolved)
    if (resolved.engine === "paxa") return paxaClip(text, out, resolved)
    if (resolved.engine === "gemini") return geminiClip(text, out, resolved)
    if (resolved.engine === "gcp") return gcpClip(text, out, resolved)
    if (resolved.engine === "openai") return openaiClip(text, out, resolved)
    if (resolved.engine === "local") return localClip(text, out, resolved)
    return edgeClip(text, out, resolved)
  }

  const persistCache = () => {
    writeFileSync(cachePath, JSON.stringify(beatCache, null, 2))
  }

  const isValidClip = (file: string) => {
    if (!existsSync(file)) return false
    try {
      return probe(file) > 0
    } catch {
      return false
    }
  }

  async function makeClips(regenerate = force, allowFlags = true, overrideEngine?: VoiceEngine) {
    const castCount = spec.cast ? Object.keys(spec.cast).length : 0
    const firstResolved = resolveBeatVoice(spec, spec.beats[0], defaultEngine, {
      engine: overrideEngine ?? (allowFlags ? forced : undefined),
      voice: allowFlags ? voiceFlag : undefined,
      model: allowFlags ? modelFlag : undefined,
    })
    console.log(
      `[voiceover] ${id}: ${spec.beats.length} beats, engine=${overrideEngine ?? defaultEngine}, ${
        castCount > 0 && !(allowFlags && voiceFlag) ? `cast=${castCount} speakers` : `voice=${firstResolved.voice}`
      }${firstResolved.model ? `, model=${firstResolved.model}` : ""}`
    )

    const clips: { file: string; start: number; effect?: VoiceEffect }[] = []
    const allWords: WordBoundary[] = []
    let overruns = 0

    // Track engines that have hit quota/rate limits during this run so subsequent beats route immediately
    const exhaustedEngines = new Set<VoiceEngine>()
    const activeFallbackFor = new Map<VoiceEngine, VoiceEngine>()

    for (const [i, beat] of spec.beats.entries()) {
      let resolved = resolveBeatVoice(spec, beat, defaultEngine, {
        engine: overrideEngine ?? (allowFlags ? forced : undefined),
        voice: allowFlags ? voiceFlag : undefined,
        model: allowFlags ? modelFlag : undefined,
      })
      const rerouted = activeFallbackFor.get(resolved.engine)
      if (rerouted) {
        resolved = resolveBeatVoice(spec, beat, rerouted, { engine: rerouted })
      }

      const key = `beat-${String(i + 1).padStart(2, "0")}`
      const file = join(workDir, `${key}.mp3`)
      const hash = hashBeat(resolved, beat.text)
      const cached = beatCache[key]
      const canReuse = !regenerate && cached?.hash === hash && isValidClip(file) && (!emitCaptions || Array.isArray(cached.words))

      let words: WordBoundary[] = []
      if (canReuse) {
        words = cached?.words ?? []
      } else {
        try {
          words = await runEngineForBeat(beat.text, file, resolved)
          beatCache[key] = { hash, words }
          // Persist cache immediately after every beat so quota hits never lose already-generated clips
          persistCache()
        } catch (err) {
          const shouldFallback =
            allowFallback &&
            (resolved.engine === "edge" || resolved.engine === "local" || isQuotaOrRateLimitError(err))
          const fallbacks = shouldFallback
            ? resolveTtsFallbackChain(resolved.engine, VALID_VOICE_ENGINES).filter((e) => !exhaustedEngines.has(e))
            : []

          if (fallbacks.length === 0) {
            throw new Error(`beat ${i + 1} (${resolved.speaker}/${resolved.engine}): ${err instanceof Error ? err.message : err}`)
          }

          exhaustedEngines.add(resolved.engine)
          console.warn(
            `  [voiceover] beat ${i + 1} hit limit/failure on ${resolved.engine} (${err instanceof Error ? err.message : err}). Trying fallback chain: ${fallbacks.join(" -> ")}`
          )

          let succeeded = false
          let lastErr: unknown = err
          for (const fbEngine of fallbacks) {
            const fbResolved = resolveBeatVoice(spec, beat, fbEngine, { engine: fbEngine })
            const fbHash = hashBeat(fbResolved, beat.text)
            try {
              words = await runEngineForBeat(beat.text, file, fbResolved)
              activeFallbackFor.set(resolved.engine, fbEngine)
              resolved = fbResolved
              beatCache[key] = { hash: fbHash, words }
              persistCache()
              succeeded = true
              console.warn(`  [voiceover] switched ${resolved.speaker} fallback -> ${fbEngine} (${fbResolved.voice})`)
              break
            } catch (fbErr) {
              lastErr = fbErr
              if (isQuotaOrRateLimitError(fbErr) || fbEngine === "edge") {
                exhaustedEngines.add(fbEngine)
              }
              console.warn(`  [voiceover] fallback ${fbEngine} failed: ${fbErr instanceof Error ? fbErr.message : fbErr}`)
            }
          }
          if (!succeeded) {
            throw new Error(
              `beat ${i + 1} (${resolved.speaker}) failed across all fallback engines: ${lastErr instanceof Error ? lastErr.message : lastErr}`
            )
          }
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
      const speakerTag = beat.speaker
        ? ` [${beat.speaker}:${resolved.engine}/${resolved.voice}${resolved.effect ? `+${resolved.effect}` : ""}]`
        : ""
      console.log(`  beat ${i + 1}${speakerTag}: ${beat.start.toFixed(1)}s -> ends ${(beat.start + len).toFixed(2)}s (clip ${len.toFixed(2)}s / slot ${slot.toFixed(2)}s)${flag}`)
      clips.push({ file, start: beat.start, effect: resolved.effect })
    }

    persistCache()
    return { clips, overruns, allWords }
  }

  const result = await makeClips(force, true)
  const { clips, overruns, allWords } = result

  const inputs = clips.flatMap((c) => ["-i", c.file])
  const filterComplex = buildMixFilter(clips, spec.duration)
  const publicVoice = join(root, `public/${id}-voice.mp3`)
  const targetVoice = projectDir ? join(projectDir, `${id}-voice.mp3`) : publicVoice

  execFileSync("ffmpeg", ["-y", "-v", "error", ...inputs, "-filter_complex", filterComplex, "-map", "[out]", "-ar", "48000", "-b:a", "128k", targetVoice])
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
}

if (import.meta.main) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err)
    process.exit(1)
  })
}
