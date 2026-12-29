import { randomBytes } from "node:crypto"
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { basename, dirname, join, resolve } from "node:path"
import type {
  CostRates,
  ProjectRecord,
  TokenUsageEvent,
  TokenUsageFile,
  TokenUsageProvider,
  TokenUsageSource,
  TokenUsageStage,
} from "./types"

export interface ModelTokenRate {
  pattern: RegExp
  provider: TokenUsageProvider
  label: string
  inputPer1M: number
  outputPer1M: number
  cachedInputPer1M: number
  cacheWritePer1M?: number
}

// Reference API pricing (USD per 1M tokens). Unknown models fall back to CostRates.
export const MODEL_TOKEN_PRICING: ModelTokenRate[] = [
  // TH-AI Passport / AiPASS Developer Route (free sovereign Thailand GPU quota)
  { pattern: /aipass|deepseek-flash|nemotron/i, provider: "aipass", label: "TH-AI Passport (AiPASS)", inputPer1M: 0, outputPer1M: 0, cachedInputPer1M: 0 },
  // Google Gemini
  { pattern: /gemini-2\.5-flash-lite/i, provider: "gemini", label: "Gemini 2.5 Flash-Lite", inputPer1M: 0.1, outputPer1M: 0.4, cachedInputPer1M: 0.025 },
  { pattern: /gemini-2\.5-flash/i, provider: "gemini", label: "Gemini 2.5 Flash", inputPer1M: 0.3, outputPer1M: 2.5, cachedInputPer1M: 0.075 },
  { pattern: /gemini-2\.5-pro/i, provider: "gemini", label: "Gemini 2.5 Pro", inputPer1M: 1.25, outputPer1M: 10.0, cachedInputPer1M: 0.3125 },
  { pattern: /gemini-2\.0-flash/i, provider: "gemini", label: "Gemini 2.0 Flash", inputPer1M: 0.1, outputPer1M: 0.4, cachedInputPer1M: 0.025 },
  { pattern: /gemini-3(?:\.\d+)?-flash-lite/i, provider: "gemini", label: "Gemini 3 Flash-Lite", inputPer1M: 0.3, outputPer1M: 2.5, cachedInputPer1M: 0.03 },
  { pattern: /gemini-3(?:\.\d+)?-flash/i, provider: "gemini", label: "Gemini 3 Flash", inputPer1M: 0.5, outputPer1M: 3.0, cachedInputPer1M: 0.05 },
  { pattern: /gemini-3|gemini-4/i, provider: "gemini", label: "Gemini Pro", inputPer1M: 2.0, outputPer1M: 12.0, cachedInputPer1M: 0.5 },
  // Anthropic Claude
  { pattern: /claude-opus-4/i, provider: "anthropic", label: "Claude Opus 4", inputPer1M: 15.0, outputPer1M: 75.0, cachedInputPer1M: 1.5, cacheWritePer1M: 18.75 },
  { pattern: /claude-sonnet-4|claude-3-7-sonnet|claude-3-5-sonnet/i, provider: "anthropic", label: "Claude Sonnet", inputPer1M: 3.0, outputPer1M: 15.0, cachedInputPer1M: 0.3, cacheWritePer1M: 3.75 },
  { pattern: /claude-.*haiku/i, provider: "anthropic", label: "Claude Haiku", inputPer1M: 0.8, outputPer1M: 4.0, cachedInputPer1M: 0.08, cacheWritePer1M: 1.0 },
  // OpenAI
  { pattern: /gpt-4o-mini/i, provider: "openai", label: "GPT-4o mini", inputPer1M: 0.15, outputPer1M: 0.6, cachedInputPer1M: 0.075 },
  { pattern: /gpt-4o/i, provider: "openai", label: "GPT-4o", inputPer1M: 2.5, outputPer1M: 10.0, cachedInputPer1M: 1.25 },
  { pattern: /gpt-4\.1-mini/i, provider: "openai", label: "GPT-4.1 mini", inputPer1M: 0.4, outputPer1M: 1.6, cachedInputPer1M: 0.1 },
  { pattern: /gpt-4\.1-nano/i, provider: "openai", label: "GPT-4.1 nano", inputPer1M: 0.1, outputPer1M: 0.4, cachedInputPer1M: 0.025 },
  { pattern: /gpt-4\.1/i, provider: "openai", label: "GPT-4.1", inputPer1M: 2.0, outputPer1M: 8.0, cachedInputPer1M: 0.5 },
  { pattern: /gpt-5-mini/i, provider: "openai", label: "GPT-5 mini", inputPer1M: 0.25, outputPer1M: 2.0, cachedInputPer1M: 0.025 },
  { pattern: /gpt-5/i, provider: "openai", label: "GPT-5", inputPer1M: 1.25, outputPer1M: 10.0, cachedInputPer1M: 0.125 },
  { pattern: /\bo4-mini\b|\bo3-mini\b/i, provider: "openai", label: "OpenAI Reasoning mini", inputPer1M: 1.1, outputPer1M: 4.4, cachedInputPer1M: 0.275 },
  { pattern: /\bo3\b/i, provider: "openai", label: "OpenAI o3", inputPer1M: 2.0, outputPer1M: 8.0, cachedInputPer1M: 0.5 },
]

