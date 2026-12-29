import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"
import {
  computeTokenEventCostUsd,
  formatTokenCount,
  mergeTokenEvents,
  readProjectTokenUsage,
  sanitizeTokenEvent,
} from "./tokens"
import type {
  AiCostProvider,
  CostLineItem,
  CostMode,
  CostRates,
  CostSummary,
  CustomCostCategory,
  CustomCostItem,
  MediaMp4,
  MusicCostProvider,
  ProjectCostBreakdown,
  ProjectCostOverride,
  ProjectRecord,
  ProjectTotals,
  TokenUsageEvent,
  VoiceCostEngine,
} from "./types"

export { COST_RATE_PRESETS } from "./types"

export const DEFAULT_COST_RATES: CostRates = {
  currency: "USD",
  thbPerUsd: 34.5,
  mode: "full",
  // TTS rates (USD per 1,000 characters — aligned to Paid Starter plans)
  edgePer1kChars: 0,
  elevenlabsPer1kChars: 0.2, // ElevenLabs Starter ($6/mo for 30K credits; Flash/Turbo auto-weighted 0.5× = $0.10/1K)
  paxaPer1kChars: 0.01, // Paxa Labs Starter ($6/mo) / Refill ($10 for 10K credits @ 10 credits/1K chars)
  geminiPer1kChars: 0.015, // Google Gemini 3.8 Flash TTS paid tier (~$0.015/1K chars)
  gcpPer1kChars: 0.03, // Google Cloud TTS Chirp 3: HD ($0 for first 1M chars/mo free tier, $0.03/1K after)
  openaiTtsPer1kChars: 0.015, // OpenAI gpt-4o-mini-tts (~$0.015/min ≈ $0.015/1K chars)
  sayPer1kChars: 0,
  // Music generation rates (USD)
  proceduralPerTrack: 0,
  acestepPerTrack: 0,
  acestepHfPerTrack: 0,
  sunoPerTrack: 0.05,
  lyriaPerMin: 0.12,
  elevenlabsMusicPerMin: 0.4,
  // AI scripting & canvas coding rates (USD per 1M tokens, blended Sonnet / Gemini Pro tier)
  aiInputPer1MTokens: 3.0,
  aiOutputPer1MTokens: 15.0,
  aiContextBaseTokens: 18_000,
  aiIterationsPerVideo: 2.5,
  // Local compute / Remotion render (USD per 1,000 rendered frames)
  renderPer1kFrames: 0.005,
}

const VALID_VOICE_ENGINES = new Set<VoiceCostEngine>(["auto", "edge", "elevenlabs", "paxa", "gemini", "gcp", "openai", "local", "say"])
const VALID_MUSIC_PROVIDERS = new Set<MusicCostProvider>([
  "auto",
  "procedural",
  "acestep",
  "acestep-hf",
  "suno",
  "lyria",
  "elevenlabs",
])
const VALID_AI_PROVIDERS = new Set<AiCostProvider>([
  "auto",
  "aipass",
  "gemini",
  "anthropic",
  "openai",
  "local-free",
])
const VALID_CUSTOM_CATEGORIES = new Set<CustomCostCategory>([
  "ads",
  "assets",
  "labor",
  "tools",
  "other",
])

function round4(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 10_000) / 10_000
}

function clampNonNeg(v: unknown, fallback: number, max = 1_000_000): number {
  const n = Number(v)
  if (!Number.isFinite(n) || n < 0) return fallback
  return Math.min(max, n)
}

export function sanitizeCostRates(raw?: Partial<CostRates> | null): CostRates {
  const base = DEFAULT_COST_RATES
  if (!raw || typeof raw !== "object") return { ...base }
  const currency = raw.currency === "THB" ? "THB" : "USD"
  const mode: CostMode = raw.mode === "api-only" ? "api-only" : "full"
  return {
    currency,
    thbPerUsd: Math.max(1, clampNonNeg(raw.thbPerUsd, base.thbPerUsd, 1000)),
    mode,
    edgePer1kChars: clampNonNeg(raw.edgePer1kChars, base.edgePer1kChars, 100),
    elevenlabsPer1kChars: clampNonNeg(raw.elevenlabsPer1kChars, base.elevenlabsPer1kChars, 100),
    paxaPer1kChars: clampNonNeg(raw.paxaPer1kChars, base.paxaPer1kChars, 100),
    geminiPer1kChars: clampNonNeg(raw.geminiPer1kChars, base.geminiPer1kChars, 100),
    gcpPer1kChars: clampNonNeg(raw.gcpPer1kChars, base.gcpPer1kChars, 100),
    openaiTtsPer1kChars: clampNonNeg(raw.openaiTtsPer1kChars, base.openaiTtsPer1kChars, 100),
    sayPer1kChars: clampNonNeg(raw.sayPer1kChars, base.sayPer1kChars, 100),
    proceduralPerTrack: clampNonNeg(raw.proceduralPerTrack, base.proceduralPerTrack, 100),
    acestepPerTrack: clampNonNeg(raw.acestepPerTrack, base.acestepPerTrack, 100),
    acestepHfPerTrack: clampNonNeg(raw.acestepHfPerTrack, base.acestepHfPerTrack, 100),
    sunoPerTrack: clampNonNeg(raw.sunoPerTrack, base.sunoPerTrack, 100),
    lyriaPerMin: clampNonNeg(raw.lyriaPerMin, base.lyriaPerMin, 100),
    elevenlabsMusicPerMin: clampNonNeg(raw.elevenlabsMusicPerMin, base.elevenlabsMusicPerMin, 100),
    aiInputPer1MTokens: clampNonNeg(raw.aiInputPer1MTokens, base.aiInputPer1MTokens, 500),
    aiOutputPer1MTokens: clampNonNeg(raw.aiOutputPer1MTokens, base.aiOutputPer1MTokens, 500),
    aiContextBaseTokens: clampNonNeg(raw.aiContextBaseTokens, base.aiContextBaseTokens, 2_000_000),
    aiIterationsPerVideo: clampNonNeg(raw.aiIterationsPerVideo, base.aiIterationsPerVideo, 50),
    renderPer1kFrames: clampNonNeg(raw.renderPer1kFrames, base.renderPer1kFrames, 100),
  }
}

