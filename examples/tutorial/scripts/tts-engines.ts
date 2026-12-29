// Shared high-quota TTS providers (Google Cloud Text-to-Speech Chirp 3: HD, OpenAI gpt-4o-mini-tts,
// and self-hosted local OpenAI-compatible TTS servers like F5-TTS-TH-V2 / mlx-audio),
// ElevenLabs 429 retry helper, SHA-256 beat cache hashing, and smart fallback chain resolution.
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { unlinkSync, writeFileSync } from "node:fs"
import { parseRetryDelayMs } from "./gemini-tts"

export const DEFAULT_GCP_TTS_VOICE_EN = "en-US-Chirp3-HD-Kore"
export const DEFAULT_GCP_TTS_VOICE_TH = "th-TH-Chirp3-HD-Kore"
export const DEFAULT_OPENAI_TTS_MODEL = "gpt-4o-mini-tts"
export const DEFAULT_OPENAI_TTS_VOICE = "coral"
export const DEFAULT_LOCAL_TTS_URL = "http://127.0.0.1:8880/v1"
export const DEFAULT_LOCAL_TTS_MODEL = "auto"
export const DEFAULT_LOCAL_TTS_VOICE = "default"
export const DEFAULT_TTS_FETCH_TIMEOUT_MS = 60_000

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"])

export interface GcpTtsConfig {
  voice?: string
  languageCode?: string
  speakingRate?: number
  pitch?: number
}

export interface OpenAiTtsConfig {
  voice?: string
  model?: string
  speed?: number
  instructions?: string
}

export interface GcpTtsOptions extends GcpTtsConfig {
  text: string
  out: string
  apiKey?: string
  accessToken?: string
  projectId?: string
  timeoutMs?: number
}

export interface OpenAiTtsOptions extends OpenAiTtsConfig {
  text: string
  out: string
  apiKey?: string
  baseUrl?: string
  timeoutMs?: number
}

export interface LocalTtsConfig {
  url?: string
  voice?: string
  model?: string
  speed?: number
  refAudio?: string
  refText?: string
}

export interface LocalTtsOptions extends LocalTtsConfig {
  text: string
  out: string
  apiKey?: string
  env?: NodeJS.ProcessEnv
  timeoutMs?: number
}

export function hasThaiScript(text: string): boolean {
  return /[\u0E00-\u0E7F]/.test(text)
}

export function inferGcpLanguageCode(voice?: string, explicitLang?: string, sampleText?: string): string {
  if (explicitLang?.trim()) return explicitLang.trim()
  if (voice?.trim()) {
    const m = /^([a-z]{2,3}-[A-Z]{2})\b/.exec(voice.trim())
    if (m) return m[1]
  }
  if (sampleText && hasThaiScript(sampleText)) return "th-TH"
  return "en-US"
}

export function resolveDefaultGcpVoice(
  locale?: string,
  sampleText?: string,
  env: NodeJS.ProcessEnv = process.env
): string {
  const lc = (locale ?? "").trim().toLowerCase()
  if (lc.startsWith("th") || (sampleText && hasThaiScript(sampleText))) {
    return env.GCP_TTS_VOICE_TH?.trim() || DEFAULT_GCP_TTS_VOICE_TH
  }
  return env.GCP_TTS_VOICE_EN?.trim() || DEFAULT_GCP_TTS_VOICE_EN
}