const VALID_SOURCES = new Set<TokenUsageSource>(["api", "manual", "claude-code", "codex"])
const VALID_STAGES = new Set<TokenUsageStage>([
  "generate",
  "script",
  "visuals",
  "audio",
  "review",
  "fix",
  "advisor",
  "other",
])
const VALID_PROVIDERS = new Set<TokenUsageProvider>(["aipass", "gemini", "anthropic", "openai", "other"])

function round6(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 1_000_000) / 1_000_000
}

function clampInt(v: unknown, max = 500_000_000): number {
  const n = Math.round(Number(v) || 0)
  if (!Number.isFinite(n) || n < 0) return 0
  return Math.min(max, n)
}

export function inferProviderFromModel(model: string): TokenUsageProvider {
  const m = model.toLowerCase()
  if (m.includes("aipass") || m.includes("deepseek-flash") || m.includes("nemotron")) return "aipass"
  if (m.includes("gemini")) return "gemini"
  if (m.includes("claude")) return "anthropic"
  if (m.includes("gpt") || /^o[134]/.test(m) || m.includes("codex")) return "openai"
  return "other"
}

export function resolveModelPricing(
  model: string,
  fallbackRates: Pick<CostRates, "aiInputPer1MTokens" | "aiOutputPer1MTokens">
): { inputPer1M: number; outputPer1M: number; cachedInputPer1M: number; cacheWritePer1M: number } {
  const matched = MODEL_TOKEN_PRICING.find((r) => r.pattern.test(model))
  if (matched) {
    return {
      inputPer1M: matched.inputPer1M,
      outputPer1M: matched.outputPer1M,
      cachedInputPer1M: matched.cachedInputPer1M,
      cacheWritePer1M: matched.cacheWritePer1M ?? matched.inputPer1M * 1.25,
    }
  }
  return {
    inputPer1M: fallbackRates.aiInputPer1MTokens,
    outputPer1M: fallbackRates.aiOutputPer1MTokens,
    cachedInputPer1M: fallbackRates.aiInputPer1MTokens * 0.1,
    cacheWritePer1M: fallbackRates.aiInputPer1MTokens * 1.25,
  }
}

export function computeTokenEventCostUsd(
  event: Pick<
    TokenUsageEvent,
    "model" | "inputTokens" | "outputTokens" | "cachedInputTokens" | "cacheCreationTokens" | "costUsd"
  > & { provider?: TokenUsageProvider },
  fallbackRates: Pick<CostRates, "aiInputPer1MTokens" | "aiOutputPer1MTokens">
): number {
  if (typeof event.costUsd === "number" && Number.isFinite(event.costUsd) && event.costUsd >= 0) {
    return round6(event.costUsd)
  }
  if (event.provider === "aipass") {
    return 0
  }
  const pricing = resolveModelPricing(event.model || "", fallbackRates)
  const inputCost = (Math.max(0, event.inputTokens) / 1_000_000) * pricing.inputPer1M
  const outputCost = (Math.max(0, event.outputTokens) / 1_000_000) * pricing.outputPer1M
  const cachedCost = (Math.max(0, event.cachedInputTokens) / 1_000_000) * pricing.cachedInputPer1M
  const cacheWriteCost =
    (Math.max(0, event.cacheCreationTokens ?? 0) / 1_000_000) * pricing.cacheWritePer1M
  return round6(inputCost + outputCost + cachedCost + cacheWriteCost)
}

