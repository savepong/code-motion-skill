// bun run music <id>: generates a background music track (public/<id>-music.mp3 and projects/<id>/<id>-music.mp3)
// matched to the video's duration, with automatic looping/fading and -18 LUFS normalization so it sits cleanly
// under VideoCanvas.tsx's word-level voiceover ducking and audio-polish.ts.
//
// Free & paid providers:
//   - procedural  (FREE, offline, <1s): deterministic stereo synth matching the 9 lib/sound.js presets
//   - acestep     (FREE, local AI, MIT/Apache-2.0): local ACE-Step 1.5 REST API (uv run acestep-api on :8001)
//   - acestep-hf  (FREE, cloud ZeroGPU, MIT/Apache-2.0): Hugging Face ACE-Step Gradio Space over REST
//   - lyria       (Paid): Google Gemini API lyria-3.5 / lyria-3-clip-preview (GEMINI_API_KEY or gemini-api CLI)
//   - elevenlabs  (Paid): ElevenLabs Music API with exact music_length_ms & force_instrumental (ELEVENLABS_API_KEY)
//   - auto        (default): local ACE-Step if running -> acestep-hf if configured -> lyria -> elevenlabs -> procedural
//
// Reads optional src/videos/<id>/music.json or projects/<id>/music.json:
//   {
//     "provider": "auto",
//     "prompt": "Warm lo-fi documentary instrumental bed, muted electric piano, soft boom-bap groove",
//     "preset": "lofi",
//     "instrumental": true,
//     "lyrics": "",
//     "bpm": 78,
//     "duration": 32.3,
//     "loop": true,
//     "seed": 42,
//     "targetLufs": -18
//   }
//
// Flags:
//   --provider auto|procedural|acestep|acestep-hf|lyria|elevenlabs
//   --preset pad|pulse|chip|lofi|tech|noir|doc|cinematic|upbeat
//   --prompt "<text>"   --lyrics "<text>"   --instrumental | --vocal
//   --duration <sec>    --bpm <num>         --seed <val>
//   --loop              --lufs <num>        --out <filename.mp3>
//   --acestep-url <url> --hf-space <id>     --model <name>
//   --force             --dry-run           --help
import { execFileSync, spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { copyFileSync, existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { basename, join } from "node:path"
import { probeDurationSec } from "./audio-polish"
import {
  PROCEDURAL_PRESETS,
  synthesizeProceduralMusic,
  writeStereoWav,
  type ProceduralPreset,
} from "./music-synth"
import { resolveProjectDir, stripAspectSuffix } from "./project-paths"
import { loadSocialEnv, parseArgs } from "./social-utils"

export type MusicProvider = "auto" | "procedural" | "acestep" | "acestep-hf" | "lyria" | "elevenlabs"
export type ConcreteMusicProvider = Exclude<MusicProvider, "auto">

export interface MusicSpec {
  provider?: MusicProvider
  prompt?: string
  preset?: ProceduralPreset
  instrumental?: boolean
  lyrics?: string
  bpm?: number
  duration?: number
  loop?: boolean
  seed?: number | string
  targetLufs?: number
  output?: string
  chords?: string[][]
  acestep?: {
    url?: string
    steps?: number
    thinking?: boolean
    apiKey?: string
  }
  acestepHf?: {
    space?: string
    apiName?: string
  }
  lyria?: {
    model?: string
  }
  elevenlabs?: {
    model?: string
  }
}

export interface ResolvedMusicSpec {
  provider: MusicProvider
  prompt: string
  preset: ProceduralPreset
  instrumental: boolean
  lyrics: string
  bpm?: number
  duration: number
  loop: boolean
  seed: number | string
  targetLufs: number
  output: string
  chords?: string[][]
  acestepUrl: string
  acestepSteps: number
  acestepThinking: boolean
  acestepApiKey?: string
  hfSpace: string
  hfApiName?: string
  lyriaModel: string
  elevenlabsModel: string
}

const VALID_PROVIDERS = new Set<MusicProvider>([
  "auto",
  "procedural",
  "acestep",
  "acestep-hf",
  "lyria",
  "elevenlabs",
])
const VALID_PRESETS = new Set<string>(PROCEDURAL_PRESETS)

export function inferPresetFromContext(prompt = "", videoId = ""): ProceduralPreset {
  const hay = `${videoId} ${prompt}`.toLowerCase()
  if (/\b(noir|ghost|horror|dark|eerie|thriller|mystery|isan|haunt|shadow)\b/.test(hay)) return "noir"
  if (/\b(lofi|lo-fi|chill|study|cozy|coffee|jazz|rhodes|boom-bap)\b/.test(hay)) return "lofi"
  if (/\b(cinematic|cinema|epic|orchestral|orchestra|trailer|war|wwii|dramatic|heroic)\b/.test(hay)) return "cinematic"
  if (/\b(doc|documentary|journalism|journal|editorial|map|suez|gdp|economy|news|report|explainer|explain|science|history)\b/.test(hay)) return "doc"
  if (/\b(chip|chiptune|8-bit|8bit|retro|crt|arcade|pixel|game)\b/.test(hay)) return "chip"
  if (/\b(upbeat|pop|tiktok|reels|reel|fun|happy|bright|energetic|launch|intro)\b/.test(hay)) return "upbeat"
  if (/\b(tech|cyber|cyberpunk|neon|code|coding|ai|flutter|dev|saas|hud|synth|future)\b/.test(hay)) return "tech"
  if (/\b(pulse|drive|driving|beat|rhythm)\b/.test(hay)) return "pulse"
  return "lofi"
}

export function inferDurationFromDir(dir: string | null): number | undefined {
  if (!dir || !existsSync(dir)) return undefined
  const narrationPath = join(dir, "narration.json")
  if (existsSync(narrationPath)) {
    try {
      const parsed = JSON.parse(readFileSync(narrationPath, "utf8")) as { duration?: unknown }
      if (typeof parsed.duration === "number" && Number.isFinite(parsed.duration) && parsed.duration > 0) {
        return parsed.duration
      }
    } catch {}
  }
  for (const fname of ["timing.js", "visuals.js"]) {
    const fpath = join(dir, fname)
    if (!existsSync(fpath)) continue
    try {
      const src = readFileSync(fpath, "utf8")
      const totalMatch = src.match(/\b(?:TOTAL|DURATION|duration)\s*[:=]\s*(\d+(?:\.\d+)?)/)
      if (totalMatch) {
        const val = Number(totalMatch[1])
        if (Number.isFinite(val) && val >= 2 && val <= 3600) return val
      }
    } catch {}
  }
  return undefined
}

export function parseMusicSpec(raw: unknown): MusicSpec {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("music.json must be a JSON object")
  }
  const obj = raw as Record<string, unknown>
  if (obj.provider !== undefined) {
    if (typeof obj.provider !== "string" || !VALID_PROVIDERS.has(obj.provider as MusicProvider)) {
      throw new Error(`music.json: unsupported provider "${String(obj.provider)}"`)
    }
  }
  if (obj.preset !== undefined) {
    if (typeof obj.preset !== "string" || !VALID_PRESETS.has(obj.preset)) {
      throw new Error(`music.json: unsupported preset "${String(obj.preset)}" (expected ${PROCEDURAL_PRESETS.join(", ")})`)
    }
  }
  if (obj.duration !== undefined && (typeof obj.duration !== "number" || !Number.isFinite(obj.duration) || obj.duration <= 0)) {
    throw new Error("music.json: 'duration' must be a positive number")
  }
  if (obj.bpm !== undefined && (typeof obj.bpm !== "number" || !Number.isFinite(obj.bpm) || obj.bpm < 30 || obj.bpm > 260)) {
    throw new Error("music.json: 'bpm' must be between 30 and 260")
  }
  return obj as MusicSpec
}

export function resolveMusicSpec(
  videoId: string,
  fileSpec: MusicSpec,
  flags: Record<string, string | boolean>,
  inferredDuration?: number,
  env: Record<string, string | undefined> = process.env
): ResolvedMusicSpec {
  const baseId = stripAspectSuffix(videoId)
  const rawProvider = (typeof flags.provider === "string" ? flags.provider : fileSpec.provider ?? "auto").trim().toLowerCase()
  if (!VALID_PROVIDERS.has(rawProvider as MusicProvider)) {
    throw new Error(`Unsupported --provider "${rawProvider}" (expected ${[...VALID_PROVIDERS].join(", ")})`)
  }
  const prompt = (typeof flags.prompt === "string" ? flags.prompt : fileSpec.prompt ?? "").trim()
  const rawPreset = typeof flags.preset === "string" ? flags.preset.trim().toLowerCase() : fileSpec.preset
  if (rawPreset !== undefined && !VALID_PRESETS.has(rawPreset)) {
    throw new Error(`Unsupported --preset "${rawPreset}" (expected ${PROCEDURAL_PRESETS.join(", ")})`)
  }
  const preset: ProceduralPreset = (rawPreset as ProceduralPreset | undefined) ?? inferPresetFromContext(prompt, baseId)

  const durationFlag = typeof flags.duration === "string" ? Number(flags.duration) : undefined
  const duration =
    durationFlag && Number.isFinite(durationFlag) && durationFlag > 0
      ? durationFlag
      : fileSpec.duration ?? inferredDuration ?? 30

  const bpmFlag = typeof flags.bpm === "string" ? Number(flags.bpm) : undefined
  const bpm = bpmFlag && Number.isFinite(bpmFlag) && bpmFlag > 0 ? bpmFlag : fileSpec.bpm

  const instrumental =
    flags.vocal === true || flags.vocal === "true"
      ? false
      : flags.instrumental === true || flags.instrumental === "true"
        ? true
        : fileSpec.instrumental ?? true

  const lyrics = typeof flags.lyrics === "string" ? flags.lyrics : fileSpec.lyrics ?? ""
  const loop = flags.loop === true || flags.loop === "true" ? true : Boolean(fileSpec.loop)
  const seed = typeof flags.seed === "string" ? flags.seed : fileSpec.seed ?? 42
  const lufsFlag = typeof flags.lufs === "string" ? Number(flags.lufs) : undefined
  const targetLufs =
    lufsFlag !== undefined && Number.isFinite(lufsFlag) ? lufsFlag : fileSpec.targetLufs ?? -18

  const rawOut = typeof flags.out === "string" ? flags.out.trim() : fileSpec.output?.trim()
  const output = rawOut ? basename(rawOut) : `${baseId}-music.mp3`

  const acestepUrl = (
    (typeof flags["acestep-url"] === "string" ? flags["acestep-url"] : undefined) ??
    fileSpec.acestep?.url ??
    env.ACESTEP_URL ??
    "http://127.0.0.1:8001"
  ).replace(/\/+$/, "")

  const hfSpace = (
    (typeof flags["hf-space"] === "string" ? flags["hf-space"] : undefined) ??
    fileSpec.acestepHf?.space ??
    env.ACESTEP_HF_SPACE ??
    "ACE-Step/ACE-Step"
  ).trim()

  const modelFlag = typeof flags.model === "string" ? flags.model.trim() : undefined
  const lyriaModel = modelFlag ?? fileSpec.lyria?.model ?? (duration <= 30 ? "lyria-3-clip-preview" : "lyria-3.5")
  const elevenlabsModel = modelFlag ?? fileSpec.elevenlabs?.model ?? "music_v1"

  const effectivePrompt =
    prompt ||
    `${preset} instrumental background music bed for a ${Math.round(duration)}-second motion graphics video, clean mix, no vocals`

  return {
    provider: rawProvider as MusicProvider,
    prompt: effectivePrompt,
    preset,
    instrumental,
    lyrics,
    bpm,
    duration,
    loop,
    seed,
    targetLufs,
    output,
    chords: fileSpec.chords,
    acestepUrl,
    acestepSteps: fileSpec.acestep?.steps ?? 8,
    acestepThinking: fileSpec.acestep?.thinking ?? false,
    acestepApiKey: fileSpec.acestep?.apiKey ?? env.ACESTEP_API_KEY,
    hfSpace,
    hfApiName: fileSpec.acestepHf?.apiName,
    lyriaModel,
    elevenlabsModel,
  }
}

export function resolveAutoProvider(probe: {
  acestepHealthy: boolean
  hfSpaceConfigured: boolean
  hasGeminiKey: boolean
  hasElevenLabsKey: boolean
}): ConcreteMusicProvider {
  if (probe.acestepHealthy) return "acestep"
  if (probe.hfSpaceConfigured) return "acestep-hf"
  if (probe.hasGeminiKey) return "lyria"
  if (probe.hasElevenLabsKey) return "elevenlabs"
  return "procedural"
}

export function hashMusicRequest(provider: ConcreteMusicProvider, spec: ResolvedMusicSpec): string {
  const key = JSON.stringify({
    provider,
    prompt: spec.prompt,
    preset: spec.preset,
    instrumental: spec.instrumental,
    lyrics: spec.lyrics,
    bpm: spec.bpm ?? null,
    duration: Number(spec.duration.toFixed(3)),
    loop: spec.loop,
    seed: spec.seed,
    targetLufs: spec.targetLufs,
    chords: spec.chords ?? null,
    lyriaModel: provider === "lyria" ? spec.lyriaModel : null,
    elevenlabsModel: provider === "elevenlabs" ? spec.elevenlabsModel : null,
    hfSpace: provider === "acestep-hf" ? spec.hfSpace : null,
    acestepSteps: provider === "acestep" ? spec.acestepSteps : null,
    acestepThinking: provider === "acestep" ? spec.acestepThinking : null,
  })
  return createHash("sha256").update(key).digest("hex").slice(0, 16)
}

export function buildMusicPostProcessArgs(
  inputPath: string,
  outputPath: string,
  opts: { duration: number; sourceDuration?: number; loop: boolean; targetLufs: number }
): string[] {
  const dur = Math.max(0.5, Number(opts.duration.toFixed(3)))
  const needsLoop = typeof opts.sourceDuration === "number" && opts.sourceDuration > 0.5 && opts.sourceDuration + 0.15 < dur
  const fadeIn = opts.loop ? 0.08 : 0.12
  const fadeOut = opts.loop ? 0.2 : Math.min(1.2, dur * 0.2)
  const outStart = Math.max(fadeIn, Number((dur - fadeOut).toFixed(3)))

  const filters = [
    `atrim=0:${dur}`,
    `asetpts=PTS-STARTPTS`,
    `afade=t=in:st=0:d=${fadeIn}`,
    `afade=t=out:st=${outStart}:d=${fadeOut}`,
    `loudnorm=I=${opts.targetLufs}:TP=-1.5:LRA=11`,
  ]

  const args = ["-y", "-v", "error"]
  if (needsLoop) {
    args.push("-stream_loop", "-1")
  }
  args.push(
    "-i",
    inputPath,
    "-t",
    String(dur),
    "-af",
    filters.join(","),
    "-ar",
    "48000",
    "-ac",
    "2",
    "-c:a",
    "libmp3lame",
    "-b:a",
    "192k",
    outputPath
  )
  return args
}

export function spaceIdToBaseUrl(space: string): string {
  if (/^https?:\/\//i.test(space)) return space.replace(/\/+$/, "")
  const slug = space
    .trim()
    .toLowerCase()
    .replace(/\//g, "-")
    .replace(/[^a-z0-9-]/g, "-")
  return `https://${slug}.hf.space`
}

async function checkAceStepHealth(baseUrl: string): Promise<boolean> {
  try {
    const res = await fetch(`${baseUrl}/health`, { signal: AbortSignal.timeout(1500) })
    return res.ok
  } catch {
    return false
  }
}

function isSameOriginUrl(targetUrl: string, baseUrl: string): boolean {
  try {
    return new URL(targetUrl).origin === new URL(baseUrl).origin
  } catch {
    return false
  }
}

async function generateWithAceStepLocal(spec: ResolvedMusicSpec, rawPath: string): Promise<void> {
  const headers: Record<string, string> = { "Content-Type": "application/json" }
  if (spec.acestepApiKey) headers.Authorization = `Bearer ${spec.acestepApiKey}`

  const body: Record<string, unknown> = {
    prompt: spec.prompt,
    lyrics: spec.instrumental ? "[Instrumental]" : spec.lyrics,
    audio_duration: Number(spec.duration.toFixed(1)),
    instrumental: spec.instrumental,
    audio_format: "mp3",
    inference_steps: spec.acestepSteps,
    thinking: spec.acestepThinking,
    batch_size: 1,
  }
  if (spec.bpm) body.bpm = Math.round(spec.bpm)
  if (typeof spec.seed === "number" || /^\d+$/.test(String(spec.seed))) {
    body.seed = Number(spec.seed)
    body.use_random_seed = false
  }

  const submit = await fetch(`${spec.acestepUrl}/release_task`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  })
  if (!submit.ok) {
    throw new Error(`ACE-Step /release_task failed (${submit.status}): ${await submit.text()}`)
  }
  const submitJson = (await submit.json()) as { data?: { task_id?: string }; task_id?: string }
  const taskId = submitJson.data?.task_id ?? submitJson.task_id
  if (!taskId) {
    throw new Error(`ACE-Step /release_task did not return a task_id: ${JSON.stringify(submitJson)}`)
  }

  console.log(`ACE-Step local task queued: ${taskId} (polling ${spec.acestepUrl})...`)
  const deadline = Date.now() + 25 * 60 * 1000
  let audioPathOrUrl: string | undefined
  let lastProgress = ""

  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 2000))
    const poll = await fetch(`${spec.acestepUrl}/query_result`, {
      method: "POST",
      headers,
      body: JSON.stringify({ task_id_list: [taskId], task_id: taskId }),
    })
    if (!poll.ok) continue
    const pollJson = (await poll.json()) as { data?: unknown }
    const items = Array.isArray(pollJson.data) ? pollJson.data : pollJson.data ? [pollJson.data] : []
    const item = items[0] as Record<string, unknown> | undefined
    if (!item) continue
    if (typeof item.progress_text === "string" && item.progress_text && item.progress_text !== lastProgress) {
      lastProgress = item.progress_text
      console.log(`  [ACE-Step] ${lastProgress}`)
    }
    const status = Number(item.status ?? 0)
    if (status === 2) {
      throw new Error(`ACE-Step generation failed for task ${taskId}: ${JSON.stringify(item)}`)
    }
    if (status === 1) {
      if (typeof item.audio_url === "string") {
        audioPathOrUrl = item.audio_url
      } else if (typeof item.result === "string") {
        try {
          const parsed = JSON.parse(item.result) as Array<{ file?: string; url?: string }>
          audioPathOrUrl = parsed[0]?.file ?? parsed[0]?.url
        } catch {}
      } else if (Array.isArray(item.result)) {
        const first = item.result[0] as { file?: string; url?: string } | undefined
        audioPathOrUrl = first?.file ?? first?.url
      }
      break
    }
  }

  if (!audioPathOrUrl) {
    throw new Error(`ACE-Step task ${taskId} did not produce an audio URL before timeout`)
  }

  const downloadUrl = /^https?:\/\//i.test(audioPathOrUrl)
    ? audioPathOrUrl
    : audioPathOrUrl.startsWith("/")
      ? `${spec.acestepUrl}${audioPathOrUrl}`
      : `${spec.acestepUrl}/v1/audio?path=${encodeURIComponent(audioPathOrUrl)}`

  const audioRes = await fetch(
    downloadUrl,
    isSameOriginUrl(downloadUrl, spec.acestepUrl) ? { headers } : undefined
  )
  if (!audioRes.ok) {
    throw new Error(`Failed to download ACE-Step audio from ${downloadUrl} (${audioRes.status})`)
  }
  writeFileSync(rawPath, Buffer.from(await audioRes.arrayBuffer()))
}