export function sanitizeProjectCostOverride(
  raw?: Partial<ProjectCostOverride> | null
): ProjectCostOverride {
  if (!raw || typeof raw !== "object") return {}
  const out: ProjectCostOverride = {}
  if (raw.voiceEngine && VALID_VOICE_ENGINES.has(raw.voiceEngine)) {
    out.voiceEngine = raw.voiceEngine
  }
  if (raw.voiceRuns !== undefined) {
    out.voiceRuns = Math.round(clampNonNeg(raw.voiceRuns, 1, 100) * 10) / 10
  }
  if (raw.musicProvider && VALID_MUSIC_PROVIDERS.has(raw.musicProvider)) {
    out.musicProvider = raw.musicProvider
  }
  if (raw.musicRuns !== undefined) {
    out.musicRuns = Math.round(clampNonNeg(raw.musicRuns, 1, 100) * 10) / 10
  }
  if (raw.aiProvider && VALID_AI_PROVIDERS.has(raw.aiProvider)) {
    out.aiProvider = raw.aiProvider
  }
  if (raw.aiIterations === null) {
    out.aiIterations = null
  } else if (raw.aiIterations !== undefined && String(raw.aiIterations) !== "") {
    out.aiIterations = Math.round(clampNonNeg(raw.aiIterations, 2.5, 50) * 10) / 10
  }
  if (raw.aiCostOverrideUsd === null) {
    out.aiCostOverrideUsd = null
  } else if (raw.aiCostOverrideUsd !== undefined && String(raw.aiCostOverrideUsd) !== "") {
    out.aiCostOverrideUsd = round4(clampNonNeg(raw.aiCostOverrideUsd, 0, 100_000))
  }
  if (raw.renderCostOverrideUsd === null) {
    out.renderCostOverrideUsd = null
  } else if (raw.renderCostOverrideUsd !== undefined && String(raw.renderCostOverrideUsd) !== "") {
    out.renderCostOverrideUsd = round4(clampNonNeg(raw.renderCostOverrideUsd, 0, 100_000))
  }
  if (Array.isArray(raw.customItems)) {
    out.customItems = raw.customItems
      .filter((item) => item && typeof item === "object" && String(item.label ?? "").trim().length > 0)
      .map((item, idx): CustomCostItem => ({
        id: String(item.id || `custom_${Date.now()}_${idx}`),
        label: String(item.label).trim().slice(0, 80),
        category: VALID_CUSTOM_CATEGORIES.has(item.category) ? item.category : "other",
        amountUsd: round4(clampNonNeg(item.amountUsd, 0, 1_000_000)),
        notes: item.notes ? String(item.notes).trim().slice(0, 200) : undefined,
      }))
  }
  if (Array.isArray(raw.tokenEvents)) {
    out.tokenEvents = raw.tokenEvents
      .filter((e) => e && typeof e === "object")
      .map((e) => sanitizeTokenEvent(e))
  }
  if (typeof raw.notes === "string") {
    out.notes = raw.notes.trim().slice(0, 500)
  }
  return out
}

export interface RawNarrationCostInput {
  engine?: string
  voice?: string
  duration?: number
  cast?: Record<
    string,
    | string
    | {
        engine?: string
        voice?: string
        elevenlabs?: { voice?: string; model?: string }
        paxa?: { voice?: string; model?: string }
        gemini?: { voice?: string; model?: string; style?: string }
        gcp?: { voice?: string; languageCode?: string }
        openai?: { voice?: string; model?: string }
        local?: { voice?: string; model?: string }
      }
  >
  elevenlabs?: { voice?: string; model?: string }
  paxa?: { voice?: string; model?: string }
  gemini?: { voice?: string; model?: string; style?: string }
  gcp?: { voice?: string; languageCode?: string }
  openai?: { voice?: string; model?: string }
  local?: { voice?: string; model?: string }
  beats?: Array<{
    text?: string
    speaker?: string
    engine?: string
    elevenlabs?: { voice?: string; model?: string }
    paxa?: { voice?: string; model?: string }
    gemini?: { voice?: string; model?: string; style?: string }
    gcp?: { voice?: string; languageCode?: string }
    openai?: { voice?: string; model?: string }
    local?: { voice?: string; model?: string }
  }>
}

interface RawMusicJson {
  provider?: string
  duration?: number
  preset?: string
}

interface RawMusicCache {
  [filename: string]: {
    provider?: string
    duration?: number
    preset?: string
  }
}

const AUTHORED_CODE_FILES = [
  "visuals.js",
  "score.js",
  "timing.js",
  "vertical.js",
  "square.js",
  "narration.json",
  "social.json",
  "music.json",
  "lyrics.json",
  "maps.json",
  "storyboard.html",
  "explainer.html",
  "music-video.js",
  "render_panels.ts",
  "render_panels.js",
]