export function buildGcpTtsRequest(opts: {
  text: string
  voice?: string
  languageCode?: string
  speakingRate?: number
  pitch?: number
}) {
  const voiceName = opts.voice?.trim() || resolveDefaultGcpVoice(opts.languageCode, opts.text)
  const languageCode = inferGcpLanguageCode(voiceName, opts.languageCode, opts.text)
  const audioConfig: Record<string, unknown> = {
    audioEncoding: "MP3",
  }
  if (typeof opts.speakingRate === "number" && Number.isFinite(opts.speakingRate) && opts.speakingRate > 0) {
    audioConfig.speakingRate = Math.min(4.0, Math.max(0.25, opts.speakingRate))
  }
  // Chirp 3: HD voices do not accept pitch adjustments on GCP TTS; only attach pitch for non-Chirp voices.
  if (
    typeof opts.pitch === "number" &&
    Number.isFinite(opts.pitch) &&
    !/chirp/i.test(voiceName)
  ) {
    audioConfig.pitch = Math.min(20, Math.max(-20, opts.pitch))
  }

  return {
    url: "https://texttospeech.googleapis.com/v1/text:synthesize",
    voice: voiceName,
    languageCode,
    body: {
      input: { text: opts.text },
      voice: {
        languageCode,
        name: voiceName,
      },
      audioConfig,
    },
  }
}

export function buildOpenAiTtsRequest(opts: {
  text: string
  voice?: string
  model?: string
  speed?: number
  instructions?: string
  baseUrl?: string
}) {
  const model = opts.model?.trim() || process.env.OPENAI_TTS_MODEL?.trim() || DEFAULT_OPENAI_TTS_MODEL
  const voice = opts.voice?.trim() || process.env.OPENAI_TTS_VOICE?.trim() || DEFAULT_OPENAI_TTS_VOICE
  const base = (opts.baseUrl?.trim() || process.env.OPENAI_BASE_URL?.trim() || "https://api.openai.com/v1").replace(/\/+$/, "")
  const body: Record<string, unknown> = {
    model,
    voice,
    input: opts.text,
    response_format: "mp3",
  }
  if (typeof opts.speed === "number" && Number.isFinite(opts.speed) && opts.speed > 0) {
    body.speed = Math.min(4.0, Math.max(0.25, opts.speed))
  }
  if (opts.instructions?.trim() && /gpt-4o-mini-tts/i.test(model)) {
    body.instructions = opts.instructions.trim()
  }
  return {
    url: `${base}/audio/speech`,
    model,
    voice,
    body,
  }
}

export function buildLocalTtsRequest(opts: {
  text: string
  url?: string
  voice?: string
  model?: string
  speed?: number
  refAudio?: string
  refText?: string
  env?: NodeJS.ProcessEnv
}) {
  const env = opts.env ?? process.env
  const rawBase = (opts.url?.trim() || env.LOCAL_TTS_URL?.trim() || DEFAULT_LOCAL_TTS_URL).replace(/\/+$/, "")
  let parsed: URL
  try {
    parsed = new URL(rawBase)
  } catch {
    throw new Error(`Invalid Local TTS URL "${rawBase}". Expected an http:// or https:// URL.`)
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(
      `Unsupported Local TTS URL protocol "${parsed.protocol}". Expected http: or https:.`
    )
  }
  const allowRemote = ["1", "true"].includes((env.LOCAL_TTS_ALLOW_REMOTE ?? "").trim().toLowerCase())
  if (!allowRemote && !LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error(
      `Refusing non-loopback Local TTS URL "${parsed.origin}" (set LOCAL_TTS_ALLOW_REMOTE=1 to allow remote self-hosted TTS servers).`
    )
  }

  const endpoint = /\/audio\/speech$/i.test(rawBase)
    ? rawBase
    : /\/v1$/i.test(rawBase)
      ? `${rawBase}/audio/speech`
      : `${rawBase}/v1/audio/speech`
  const model = opts.model?.trim() || env.LOCAL_TTS_MODEL?.trim() || DEFAULT_LOCAL_TTS_MODEL
  const voice = opts.voice?.trim() || env.LOCAL_TTS_VOICE?.trim() || DEFAULT_LOCAL_TTS_VOICE
  const body: Record<string, unknown> = {
    model,
    voice,
    input: opts.text,
    response_format: "mp3",
  }
  if (typeof opts.speed === "number" && Number.isFinite(opts.speed) && opts.speed > 0) {
    body.speed = Math.min(4.0, Math.max(0.25, opts.speed))
  }
  if (opts.refAudio?.trim()) body.ref_audio = opts.refAudio.trim()
  if (opts.refText?.trim()) body.ref_text = opts.refText.trim()
  return {
    url: endpoint,
    model,
    voice,
    body,
  }
}

