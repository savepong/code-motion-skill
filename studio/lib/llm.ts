import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { extractOpenAiUsage } from "./tokens"

export type LlmProvider = "aipass" | "gemini" | "anthropic" | "openai"

export const DEFAULT_AIPASS_BASE_URL = "https://api.aipass.go.th/v1"
export const DEFAULT_AIPASS_MODEL = "deepseek-flash"
export const DEFAULT_AIPASS_DAILY_TOKEN_LIMIT = 10_000_000
export const DEFAULT_AIPASS_RESET_HOUR_ICT = 2
export const DEFAULT_OPENAI_BASE_URL = "https://api.openai.com/v1"
export const DEFAULT_OPENAI_MODEL = "gpt-4o-mini"

const ICT_OFFSET_MS = 7 * 3600_000

export interface AiPassConfig {
  configured: boolean
  apiKey: string
  baseUrl: string
  model: string
  dailyTokenLimit: number
  resetHourIct: number
}

export interface AiPassQuotaLedger {
  version: 1
  cycleKey: string
  resetHourIct: number
  usedTokens: number
  inputTokens: number
  outputTokens: number
  cachedInputTokens: number
  requests: number
  lastUsedAt?: string
  lastModel?: string
  lastStage?: string
}

export interface AiPassQuotaStatus {
  configured: boolean
  cycleKey: string
  resetAtIso: string
  resetHourIct: number
  usedTokens: number
  inputTokens: number
  outputTokens: number
  cachedInputTokens: number
  dailyTokenLimit: number
  remainingTokens: number | null
  requests: number
  exceeded: boolean
  lastUsedAt?: string
  daysSinceLastUse: number | null
  model: string
  baseUrl: string
}

export class AiPassQuotaExceededError extends Error {
  status: AiPassQuotaStatus
  constructor(status: AiPassQuotaStatus) {
    super(
      `TH-AI Passport (AiPASS) daily token budget reached (${status.usedTokens.toLocaleString()} / ${status.dailyTokenLimit.toLocaleString()} tokens). Resets at ${status.resetAtIso}.`
    )
    this.name = "AiPassQuotaExceededError"
    this.status = status
  }
}

export function getAiPassQuotaPath(repoRoot: string): string {
  return join(repoRoot, "projects", ".aipass-quota.json")
}

function parseNonNegInt(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === "") return fallback
  const n = Number(raw)
  if (!Number.isFinite(n) || n < 0) return fallback
  return Math.floor(n)
}

function parseResetHour(raw: string | undefined): number {
  const n = parseNonNegInt(raw, DEFAULT_AIPASS_RESET_HOUR_ICT)
  return Math.min(23, Math.max(0, n))
}

export function normalizeChatCompletionsUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, "")
  if (!trimmed) return `${DEFAULT_OPENAI_BASE_URL}/chat/completions`
  if (/\/chat\/completions$/i.test(trimmed)) return trimmed
  if (/\/v\d+(?:alpha\d*|beta\d*)?$/i.test(trimmed)) return `${trimmed}/chat/completions`
  return `${trimmed}/v1/chat/completions`
}

export function getAiPassConfig(env: NodeJS.ProcessEnv = process.env): AiPassConfig {
  const apiKey = (env.AIPASS_API_KEY ?? env.TH_AI_PASSPORT_API_KEY ?? "").trim()
  const baseUrl = (env.AIPASS_BASE_URL ?? env.TH_AI_PASSPORT_BASE_URL ?? DEFAULT_AIPASS_BASE_URL).trim()
  const model = (env.AIPASS_MODEL ?? env.TH_AI_PASSPORT_MODEL ?? DEFAULT_AIPASS_MODEL).trim()
  const dailyTokenLimit = parseNonNegInt(
    env.AIPASS_DAILY_TOKEN_LIMIT ?? env.TH_AI_PASSPORT_DAILY_TOKEN_LIMIT,
    DEFAULT_AIPASS_DAILY_TOKEN_LIMIT
  )
  const resetHourIct = parseResetHour(env.AIPASS_RESET_HOUR_ICT)
  return {
    configured: Boolean(apiKey),
    apiKey,
    baseUrl: baseUrl || DEFAULT_AIPASS_BASE_URL,
    model: model || DEFAULT_AIPASS_MODEL,
    dailyTokenLimit,
    resetHourIct,
  }
}