function safeReadJson<T>(filePath: string): T | null {
  if (!existsSync(filePath)) return null
  try {
    return JSON.parse(readFileSync(filePath, "utf8")) as T
  } catch {
    return null
  }
}

export interface ProjectCostSignals {
  narrationSpecs: RawNarrationCostInput[]
  hasVoice: boolean
  hasScore: boolean
  hasMusicMp3: boolean
  hasLyrics: boolean
  musicProviderDetected?: string
  musicDurationSec?: number
  authoredChars: number
  detectedAiPlatform?: AiCostProvider
  tokenEvents?: TokenUsageEvent[]
}

export function extractProjectCostSignals(
  projectDir: string | undefined,
  dirFiles: string[],
  visualsCode: string,
  socialRaw: string,
  hasVoice: boolean,
  hasScore: boolean
): ProjectCostSignals {
  if (!projectDir || !existsSync(projectDir)) {
    return {
      narrationSpecs: [],
      hasVoice,
      hasScore,
      hasMusicMp3: false,
      hasLyrics: false,
      authoredChars: 0,
      tokenEvents: [],
    }
  }

  // Load primary narration.json + any localized narration-*.json files
  const narrationFiles = dirFiles.filter((f) => /^narration(?:-[a-z0-9_-]+)?\.json$/i.test(f))
  const narrationSpecs: RawNarrationCostInput[] = []
  for (const nf of narrationFiles) {
    const parsed = safeReadJson<RawNarrationCostInput>(join(projectDir, nf))
    if (parsed) narrationSpecs.push(parsed)
  }

  const hasMusicMp3 = dirFiles.some((f) => /-music\.mp3$/i.test(f))
  const hasLyrics = dirFiles.includes("lyrics.json")

  // Detect music provider from .music-cache.json -> music.json -> suno/procedural
  let musicProviderDetected: string | undefined
  let musicDurationSec: number | undefined
  const musicCache = safeReadJson<RawMusicCache>(join(projectDir, ".music-cache.json"))
  if (musicCache && typeof musicCache === "object") {
    const first = Object.values(musicCache)[0]
    if (first?.provider) musicProviderDetected = first.provider
    if (typeof first?.duration === "number" && first.duration > 0) musicDurationSec = first.duration
  }
  const musicJson = safeReadJson<RawMusicJson>(join(projectDir, "music.json"))
  if (!musicProviderDetected && musicJson?.provider && musicJson.provider !== "auto") {
    musicProviderDetected = musicJson.provider
  }
  if (!musicDurationSec && typeof musicJson?.duration === "number" && musicJson.duration > 0) {
    musicDurationSec = musicJson.duration
  }
  if (!musicProviderDetected && musicJson) {
    musicProviderDetected = "procedural"
  }

  // Sum authored code/content chars for transparent LLM token estimation
  let authoredChars = 0
  const filesToMeasure = new Set([...AUTHORED_CODE_FILES, ...narrationFiles])
  for (const name of filesToMeasure) {
    const full = join(projectDir, name)
    if (!existsSync(full)) continue
    try {
      const st = statSync(full)
      if (st.isFile()) {
        // Cap single huge HTML/JSON artifact at 120KB so embedded data URIs don't skew token counts
        authoredChars += Math.min(st.size, 120_000)
      }
    } catch {
      // Ignore unreadable file
    }
  }

  // Detect AI platform tag if present in visuals.js or social.json
  const hay = `${visualsCode.slice(0, 6000)}\n${socialRaw.slice(0, 4000)}`.toLowerCase()
  let detectedAiPlatform: AiCostProvider | undefined
  if (hay.includes("buildwithgemini") || hay.includes("gemini")) {
    detectedAiPlatform = "gemini"
  } else if (hay.includes("buildwithclaude") || hay.includes("claude")) {
    detectedAiPlatform = "anthropic"
  } else if (hay.includes("buildwithopenai") || hay.includes("buildwithcodex") || hay.includes("chatgpt")) {
    detectedAiPlatform = "openai"
  }

  const tokenEvents = readProjectTokenUsage(projectDir)

  return {
    narrationSpecs,
    hasVoice,
    hasScore,
    hasMusicMp3,
    hasLyrics,
    musicProviderDetected,
    musicDurationSec,
    authoredChars,
    detectedAiPlatform,
    tokenEvents,
  }
}

export interface CalculateProjectCostInput {
  signals: ProjectCostSignals
  durationSec?: number
  fps?: number
  mp4s: MediaMp4[]
  totals: ProjectTotals
  rates: CostRates
  override?: ProjectCostOverride
}

function getElevenLabsModelMultiplier(model: string): number {
  const m = model.toLowerCase()
  if (m.includes("flash") || m.includes("turbo")) return 0.5
  return 1.0
}

function rateForVoiceEngine(engine: string, model: string, rates: CostRates): number {
  switch (engine) {
    case "elevenlabs":
      return rates.elevenlabsPer1kChars * getElevenLabsModelMultiplier(model)
    case "paxa":
      return rates.paxaPer1kChars
    case "gemini":
      return rates.geminiPer1kChars
    case "gcp":
      return rates.gcpPer1kChars
    case "openai":
      return rates.openaiTtsPer1kChars
    case "local":
      return 0
    case "say":
      return rates.sayPer1kChars
    case "edge":
    default:
      return rates.edgePer1kChars
  }
}