async function generateWithAceStepHf(spec: ResolvedMusicSpec, rawPath: string): Promise<void> {
  const baseUrl = spaceIdToBaseUrl(spec.hfSpace)
  const headers: Record<string, string> = { "Content-Type": "application/json" }
  const hfToken = process.env.HF_TOKEN ?? process.env.HUGGINGFACE_TOKEN
  if (hfToken) headers.Authorization = `Bearer ${hfToken}`

  // Discover Gradio endpoint signature dynamically so we adapt cleanly to Space updates
  const infoRes = await fetch(`${baseUrl}/gradio_api/info`, { headers })
  if (!infoRes.ok) {
    throw new Error(
      `Hugging Face Space ${spec.hfSpace} (${baseUrl}) is unreachable (${infoRes.status}). Set ACESTEP_HF_SPACE or use --provider procedural / acestep.`
    )
  }
  const info = (await infoRes.json()) as {
    named_endpoints?: Record<string, { parameters?: Array<{ parameter_name?: string; parameter_default?: unknown }> }>
  }
  const endpoints = info.named_endpoints ?? {}
  const endpointName =
    spec.hfApiName ??
    Object.keys(endpoints).find((k) => /generate|text2music|__call__|predict/i.test(k)) ??
    Object.keys(endpoints)[0]

  if (!endpointName) {
    throw new Error(`No callable Gradio endpoints found on Space ${spec.hfSpace}`)
  }

  const params = endpoints[endpointName]?.parameters ?? []
  const data = params.map((p) => {
    const n = (p.parameter_name ?? "").toLowerCase()
    if (n.includes("duration") || n.includes("length")) return Math.min(240, Math.max(10, Math.round(spec.duration)))
    if (n === "prompt" || n.includes("tag") || n.includes("caption")) return spec.prompt
    if (n.includes("lyric")) return spec.instrumental ? "[inst]" : spec.lyrics
    if (n.includes("instrument")) return spec.instrumental
    if (n.includes("seed") && typeof p.parameter_default === "number") return Number(spec.seed) || 42
    return p.parameter_default ?? null
  })

  const callSlug = endpointName.replace(/^\/+/, "")
  const callRes = await fetch(`${baseUrl}/gradio_api/call/${callSlug}`, {
    method: "POST",
    headers,
    body: JSON.stringify({ data }),
  })
  if (!callRes.ok) {
    throw new Error(`HF Space call failed (${callRes.status}): ${await callRes.text()}`)
  }
  const { event_id: eventId } = (await callRes.json()) as { event_id?: string }
  if (!eventId) {
    throw new Error("HF Space did not return a Gradio event_id")
  }

  console.log(`ACE-Step HF Space (${spec.hfSpace}) queued: ${eventId}...`)
  const streamRes = await fetch(`${baseUrl}/gradio_api/call/${callSlug}/${eventId}`, { headers })
  if (!streamRes.ok) {
    throw new Error(`HF Space SSE stream failed (${streamRes.status})`)
  }
  const sseText = await streamRes.text()
  const lines = sseText.split(/\r?\n/)
  let completePayload: string | undefined
  for (let i = 0; i < lines.length; i++) {
    if (lines[i]?.trim() === "event: error") {
      throw new Error(`HF Space returned error: ${lines[i + 1] ?? "unknown"}`)
    }
    if (lines[i]?.trim() === "event: complete" && lines[i + 1]?.startsWith("data:")) {
      completePayload = lines[i + 1]!.slice(5).trim()
    }
  }
  if (!completePayload) {
    throw new Error(`HF Space stream ended without a complete event`)
  }

  const outputs = JSON.parse(completePayload) as unknown[]
  let audioUrl: string | undefined
  for (const out of outputs) {
    if (typeof out === "string" && /\.(mp3|wav|flac|ogg)(\?|$)/i.test(out)) {
      audioUrl = out
      break
    }
    if (out && typeof out === "object") {
      const rec = out as { url?: string; path?: string }
      if (typeof rec.url === "string") {
        audioUrl = rec.url
        break
      }
      if (typeof rec.path === "string") {
        audioUrl = `${baseUrl}/gradio_api/file=${rec.path}`
        break
      }
    }
  }
  if (!audioUrl) {
    throw new Error(`Could not find audio file URL in HF Space output: ${completePayload.slice(0, 300)}`)
  }

  const audioRes = await fetch(
    audioUrl,
    isSameOriginUrl(audioUrl, baseUrl) ? { headers } : undefined
  )
  if (!audioRes.ok) {
    throw new Error(`Failed to download HF Space audio (${audioRes.status})`)
  }
  writeFileSync(rawPath, Buffer.from(await audioRes.arrayBuffer()))
}