export function hasLocalTtsCredentials(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.LOCAL_TTS_URL?.trim())
}

export function hasGcpTtsCredentials(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(
    env.GOOGLE_CLOUD_TTS_API_KEY?.trim() ||
      env.GCP_TTS_API_KEY?.trim() ||
      env.GOOGLE_CLOUD_ACCESS_TOKEN?.trim()
  )
}

export function hasOpenAiTtsCredentials(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.OPENAI_API_KEY?.trim())
}

export function hasPaxaTtsCredentials(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.PAXALABS_API_KEY?.trim() || env.PAXA_API_KEY?.trim())
}

export function hasElevenLabsCredentials(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.ELEVENLABS_API_KEY?.trim())
}

export function hasGeminiTtsCredentials(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.GEMINI_API_KEY?.trim() || env.GOOGLE_API_KEY?.trim())
}

export type AnyTtsEngine = "edge" | "elevenlabs" | "paxa" | "gemini" | "gcp" | "openai" | "local" | "say"

export function isEngineConfigured(engine: AnyTtsEngine, env: NodeJS.ProcessEnv = process.env): boolean {
  switch (engine) {
    case "gcp":
      return hasGcpTtsCredentials(env)
    case "openai":
      return hasOpenAiTtsCredentials(env)
    case "paxa":
      return hasPaxaTtsCredentials(env)
    case "elevenlabs":
      return hasElevenLabsCredentials(env)
    case "gemini":
      return hasGeminiTtsCredentials(env)
    case "local":
      return hasLocalTtsCredentials(env)
    case "edge":
    case "say":
      return true
  }
}

export function isQuotaOrRateLimitError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase()
  return (
    /\b429\b|\b402\b/.test(msg) ||
    msg.includes("quota") ||
    msg.includes("rate limit") ||
    msg.includes("rate_limit") ||
    msg.includes("too many requests") ||
    msg.includes("insufficient") ||
    msg.includes("credit") ||
    msg.includes("exceeded") ||
    msg.includes("resource_exhausted")
  )
}

const DEFAULT_FALLBACK_ORDER: AnyTtsEngine[] = ["gcp", "paxa", "openai", "elevenlabs", "gemini", "local", "edge"]
// When primary is free self-hosted "local", fall back to free "edge" first so an offline local server
// never silently bills paid cloud TTS APIs unless the user explicitly sets TTS_FALLBACK_CHAIN.
const LOCAL_PRIMARY_FALLBACK_ORDER: AnyTtsEngine[] = ["edge", "gcp", "paxa", "openai", "elevenlabs", "gemini"]

export function normalizeTtsEngineAlias(raw: string): string {
  const s = raw.trim().toLowerCase()
  if (s === "google-cloud" || s === "chirp3") return "gcp"
  if (s === "openai-tts") return "openai"
  if (s === "self-hosted" || s === "selfhosted" || s === "f5-tts" || s === "mlx") return "local"
  return s
}

/**
 * Resolves the ordered list of fallback TTS engines after `primary`.
 * Respects `TTS_FALLBACK_CHAIN` (e.g. "local,paxa,gcp,edge" or "paxa -> gcp -> local -> edge")
 * and filters to engines that are both supported by the caller and have credentials configured.
 */