export function sanitizeTokenEvent(raw: Partial<TokenUsageEvent>): TokenUsageEvent {
  const model = String(raw.model ?? "unknown").trim().slice(0, 80) || "unknown"
  const provider: TokenUsageProvider =
    raw.provider && VALID_PROVIDERS.has(raw.provider)
      ? raw.provider
      : inferProviderFromModel(model)
  const source: TokenUsageSource =
    raw.source && VALID_SOURCES.has(raw.source) ? raw.source : "manual"
  const stage: TokenUsageStage =
    raw.stage && VALID_STAGES.has(raw.stage) ? raw.stage : "other"

  const inputTokens = clampInt(raw.inputTokens)
  const outputTokens = clampInt(raw.outputTokens)
  const cachedInputTokens = clampInt(raw.cachedInputTokens)
  const cacheCreationTokens =
    raw.cacheCreationTokens !== undefined ? clampInt(raw.cacheCreationTokens) : undefined

  const costUsd =
    raw.costUsd !== undefined &&
    raw.costUsd !== null &&
    Number.isFinite(Number(raw.costUsd)) &&
    Number(raw.costUsd) >= 0
      ? round6(Number(raw.costUsd))
      : undefined

  return {
    id:
      String(raw.id || "").trim().slice(0, 120) ||
      `tok_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    at: raw.at && !Number.isNaN(Date.parse(raw.at)) ? raw.at : new Date().toISOString(),
    source,
    stage,
    provider,
    model,
    inputTokens,
    outputTokens,
    cachedInputTokens,
    ...(cacheCreationTokens && cacheCreationTokens > 0 ? { cacheCreationTokens } : {}),
    ...(costUsd !== undefined ? { costUsd } : {}),
    ...(raw.sessionId ? { sessionId: String(raw.sessionId).trim().slice(0, 120) } : {}),
    ...(raw.notes ? { notes: String(raw.notes).trim().slice(0, 240) } : {}),
  }
}

export function getTokenUsageFilePath(projectDir: string): string {
  return join(projectDir, "usage.json")
}

export function readProjectTokenUsage(projectDir: string | undefined): TokenUsageEvent[] {
  if (!projectDir) return []
  const filePath = getTokenUsageFilePath(projectDir)
  if (!existsSync(filePath)) return []
  try {
    const raw = JSON.parse(readFileSync(filePath, "utf8")) as Partial<TokenUsageFile>
    if (!Array.isArray(raw.events)) return []
    return raw.events
      .filter((e) => e && typeof e === "object")
      .map((e) => sanitizeTokenEvent(e))
  } catch {
    return []
  }
}

export function writeProjectTokenUsage(
  projectDir: string,
  projectId: string,
  events: TokenUsageEvent[]
): TokenUsageFile {
  const filePath = getTokenUsageFilePath(projectDir)
  mkdirSync(dirname(filePath), { recursive: true })
  const deduped = new Map<string, TokenUsageEvent>()
  for (const ev of events) {
    const clean = sanitizeTokenEvent(ev)
    deduped.set(clean.id, clean)
  }
  const sorted = Array.from(deduped.values()).sort(
    (a, b) => Date.parse(b.at) - Date.parse(a.at) || a.id.localeCompare(b.id)
  )
  const payload: TokenUsageFile = {
    schemaVersion: 1,
    projectId,
    updatedAt: new Date().toISOString(),
    events: sorted,
  }
  const tmpPath = `${filePath}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`
  writeFileSync(tmpPath, JSON.stringify(payload, null, 2) + "\n", "utf8")
  renameSync(tmpPath, filePath)
  return payload
}

export function appendProjectTokenEvent(
  projectDir: string,
  projectId: string,
  event: Partial<TokenUsageEvent>
): { added: boolean; event: TokenUsageEvent; file: TokenUsageFile } {
  const existing = readProjectTokenUsage(projectDir)
  const clean = sanitizeTokenEvent(event)
  const alreadyExists = existing.some((e) => e.id === clean.id)
  const next = alreadyExists
    ? existing.map((e) => (e.id === clean.id ? clean : e))
    : [clean, ...existing]
  const file = writeProjectTokenUsage(projectDir, projectId, next)
  return { added: !alreadyExists, event: clean, file }
}

export function removeProjectTokenEvent(
  projectDir: string,
  projectId: string,
  eventId: string
): { removed: boolean; file: TokenUsageFile } {
  const existing = readProjectTokenUsage(projectDir)
  const filtered = existing.filter((e) => e.id !== eventId)
  const file = writeProjectTokenUsage(projectDir, projectId, filtered)
  return { removed: filtered.length !== existing.length, file }
}

export function mergeTokenEvents(
  diskEvents: TokenUsageEvent[],
  overrideEvents: TokenUsageEvent[] = []
): TokenUsageEvent[] {
  const map = new Map<string, TokenUsageEvent>()
  for (const ev of diskEvents) map.set(ev.id, sanitizeTokenEvent(ev))
  for (const ev of overrideEvents) map.set(ev.id, sanitizeTokenEvent(ev))
  return Array.from(map.values()).sort(
    (a, b) => Date.parse(b.at) - Date.parse(a.at) || a.id.localeCompare(b.id)
  )
}

export function extractGeminiUsage(data: unknown): {
  inputTokens: number
  outputTokens: number
  cachedInputTokens: number
} | null {
  const meta = (data as { usageMetadata?: Record<string, unknown> } | null)?.usageMetadata
  if (!meta || typeof meta !== "object") return null
  const prompt = clampInt(meta.promptTokenCount)
  const cached = clampInt(meta.cachedContentTokenCount)
  const candidates = clampInt(meta.candidatesTokenCount)
  const thoughts = clampInt(meta.thoughtsTokenCount)
  const inputTokens = Math.max(0, prompt - cached)
  const outputTokens = candidates + thoughts
  if (inputTokens === 0 && outputTokens === 0 && cached === 0) return null
  return { inputTokens, outputTokens, cachedInputTokens: cached }
}

export function extractAnthropicUsage(data: unknown): {
  inputTokens: number
  outputTokens: number
  cachedInputTokens: number
  cacheCreationTokens: number
} | null {
  const u = (data as { usage?: Record<string, unknown> } | null)?.usage
  if (!u || typeof u !== "object") return null
  const inputTokens = clampInt(u.input_tokens)
  const outputTokens = clampInt(u.output_tokens)
  const cachedInputTokens = clampInt(u.cache_read_input_tokens)
  const cacheCreationTokens = clampInt(u.cache_creation_input_tokens)
  if (
    inputTokens === 0 &&
    outputTokens === 0 &&
    cachedInputTokens === 0 &&
    cacheCreationTokens === 0
  ) {
    return null
  }
  return { inputTokens, outputTokens, cachedInputTokens, cacheCreationTokens }
}

export function extractOpenAiUsage(data: unknown): {
  inputTokens: number
  outputTokens: number
  cachedInputTokens: number
} | null {
  const u = (data as { usage?: Record<string, unknown> } | null)?.usage
  if (!u || typeof u !== "object") return null
  const prompt = clampInt(u.prompt_tokens ?? u.input_tokens)
  const details = (u.prompt_tokens_details ?? u.input_tokens_details) as
    | Record<string, unknown>
    | undefined
  const cached = clampInt(details?.cached_tokens)
  const output = clampInt(u.completion_tokens ?? u.output_tokens)
  const inputTokens = Math.max(0, prompt - cached)
  if (inputTokens === 0 && output === 0 && cached === 0) return null
  return { inputTokens, outputTokens: output, cachedInputTokens: cached }
}

export function formatTokenCount(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n) || n <= 0) return "0"
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`
  if (n >= 10_000) return `${(n / 1_000).toFixed(1)}K`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`
  return Math.round(n).toLocaleString()
}

// ── Opt-In Local Agent Session Importer (Claude Code & Codex) ─────────────

function detectReferencedProjectIds(text: string, knownIds: Set<string>): string[] {
  const found = new Set<string>()
  const re = /(?:projects|src\/videos)\/([a-z0-9][a-z0-9-_]{1,64})(?:\/|["'\s`)|,]|$)/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(text)) !== null) {
    const id = m[1]
    if (knownIds.has(id)) found.add(id)
  }
  return Array.from(found)
}