export function calculateProjectCost(input: CalculateProjectCostInput): ProjectCostBreakdown {
  const { signals, durationSec, fps, mp4s, totals, rates } = input
  const ov = input.override ? sanitizeProjectCostOverride(input.override) : {}

  // ── 1. Voiceover / TTS Cost ────────────────────────────────────────────
  const voiceRuns = ov.voiceRuns ?? 1
  const forcedVoiceEngine = ov.voiceEngine && ov.voiceEngine !== "auto" ? ov.voiceEngine : undefined

  let voiceChars = 0
  let voiceoverUsd = 0
  const engineCounts = new Map<string, number>()
  const modelsUsed = new Set<string>()

  for (const spec of signals.narrationSpecs) {
    const defaultEngine = spec.engine || "edge"
    for (const beat of spec.beats ?? []) {
      const text = (beat.text ?? "").trim()
      if (!text) continue
      const chars = text.length
      voiceChars += chars

      const rawCast = beat.speaker ? spec.cast?.[beat.speaker] : undefined
      const profile = typeof rawCast === "object" && rawCast ? rawCast : undefined
      const engine = forcedVoiceEngine ?? beat.engine ?? profile?.engine ?? defaultEngine

      let model = ""
      if (engine === "elevenlabs") {
        model =
          beat.elevenlabs?.model ??
          profile?.elevenlabs?.model ??
          spec.elevenlabs?.model ??
          "eleven_multilingual_v2"
      } else if (engine === "paxa") {
        model =
          beat.paxa?.model ??
          profile?.paxa?.model ??
          spec.paxa?.model ??
          "paxa-tts-flash-v2"
      } else if (engine === "gemini") {
        model =
          beat.gemini?.model ??
          profile?.gemini?.model ??
          spec.gemini?.model ??
          "gemini-3.8-flash-tts"
      } else if (engine === "gcp") {
        const gcpVoice = beat.gcp?.voice ?? profile?.gcp?.voice ?? spec.gcp?.voice ?? "chirp3-hd"
        model = /chirp3/i.test(gcpVoice) ? "chirp3-hd" : gcpVoice
      } else if (engine === "openai") {
        model =
          beat.openai?.model ??
          profile?.openai?.model ??
          spec.openai?.model ??
          "gpt-4o-mini-tts"
      } else if (engine === "local") {
        model =
          beat.local?.model ??
          profile?.local?.model ??
          spec.local?.model ??
          "local-tts"
      }
      if (model) modelsUsed.add(model)

      engineCounts.set(engine, (engineCounts.get(engine) ?? 0) + chars)
      const per1k = rateForVoiceEngine(engine, model, rates)
      voiceoverUsd += (chars / 1000) * per1k * voiceRuns
    }
  }

  // Legacy voice.mp3 without narration.json
  let voiceEngine = "none"
  let voiceModel: string | undefined
  if (voiceChars > 0) {
    const sorted = Array.from(engineCounts.entries()).sort((a, b) => b[1] - a[1])
    voiceEngine = sorted.length > 1 ? sorted.map(([e]) => e).join("+") : sorted[0][0]
    voiceModel = modelsUsed.size > 0 ? Array.from(modelsUsed).join(", ") : undefined
  } else if (signals.hasVoice) {
    voiceEngine = forcedVoiceEngine ?? "legacy"
    if (forcedVoiceEngine && forcedVoiceEngine !== "edge" && forcedVoiceEngine !== "say" && forcedVoiceEngine !== "local") {
      // ~14 chars/sec spoken estimate when user forces a paid TTS engine on legacy audio without narration.json
      const estChars = Math.round((durationSec ?? 45) * 14)
      voiceChars = estChars
      const model =
        forcedVoiceEngine === "elevenlabs"
          ? "eleven_multilingual_v2"
          : forcedVoiceEngine === "gemini"
            ? "gemini-3.8-flash-tts"
            : forcedVoiceEngine === "gcp"
              ? "chirp3-hd"
              : forcedVoiceEngine === "openai"
                ? "gpt-4o-mini-tts"
                : "paxa-tts-flash-v2"
      voiceModel = model
      voiceoverUsd = (estChars / 1000) * rateForVoiceEngine(forcedVoiceEngine, model, rates) * voiceRuns
    }
  } else if (forcedVoiceEngine) {
    voiceEngine = forcedVoiceEngine
  }

  voiceoverUsd = round4(voiceoverUsd)
  const voiceIsApi =
    voiceEngine.includes("elevenlabs") ||
    voiceEngine.includes("paxa") ||
    voiceEngine.includes("openai") ||
    (voiceEngine.includes("gcp") && voiceoverUsd > 0) ||
    (voiceEngine.includes("gemini") && voiceoverUsd > 0) ||
    voiceoverUsd > 0

  const voiceDetail =
    voiceChars > 0
      ? `${voiceChars.toLocaleString()} chars${voiceRuns !== 1 ? ` × ${voiceRuns} runs` : ""}${voiceModel ? ` · ${voiceModel}` : ""}${!signals.hasVoice ? " (planned)" : ""}`
      : signals.hasVoice
        ? "Audio file present (no narration.json)"
        : "No narration script"

  // ── 2. Music Cost ──────────────────────────────────────────────────────
  const musicRuns = ov.musicRuns ?? 1
  let musicProvider = "none"
  if (ov.musicProvider && ov.musicProvider !== "auto") {
    musicProvider = ov.musicProvider
  } else if (signals.musicProviderDetected) {
    musicProvider = signals.musicProviderDetected
  } else if (signals.hasMusicMp3 || signals.hasLyrics) {
    musicProvider = "suno"
  } else if (signals.hasScore) {
    musicProvider = "procedural"
  }

  const musicDurationSec = signals.musicDurationSec ?? durationSec ?? 45
  const musicDurationMin = Math.max(0.5, musicDurationSec / 60)
  let musicUsd = 0
  let musicUnitsLabel = "—"
  let musicDetail = "No music bed"
  let musicIsApi = false

  switch (musicProvider) {
    case "procedural":
      musicUsd = rates.proceduralPerTrack * musicRuns
      musicUnitsLabel = `${musicRuns} synth track`
      musicDetail = "Web Audio procedural score (offline)"
      musicIsApi = musicUsd > 0
      break
    case "acestep":
      musicUsd = rates.acestepPerTrack * musicRuns
      musicUnitsLabel = `${musicRuns} local track`
      musicDetail = `ACE-Step 1.5 local GPU · ${Math.round(musicDurationSec)}s`
      musicIsApi = musicUsd > 0
      break
    case "acestep-hf":
      musicUsd = rates.acestepHfPerTrack * musicRuns
      musicUnitsLabel = `${musicRuns} HF track`
      musicDetail = `ACE-Step HF ZeroGPU · ${Math.round(musicDurationSec)}s`
      musicIsApi = musicUsd > 0
      break
    case "suno":
      musicUsd = rates.sunoPerTrack * musicRuns
      musicUnitsLabel = `${musicRuns} track${musicRuns === 1 ? "" : "s"}`
      musicDetail = `Suno AI track · ${Math.round(musicDurationSec)}s`
      musicIsApi = true
      break
    case "lyria":
      musicUsd = musicDurationMin * rates.lyriaPerMin * musicRuns
      musicUnitsLabel = `${musicDurationMin.toFixed(1)} min`
      musicDetail = `Gemini Lyria · ${Math.round(musicDurationSec)}s × ${musicRuns}`
      musicIsApi = true
      break
    case "elevenlabs":
      musicUsd = musicDurationMin * rates.elevenlabsMusicPerMin * musicRuns
      musicUnitsLabel = `${musicDurationMin.toFixed(1)} min`
      musicDetail = `ElevenLabs Music · ${Math.round(musicDurationSec)}s × ${musicRuns}`
      musicIsApi = true
      break
    default:
      musicUsd = 0
      break
  }
  musicUsd = round4(musicUsd)

  // ── 3. AI Scripting & Canvas Coding Cost & Token Tracking ──────────────
  const mergedTokenEvents = mergeTokenEvents(signals.tokenEvents ?? [], ov.tokenEvents ?? [])
  const resolvedTokenEvents: TokenUsageEvent[] = mergedTokenEvents.map((ev) => ({
    ...ev,
    costUsd: computeTokenEventCostUsd(ev, rates),
  }))

  const hasTrackedTokens = resolvedTokenEvents.length > 0
  const trackedInputTokens = resolvedTokenEvents.reduce((s, e) => s + e.inputTokens, 0)
  const trackedOutputTokens = resolvedTokenEvents.reduce((s, e) => s + e.outputTokens, 0)
  const trackedCachedTokens = resolvedTokenEvents.reduce((s, e) => s + e.cachedInputTokens, 0)
  const trackedTokenCostUsd = round4(
    resolvedTokenEvents.reduce((s, e) => s + (e.costUsd ?? 0), 0)
  )

  const trackedProviders = Array.from(new Set(resolvedTokenEvents.map((e) => e.provider)))
  const aiProvider =
    ov.aiProvider && ov.aiProvider !== "auto"
      ? ov.aiProvider
      : trackedProviders.length > 0
        ? trackedProviders.join("+")
        : signals.detectedAiPlatform ?? (signals.authoredChars > 0 ? "ai-agent" : "none")
  const aiIterations = ov.aiIterations ?? rates.aiIterationsPerVideo

  let estimatedInputTokens = 0
  let estimatedOutputTokens = 0
  if (signals.authoredChars > 0) {
    const baseOutputTokens = Math.max(400, Math.round(signals.authoredChars / 4))
    estimatedOutputTokens = Math.round(baseOutputTokens * aiIterations)
    estimatedInputTokens = Math.round(
      (rates.aiContextBaseTokens + baseOutputTokens * 1.4) * aiIterations
    )
  }

  const tokenSource: ProjectCostBreakdown["tokenSource"] = hasTrackedTokens
    ? "tracked"
    : signals.authoredChars > 0
      ? "estimated"
      : "none"
  const inputTokens = hasTrackedTokens ? trackedInputTokens : estimatedInputTokens
  const outputTokens = hasTrackedTokens ? trackedOutputTokens : estimatedOutputTokens
  const cachedInputTokens = hasTrackedTokens ? trackedCachedTokens : 0
  const totalTokens = inputTokens + outputTokens + cachedInputTokens

  let aiUsd = 0
  let aiIsEstimated = true
  let aiIsApiSpend = false
  let aiDetail = "Draft concept (no generated code yet)"

  if (ov.aiCostOverrideUsd !== undefined && ov.aiCostOverrideUsd !== null) {
    aiUsd = round4(ov.aiCostOverrideUsd)
    aiIsEstimated = false
    aiIsApiSpend = aiUsd > 0
    aiDetail = `Manual AI bill override (${aiProvider})`
  } else if (aiProvider === "local-free") {
    aiUsd = 0
    aiDetail = "Marked as subscription / local free ($0)"
  } else if (aiProvider === "aipass" && !hasTrackedTokens) {
    aiUsd = 0
    aiDetail = "TH-AI Passport (AiPASS) credit pool ($0)"
  } else if (hasTrackedTokens) {
    aiUsd = trackedTokenCostUsd
    aiIsEstimated = false
    aiIsApiSpend = aiUsd > 0
    const cachePart =
      cachedInputTokens > 0 ? ` / ${formatTokenCount(cachedInputTokens)} cached` : ""
    aiDetail = `Tracked (${resolvedTokenEvents.length} log${resolvedTokenEvents.length === 1 ? "" : "s"}): ${formatTokenCount(inputTokens)} in / ${formatTokenCount(outputTokens)} out${cachePart}`
  } else if (signals.authoredChars === 0) {
    aiUsd = 0
    aiDetail = "No authored code artifacts yet"
  } else {
    aiUsd = round4(
      (estimatedInputTokens / 1_000_000) * rates.aiInputPer1MTokens +
        (estimatedOutputTokens / 1_000_000) * rates.aiOutputPer1MTokens
    )
    aiDetail = `Est. ~${formatTokenCount(estimatedInputTokens)} in / ${formatTokenCount(estimatedOutputTokens)} out tok (${aiIterations}× pass)`
  }

  // ── 4. Local Compute / Render Cost ─────────────────────────────────────
  const effectiveDur = durationSec ?? 45
  const effectiveFps = fps ?? 60
  const renderedFrames =
    mp4s.length > 0 ? Math.round(mp4s.length * effectiveDur * effectiveFps) : 0

  let renderUsd = 0
  let renderIsEstimated = true
  let renderIsApiSpend = false
  let renderDetail = "No rendered MP4 yet"

  if (ov.renderCostOverrideUsd !== undefined && ov.renderCostOverrideUsd !== null) {
    renderUsd = round4(ov.renderCostOverrideUsd)
    renderIsEstimated = false
    renderIsApiSpend = renderUsd > 0
    renderDetail = `Manual render cost override (${mp4s.length} MP4${mp4s.length === 1 ? "" : "s"})`
  } else if (renderedFrames > 0) {
    renderUsd = round4((renderedFrames / 1000) * rates.renderPer1kFrames)
    const totalMB = Math.round(mp4s.reduce((s, m) => s + m.sizeMB, 0) * 10) / 10
    renderDetail = `${renderedFrames.toLocaleString()} frames (${mp4s.length} cut${mp4s.length === 1 ? "" : "s"} @ ${effectiveFps}fps · ${totalMB} MB)`
  }

  // ── 5. Custom / Extra Expenses (Ads, Stock, Labor, Tools) ──────────────
  const customItems: CustomCostItem[] = ov.customItems ?? []
  const customUsd = round4(customItems.reduce((sum, item) => sum + item.amountUsd, 0))

  // ── Totals & Unit Economics ────────────────────────────────────────────
  const fullTotalUsd = round4(voiceoverUsd + musicUsd + aiUsd + renderUsd + customUsd)
  const apiOnlyUsd = round4(
    (voiceIsApi ? voiceoverUsd : 0) +
      (musicIsApi ? musicUsd : 0) +
      (aiIsApiSpend ? aiUsd : 0) +
      (renderIsApiSpend ? renderUsd : 0) +
      customUsd
  )
  const totalUsd = rates.mode === "api-only" ? apiOnlyUsd : fullTotalUsd

  const items: CostLineItem[] = [
    {
      key: "voiceover",
      label: "Voiceover / TTS",
      provider: voiceEngine,
      detail: voiceDetail,
      unitsLabel: voiceChars > 0 ? `${voiceChars.toLocaleString()} ch` : "—",
      amountUsd: voiceoverUsd,
      isApiSpend: voiceIsApi,
      isEstimated: !ov.voiceEngine && ov.voiceRuns === undefined,
    },
    {
      key: "music",
      label: "Music & Score",
      provider: musicProvider,
      detail: musicDetail,
      unitsLabel: musicUnitsLabel,
      amountUsd: musicUsd,
      isApiSpend: musicIsApi,
      isEstimated: !ov.musicProvider && ov.musicRuns === undefined,
    },
    {
      key: "ai",
      label: "AI Script & Code",
      provider: aiProvider,
      detail: aiDetail,
      unitsLabel:
        totalTokens > 0
          ? `${formatTokenCount(totalTokens)} ${hasTrackedTokens ? "tok" : "est"}`
          : ov.aiCostOverrideUsd != null
            ? "Manual"
            : "—",
      amountUsd: rates.mode === "api-only" && !aiIsApiSpend ? 0 : aiUsd,
      isApiSpend: aiIsApiSpend,
      isEstimated: aiIsEstimated,
    },
    {
      key: "render",
      label: "Render Compute",
      provider: renderedFrames > 0 ? "remotion-local" : "none",
      detail: renderDetail,
      unitsLabel: renderedFrames > 0 ? `${(renderedFrames / 1000).toFixed(1)}K fr` : "—",
      amountUsd: rates.mode === "api-only" && !renderIsApiSpend ? 0 : renderUsd,
      isApiSpend: renderIsApiSpend,
      isEstimated: renderIsEstimated,
    },
  ]

  if (customItems.length > 0) {
    items.push({
      key: "custom",
      label: "Custom & Boosts",
      provider: customItems.map((c) => c.category).join(", "),
      detail: customItems.map((c) => c.label).join(" · "),
      unitsLabel: `${customItems.length} item${customItems.length === 1 ? "" : "s"}`,
      amountUsd: customUsd,
      isApiSpend: true,
      isEstimated: false,
    })
  }

  const costPerMinuteUsd =
    durationSec && durationSec > 0 ? round4(totalUsd / (durationSec / 60)) : null
  const costPer1kViewsUsd =
    totals.views > 0 ? round4((totalUsd / totals.views) * 1000) : null
  const costPerFollowerUsd =
    totals.followersGained > 0 ? round4(totalUsd / totals.followersGained) : null

  const hasOverrides = Boolean(
    (ov.voiceEngine && ov.voiceEngine !== "auto") ||
      (ov.voiceRuns !== undefined && ov.voiceRuns !== 1) ||
      (ov.musicProvider && ov.musicProvider !== "auto") ||
      (ov.musicRuns !== undefined && ov.musicRuns !== 1) ||
      (ov.aiProvider && ov.aiProvider !== "auto") ||
      (ov.aiIterations !== undefined && ov.aiIterations !== null) ||
      (ov.aiCostOverrideUsd !== undefined && ov.aiCostOverrideUsd !== null) ||
      (ov.renderCostOverrideUsd !== undefined && ov.renderCostOverrideUsd !== null) ||
      customItems.length > 0
  )

  return {
    totalUsd,
    fullTotalUsd,
    apiOnlyUsd,
    voiceoverUsd,
    musicUsd,
    aiUsd: rates.mode === "api-only" && !aiIsApiSpend ? 0 : aiUsd,
    renderUsd: rates.mode === "api-only" && !renderIsApiSpend ? 0 : renderUsd,
    customUsd,
    voiceEngine,
    voiceModel,
    voiceChars,
    voiceRuns,
    musicProvider,
    musicRuns,
    aiProvider,
    aiIterations,
    tokenSource,
    inputTokens,
    outputTokens,
    cachedInputTokens,
    totalTokens,
    estimatedInputTokens,
    estimatedOutputTokens,
    tokenEvents: resolvedTokenEvents,
    renderedFrames,
    costPerMinuteUsd,
    costPer1kViewsUsd,
    costPerFollowerUsd,
    hasOverrides,
    items,
    customItems,
    override: Object.keys(ov).length > 0 ? ov : undefined,
  }
}