export function resolveTtsFallbackChain<T extends AnyTtsEngine>(
  primary: T,
  allowed: readonly T[],
  env: NodeJS.ProcessEnv = process.env
): T[] {
  const allowedSet = new Set<string>(allowed)
  const rawEnv = env.TTS_FALLBACK_CHAIN?.trim()
  const parsed: string[] = rawEnv
    ? rawEnv
        .split(/[,>|;\s]+/)
        .map((s) => s.replace(/^-+$/, "").trim().toLowerCase())
        .filter((s) => s.length > 0 && s !== "->")
    : primary === "local"
      ? LOCAL_PRIMARY_FALLBACK_ORDER
      : DEFAULT_FALLBACK_ORDER

  const out: T[] = []
  const seen = new Set<string>([primary])
  for (const item of parsed) {
    const normalized = normalizeTtsEngineAlias(item)
    if (seen.has(normalized)) continue
    if (!allowedSet.has(normalized)) continue
    if (!isEngineConfigured(normalized as AnyTtsEngine, env)) continue
    seen.add(normalized)
    out.push(normalized as T)
  }
  return out
}

export function buildBeatCacheHash(fields: Record<string, string | number | undefined>): string {
  const sorted: Record<string, string | number> = {}
  for (const k of Object.keys(fields).sort()) {
    const v = fields[k]
    sorted[k] = v === undefined ? "" : v
  }
  return createHash("sha256").update(JSON.stringify(sorted)).digest("hex").slice(0, 16)
}