async function generateWithLyria(spec: ResolvedMusicSpec, rawPath: string): Promise<void> {
  const apiKey = process.env.GEMINI_API_KEY
  const prompt = spec.instrumental
    ? `${spec.prompt}. Strictly instrumental, no vocals or singing.${spec.bpm ? ` Tempo around ${spec.bpm} BPM.` : ""}`
    : `${spec.prompt}${spec.lyrics ? `\n\nLyrics:\n${spec.lyrics}` : ""}`

  if (apiKey) {
    const res = await fetch("https://generativelanguage.googleapis.com/v1/interactions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        model: spec.lyriaModel,
        input: prompt,
      }),
    })
    if (!res.ok) {
      throw new Error(`Gemini Lyria API error (${res.status}): ${await res.text()}`)
    }
    const json = (await res.json()) as {
      output_audio?: { data?: string }
      outputs?: Array<{ type?: string; data?: string }>
      steps?: Array<{ content?: Array<{ type?: string; data?: string }> }>
    }
    let b64 = json.output_audio?.data
    if (!b64 && Array.isArray(json.outputs)) {
      b64 = json.outputs.find((o) => o.type === "audio" && typeof o.data === "string")?.data
    }
    if (!b64 && Array.isArray(json.steps)) {
      for (const s of json.steps) {
        const hit = s.content?.find((c) => c.type === "audio" && typeof c.data === "string")
        if (hit?.data) b64 = hit.data
      }
    }
    if (!b64) {
      throw new Error(`Gemini Lyria response did not include audio data`)
    }
    writeFileSync(rawPath, Buffer.from(b64, "base64"))
    return
  }

  // Fallback to installed gemini-api CLI (uses OS keychain credentials if configured)
  const cli = spawnSync("gemini-api", ["music", prompt, "-m", spec.lyriaModel, "--out", rawPath], {
    encoding: "utf8",
  })
  if (cli.status !== 0) {
    throw new Error(
      `Lyria requires GEMINI_API_KEY in .env or configured gemini-api CLI: ${(cli.stderr || cli.stdout || "").trim()}`
    )
  }
}