export function buildCostSummary(projects: ProjectRecord[]): CostSummary {
  let totalCostUsd = 0
  let totalFullCostUsd = 0
  let totalApiOnlyUsd = 0
  let totalVoiceoverUsd = 0
  let totalMusicUsd = 0
  let totalAiUsd = 0
  let totalRenderUsd = 0
  let totalCustomUsd = 0
  let totalTokens = 0
  let totalInputTokens = 0
  let totalOutputTokens = 0
  let totalCachedTokens = 0
  let trackedTokenVideos = 0
  let estimatedTokenVideos = 0
  let paidVideosCount = 0
  let freeVideosCount = 0
  let totalDurationMin = 0
  let totalViews = 0
  let totalFollowers = 0
  let highestCostProject: CostSummary["highestCostProject"]

  for (const p of projects) {
    const c = p.cost
    totalCostUsd += c.totalUsd
    totalFullCostUsd += c.fullTotalUsd
    totalApiOnlyUsd += c.apiOnlyUsd
    totalVoiceoverUsd += c.voiceoverUsd
    totalMusicUsd += c.musicUsd
    totalAiUsd += c.aiUsd
    totalRenderUsd += c.renderUsd
    totalCustomUsd += c.customUsd
    totalTokens += c.totalTokens
    totalInputTokens += c.inputTokens
    totalOutputTokens += c.outputTokens
    totalCachedTokens += c.cachedInputTokens
    if (c.tokenSource === "tracked") trackedTokenVideos += 1
    else if (c.tokenSource === "estimated") estimatedTokenVideos += 1

    if (c.totalUsd > 0) paidVideosCount += 1
    else freeVideosCount += 1

    if (p.durationSec && p.durationSec > 0) {
      totalDurationMin += p.durationSec / 60
    }
    totalViews += p.totals.views
    totalFollowers += p.totals.followersGained

    if (!highestCostProject || c.totalUsd > highestCostProject.totalUsd) {
      highestCostProject = { id: p.id, title: p.title, totalUsd: c.totalUsd }
    }
  }

  const avgCostPerVideoUsd =
    projects.length > 0 ? round4(totalCostUsd / projects.length) : 0
  const avgCostPerMinuteUsd =
    totalDurationMin > 0 ? round4(totalCostUsd / totalDurationMin) : null
  const blendedCostPer1kViewsUsd =
    totalViews > 0 ? round4((totalCostUsd / totalViews) * 1000) : null
  const blendedCostPerFollowerUsd =
    totalFollowers > 0 ? round4(totalCostUsd / totalFollowers) : null

  return {
    totalCostUsd: round4(totalCostUsd),
    totalFullCostUsd: round4(totalFullCostUsd),
    totalApiOnlyUsd: round4(totalApiOnlyUsd),
    avgCostPerVideoUsd,
    avgCostPerMinuteUsd,
    totalVoiceoverUsd: round4(totalVoiceoverUsd),
    totalMusicUsd: round4(totalMusicUsd),
    totalAiUsd: round4(totalAiUsd),
    totalRenderUsd: round4(totalRenderUsd),
    totalCustomUsd: round4(totalCustomUsd),
    totalTokens,
    totalInputTokens,
    totalOutputTokens,
    totalCachedTokens,
    trackedTokenVideos,
    estimatedTokenVideos,
    paidVideosCount,
    freeVideosCount,
    blendedCostPer1kViewsUsd,
    blendedCostPerFollowerUsd,
    highestCostProject:
      highestCostProject && highestCostProject.totalUsd > 0 ? highestCostProject : undefined,
  }
}

