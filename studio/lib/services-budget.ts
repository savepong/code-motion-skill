import { getAiPassQuotaStatus } from "./llm"
import { loadWorkspaceEnv } from "./metrics"
import type {
  CostRates,
  CostSummary,
  CreditMetricsSummary,
  ProjectRecord,
  ServiceBillingCycle,
  ServiceBudgetConfig,
  ServiceBudgetSettings,
  ServiceBudgetSummary,
  ServiceCategory,
  ServiceCreditUnit,
  ServiceUsageBreakdownItem,
  ServiceUsageRow,
} from "./types"

const VALID_CATEGORIES = new Set<ServiceCategory>(["ai", "tts", "music", "cloud", "other"])
const VALID_UNITS = new Set<ServiceCreditUnit>([
  "usd",
  "credits",
  "chars",
  "tokens",
  "tracks",
  "minutes",
])
const VALID_CYCLES = new Set<ServiceBillingCycle>(["monthly", "total", "daily"])

export const BUILTIN_SERVICE_ORDER = [
  "elevenlabs",
  "paxa",
  "gcp",
  "aipass",
  "gemini",
  "anthropic",
  "openai",
  "suno",
  "edge",
] as const

export const DEFAULT_BUILTIN_SERVICES: Record<string, ServiceBudgetConfig> = {
  elevenlabs: {
    id: "elevenlabs",
    name: "ElevenLabs",
    category: "tts",
    enabled: true,
    isBuiltIn: true,
    planName: "Starter ($6/mo · 30K credits)",
    billingCycle: "monthly",
    monthlyBudgetUsd: 6,
    creditUnit: "credits",
    totalCredits: 30_000,
    creditsPer1kUnits: 1000,
    usedCreditsManualOffset: 0,
    usedUsdManualOffset: 0,
    notes: "1 credit/char on Multilingual v2/v3 · 0.5 credit/char on Flash/Turbo",
  },
  paxa: {
    id: "paxa",
    name: "Paxa Labs",
    category: "tts",
    enabled: true,
    isBuiltIn: true,
    planName: "Starter / Refill (10K credits)",
    billingCycle: "monthly",
    monthlyBudgetUsd: 10,
    creditUnit: "credits",
    totalCredits: 10_000,
    creditsPer1kUnits: 10,
    usedCreditsManualOffset: 0,
    usedUsdManualOffset: 0,
    notes: "Thai & Isan dialect voices (~10 credits per 1K chars)",
  },
  gcp: {
    id: "gcp",
    name: "Google Cloud TTS (Chirp 3 HD)",
    category: "tts",
    enabled: true,
    isBuiltIn: true,
    planName: "Free 1M chars/mo · 200 RPM",
    billingCycle: "monthly",
    monthlyBudgetUsd: 0,
    creditUnit: "chars",
    totalCredits: 1_000_000,
    creditsPer1kUnits: 1000,
    usedCreditsManualOffset: 0,
    usedUsdManualOffset: 0,
    notes: "1M chars/mo free with GCP billing enabled; $30/1M ($0.03/1K) overage, no 100 RPD cap",
  },
  aipass: {
    id: "aipass",
    name: "TH-AI Passport (AiPASS)",
    category: "ai",
    enabled: true,
    isBuiltIn: true,
    planName: "Developer Route (Free Daily)",
    billingCycle: "daily",
    monthlyBudgetUsd: 0,
    creditUnit: "tokens",
    totalCredits: 10_000_000,
    usedCreditsManualOffset: 0,
    usedUsdManualOffset: 0,
    notes: "Resets daily at 02:00 ICT · tracked live from .aipass-quota.json",
  },
  gemini: {
    id: "gemini",
    name: "Google Gemini",
    category: "ai",
    enabled: true,
    isBuiltIn: true,
    planName: "Gemini API (LLM + TTS + Lyria)",
    billingCycle: "monthly",
    monthlyBudgetUsd: 15,
    creditUnit: "usd",
    totalCredits: 15,
    usedCreditsManualOffset: 0,
    usedUsdManualOffset: 0,
    notes: "Covers Gemini LLM tokens, Gemini TTS voiceovers & Lyria music",
  },
  anthropic: {
    id: "anthropic",
    name: "Anthropic Claude",
    category: "ai",
    enabled: true,
    isBuiltIn: true,
    planName: "Claude API / Coding",
    billingCycle: "monthly",
    monthlyBudgetUsd: 20,
    creditUnit: "usd",
    totalCredits: 20,
    usedCreditsManualOffset: 0,
    usedUsdManualOffset: 0,
    notes: "Tracked from project token logs & Claude Code session imports",
  },
  openai: {
    id: "openai",
    name: "OpenAI / Codex",
    category: "ai",
    enabled: true,
    isBuiltIn: true,
    planName: "OpenAI API",
    billingCycle: "monthly",
    monthlyBudgetUsd: 10,
    creditUnit: "usd",
    totalCredits: 10,
    usedCreditsManualOffset: 0,
    usedUsdManualOffset: 0,
    notes: "Tracked from API calls & Codex session imports",
  },
  suno: {
    id: "suno",
    name: "Suno AI Music",
    category: "music",
    enabled: true,
    isBuiltIn: true,
    planName: "Pro ($10/mo · 2,500 credits)",
    billingCycle: "monthly",
    monthlyBudgetUsd: 10,
    creditUnit: "credits",
    totalCredits: 2_500,
    creditsPer1kUnits: 10_000, // 10 credits per track
    usedCreditsManualOffset: 0,
    usedUsdManualOffset: 0,
    notes: "~10 credits per generated song track",
  },
  edge: {
    id: "edge",
    name: "Edge TTS & Local Audio",
    category: "tts",
    enabled: true,
    isBuiltIn: true,
    planName: "Free Local / Offline",
    billingCycle: "monthly",
    monthlyBudgetUsd: 0,
    creditUnit: "chars",
    totalCredits: 0,
    usedCreditsManualOffset: 0,
    usedUsdManualOffset: 0,
    notes: "Zero-cost Edge TTS, macOS Say & procedural Web Audio score",
  },
}