async function generateWithElevenLabs(spec: ResolvedMusicSpec, rawPath: string): Promise<void> {
  const apiKey = process.env.ELEVENLABS_API_KEY
  if (!apiKey) {
    throw new Error("ElevenLabs Music requires ELEVENLABS_API_KEY in .env")
  }
  const lengthMs = Math.min(300_000, Math.max(3_000, Math.round(spec.duration * 1000)))
  const res = await fetch("https://api.elevenlabs.io/v1/music", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "xi-api-key": apiKey,
    },
    body: JSON.stringify({
      prompt: spec.prompt,
      music_length_ms: lengthMs,
      model_id: spec.elevenlabsModel,
      force_instrumental: spec.instrumental,
    }),
  })
  if (!res.ok) {
    throw new Error(`ElevenLabs Music API error (${res.status}): ${await res.text()}`)
  }
  writeFileSync(rawPath, Buffer.from(await res.arrayBuffer()))
}

function generateProcedural(spec: ResolvedMusicSpec, rawPath: string): void {
  const rendered = synthesizeProceduralMusic({
    preset: spec.preset,
    duration: spec.duration,
    bpm: spec.bpm,
    chords: spec.chords,
    seed: spec.seed,
  })
  writeStereoWav(rawPath, rendered.left, rendered.right, rendered.sampleRate)
}