export async function synthesizeGcpClip(opts: GcpTtsOptions): Promise<void> {
  const apiKey = opts.apiKey?.trim() || process.env.GOOGLE_CLOUD_TTS_API_KEY?.trim() || process.env.GCP_TTS_API_KEY?.trim()
  const accessToken = opts.accessToken?.trim() || process.env.GOOGLE_CLOUD_ACCESS_TOKEN?.trim()
  const projectId = opts.projectId?.trim() || process.env.GOOGLE_CLOUD_PROJECT?.trim()
  if (!apiKey && !accessToken) {
    throw new Error(
      "Google Cloud TTS credentials missing. Set GOOGLE_CLOUD_TTS_API_KEY (or GCP_TTS_API_KEY) or GOOGLE_CLOUD_ACCESS_TOKEN in .env."
    )
  }

  const { url, body, voice } = buildGcpTtsRequest(opts)
  const headers: Record<string, string> = { "Content-Type": "application/json" }
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`
    if (projectId) headers["X-Goog-User-Project"] = projectId
  } else if (apiKey) {
    headers["X-Goog-Api-Key"] = apiKey
  }

  const maxAttempts = 4
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TTS_FETCH_TIMEOUT_MS
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    })

    if (res.ok) {
      const data = (await res.json()) as { audioContent?: string }
      if (!data.audioContent) {
        throw new Error(`Google Cloud TTS (${voice}) returned empty audioContent`)
      }
      writeFileSync(opts.out, Buffer.from(data.audioContent, "base64"))
      return
    }

    const errText = await res.text()
    if ((res.status === 429 || res.status >= 500) && attempt < maxAttempts) {
      const parsedMs = parseRetryDelayMs(res.headers.get("retry-after"), errText)
      const waitMs = Math.min(Math.max(parsedMs ?? 2_000 * attempt, 1_000), 30_000)
      console.warn(
        `  [gcp-tts] HTTP ${res.status} (attempt ${attempt}/${maxAttempts}), waiting ${(waitMs / 1000).toFixed(1)}s...`
      )
      await new Promise((r) => setTimeout(r, waitMs))
      continue
    }

    throw new Error(`Google Cloud TTS (${voice}) ${res.status}: ${errText.slice(0, 500)}`)
  }
}

export async function synthesizeOpenAiClip(opts: OpenAiTtsOptions): Promise<void> {
  const apiKey = opts.apiKey?.trim() || process.env.OPENAI_API_KEY?.trim()
  if (!apiKey) {
    throw new Error("OPENAI_API_KEY is not set in .env.")
  }

  const { url, body, model } = buildOpenAiTtsRequest(opts)
  const maxAttempts = 4
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TTS_FETCH_TIMEOUT_MS
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    })

    if (res.ok) {
      writeFileSync(opts.out, Buffer.from(await res.arrayBuffer()))
      return
    }

    const errText = await res.text()
    // Fail fast on insufficient_quota so fallback chain switches immediately instead of retrying
    if (res.status === 429 && /insufficient_quota|billing/i.test(errText)) {
      throw new Error(`OpenAI TTS (${model}) 429 quota exceeded: ${errText.slice(0, 400)}`)
    }
    if ((res.status === 429 || res.status >= 500) && attempt < maxAttempts) {
      const parsedMs = parseRetryDelayMs(res.headers.get("retry-after"), errText)
      const waitMs = Math.min(Math.max(parsedMs ?? 2_500 * attempt, 1_000), 30_000)
      console.warn(
        `  [openai-tts] HTTP ${res.status} (attempt ${attempt}/${maxAttempts}), waiting ${(waitMs / 1000).toFixed(1)}s...`
      )
      await new Promise((r) => setTimeout(r, waitMs))
      continue
    }

    throw new Error(`OpenAI TTS (${model}) ${res.status}: ${errText.slice(0, 500)}`)
  }
}

function writeAudioResponseToMp3(audioBuf: Buffer, contentType: string, out: string): void {
  const ct = contentType.toLowerCase()
  const looksLikeWav =
    ct.includes("wav") ||
    ct.includes("riff") ||
    (audioBuf.length >= 4 && audioBuf.subarray(0, 4).toString("ascii") === "RIFF")
  if (!looksLikeWav && (ct.includes("mpeg") || ct.includes("mp3") || !ct.includes("audio/"))) {
    writeFileSync(out, audioBuf)
    return
  }
  const tmpPath = `${out}.local-tmp.wav`
  writeFileSync(tmpPath, audioBuf)
  try {
    execFileSync("ffmpeg", ["-y", "-v", "error", "-i", tmpPath, "-ar", "24000", "-ac", "1", "-b:a", "96k", out])
  } finally {
    try {
      unlinkSync(tmpPath)
    } catch {
      // ignore temp cleanup errors
    }
  }
}

export async function synthesizeLocalClip(opts: LocalTtsOptions): Promise<void> {
  const env = opts.env ?? process.env
  const { url, body, model } = buildLocalTtsRequest({ ...opts, env })
  let apiKey = opts.apiKey?.trim() || ""
  if (!apiKey && env.LOCAL_TTS_API_KEY?.trim()) {
    if (!opts.url?.trim()) {
      apiKey = env.LOCAL_TTS_API_KEY.trim()
    } else if (env.LOCAL_TTS_URL?.trim()) {
      try {
        if (new URL(url).origin === new URL(env.LOCAL_TTS_URL.trim()).origin) {
          apiKey = env.LOCAL_TTS_API_KEY.trim()
        }
      } catch {
        // Ignore invalid env.LOCAL_TTS_URL and do not forward credentials
      }
    }
  }
  if (!apiKey) apiKey = "local"
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiKey}`,
  }

  const maxAttempts = 3
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TTS_FETCH_TIMEOUT_MS
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let res: Response
    try {
      res = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      throw new Error(
        `Local TTS server unreachable at ${url} (${msg}). Start it with \`bun run tts:local\` (or \`bash scripts/setup-local-tts.sh --start\`).`
      )
    }

    if (res.ok) {
      const buf = Buffer.from(await res.arrayBuffer())
      if (buf.length < 128) {
        throw new Error(`Local TTS (${model}) returned empty audio response`)
      }
      writeAudioResponseToMp3(buf, res.headers.get("content-type") || "audio/mpeg", opts.out)
      return
    }

    const errText = await res.text()
    if ((res.status === 429 || res.status >= 500) && attempt < maxAttempts) {
      const waitMs = 1_500 * attempt
      console.warn(`  [local-tts] HTTP ${res.status} (attempt ${attempt}/${maxAttempts}), retrying in ${(waitMs / 1000).toFixed(1)}s...`)
      await new Promise((r) => setTimeout(r, waitMs))
      continue
    }
    throw new Error(`Local TTS (${model}) ${res.status}: ${errText.slice(0, 500)}`)
  }
}