export function getOpenAiConfig(env: NodeJS.ProcessEnv = process.env): {
  configured: boolean
  apiKey: string
  baseUrl: string
  model: string
} {
  const apiKey = (env.OPENAI_API_KEY ?? "").trim()
  const baseUrl = (env.OPENAI_BASE_URL ?? env.OPENAI_API_BASE ?? DEFAULT_OPENAI_BASE_URL).trim()
  const model = (env.OPENAI_MODEL ?? DEFAULT_OPENAI_MODEL).trim()
  return {
    configured: Boolean(apiKey),
    apiKey,
    baseUrl: baseUrl || DEFAULT_OPENAI_BASE_URL,
    model: model || DEFAULT_OPENAI_MODEL,
  }
}

/**
 * Compute the AiPASS daily quota cycle key and next reset timestamp in Asia/Bangkok (UTC+7).
 * AiPASS daily credits/quotas reset at 02:00 ICT by default.
 */
export function computeIctCycleWindow(
  now: Date = new Date(),
  resetHourIct: number = DEFAULT_AIPASS_RESET_HOUR_ICT
): { cycleKey: string; resetAtIso: string } {
  const ictMs = now.getTime() + ICT_OFFSET_MS
  const shifted = new Date(ictMs - resetHourIct * 3600_000)
  const year = shifted.getUTCFullYear()
  const month = String(shifted.getUTCMonth() + 1).padStart(2, "0")
  const day = String(shifted.getUTCDate()).padStart(2, "0")
  const cycleKey = `${year}-${month}-${day}`

  // Next reset is (cycleStart + 1 day) at resetHourIct in ICT, converted back to UTC.
  const nextResetIctUtcMs =
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate() + 1, resetHourIct, 0, 0, 0) -
    ICT_OFFSET_MS
  return {
    cycleKey,
    resetAtIso: new Date(nextResetIctUtcMs).toISOString(),
  }
}

function emptyLedger(cycleKey: string, resetHourIct: number, prevLastUsedAt?: string): AiPassQuotaLedger {
  return {
    version: 1,
    cycleKey,
    resetHourIct,
    usedTokens: 0,
    inputTokens: 0,
    outputTokens: 0,
    cachedInputTokens: 0,
    requests: 0,
    lastUsedAt: prevLastUsedAt,
  }
}

function readLedgerRaw(quotaPath: string): AiPassQuotaLedger | null {
  if (!existsSync(quotaPath)) return null
  try {
    const parsed = JSON.parse(readFileSync(quotaPath, "utf8")) as Partial<AiPassQuotaLedger>
    if (!parsed || typeof parsed.cycleKey !== "string") return null
    return {
      version: 1,
      cycleKey: parsed.cycleKey,
      resetHourIct: typeof parsed.resetHourIct === "number" ? parsed.resetHourIct : DEFAULT_AIPASS_RESET_HOUR_ICT,
      usedTokens: Math.max(0, Math.floor(Number(parsed.usedTokens) || 0)),
      inputTokens: Math.max(0, Math.floor(Number(parsed.inputTokens) || 0)),
      outputTokens: Math.max(0, Math.floor(Number(parsed.outputTokens) || 0)),
      cachedInputTokens: Math.max(0, Math.floor(Number(parsed.cachedInputTokens) || 0)),
      requests: Math.max(0, Math.floor(Number(parsed.requests) || 0)),
      lastUsedAt: typeof parsed.lastUsedAt === "string" ? parsed.lastUsedAt : undefined,
      lastModel: typeof parsed.lastModel === "string" ? parsed.lastModel : undefined,
      lastStage: typeof parsed.lastStage === "string" ? parsed.lastStage : undefined,
    }
  } catch {
    return null
  }
}

function writeLedgerAtomic(quotaPath: string, ledger: AiPassQuotaLedger): void {
  mkdirSync(dirname(quotaPath), { recursive: true })
  const tmpPath = `${quotaPath}.${process.pid}.${Date.now()}.tmp`
  writeFileSync(tmpPath, JSON.stringify(ledger, null, 2) + "\n")
  renameSync(tmpPath, quotaPath)
}