function printHelp() {
  console.log(`Usage: bun run music <id> [options]

Generates a normalized, duration-matched music bed for a video (public/<id>-music.mp3).

Providers:
  auto         (default) local ACE-Step -> HF Space (if set) -> Lyria -> ElevenLabs -> procedural
  procedural   FREE offline deterministic stereo synth (9 presets: ${PROCEDURAL_PRESETS.join(", ")})
  acestep      FREE local ACE-Step 1.5 REST server (run scripts/setup-acestep.sh, then uv run acestep-api)
  acestep-hf   FREE Hugging Face ZeroGPU Space (ACE-Step/ACE-Step)
  lyria        Google Gemini API lyria-3.5 / lyria-3-clip-preview (GEMINI_API_KEY)
  elevenlabs   ElevenLabs Music API (ELEVENLABS_API_KEY)

Options:
  --provider <name>   Override provider (auto|procedural|acestep|acestep-hf|lyria|elevenlabs)
  --preset <name>     Procedural preset (${PROCEDURAL_PRESETS.join("|")})
  --prompt "<text>"   Text prompt for AI music generation
  --lyrics "<text>"   Optional lyrics (use with --vocal)
  --instrumental      Force instrumental / no vocals (default: true)
  --vocal             Allow vocals
  --duration <sec>    Target length in seconds (auto-read from narration.json / timing.js)
  --bpm <num>         Tempo in BPM
  --loop              Optimize micro-fades for seamless infinite short-form loops
  --seed <val>        Deterministic seed (default: 42)
  --lufs <num>        Target loudness in LUFS before ducking (default: -18)
  --out <file.mp3>    Output filename (default: <id>-music.mp3)
  --acestep-url <url> Local ACE-Step server URL (default: http://127.0.0.1:8001)
  --hf-space <id>     Hugging Face Space ID (default: ACE-Step/ACE-Step)
  --force             Ignore cache and regenerate
  --dry-run           Print resolved plan without generating audio`)
}