/**
 * Shared ElevenLabs POST helper with 429/5xx retry backoff (fails fast on 402/quota_exceeded
 * so callers can immediately fall back to another configured TTS engine).
 */
export async function fetchElevenLabsWithRetry(
  url: string,
  apiKey: string,
  payload: Record<string, unknown>,
  accept?: string,
  timeoutMs = DEFAULT_TTS_FETCH_TIMEOUT_MS
): Promise<Response> {
  const headers: Record<string, string> = {
    "xi-api-key": apiKey,
    "Content-Type": "application/json",
  }
  if (accept) headers.Accept = accept

  const maxAttempts = 4
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (res.ok) return res

    const errText = await res.text()
    if (res.status === 402 || /quota_exceeded|character_limit|exceeds your quota/i.test(errText)) {
      throw new Error(`ElevenLabs ${res.status} (quota/plan limit): ${errText.slice(0, 400)}`)
    }
    if ((res.status === 429 || res.status >= 500) && attempt < maxAttempts) {
      const parsedMs = parseRetryDelayMs(res.headers.get("retry-after"), errText)
      const waitMs = Math.min(Math.max(parsedMs ?? 2_500 * attempt, 1_000), 30_000)
      console.warn(
        `  [elevenlabs] HTTP ${res.status} (attempt ${attempt}/${maxAttempts}), waiting ${(waitMs / 1000).toFixed(1)}s...`
      )
      await new Promise((r) => setTimeout(r, waitMs))
      continue
    }
    throw new Error(`ElevenLabs ${res.status}: ${errText.slice(0, 400)}`)
  }
  throw new Error("ElevenLabs request failed after retries")
}

// ============================================================================
// Creator Voice Preset (YouTube YPP authenticity: own voice clone > stock Edge TTS)
// ============================================================================

export interface CreatorVoicePreset {
  engine: "local" | "elevenlabs" | "gcp" | "openai"
  voice: string
  model?: string
  localUrl?: string
  refAudio?: string
  refText?: string
  source: string
}

/**
 * Resolves the creator's own voice preset for `--preset creator` / `--engine creator`.
 * Priority:
 *   1. Local zero-shot voice clone (`CREATOR_VOICE_REF_AUDIO` / `LOCAL_TTS_URL` via F5-TTS-TH-V2 or mlx-audio)
 *   2. ElevenLabs creator voice clone (`CREATOR_ELEVENLABS_VOICE_ID` + `ELEVENLABS_API_KEY`)
 *   3. Google Cloud Chirp 3: HD (`GOOGLE_CLOUD_TTS_API_KEY`)
 *   4. OpenAI steerable TTS (`OPENAI_API_KEY`)
 */