export const DEFAULT_SERVICE_BUDGET_SETTINGS: ServiceBudgetSettings = {
  totalBudgetUsd: 50,
  budgetPeriod: "monthly",
  alertThresholdPct: 80,
  services: structuredClone(DEFAULT_BUILTIN_SERVICES),
}

function round4(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 10_000) / 10_000
}

function clampNum(v: unknown, fallback: number, min = 0, max = 1_000_000_000_000): number {
  const n = Number(v)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, n))
}

export function slugifyServiceId(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
}

export function sanitizeServiceBudgetConfig(
  id: string,
  raw?: Partial<ServiceBudgetConfig> | null
): ServiceBudgetConfig {
  const builtin = DEFAULT_BUILTIN_SERVICES[id]
  const src = raw && typeof raw === "object" ? raw : {}
  const fallbackName = builtin?.name ?? id
  const category: ServiceCategory =
    typeof src.category === "string" && VALID_CATEGORIES.has(src.category as ServiceCategory)
      ? (src.category as ServiceCategory)
      : builtin?.category ?? "other"
  const creditUnit: ServiceCreditUnit =
    typeof src.creditUnit === "string" && VALID_UNITS.has(src.creditUnit as ServiceCreditUnit)
      ? (src.creditUnit as ServiceCreditUnit)
      : builtin?.creditUnit ?? "usd"
  const billingCycle: ServiceBillingCycle =
    typeof src.billingCycle === "string" && VALID_CYCLES.has(src.billingCycle as ServiceBillingCycle)
      ? (src.billingCycle as ServiceBillingCycle)
      : builtin?.billingCycle ?? "monthly"

  const out: ServiceBudgetConfig = {
    id,
    name:
      typeof src.name === "string" && src.name.trim()
        ? src.name.trim().slice(0, 80)
        : fallbackName,
    category,
    enabled: typeof src.enabled === "boolean" ? src.enabled : builtin?.enabled ?? true,
    isBuiltIn: Boolean(builtin),
    planName:
      typeof src.planName === "string"
        ? src.planName.trim().slice(0, 100)
        : builtin?.planName ?? "Custom Service",
    billingCycle,
    monthlyBudgetUsd: round4(
      clampNum(src.monthlyBudgetUsd, builtin?.monthlyBudgetUsd ?? 0, 0, 1_000_000)
    ),
    creditUnit,
    totalCredits: round4(clampNum(src.totalCredits, builtin?.totalCredits ?? 0, 0, 1_000_000_000_000)),
    creditsPer1kUnits:
      src.creditsPer1kUnits !== undefined && src.creditsPer1kUnits !== null
        ? round4(clampNum(src.creditsPer1kUnits, builtin?.creditsPer1kUnits ?? 1000, 0, 1_000_000))
        : builtin?.creditsPer1kUnits,
    usedCreditsManualOffset: round4(
      clampNum(src.usedCreditsManualOffset, builtin?.usedCreditsManualOffset ?? 0, 0, 1_000_000_000_000)
    ),
    usedUsdManualOffset: round4(
      clampNum(src.usedUsdManualOffset, builtin?.usedUsdManualOffset ?? 0, 0, 1_000_000)
    ),
    notes:
      typeof src.notes === "string"
        ? src.notes.trim().slice(0, 400) || undefined
        : builtin?.notes,
    updatedAt: typeof src.updatedAt === "string" ? src.updatedAt : undefined,
  }

  if (src.liveRemainingCredits === null) {
    out.liveRemainingCredits = null
  } else if (src.liveRemainingCredits !== undefined && Number.isFinite(Number(src.liveRemainingCredits))) {
    out.liveRemainingCredits = Math.max(0, round4(Number(src.liveRemainingCredits)))
  }
  if (src.liveUsedCredits === null) {
    out.liveUsedCredits = null
  } else if (src.liveUsedCredits !== undefined && Number.isFinite(Number(src.liveUsedCredits))) {
    out.liveUsedCredits = Math.max(0, round4(Number(src.liveUsedCredits)))
  }
  if (src.liveTotalCredits === null) {
    out.liveTotalCredits = null
  } else if (src.liveTotalCredits !== undefined && Number.isFinite(Number(src.liveTotalCredits))) {
    out.liveTotalCredits = Math.max(0, round4(Number(src.liveTotalCredits)))
  }
  if (typeof src.liveSyncedAt === "string" && src.liveSyncedAt.trim()) {
    out.liveSyncedAt = src.liveSyncedAt.trim()
  }
  if (typeof src.liveTier === "string" && src.liveTier.trim()) {
    out.liveTier = src.liveTier.trim().slice(0, 80)
  }
  if (typeof src.liveNextResetAt === "string" && src.liveNextResetAt.trim()) {
    out.liveNextResetAt = src.liveNextResetAt.trim()
  }
  if (typeof src.expiresAt === "string" && /^\d{4}-\d{2}-\d{2}$/.test(src.expiresAt.trim())) {
    out.expiresAt = src.expiresAt.trim()
  }

  return out
}