function collectJsonlFiles(dir: string, maxFiles = 250): string[] {
  if (!existsSync(dir)) return []
  const out: string[] = []
  const stack = [dir]
  while (stack.length > 0 && out.length < maxFiles) {
    const cur = stack.pop()!
    try {
      for (const entry of readdirSync(cur, { withFileTypes: true })) {
        const full = join(cur, entry.name)
        if (entry.isDirectory()) {
          stack.push(full)
        } else if (entry.isFile() && entry.name.endsWith(".jsonl")) {
          out.push(full)
          if (out.length >= maxFiles) break
        }
      }
    } catch {
      // Skip unreadable dirs
    }
  }
  return out
}

export interface LocalImportOptions {
  sources?: Array<"claude-code" | "codex">
  dryRun?: boolean
  claudeDir?: string
  codexDir?: string
}

export interface LocalImportResult {
  scannedFiles: number
  importedEvents: number
  skippedDuplicates: number
  affectedProjects: string[]
  byProject: Record<string, { events: number; inputTokens: number; outputTokens: number; cachedInputTokens: number }>
}

export function importLocalAgentSessions(
  repoRoot: string,
  projects: ProjectRecord[],
  opts: LocalImportOptions = {}
): LocalImportResult {
  const sources = opts.sources ?? ["claude-code", "codex"]
  const knownIds = new Set(projects.map((p) => p.id))
  const projectDirById = new Map<string, string>()
  for (const p of projects) {
    if (p.dirPath && p.source !== "draft-only") {
      projectDirById.set(p.id, resolve(repoRoot, p.dirPath))
    }
  }

  let scannedFiles = 0
  let importedEvents = 0
  let skippedDuplicates = 0
  const pendingByProject = new Map<string, TokenUsageEvent[]>()

  const queueEvent = (projectId: string, ev: TokenUsageEvent) => {
    const arr = pendingByProject.get(projectId) ?? []
    arr.push(ev)
    pendingByProject.set(projectId, arr)
  }

  // 1. Claude Code JSONL transcripts (~/.claude/projects/<encoded-cwd>/*.jsonl)
  if (sources.includes("claude-code")) {
    const encodedRepo = resolve(repoRoot).replace(/[^a-zA-Z0-9]/g, "-")
    const baseClaude = opts.claudeDir ?? join(homedir(), ".claude", "projects")
    const candidateDirs = [join(baseClaude, encodedRepo), join(baseClaude, `${encodedRepo}-examples-tutorial`)]
    const files = candidateDirs.flatMap((d) => collectJsonlFiles(d))

    for (const filePath of files) {
      scannedFiles += 1
      let lines: string[] = []
      try {
        lines = readFileSync(filePath, "utf8").split("\n").filter(Boolean)
      } catch {
        continue
      }

      let activeProjects: string[] = []
      const sessionId = basename(filePath).replace(/\.jsonl$/, "") || "session"

      for (let i = 0; i < lines.length; i++) {
        let row: Record<string, unknown>
        try {
          row = JSON.parse(lines[i]) as Record<string, unknown>
        } catch {
          continue
        }
        const rawLineRefs = detectReferencedProjectIds(lines[i], knownIds)
        if (rawLineRefs.length > 0) {
          activeProjects = rawLineRefs
        }

        const msg = row.message as Record<string, unknown> | undefined
        if (!msg || msg.role !== "assistant") continue
        const usage = extractAnthropicUsage(msg)
        if (!usage) continue
        if (activeProjects.length === 0) continue

        const model = String(msg.model ?? "claude-sonnet-4")
        const msgId = String(msg.id ?? row.uuid ?? i)
        const at = typeof row.timestamp === "string" ? row.timestamp : new Date().toISOString()
        const split = activeProjects.length

        for (const pid of activeProjects) {
          queueEvent(
            pid,
            sanitizeTokenEvent({
              id: `cc:${sessionId}:${msgId}:${pid}`,
              at,
              source: "claude-code",
              stage: "visuals",
              provider: inferProviderFromModel(model),
              model,
              inputTokens: Math.round(usage.inputTokens / split),
              outputTokens: Math.round(usage.outputTokens / split),
              cachedInputTokens: Math.round(usage.cachedInputTokens / split),
              cacheCreationTokens: Math.round(usage.cacheCreationTokens / split),
              sessionId,
              notes: `Imported from Claude Code session ${sessionId.slice(0, 8)}`,
            })
          )
        }
      }
    }
  }

  // 2. Codex CLI JSONL sessions (~/.codex/sessions/**/*.jsonl)
  if (sources.includes("codex")) {
    const baseCodex = opts.codexDir ?? join(homedir(), ".codex", "sessions")
    const files = collectJsonlFiles(baseCodex)
    const repoMarker = resolve(repoRoot)

    for (const filePath of files) {
      let text = ""
      try {
        text = readFileSync(filePath, "utf8")
      } catch {
        continue
      }
      if (!text.includes(repoMarker) && !text.includes("code-motion-skill")) continue
      scannedFiles += 1

      const lines = text.split("\n").filter(Boolean)
      const sessionId = basename(filePath).replace(/\.jsonl$/, "") || "codex"
      let activeProjects: string[] = []

      for (let i = 0; i < lines.length; i++) {
        let row: Record<string, unknown>
        try {
          row = JSON.parse(lines[i]) as Record<string, unknown>
        } catch {
          continue
        }
        const refs = detectReferencedProjectIds(lines[i], knownIds)
        if (refs.length > 0) activeProjects = refs

        const payload = row.payload as Record<string, unknown> | undefined
        if (row.type !== "event_msg" || payload?.type !== "token_count") continue
        const info = payload.info as Record<string, unknown> | undefined
        const last = info?.last_token_usage as Record<string, unknown> | undefined
        if (!last || activeProjects.length === 0) continue

        const inputTotal = clampInt(last.input_tokens)
        const cached = clampInt(last.cached_input_tokens)
        const output = clampInt(last.output_tokens) + clampInt(last.reasoning_output_tokens)
        const input = Math.max(0, inputTotal - cached)
        if (input === 0 && output === 0 && cached === 0) continue

        const model = String(info?.model ?? "gpt-5")
        const at = typeof row.timestamp === "string" ? row.timestamp : new Date().toISOString()
        const split = activeProjects.length

        for (const pid of activeProjects) {
          queueEvent(
            pid,
            sanitizeTokenEvent({
              id: `codex:${sessionId}:${i}:${pid}`,
              at,
              source: "codex",
              stage: "visuals",
              provider: inferProviderFromModel(model),
              model,
              inputTokens: Math.round(input / split),
              outputTokens: Math.round(output / split),
              cachedInputTokens: Math.round(cached / split),
              sessionId,
              notes: `Imported from Codex session ${sessionId.slice(0, 12)}`,
            })
          )
        }
      }
    }
  }

  const byProject: LocalImportResult["byProject"] = {}
  const affectedProjects: string[] = []

  for (const [pid, events] of pendingByProject.entries()) {
    const dir = projectDirById.get(pid)
    if (!dir) continue
    const existing = readProjectTokenUsage(dir)
    const existingIds = new Set(existing.map((e) => e.id))
    const newOnes = events.filter((e) => !existingIds.has(e.id))
    skippedDuplicates += events.length - newOnes.length
    if (newOnes.length === 0) continue

    if (!opts.dryRun) {
      writeProjectTokenUsage(dir, pid, [...newOnes, ...existing])
    }
    importedEvents += newOnes.length
    affectedProjects.push(pid)
    byProject[pid] = {
      events: newOnes.length,
      inputTokens: newOnes.reduce((s, e) => s + e.inputTokens, 0),
      outputTokens: newOnes.reduce((s, e) => s + e.outputTokens, 0),
      cachedInputTokens: newOnes.reduce((s, e) => s + e.cachedInputTokens, 0),
    }
  }

  return {
    scannedFiles,
    importedEvents,
    skippedDuplicates,
    affectedProjects,
    byProject,
  }
}