export function formatCurrency(
  usd: number,
  rates: Pick<CostRates, "currency" | "thbPerUsd"> = DEFAULT_COST_RATES,
  opts?: { zeroLabel?: string; compact?: boolean }
): string {
  const safe = Number.isFinite(usd) ? usd : 0
  if (safe <= 0 && opts?.zeroLabel) return opts.zeroLabel
  const isThb = rates.currency === "THB"
  const val = isThb ? safe * (rates.thbPerUsd || 34.5) : safe
  const sym = isThb ? "฿" : "$"
  if (val === 0) return `${sym}0.00`
  if (val < 0.01 && !opts?.compact) return `${sym}${val.toFixed(4)}`
  if (val >= 1000) return `${sym}${val.toLocaleString(undefined, { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`
  return `${sym}${val.toFixed(2)}`
}

export interface VideoCostArtifact {
  schemaVersion: 1
  id: string
  title: string
  source: ProjectRecord["source"]
  status: ProjectRecord["status"]
  style: string
  wave: string
  durationSec?: number
  fps?: number
  mp4Count: number
  calculatedAt: string
  rates: CostRates
  totals: {
    mode: CostMode
    totalUsd: number
    totalThb: number
    fullTotalUsd: number
    fullTotalThb: number
    apiOnlyUsd: number
    apiOnlyThb: number
    voiceoverUsd: number
    musicUsd: number
    aiUsd: number
    renderUsd: number
    customUsd: number
  }
  usage: {
    voiceEngine: string
    voiceModel?: string
    voiceChars: number
    voiceRuns: number
    musicProvider: string
    musicRuns: number
    aiProvider: string
    aiIterations: number
    tokenSource: ProjectCostBreakdown["tokenSource"]
    inputTokens: number
    outputTokens: number
    cachedInputTokens: number
    totalTokens: number
    estimatedInputTokens: number
    estimatedOutputTokens: number
    tokenEventsCount: number
    renderedFrames: number
  }
  unitEconomics: {
    costPerMinuteUsd: number | null
    costPer1kViewsUsd: number | null
    costPerFollowerUsd: number | null
  }
  items: CostLineItem[]
  customItems: CustomCostItem[]
  override?: ProjectCostOverride
}