export function sanitizeServiceBudgetSettings(
  raw?: Partial<ServiceBudgetSettings> | null
): ServiceBudgetSettings {
  const src = raw && typeof raw === "object" ? raw : {}
  const services: Record<string, ServiceBudgetConfig> = {}

  for (const builtinId of BUILTIN_SERVICE_ORDER) {
    services[builtinId] = sanitizeServiceBudgetConfig(builtinId, src.services?.[builtinId])
  }

  if (src.services && typeof src.services === "object") {
    for (const [rawId, cfg] of Object.entries(src.services)) {
      if (services[rawId]) continue
      const cleanId = slugifyServiceId(rawId)
      if (!cleanId || services[cleanId]) continue
      services[cleanId] = sanitizeServiceBudgetConfig(cleanId, cfg)
    }
  }

  const cycleStartDate =
    typeof src.cycleStartDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(src.cycleStartDate.trim())
      ? src.cycleStartDate.trim()
      : undefined

  return {
    totalBudgetUsd: round4(
      clampNum(src.totalBudgetUsd, DEFAULT_SERVICE_BUDGET_SETTINGS.totalBudgetUsd, 0, 10_000_000)
    ),
    budgetPeriod: src.budgetPeriod === "total" ? "total" : "monthly",
    alertThresholdPct: Math.round(
      clampNum(src.alertThresholdPct, DEFAULT_SERVICE_BUDGET_SETTINGS.alertThresholdPct, 10, 100)
    ),
    ...(cycleStartDate ? { cycleStartDate } : {}),
    services,
  }
}

function isServiceEnvConfigured(id: string, env: NodeJS.ProcessEnv): boolean {
  const has = (...keys: string[]) => keys.some((k) => Boolean(env[k]?.trim()))
  switch (id) {
    case "elevenlabs":
      return has("ELEVENLABS_API_KEY")
    case "paxa":
      return has("PAXA_API_KEY", "PAXALABS_API_KEY")
    case "gcp":
      return has("GOOGLE_CLOUD_TTS_API_KEY", "GCP_TTS_API_KEY", "GOOGLE_CLOUD_ACCESS_TOKEN")
    case "aipass":
      return has("AIPASS_API_KEY", "TH_AI_PASSPORT_API_KEY")
    case "gemini":
      return has("GEMINI_API_KEY", "GOOGLE_API_KEY")
    case "anthropic":
      return has("ANTHROPIC_API_KEY")
    case "openai":
      return has("OPENAI_API_KEY")
    case "suno":
      return has("SUNO_API_KEY", "SUNO_COOKIE")
    case "edge":
      return true
    default:
      return true
  }
}

function formatUnitsCompact(units: number, unitLabel: string): string {
  if (units <= 0) return `0 ${unitLabel}`
  if (units >= 1_000_000) return `${(units / 1_000_000).toFixed(2)}M ${unitLabel}`
  if (units >= 10_000) return `${(units / 1_000).toFixed(1)}K ${unitLabel}`
  if (units >= 100) return `${Math.round(units).toLocaleString()} ${unitLabel}`
  return `${Math.round(units * 10) / 10} ${unitLabel}`
}

interface ServiceUsageAccumulator {
  videos: Set<string>
  spendUsd: number
  rawUnits: number
  credits: number
  unitKind: string
  llmTokens: number
  llmSpendUsd: number
  ttsChars: number
  ttsSpendUsd: number
  musicMinutes: number
  musicSpendUsd: number
}