async function main() {
  const { flags, positional } = parseArgs(process.argv.slice(2))
  if (flags.help === true || flags.h === true) {
    printHelp()
    return
  }
  const id = positional[0]
  if (!id) {
    printHelp()
    process.exit(1)
  }

  const root = join(import.meta.dir, "..")
  loadSocialEnv(root)

  const baseId = stripAspectSuffix(id)
  const projectDir = resolveProjectDir(root, id)
  const exampleDir = join(root, "src/videos", baseId)
  const targetDir = projectDir ?? (existsSync(exampleDir) ? exampleDir : null)

  let fileSpec: MusicSpec = {}
  const specCandidates = [
    targetDir ? join(targetDir, "music.json") : null,
    join(root, "src/videos", id, "music.json"),
  ].filter((p): p is string => Boolean(p))

  for (const candidate of specCandidates) {
    if (existsSync(candidate)) {
      fileSpec = parseMusicSpec(JSON.parse(readFileSync(candidate, "utf8")))
      break
    }
  }

  const inferredDuration = inferDurationFromDir(targetDir)
  const spec = resolveMusicSpec(id, fileSpec, flags, inferredDuration)

  let provider: ConcreteMusicProvider
  if (spec.provider === "auto") {
    const acestepHealthy = await checkAceStepHealth(spec.acestepUrl)
    provider = resolveAutoProvider({
      acestepHealthy,
      hfSpaceConfigured: Boolean(process.env.ACESTEP_HF_SPACE || fileSpec.acestepHf?.space),
      hasGeminiKey: Boolean(process.env.GEMINI_API_KEY),
      hasElevenLabsKey: Boolean(process.env.ELEVENLABS_API_KEY),
    })
  } else {
    provider = spec.provider
  }

  const publicDir = join(root, "public")
  mkdirSync(publicDir, { recursive: true })
  const publicOut = join(publicDir, spec.output)
  const projectOut = projectDir ? join(projectDir, spec.output) : null
  const cachePath = join(targetDir ?? publicDir, ".music-cache.json")
  const reqHash = hashMusicRequest(provider, spec)

  if (flags["dry-run"] === true) {
    console.log(
      JSON.stringify(
        {
          id,
          provider,
          preset: spec.preset,
          prompt: spec.prompt,
          duration: spec.duration,
          bpm: spec.bpm ?? null,
          instrumental: spec.instrumental,
          loop: spec.loop,
          targetLufs: spec.targetLufs,
          output: publicOut,
          projectCopy: projectOut,
          cacheHash: reqHash,
        },
        null,
        2
      )
    )
    return
  }

  if (flags.force !== true && existsSync(publicOut) && existsSync(cachePath)) {
    try {
      const cache = JSON.parse(readFileSync(cachePath, "utf8")) as Record<string, { hash?: string }>
      if (cache[spec.output]?.hash === reqHash) {
        if (projectOut && !existsSync(projectOut)) copyFileSync(publicOut, projectOut)
        console.log(`Cached music up-to-date (${provider}): ${publicOut}`)
        return
      }
    } catch {}
  }

  const tmpExt = provider === "procedural" ? "wav" : "mp3"
  const rawTmp = join(tmpdir(), `code-motion-music-${baseId}-${reqHash}.${tmpExt}`)

  console.log(
    `Generating ${spec.duration.toFixed(1)}s music for "${id}" via ${provider}${provider === "procedural" ? ` (preset: ${spec.preset})` : ""}...`
  )

  try {
    if (provider === "procedural") {
      generateProcedural(spec, rawTmp)
    } else if (provider === "acestep") {
      await generateWithAceStepLocal(spec, rawTmp)
    } else if (provider === "acestep-hf") {
      await generateWithAceStepHf(spec, rawTmp)
    } else if (provider === "lyria") {
      await generateWithLyria(spec, rawTmp)
    } else if (provider === "elevenlabs") {
      await generateWithElevenLabs(spec, rawTmp)
    }

    const sourceDuration = probeDurationSec(rawTmp)
    const ffArgs = buildMusicPostProcessArgs(rawTmp, publicOut, {
      duration: spec.duration,
      sourceDuration,
      loop: spec.loop,
      targetLufs: spec.targetLufs,
    })
    execFileSync("ffmpeg", ffArgs, { stdio: "inherit" })

    if (projectOut) {
      copyFileSync(publicOut, projectOut)
    }

    let cache: Record<string, unknown> = {}
    if (existsSync(cachePath)) {
      try {
        cache = JSON.parse(readFileSync(cachePath, "utf8")) as Record<string, unknown>
      } catch {}
    }
    cache[spec.output] = {
      hash: reqHash,
      provider,
      preset: spec.preset,
      duration: spec.duration,
      updatedAt: new Date().toISOString(),
    }
    writeFileSync(cachePath, JSON.stringify(cache, null, 2) + "\n")

    const finalDur = probeDurationSec(publicOut)
    console.log(
      `Ready: ${publicOut}${projectOut ? ` (+ ${projectOut})` : ""} (${finalDur ? finalDur.toFixed(2) : spec.duration.toFixed(2)}s, ${spec.targetLufs} LUFS)`
    )
    console.log(`Wire into visuals.js: music: "${spec.output}", musicVolume: 0.42, duckVolume: 0.14`)
  } finally {
    try {
      unlinkSync(rawTmp)
    } catch {}
  }
}

if (import.meta.main) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err))
    process.exit(1)
  })
}