export function getAiPassQuotaStatus(
  repoRoot?: string,
  env: NodeJS.ProcessEnv = process.env,
  now: Date = new Date()
): AiPassQuotaStatus {
  const cfg = getAiPassConfig(env)
  const { cycleKey, resetAtIso } = computeIctCycleWindow(now, cfg.resetHourIct)
  const raw = repoRoot ? readLedgerRaw(getAiPassQuotaPath(repoRoot)) : null
  const active =
    raw && raw.cycleKey === cycleKey
      ? raw
      : emptyLedger(cycleKey, cfg.resetHourIct, raw?.lastUsedAt)

  const remainingTokens =
    cfg.dailyTokenLimit > 0 ? Math.max(0, cfg.dailyTokenLimit - active.usedTokens) : null
  const exceeded = cfg.dailyTokenLimit > 0 && active.usedTokens >= cfg.dailyTokenLimit

  let daysSinceLastUse: number | null = null
  if (active.lastUsedAt) {
    const lastMs = Date.parse(active.lastUsedAt)
    if (Number.isFinite(lastMs)) {
      daysSinceLastUse = Math.max(0, Math.floor((now.getTime() - lastMs) / 86_400_000))
    }
  }

  return {
    configured: cfg.configured,
    cycleKey,
    resetAtIso,
    resetHourIct: cfg.resetHourIct,
    usedTokens: active.usedTokens,
    inputTokens: active.inputTokens,
    outputTokens: active.outputTokens,
    cachedInputTokens: active.cachedInputTokens,
    dailyTokenLimit: cfg.dailyTokenLimit,
    remainingTokens,
    requests: active.requests,
    exceeded,
    lastUsedAt: active.lastUsedAt,
    daysSinceLastUse,
    model: cfg.model,
    baseUrl: cfg.baseUrl,
  }
}

export function recordAiPassTokenUsage(
  repoRoot: string | undefined,
  usage: {
    inputTokens: number
    outputTokens: number
    cachedInputTokens?: number
    model?: string
    stage?: string
  },
  env: NodeJS.ProcessEnv = process.env,
  now: Date = new Date()
): AiPassQuotaStatus {
  const cfg = getAiPassConfig(env)
  const { cycleKey } = computeIctCycleWindow(now, cfg.resetHourIct)

  if (repoRoot) {
    const quotaPath = getAiPassQuotaPath(repoRoot)
    const raw = readLedgerRaw(quotaPath)
    const active =
      raw && raw.cycleKey === cycleKey
        ? raw
        : emptyLedger(cycleKey, cfg.resetHourIct, raw?.lastUsedAt)

    const inp = Math.max(0, Math.floor(usage.inputTokens || 0))
    const out = Math.max(0, Math.floor(usage.outputTokens || 0))
    const cached = Math.max(0, Math.floor(usage.cachedInputTokens || 0))

    active.inputTokens += inp
    active.outputTokens += out
    active.cachedInputTokens += cached
    active.usedTokens += inp + out + cached
    active.requests += 1
    active.lastUsedAt = now.toISOString()
    if (usage.model) active.lastModel = usage.model
    if (usage.stage) active.lastStage = usage.stage

    writeLedgerAtomic(quotaPath, active)
  }

  return getAiPassQuotaStatus(repoRoot, env, now)
}

export function assertAiPassQuotaAvailable(
  repoRoot?: string,
  env: NodeJS.ProcessEnv = process.env,
  now: Date = new Date()
): AiPassQuotaStatus {
  const status = getAiPassQuotaStatus(repoRoot, env, now)
  if (status.exceeded) {
    throw new AiPassQuotaExceededError(status)
  }
  return status
}

function isProviderConfigured(provider: LlmProvider, env: NodeJS.ProcessEnv): boolean {
  switch (provider) {
    case "aipass":
      return getAiPassConfig(env).configured
    case "gemini":
      return Boolean(env.GEMINI_API_KEY?.trim())
    case "anthropic":
      return Boolean(env.ANTHROPIC_API_KEY?.trim())
    case "openai":
      return Boolean(env.OPENAI_API_KEY?.trim())
  }
}

/**
 * Resolves the active LLM provider.
 * Priority:
 * 1. Explicit AI_PROVIDER env override (if configured)
 * 2. TH-AI Passport (AiPASS) if AIPASS_API_KEY is set and daily token budget is not exceeded
 * 3. Gemini -> Anthropic -> OpenAI
 */
export function resolveActiveLlmProvider(
  env: NodeJS.ProcessEnv = process.env,
  opts: { repoRoot?: string; now?: Date } = {}
): LlmProvider | null {
  const preferred = env.AI_PROVIDER?.trim().toLowerCase()
  if (
    preferred === "aipass" ||
    preferred === "gemini" ||
    preferred === "anthropic" ||
    preferred === "openai"
  ) {
    if (isProviderConfigured(preferred, env)) {
      if (preferred !== "aipass" || !getAiPassQuotaStatus(opts.repoRoot, env, opts.now).exceeded) {
        return preferred
      }
    }
  }

  if (getAiPassConfig(env).configured) {
    const quota = getAiPassQuotaStatus(opts.repoRoot, env, opts.now)
    if (!quota.exceeded) return "aipass"
  }
  if (env.GEMINI_API_KEY?.trim()) return "gemini"
  if (env.ANTHROPIC_API_KEY?.trim()) return "anthropic"
  if (env.OPENAI_API_KEY?.trim()) return "openai"
  return null
}