function getOrInitAcc(
  map: Map<string, ServiceUsageAccumulator>,
  id: string,
  unitKind: string
): ServiceUsageAccumulator {
  const existing = map.get(id)
  if (existing) return existing
  const created: ServiceUsageAccumulator = {
    videos: new Set<string>(),
    spendUsd: 0,
    rawUnits: 0,
    credits: 0,
    unitKind,
    llmTokens: 0,
    llmSpendUsd: 0,
    ttsChars: 0,
    ttsSpendUsd: 0,
    musicMinutes: 0,
    musicSpendUsd: 0,
  }
  map.set(id, created)
  return created
}

/**
 * Aggregates real per-service usage, spend, total budget, and remaining credits
 * across all scanned workspace projects, TH-AI Passport quota ledger, and saved live API snapshots.
 */
export function buildServiceBudgetSummary(
  repoRoot: string,
  projects: ProjectRecord[],
  costSummary: CostSummary,
  costRates: CostRates,
  rawSettings?: Partial<ServiceBudgetSettings> | null,
  env: NodeJS.ProcessEnv = process.env
): ServiceBudgetSummary {
  loadWorkspaceEnv(repoRoot)
  const config = sanitizeServiceBudgetSettings(rawSettings)
  const aipassQuota = getAiPassQuotaStatus(repoRoot, env)
  const cycleStartMs = config.cycleStartDate ? Date.parse(`${config.cycleStartDate}T00:00:00Z`) : null

  const accMap = new Map<string, ServiceUsageAccumulator>()
  const unitDefaults: Record<string, string> = {
    elevenlabs: "chars",
    paxa: "chars",
    gcp: "chars",
    aipass: "tokens",
    gemini: "tokens/chars",
    anthropic: "tokens",
    openai: "tokens",
    suno: "tracks",
    edge: "chars",
  }

  for (const p of projects) {
    if (cycleStartMs && Date.parse(p.updatedAt) < cycleStartMs) continue

    // 1. Voiceover / TTS attribution
    const vEngine = (p.cost.voiceEngine || "none").toLowerCase()
    if (vEngine !== "none" && vEngine !== "legacy") {
      const parts = vEngine.split("+").filter(Boolean)
      const splitCount = Math.max(1, parts.length)
      const charsPerPart = (p.cost.voiceChars * Math.max(1, p.cost.voiceRuns)) / splitCount
      const usdPerPart = p.cost.voiceoverUsd / splitCount
      const isElevenFlash =
        (p.cost.voiceModel || "").toLowerCase().includes("flash") ||
        (p.cost.voiceModel || "").toLowerCase().includes("turbo")

      for (const eng of parts) {
        const targetId =
          eng === "elevenlabs" || eng === "paxa" || eng === "gemini" || eng === "gcp" || eng === "openai"
            ? eng
            : eng === "edge" || eng === "say" || eng === "local"
              ? "edge"
              : null
        if (!targetId) continue
        const acc = getOrInitAcc(accMap, targetId, unitDefaults[targetId] ?? "chars")
        acc.videos.add(p.id)
        acc.spendUsd += usdPerPart
        acc.rawUnits += charsPerPart
        acc.ttsChars += charsPerPart
        acc.ttsSpendUsd += usdPerPart
        if (targetId === "elevenlabs") {
          const mult = isElevenFlash ? 0.5 : 1.0
          const ratePer1k = config.services.elevenlabs?.creditsPer1kUnits ?? 1000
          acc.credits += (charsPerPart / 1000) * ratePer1k * mult
        } else if (targetId === "paxa") {
          const ratePer1k = config.services.paxa?.creditsPer1kUnits ?? 10
          acc.credits += (charsPerPart / 1000) * ratePer1k
        } else if (targetId === "gemini" || targetId === "openai") {
          acc.credits += usdPerPart
        } else {
          acc.credits += charsPerPart
        }
      }
    }

    // 2. Music generation attribution
    const mProv = (p.cost.musicProvider || "none").toLowerCase()
    if (mProv === "suno") {
      const acc = getOrInitAcc(accMap, "suno", "tracks")
      const tracks = Math.max(1, p.cost.musicRuns)
      acc.videos.add(p.id)
      acc.spendUsd += p.cost.musicUsd
      acc.rawUnits += tracks
      const creditsPerTrack = (config.services.suno?.creditsPer1kUnits ?? 10_000) / 1000
      acc.credits += tracks * creditsPerTrack
    } else if (mProv === "lyria") {
      const acc = getOrInitAcc(accMap, "gemini", "tokens/chars")
      const lyriaMins = Math.max(0.5, (p.durationSec || 45) / 60) * Math.max(1, p.cost.musicRuns)
      acc.videos.add(p.id)
      acc.spendUsd += p.cost.musicUsd
      acc.credits += p.cost.musicUsd
      acc.musicMinutes += lyriaMins
      acc.musicSpendUsd += p.cost.musicUsd
    } else if (mProv === "elevenlabs") {
      const acc = getOrInitAcc(accMap, "elevenlabs", "chars")
      acc.videos.add(p.id)
      acc.spendUsd += p.cost.musicUsd
      // Estimate music credits by USD ratio against starter rate
      const usdPer1k = Math.max(0.01, costRates.elevenlabsPer1kChars || 0.2)
      acc.credits += (p.cost.musicUsd / usdPer1k) * 1000
    } else if (mProv === "procedural" || mProv === "acestep" || mProv === "acestep-hf") {
      const acc = getOrInitAcc(accMap, "edge", "chars")
      acc.videos.add(p.id)
      acc.spendUsd += p.cost.musicUsd
    }

    // 3. AI LLM token & spend attribution
    if (p.cost.tokenEvents.length > 0) {
      for (const ev of p.cost.tokenEvents) {
        if (cycleStartMs && Date.parse(ev.at) < cycleStartMs) continue
        const prov = ev.provider
        if (prov !== "aipass" && prov !== "gemini" && prov !== "anthropic" && prov !== "openai") {
          continue
        }
        const tokTotal = ev.inputTokens + ev.outputTokens + ev.cachedInputTokens
        const acc = getOrInitAcc(accMap, prov, unitDefaults[prov] ?? "tokens")
        acc.videos.add(p.id)
        acc.spendUsd += ev.costUsd ?? 0
        acc.rawUnits += tokTotal
        acc.llmTokens += tokTotal
        acc.llmSpendUsd += ev.costUsd ?? 0
        acc.credits += prov === "aipass" ? tokTotal : ev.costUsd ?? 0
      }
    } else if (p.cost.aiUsd > 0 || p.cost.totalTokens > 0) {
      const aiProv = (p.cost.aiProvider || "").toLowerCase()
      if (
        aiProv === "aipass" ||
        aiProv === "gemini" ||
        aiProv === "anthropic" ||
        aiProv === "openai"
      ) {
        const acc = getOrInitAcc(accMap, aiProv, unitDefaults[aiProv] ?? "tokens")
        acc.videos.add(p.id)
        acc.spendUsd += p.cost.aiUsd
        acc.rawUnits += p.cost.totalTokens
        acc.llmTokens += p.cost.totalTokens
        acc.llmSpendUsd += p.cost.aiUsd
        acc.credits += aiProv === "aipass" ? p.cost.totalTokens : p.cost.aiUsd
      }
    }
  }

  const orderedIds = [
    ...BUILTIN_SERVICE_ORDER,
    ...Object.keys(config.services)
      .filter((id) => !(BUILTIN_SERVICE_ORDER as readonly string[]).includes(id))
      .sort(),
  ]

  const rows: ServiceUsageRow[] = []
  let allocatedServicesBudgetUsd = 0
  let totalServiceSpendUsd = 0
  let warningServicesCount = 0
  let criticalServicesCount = 0

  for (const id of orderedIds) {
    const svc = config.services[id]
    if (!svc) continue
    const acc = accMap.get(id)
    const configured = isServiceEnvConfigured(id, env)
    const trackedVideosCount = acc?.videos.size ?? 0
    const trackedSpendUsd = round4(acc?.spendUsd ?? 0)
    const trackedUnits = Math.round(acc?.rawUnits ?? 0)
    const trackedCredits = round4(acc?.credits ?? 0)

    let totalCredits = svc.totalCredits
    let usedCredits = round4(trackedCredits + svc.usedCreditsManualOffset)
    let remainingCredits: number | null = null
    let source: ServiceUsageRow["source"] =
      trackedVideosCount > 0 || trackedCredits > 0 ? "workspace-tracked" : "manual"
    let liveSyncedAt = svc.liveSyncedAt
    let liveTier = svc.liveTier
    let liveNextResetAt = svc.liveNextResetAt

    // Live quota ledger for TH-AI Passport (AiPASS)
    if (id === "aipass" && aipassQuota.configured) {
      totalCredits = aipassQuota.dailyTokenLimit > 0 ? aipassQuota.dailyTokenLimit : svc.totalCredits
      usedCredits = aipassQuota.usedTokens + svc.usedCreditsManualOffset
      remainingCredits =
        totalCredits > 0 ? Math.max(0, totalCredits - usedCredits) : aipassQuota.remainingTokens
      source = "quota-ledger"
      liveTier = aipassQuota.model
      liveNextResetAt = aipassQuota.resetAtIso
      liveSyncedAt = aipassQuota.lastUsedAt ?? liveSyncedAt
    } else if (
      typeof svc.liveTotalCredits === "number" &&
      typeof svc.liveUsedCredits === "number" &&
      svc.liveTotalCredits > 0
    ) {
      // Live API synced credits (e.g. ElevenLabs /v1/user/subscription)
      totalCredits = svc.liveTotalCredits
      usedCredits = svc.liveUsedCredits
      remainingCredits =
        typeof svc.liveRemainingCredits === "number"
          ? svc.liveRemainingCredits
          : Math.max(0, totalCredits - usedCredits)
      source = "live-api"
    } else if (svc.creditUnit === "usd") {
      // For USD-denominated services (Gemini, Anthropic, OpenAI, custom USD pools)
      const usdPool = svc.totalCredits > 0 ? svc.totalCredits : svc.monthlyBudgetUsd
      totalCredits = usdPool
      usedCredits = round4(trackedSpendUsd + svc.usedUsdManualOffset + svc.usedCreditsManualOffset)
      remainingCredits = totalCredits > 0 ? round4(Math.max(0, totalCredits - usedCredits)) : null
    } else if (totalCredits > 0) {
      remainingCredits = round4(Math.max(0, totalCredits - usedCredits))
    }

    const totalSpendUsd = round4(trackedSpendUsd + svc.usedUsdManualOffset)
    const remainingBudgetUsd =
      svc.monthlyBudgetUsd > 0 ? round4(svc.monthlyBudgetUsd - totalSpendUsd) : null
    const budgetUsedPct =
      svc.monthlyBudgetUsd > 0
        ? Math.min(999, Math.round((totalSpendUsd / svc.monthlyBudgetUsd) * 1000) / 10)
        : null
    const creditUsedPct =
      totalCredits > 0
        ? Math.min(999, Math.round((usedCredits / totalCredits) * 1000) / 10)
        : null

    const peakPct = Math.max(budgetUsedPct ?? 0, creditUsedPct ?? 0)
    let status: ServiceUsageRow["status"] = "healthy"
    if (svc.monthlyBudgetUsd === 0 && totalCredits === 0 && totalSpendUsd === 0) {
      status = "free"
    } else if (!configured && trackedVideosCount === 0 && totalSpendUsd === 0 && usedCredits === 0) {
      status = "unconfigured"
    } else if (
      peakPct >= 100 ||
      (remainingCredits !== null && remainingCredits <= 0 && totalCredits > 0)
    ) {
      status = "critical"
    } else if (peakPct >= config.alertThresholdPct) {
      status = "warning"
    }

    if (svc.enabled) {
      allocatedServicesBudgetUsd += svc.monthlyBudgetUsd
      totalServiceSpendUsd += totalSpendUsd
      if (status === "warning") warningServicesCount += 1
      if (status === "critical") criticalServicesCount += 1
    }

    const unitLabel =
      id === "suno"
        ? "tracks"
        : svc.creditUnit === "tokens" || id === "anthropic" || id === "openai" || id === "aipass"
          ? "tokens"
          : id === "gemini"
            ? "units"
            : svc.creditUnit === "minutes"
              ? "min"
              : svc.creditUnit === "credits" && svc.category !== "tts"
                ? "credits"
                : "chars"

    const usageBreakdown: ServiceUsageBreakdownItem[] = []
    if (acc) {
      if (acc.llmTokens > 0 || acc.llmSpendUsd > 0) {
        usageBreakdown.push({
          kind: "llm",
          label: "LLM",
          units: formatUnitsCompact(acc.llmTokens, "tok"),
          spendUsd: round4(acc.llmSpendUsd),
        })
      }
      if (acc.ttsChars > 0 || acc.ttsSpendUsd > 0) {
        usageBreakdown.push({
          kind: "tts",
          label: "TTS",
          units: formatUnitsCompact(acc.ttsChars, "chars"),
          spendUsd: round4(acc.ttsSpendUsd),
        })
      }
      if (acc.musicMinutes > 0 || acc.musicSpendUsd > 0) {
        usageBreakdown.push({
          kind: "music",
          label: id === "gemini" ? "Lyria" : "Music",
          units: `${Math.round(acc.musicMinutes * 10) / 10} min`,
          spendUsd: round4(acc.musicSpendUsd),
        })
      }
    }

    const trackedUnitsLabel =
      id === "gemini" && usageBreakdown.length > 0
        ? usageBreakdown.map((b) => `${b.label} ${b.units}`).join(" · ")
        : formatUnitsCompact(trackedUnits, unitLabel)

    rows.push({
      id: svc.id,
      name: svc.name,
      category: svc.category,
      enabled: svc.enabled,
      isBuiltIn: Boolean(svc.isBuiltIn),
      configured,
      planName: svc.planName,
      billingCycle: svc.billingCycle,
      creditUnit: svc.creditUnit,
      monthlyBudgetUsd: svc.monthlyBudgetUsd,
      trackedVideosCount,
      trackedSpendUsd,
      trackedUnits,
      trackedUnitsLabel,
      trackedCredits,
      usedCreditsManualOffset: svc.usedCreditsManualOffset,
      usedUsdManualOffset: svc.usedUsdManualOffset,
      totalCredits,
      usedCredits,
      remainingCredits,
      creditUsedPct,
      totalSpendUsd,
      remainingBudgetUsd,
      budgetUsedPct,
      status,
      source,
      supportsLiveSync: id === "elevenlabs" || id === "aipass",
      liveSyncedAt,
      liveTier,
      liveNextResetAt,
      expiresAt: svc.expiresAt,
      ...(usageBreakdown.length > 0 ? { usageBreakdown } : {}),
      notes: svc.notes,
    })
  }

  // Aggregate USD credit pools & Gemini multi-modality credit burn metrics
  let totalCreditPoolUsd = 0
  let usedCreditPoolUsd = 0
  let remainingCreditPoolUsd = 0
  let meteredServicesCount = 0
  for (const row of rows) {
    if (!row.enabled) continue
    if (row.creditUnit === "usd" && row.totalCredits > 0) {
      totalCreditPoolUsd += row.totalCredits
      usedCreditPoolUsd += row.usedCredits
      remainingCreditPoolUsd += row.remainingCredits ?? Math.max(0, row.totalCredits - row.usedCredits)
    } else if (row.creditUnit !== "usd" && row.totalCredits > 0) {
      meteredServicesCount += 1
    }
  }
  totalCreditPoolUsd = round4(totalCreditPoolUsd)
  usedCreditPoolUsd = round4(usedCreditPoolUsd)
  remainingCreditPoolUsd = round4(remainingCreditPoolUsd)
  const creditPoolUsedPct =
    totalCreditPoolUsd > 0
      ? Math.min(999, Math.round((usedCreditPoolUsd / totalCreditPoolUsd) * 1000) / 10)
      : 0

  const geminiRow = rows.find((r) => r.id === "gemini")
  const geminiAcc = accMap.get("gemini")
  const geminiPoolUsd = round4(geminiRow?.creditUnit === "usd" ? geminiRow.totalCredits : 0)
  const geminiUsedUsd = round4(geminiRow?.creditUnit === "usd" ? geminiRow.usedCredits : 0)
  const geminiRemainingUsd = round4(
    geminiRow?.creditUnit === "usd"
      ? (geminiRow.remainingCredits ?? Math.max(0, geminiPoolUsd - geminiUsedUsd))
      : 0
  )
  const geminiUsedPct =
    geminiPoolUsd > 0
      ? Math.min(999, Math.round((geminiUsedUsd / geminiPoolUsd) * 1000) / 10)
      : 0

  // Include any unattributed custom/render/AI spend from CostSummary so Total Budget reflects actual studio spend
  const unattributedCatalogSpendUsd = Math.max(
    0,
    round4(costSummary.totalCostUsd - rows.reduce((s, r) => s + r.trackedSpendUsd, 0))
  )
  const totalSpentUsd = round4(totalServiceSpendUsd + unattributedCatalogSpendUsd)
  const effectiveTotalBudgetUsd =
    config.totalBudgetUsd > 0 ? config.totalBudgetUsd : round4(allocatedServicesBudgetUsd)
  const remainingBudgetUsd = round4(effectiveTotalBudgetUsd - totalSpentUsd)
  const budgetUsedPct =
    effectiveTotalBudgetUsd > 0
      ? Math.round((totalSpentUsd / effectiveTotalBudgetUsd) * 1000) / 10
      : 0
  const overBudget = effectiveTotalBudgetUsd > 0 && totalSpentUsd > effectiveTotalBudgetUsd

  const avgCost = costSummary.avgCostPerVideoUsd
  const estRemainingVideos =
    avgCost > 0 && remainingBudgetUsd > 0 ? Math.floor(remainingBudgetUsd / avgCost) : null
  const countedVideos = costSummary.paidVideosCount + costSummary.freeVideosCount
  const avgApiCost =
    countedVideos > 0 && costSummary.totalApiOnlyUsd > 0
      ? costSummary.totalApiOnlyUsd / countedVideos
      : avgCost
  const estCreditRunwayVideos =
    avgApiCost > 0 && remainingCreditPoolUsd > 0
      ? Math.floor(remainingCreditPoolUsd / avgApiCost)
      : null

  const creditsSummary: CreditMetricsSummary = {
    totalCreditPoolUsd,
    usedCreditPoolUsd,
    remainingCreditPoolUsd,
    creditPoolUsedPct,
    geminiPoolUsd,
    geminiUsedUsd,
    geminiRemainingUsd,
    geminiUsedPct,
    geminiLlmTokens: Math.round(geminiAcc?.llmTokens ?? 0),
    geminiLlmSpendUsd: round4(geminiAcc?.llmSpendUsd ?? 0),
    geminiTtsChars: Math.round(geminiAcc?.ttsChars ?? 0),
    geminiTtsSpendUsd: round4(geminiAcc?.ttsSpendUsd ?? 0),
    geminiLyriaMinutes: Math.round((geminiAcc?.musicMinutes ?? 0) * 10) / 10,
    geminiLyriaSpendUsd: round4(geminiAcc?.musicSpendUsd ?? 0),
    meteredServicesCount,
    estCreditRunwayVideos,
  }

  return {
    config,
    totalBudgetUsd: effectiveTotalBudgetUsd,
    allocatedServicesBudgetUsd: round4(allocatedServicesBudgetUsd),
    totalSpentUsd,
    totalTrackedApiUsd: costSummary.totalApiOnlyUsd,
    totalTrackedFullUsd: costSummary.totalFullCostUsd,
    remainingBudgetUsd,
    budgetUsedPct,
    overBudget,
    estRemainingVideos,
    warningServicesCount,
    criticalServicesCount,
    creditsSummary,
    services: rows,
  }
}