export function buildVideoCostArtifact(
  project: ProjectRecord,
  rates: CostRates,
  calculatedAt = new Date().toISOString()
): VideoCostArtifact {
  const c = project.cost
  const fx = rates.thbPerUsd || 34.5
  return {
    schemaVersion: 1,
    id: project.id,
    title: project.title,
    source: project.source,
    status: project.status,
    style: project.style,
    wave: project.wave,
    durationSec: project.durationSec,
    fps: project.fps,
    mp4Count: project.media.mp4s.length,
    calculatedAt,
    rates,
    totals: {
      mode: rates.mode,
      totalUsd: c.totalUsd,
      totalThb: round4(c.totalUsd * fx),
      fullTotalUsd: c.fullTotalUsd,
      fullTotalThb: round4(c.fullTotalUsd * fx),
      apiOnlyUsd: c.apiOnlyUsd,
      apiOnlyThb: round4(c.apiOnlyUsd * fx),
      voiceoverUsd: c.voiceoverUsd,
      musicUsd: c.musicUsd,
      aiUsd: c.aiUsd,
      renderUsd: c.renderUsd,
      customUsd: c.customUsd,
    },
    usage: {
      voiceEngine: c.voiceEngine,
      voiceModel: c.voiceModel,
      voiceChars: c.voiceChars,
      voiceRuns: c.voiceRuns,
      musicProvider: c.musicProvider,
      musicRuns: c.musicRuns,
      aiProvider: c.aiProvider,
      aiIterations: c.aiIterations,
      tokenSource: c.tokenSource,
      inputTokens: c.inputTokens,
      outputTokens: c.outputTokens,
      cachedInputTokens: c.cachedInputTokens,
      totalTokens: c.totalTokens,
      estimatedInputTokens: c.estimatedInputTokens,
      estimatedOutputTokens: c.estimatedOutputTokens,
      tokenEventsCount: c.tokenEvents.length,
      renderedFrames: c.renderedFrames,
    },
    unitEconomics: {
      costPerMinuteUsd: c.costPerMinuteUsd,
      costPer1kViewsUsd: c.costPer1kViewsUsd,
      costPerFollowerUsd: c.costPerFollowerUsd,
    },
    items: c.items,
    customItems: c.customItems,
    ...(c.override ? { override: c.override } : {}),
  }
}

export function backfillProjectCostArtifacts(
  repoRoot: string,
  projects: ProjectRecord[],
  rates: CostRates
): { written: string[]; skipped: string[] } {
  const written: string[] = []
  const skipped: string[] = []
  const calculatedAt = new Date().toISOString()

  for (const project of projects) {
    if (!project.dirPath || project.source === "draft-only") {
      skipped.push(project.id)
      continue
    }
    const dir = resolve(repoRoot, project.dirPath)
    if (!existsSync(dir)) {
      skipped.push(project.id)
      continue
    }
    const outPath = join(dir, "cost.json")
    const artifact = buildVideoCostArtifact(project, rates, calculatedAt)
    writeFileSync(outPath, JSON.stringify(artifact, null, 2) + "\n", "utf8")
    written.push(project.id)
  }

  return { written, skipped }
}