export interface OpenAiCompatibleMessage {
  role: "system" | "user" | "assistant"
  content: string
}

export interface OpenAiCompatibleChatResult {
  text: string
  provider: "aipass" | "openai"
  model: string
  url: string
  usedJsonMode: boolean
  usage?: {
    inputTokens: number
    outputTokens: number
    cachedInputTokens: number
  }
  quota?: AiPassQuotaStatus
}

function shouldRetryWithoutJsonMode(status: number, errorBody: string): boolean {
  if (status !== 400 && status !== 422) return false
  return /response_format|json_object|json mode|unsupported|structured/i.test(errorBody)
}

export async function callOpenAiCompatibleChat(opts: {
  provider: "aipass" | "openai"
  messages: OpenAiCompatibleMessage[]
  jsonMode?: boolean
  temperature?: number
  maxTokens?: number
  model?: string
  baseUrl?: string
  apiKey?: string
  repoRoot?: string
  stage?: string
  env?: NodeJS.ProcessEnv
  now?: Date
  fetchImpl?: typeof fetch
}): Promise<OpenAiCompatibleChatResult> {
  const env = opts.env ?? process.env
  const fetchFn = opts.fetchImpl ?? fetch

  let apiKey: string
  let baseUrl: string
  let model: string

  if (opts.provider === "aipass") {
    const cfg = getAiPassConfig(env)
    apiKey = (opts.apiKey ?? cfg.apiKey).trim()
    baseUrl = (opts.baseUrl ?? cfg.baseUrl).trim()
    model = (opts.model ?? cfg.model).trim()
    if (!apiKey) {
      throw new Error(
        "AIPASS_API_KEY is not set. Add your TH-AI Passport (AiPASS Developer Route) API key to examples/tutorial/.env."
      )
    }
    assertAiPassQuotaAvailable(opts.repoRoot, env, opts.now)
  } else {
    const cfg = getOpenAiConfig(env)
    apiKey = (opts.apiKey ?? cfg.apiKey).trim()
    baseUrl = (opts.baseUrl ?? cfg.baseUrl).trim()
    model = (opts.model ?? cfg.model).trim()
    if (!apiKey) {
      throw new Error("OPENAI_API_KEY is not set.")
    }
  }

  const url = normalizeChatCompletionsUrl(baseUrl)
  const buildBody = (includeJsonMode: boolean) => {
    const payload: Record<string, unknown> = {
      model,
      messages: opts.messages,
    }
    if (includeJsonMode) {
      payload.response_format = { type: "json_object" }
    }
    if (typeof opts.temperature === "number") {
      payload.temperature = opts.temperature
    }
    if (typeof opts.maxTokens === "number") {
      payload.max_tokens = opts.maxTokens
    }
    return JSON.stringify(payload)
  }

  const send = (includeJsonMode: boolean) =>
    fetchFn(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: buildBody(includeJsonMode),
    })

  let usedJsonMode = Boolean(opts.jsonMode)
  let res = await send(usedJsonMode)

  if (!res.ok && usedJsonMode) {
    const errText = await res.text()
    if (shouldRetryWithoutJsonMode(res.status, errText)) {
      usedJsonMode = false
      res = await send(false)
    } else {
      const label = opts.provider === "aipass" ? "TH-AI Passport (AiPASS)" : "OpenAI"
      throw new Error(`${label} API error (${res.status}): ${errText.slice(0, 300)}`)
    }
  }

  if (!res.ok) {
    const label = opts.provider === "aipass" ? "TH-AI Passport (AiPASS)" : "OpenAI"
    throw new Error(`${label} API error (${res.status}): ${(await res.text()).slice(0, 300)}`)
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>
    usage?: Record<string, unknown>
  }
  const text = data.choices?.[0]?.message?.content ?? ""
  const extracted = extractOpenAiUsage(data)

  // Estimate token footprint when an OpenAI-compatible gateway omits `usage`
  const usage =
    extracted ??
    (opts.provider === "aipass"
      ? {
          inputTokens: Math.max(
            1,
            Math.round(opts.messages.reduce((sum, m) => sum + m.content.length, 0) / 4)
          ),
          outputTokens: Math.max(1, Math.round(text.length / 4)),
          cachedInputTokens: 0,
        }
      : undefined)

  let quota: AiPassQuotaStatus | undefined
  if (opts.provider === "aipass" && usage) {
    quota = recordAiPassTokenUsage(
      opts.repoRoot,
      {
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        cachedInputTokens: usage.cachedInputTokens,
        model,
        stage: opts.stage,
      },
      env,
      opts.now
    )
  }

  return {
    text,
    provider: opts.provider,
    model,
    url,
    usedJsonMode,
    usage,
    quota,
  }
}