export interface LiveCreditSyncResult {
  serviceId: string
  ok: boolean
  detail: string
  patch?: Partial<ServiceBudgetConfig>
}

/**
 * Fetches live remaining credits from supported provider APIs (ElevenLabs subscription endpoint)
 * and refreshes the local TH-AI Passport daily quota ledger.
 */
export async function syncLiveServiceCredits(
  repoRoot: string,
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl: typeof fetch = fetch
): Promise<LiveCreditSyncResult[]> {
  loadWorkspaceEnv(repoRoot)
  const results: LiveCreditSyncResult[] = []
  const nowIso = new Date().toISOString()

  // 1. ElevenLabs live subscription quota (/v1/user/subscription)
  const elevenKey = env.ELEVENLABS_API_KEY?.trim()
  if (elevenKey) {
    try {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 8000)
      try {
        const res = await fetchImpl("https://api.elevenlabs.io/v1/user/subscription", {
          headers: { "xi-api-key": elevenKey },
          signal: controller.signal,
        })
        if (!res.ok) {
          const text = await res.text().catch(() => "")
          results.push({
            serviceId: "elevenlabs",
            ok: false,
            detail: `HTTP ${res.status}: ${text.slice(0, 120) || "Failed to query ElevenLabs subscription"}`,
          })
        } else {
          const body = (await res.json()) as {
            character_count?: number
            character_limit?: number
            tier?: string
            next_character_count_reset_unix?: number
          }
          const used = Math.max(0, Number(body.character_count) || 0)
          const limit = Math.max(0, Number(body.character_limit) || 0)
          const remaining = Math.max(0, limit - used)
          const nextReset =
            typeof body.next_character_count_reset_unix === "number" &&
            body.next_character_count_reset_unix > 0
              ? new Date(body.next_character_count_reset_unix * 1000).toISOString()
              : undefined
          results.push({
            serviceId: "elevenlabs",
            ok: true,
            detail: `${remaining.toLocaleString()} / ${limit.toLocaleString()} credits remaining (${body.tier ?? "active"})`,
            patch: {
              totalCredits: limit > 0 ? limit : undefined,
              liveUsedCredits: used,
              liveTotalCredits: limit,
              liveRemainingCredits: remaining,
              liveTier: body.tier,
              liveNextResetAt: nextReset,
              liveSyncedAt: nowIso,
            },
          })
        }
      } finally {
        clearTimeout(timer)
      }
    } catch (err) {
      results.push({
        serviceId: "elevenlabs",
        ok: false,
        detail: err instanceof Error ? err.message : String(err),
      })
    }
  } else {
    results.push({
      serviceId: "elevenlabs",
      ok: false,
      detail: "ELEVENLABS_API_KEY not set in .env (using local workspace tracking)",
    })
  }

  // 2. TH-AI Passport (AiPASS) local daily quota ledger
  const aipass = getAiPassQuotaStatus(repoRoot, env)
  if (aipass.configured) {
    const rem = aipass.remainingTokens ?? 0
    results.push({
      serviceId: "aipass",
      ok: true,
      detail: `${rem.toLocaleString()} / ${aipass.dailyTokenLimit.toLocaleString()} tokens remaining today`,
      patch: {
        totalCredits: aipass.dailyTokenLimit,
        liveUsedCredits: aipass.usedTokens,
        liveTotalCredits: aipass.dailyTokenLimit,
        liveRemainingCredits: rem,
        liveTier: aipass.model,
        liveNextResetAt: aipass.resetAtIso,
        liveSyncedAt: nowIso,
      },
    })
  } else {
    results.push({
      serviceId: "aipass",
      ok: false,
      detail: "AIPASS_API_KEY not set in .env",
    })
  }

  return results
}