export function resolveCreatorVoicePreset(opts?: {
  locale?: string
  sampleText?: string
  env?: NodeJS.ProcessEnv
}): CreatorVoicePreset {
  const env = opts?.env ?? process.env
  const isThai =
    (opts?.locale ?? "").trim().toLowerCase().startsWith("th") ||
    Boolean(opts?.sampleText && hasThaiScript(opts.sampleText))

  const rawExplicit = env.CREATOR_VOICE_ENGINE?.trim()
  const explicit = rawExplicit ? normalizeTtsEngineAlias(rawExplicit) : ""
  const supportedCreatorEngines = new Set(["local", "elevenlabs", "gcp", "openai"])
  if (explicit && !supportedCreatorEngines.has(explicit)) {
    throw new Error(
      `Unsupported CREATOR_VOICE_ENGINE "${rawExplicit}". Expected local, elevenlabs, gcp, or openai.`
    )
  }
  const hasLocalRef = Boolean(env.CREATOR_VOICE_REF_AUDIO?.trim())
  const hasLocalUrl = Boolean(env.LOCAL_TTS_URL?.trim())
  const hasElevenCreator = Boolean(env.CREATOR_ELEVENLABS_VOICE_ID?.trim()) && hasElevenLabsCredentials(env)
  const hasGcp = hasGcpTtsCredentials(env)
  const hasOpenAi = hasOpenAiTtsCredentials(env)

  const pick =
    explicit === "local" || explicit === "elevenlabs" || explicit === "gcp" || explicit === "openai"
      ? explicit
      : hasLocalRef
        ? "local"
        : hasElevenCreator
          ? "elevenlabs"
          : hasLocalUrl
            ? "local"
            : hasGcp
              ? "gcp"
              : hasOpenAi
                ? "openai"
                : null

  if (pick === "local") {
    return {
      engine: "local",
      voice: env.CREATOR_VOICE_NAME?.trim() || env.LOCAL_TTS_VOICE?.trim() || "creator",
      model: env.LOCAL_TTS_MODEL?.trim() || DEFAULT_LOCAL_TTS_MODEL,
      localUrl: env.LOCAL_TTS_URL?.trim() || DEFAULT_LOCAL_TTS_URL,
      refAudio: env.CREATOR_VOICE_REF_AUDIO?.trim(),
      refText: env.CREATOR_VOICE_REF_TEXT?.trim(),
      source: hasLocalRef ? "local voice clone (CREATOR_VOICE_REF_AUDIO)" : "local TTS server (LOCAL_TTS_URL)",
    }
  }

  if (pick === "elevenlabs") {
    const voiceId = env.CREATOR_ELEVENLABS_VOICE_ID?.trim()
    if (!voiceId) {
      throw new Error(
        `CREATOR_VOICE_ENGINE=elevenlabs requires CREATOR_ELEVENLABS_VOICE_ID in .env.`
      )
    }
    if (!hasElevenLabsCredentials(env)) {
      throw new Error(
        `CREATOR_VOICE_ENGINE=elevenlabs requires ELEVENLABS_API_KEY in .env.`
      )
    }
    return {
      engine: "elevenlabs",
      voice: voiceId,
      model: env.CREATOR_ELEVENLABS_MODEL?.trim() || (isThai ? "eleven_v3" : "eleven_multilingual_v2"),
      source: "ElevenLabs creator voice clone (CREATOR_ELEVENLABS_VOICE_ID)",
    }
  }

  if (pick === "gcp") {
    const voice =
      env.CREATOR_VOICE_NAME?.trim() || resolveDefaultGcpVoice(opts?.locale, opts?.sampleText, env)
    return {
      engine: "gcp",
      voice,
      model: /chirp3/i.test(voice) ? "chirp3-hd" : "gcp-tts",
      source: "Google Cloud Chirp 3: HD fallback",
    }
  }

  if (pick === "openai") {
    return {
      engine: "openai",
      voice: env.CREATOR_VOICE_NAME?.trim() || env.OPENAI_TTS_VOICE?.trim() || DEFAULT_OPENAI_TTS_VOICE,
      model: env.OPENAI_TTS_MODEL?.trim() || DEFAULT_OPENAI_TTS_MODEL,
      source: "OpenAI gpt-4o-mini-tts fallback",
    }
  }

  throw new Error(
    `No creator voice preset configured. Set one of the following in .env:\n` +
    `  1) Local voice clone ($0): CREATOR_VOICE_REF_AUDIO=/path/to/your-voice.wav (plus optional CREATOR_VOICE_REF_TEXT & \`bun run tts:local\`)\n` +
    `  2) ElevenLabs voice clone: CREATOR_ELEVENLABS_VOICE_ID=<your-cloned-voice-id> + ELEVENLABS_API_KEY\n` +
    `  3) High-quality cloud TTS: GOOGLE_CLOUD_TTS_API_KEY or OPENAI_API_KEY`
  )
}
