import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import type { GeneratorProvider } from "./generate-project"
import { slugifyTopic } from "./generate-project"
import { type AudienceRegion, parseAudienceRegion, parseScheduleKeyword } from "./optimal-schedule"
import { type PlatformCode, resolveTargetPlatforms } from "./schedule-social"

export type AspectMode = "9:16" | "16:9" | "both"
export type StepName = "generate" | "voiceover" | "captions" | "lint" | "render" | "thumbnail" | "social"

export interface QueueItem {
  id: string
  topic?: string
  projectId?: string
  style?: string
  lang?: "en" | "th"
  voiceEngine?: string
  aspect: AspectMode
  platforms: PlatformCode[]
  audience: AudienceRegion
  scheduleAt?: string
  facts?: string[]
  tags?: string[]
  series?: string
  episode?: number
  nextTitle?: string
  pollQuestion?: string
  pollOptions?: [string, string]
  provider?: GeneratorProvider
  enabled: boolean
}

export interface StepCheckpoint {
  status: "done" | "failed" | "skipped"
  at: string
  detail?: string
}

export interface UploadCheckpoint {
  status: "dry-run" | "draft" | "scheduled" | "published" | "failed" | "skipped"
  at: string
  mode: "dry-run" | "safe" | "publish"
  scheduleAt?: string
  error?: string
}

export interface ProjectPipelineState {
  id: string
  topic?: string
  updatedAt: string
  steps: Partial<Record<StepName, StepCheckpoint>>
  uploads: Partial<Record<PlatformCode, UploadCheckpoint>>
}

export interface PipelineStateFile {
  version: 1
  projects: Record<string, ProjectPipelineState>
}

export interface RawQueueFile {
  defaults?: {
    style?: string
    lang?: "en" | "th"
    voiceEngine?: string
    aspect?: AspectMode
    platforms?: string | PlatformCode[]
    audience?: AudienceRegion
    scheduleAt?: string
    provider?: GeneratorProvider
    series?: string
  }
  items: Array<Partial<QueueItem> & { platforms?: string | PlatformCode[] }>
}

export function normalizePlatformsField(
  value: string | PlatformCode[] | undefined,
  env: NodeJS.ProcessEnv = process.env
): PlatformCode[] {
  if (!value) return resolveTargetPlatforms("all", env)
  if (Array.isArray(value)) return resolveTargetPlatforms(value.join(","), env)
  return resolveTargetPlatforms(value, env)
}

export function loadQueueFile(queuePath: string, env: NodeJS.ProcessEnv = process.env): QueueItem[] {
  if (!existsSync(queuePath)) {
    throw new Error(`Queue file not found: ${queuePath}`)
  }
  const raw = JSON.parse(readFileSync(queuePath, "utf8")) as RawQueueFile | Array<Partial<QueueItem>>
  const defaults = Array.isArray(raw) ? {} : (raw.defaults ?? {})
  const rawItems = Array.isArray(raw) ? raw : raw.items
  if (!Array.isArray(rawItems)) {
    throw new Error(`Invalid queue file format in ${queuePath}: expected an array or { items: [...] }.`)
  }

  return rawItems.map((item, idx) => {
    const projectId = item.projectId?.trim()
    const topic = item.topic?.trim()
    if (!projectId && !topic) {
      throw new Error(`Queue item #${idx + 1} must specify either "topic" or "projectId".`)
    }
    const id = item.id?.trim() || projectId || slugifyTopic(topic!)
    const rawAspect = item.aspect ?? defaults.aspect ?? "both"
    const aspect: AspectMode = rawAspect === "9:16" || rawAspect === "16:9" || rawAspect === "both" ? rawAspect : "both"
    return {
      id,
      topic,
      projectId,
      style: item.style ?? defaults.style ?? "tech-glow",
      lang: item.lang ?? defaults.lang,
      voiceEngine: item.voiceEngine ?? defaults.voiceEngine,
      aspect,
      platforms: normalizePlatformsField(item.platforms ?? defaults.platforms, env),
      audience: parseAudienceRegion(item.audience ?? defaults.audience ?? "auto"),
      scheduleAt: item.scheduleAt ?? defaults.scheduleAt,
      facts: item.facts,
      tags: item.tags,
      series: item.series ?? defaults.series,
      episode: item.episode,
      nextTitle: item.nextTitle,
      pollQuestion: item.pollQuestion,
      pollOptions: item.pollOptions,
      provider: item.provider ?? defaults.provider ?? "auto",
      enabled: item.enabled !== false,
    }
  })
}

export function loadPipelineState(statePath: string): PipelineStateFile {
  if (!existsSync(statePath)) {
    return { version: 1, projects: {} }
  }
  try {
    const parsed = JSON.parse(readFileSync(statePath, "utf8")) as PipelineStateFile
    if (parsed && parsed.version === 1 && parsed.projects && typeof parsed.projects === "object") {
      return parsed
    }
  } catch {
    // Fall through to clean state if corrupted
  }
  return { version: 1, projects: {} }
}

export function savePipelineState(statePath: string, state: PipelineStateFile): void {
  mkdirSync(dirname(statePath), { recursive: true })
  writeFileSync(statePath, JSON.stringify(state, null, 2) + "\n")
}

export function getOrCreateProjectState(state: PipelineStateFile, id: string, topic?: string): ProjectPipelineState {
  const existing = state.projects[id]
  if (existing) {
    if (topic && !existing.topic) existing.topic = topic
    return existing
  }
  const fresh: ProjectPipelineState = {
    id,
    topic,
    updatedAt: new Date().toISOString(),
    steps: {},
    uploads: {},
  }
  state.projects[id] = fresh
  return fresh
}

export function recordStep(
  state: PipelineStateFile,
  id: string,
  step: StepName,
  status: StepCheckpoint["status"],
  detail?: string
): void {
  const proj = getOrCreateProjectState(state, id)
  const now = new Date().toISOString()
  proj.steps[step] = { status, at: now, ...(detail ? { detail } : {}) }
  proj.updatedAt = now
}

export function recordUpload(
  state: PipelineStateFile,
  id: string,
  platform: PlatformCode,
  checkpoint: Omit<UploadCheckpoint, "at">
): void {
  const proj = getOrCreateProjectState(state, id)
  const now = new Date().toISOString()
  proj.uploads[platform] = { ...checkpoint, at: now }
  proj.updatedAt = now
}

export function shouldRunStep(
  state: PipelineStateFile,
  id: string,
  step: StepName,
  opts: { force?: boolean } = {}
): boolean {
  if (opts.force) return true
  const prev = state.projects[id]?.steps[step]
  return prev?.status !== "done"
}

export function shouldUploadPlatform(
  state: PipelineStateFile,
  id: string,
  platform: PlatformCode,
  opts: { force?: boolean; publish?: boolean; dryRun?: boolean; retryFailed?: boolean } = {}
): { run: boolean; reason: string } {
  if (opts.dryRun) return { run: true, reason: "dry-run" }
  if (opts.force) return { run: true, reason: "forced" }
  const prev = state.projects[id]?.uploads[platform]
  if (!prev) return { run: true, reason: "not-submitted-yet" }
  if (prev.status === "failed") {
    return opts.retryFailed
      ? { run: true, reason: "retrying-failed" }
      : { run: false, reason: `previous upload failed at ${prev.at} (pass --retry-failed to retry)` }
  }
  if (prev.status === "dry-run") return { run: true, reason: "previous-was-dry-run" }
  if (prev.status === "published") return { run: false, reason: `already published at ${prev.at}` }
  if (prev.status === "scheduled" && !opts.publish) return { run: false, reason: `already scheduled at ${prev.at}` }
  if (prev.status === "draft") {
    return opts.publish
      ? { run: true, reason: "upgrading-draft-to-publish" }
      : { run: false, reason: `already drafted at ${prev.at}` }
  }
  return { run: true, reason: "pending" }
}

export function computeStaggeredSchedule(
  baseIso: string | undefined,
  itemIndex: number,
  staggerHours: number
): string | undefined {
  if (!baseIso) return undefined
  const keyword = parseScheduleKeyword(baseIso)
  if (keyword) return keyword
  const baseMs = Date.parse(baseIso)
  if (Number.isNaN(baseMs)) {
    throw new Error(`Invalid base schedule ISO timestamp: "${baseIso}"`)
  }
  const offsetMs = Math.max(0, itemIndex) * Math.max(0, staggerHours) * 3600 * 1000
  return new Date(baseMs + offsetMs).toISOString()
}

export interface EnvAuditRow {
  service: string
  category: "platform" | "ai" | "voice"
  configured: boolean
  detail: string
}

export function auditPipelineEnv(tutorialRoot: string, env: NodeJS.ProcessEnv = process.env): EnvAuditRow[] {
  const hasYtCreds =
    Boolean(env.YOUTUBE_CLIENT_ID?.trim() && env.YOUTUBE_CLIENT_SECRET?.trim()) ||
    existsSync(join(tutorialRoot, "client_secrets.json"))
  const hasYtToken = existsSync(join(tutorialRoot, ".youtube-token.json"))
  const hasIg = Boolean(env.INSTAGRAM_USER_ID?.trim() && env.INSTAGRAM_ACCESS_TOKEN?.trim())
  const hasFb = Boolean(env.FACEBOOK_PAGE_ID?.trim() && env.FACEBOOK_PAGE_ACCESS_TOKEN?.trim())
  const hasTtTokenFile = existsSync(join(tutorialRoot, ".tiktok-token.json"))
  const hasTtClient = Boolean(
    (env.TIKTOK_CLIENT_KEY?.trim() || env.TIKTOK_DEV_API_KEY?.trim()) && env.TIKTOK_CLIENT_SECRET?.trim()
  )
  const hasTtEnvToken = Boolean(env.TIKTOK_ACCESS_TOKEN?.trim())
  const hasTt = hasTtTokenFile || hasTtEnvToken || hasTtClient
  const hasXOAuth2 = Boolean(env.X_ACCESS_TOKEN?.trim())
  const hasXOAuth1 = Boolean(
    env.X_API_KEY?.trim() && env.X_API_SECRET?.trim() && env.X_OAUTH1_TOKEN?.trim() && env.X_OAUTH1_TOKEN_SECRET?.trim()
  )
  const hasLi = Boolean(env.LINKEDIN_ACCESS_TOKEN?.trim() && env.LINKEDIN_AUTHOR_URN?.trim())

  return [
    {
      service: "YouTube (Data API v3)",
      category: "platform",
      configured: hasYtCreds,
      detail: hasYtCreds
        ? hasYtToken
          ? "OAuth client + .youtube-token.json ready"
          : "OAuth client present (run `bun run upload:yt <id> --auth-only`)"
        : "Missing YOUTUBE_CLIENT_ID + YOUTUBE_CLIENT_SECRET (or client_secrets.json)",
    },
    {
      service: "Instagram Reels (Meta Graph)",
      category: "platform",
      configured: hasIg,
      detail: hasIg ? "INSTAGRAM_USER_ID + INSTAGRAM_ACCESS_TOKEN ready" : "Missing INSTAGRAM_USER_ID / INSTAGRAM_ACCESS_TOKEN",
    },
    {
      service: "TikTok (Content Posting API)",
      category: "platform",
      configured: hasTt,
      detail: hasTtTokenFile
        ? ".tiktok-token.json OAuth ready (Creator Inbox & Direct Post)"
        : hasTtEnvToken
          ? "TIKTOK_ACCESS_TOKEN ready (Creator Inbox & Direct Post)"
          : hasTtClient
            ? "Desktop OAuth client configured (run `bun run upload:tt --auth-only` or connect in Studio)"
            : "No TikTok OAuth configured (Safe mode automatically exports ready-to-post TikTok Creator Kit)",
    },
    {
      service: "X / Twitter (API v2)",
      category: "platform",
      configured: hasXOAuth2 || hasXOAuth1,
      detail: hasXOAuth2
        ? "OAuth 2.0 X_ACCESS_TOKEN ready"
        : hasXOAuth1
          ? "OAuth 1.0a keys ready"
          : "Missing X_ACCESS_TOKEN (or X_API_KEY + X_API_SECRET + X_OAUTH1_TOKEN + X_OAUTH1_TOKEN_SECRET)",
    },
    {
      service: "LinkedIn (Videos + Posts API)",
      category: "platform",
      configured: hasLi,
      detail: hasLi
        ? `LINKEDIN_ACCESS_TOKEN + ${env.LINKEDIN_AUTHOR_URN}`
        : "Missing LINKEDIN_ACCESS_TOKEN / LINKEDIN_AUTHOR_URN",
    },
    {
      service: "Facebook Page Reels (Meta Graph)",
      category: "platform",
      configured: hasFb,
      detail: hasFb ? "FACEBOOK_PAGE_ID + FACEBOOK_PAGE_ACCESS_TOKEN ready" : "Optional — missing FACEBOOK_PAGE_ID / FACEBOOK_PAGE_ACCESS_TOKEN",
    },
    {
      service: "AI Script Generator (LLM)",
      category: "ai",
      configured: Boolean(
        env.AIPASS_API_KEY?.trim() ||
          env.TH_AI_PASSPORT_API_KEY?.trim() ||
          env.GEMINI_API_KEY?.trim() ||
          env.ANTHROPIC_API_KEY?.trim() ||
          env.OPENAI_API_KEY?.trim()
      ),
      detail:
        env.AIPASS_API_KEY?.trim() || env.TH_AI_PASSPORT_API_KEY?.trim()
          ? `AIPASS_API_KEY ready (${env.AIPASS_MODEL?.trim() || "deepseek-flash"}, TH-AI Passport)`
          : env.GEMINI_API_KEY?.trim()
            ? "GEMINI_API_KEY ready"
            : env.ANTHROPIC_API_KEY?.trim()
              ? "ANTHROPIC_API_KEY ready"
              : env.OPENAI_API_KEY?.trim()
                ? "OPENAI_API_KEY ready"
                : "No LLM key set (falls back to built-in deterministic template generator)",
    },
    {
      service: "Voiceover TTS",
      category: "voice",
      configured: true,
      detail: env.LOCAL_TTS_URL?.trim()
        ? `Local TTS (${env.LOCAL_TTS_URL.trim()}) + Edge TTS (free) fallback ready${env.ELEVENLABS_API_KEY?.trim() ? " + ELEVENLABS_API_KEY" : ""}`
        : env.ELEVENLABS_API_KEY?.trim()
          ? "Edge TTS (free) + ELEVENLABS_API_KEY fallback ready"
          : "Edge TTS (free, zero API key) ready",
    },
    {
      service: "Creator Voice Preset (YouTube YPP)",
      category: "voice",
      configured: Boolean(
        env.CREATOR_VOICE_REF_AUDIO?.trim() ||
          (env.CREATOR_ELEVENLABS_VOICE_ID?.trim() && env.ELEVENLABS_API_KEY?.trim()) ||
          env.LOCAL_TTS_URL?.trim()
      ),
      detail: env.CREATOR_VOICE_REF_AUDIO?.trim()
        ? `Local voice clone ready (${env.CREATOR_VOICE_REF_AUDIO.trim()})`
        : env.CREATOR_ELEVENLABS_VOICE_ID?.trim() && env.ELEVENLABS_API_KEY?.trim()
          ? `ElevenLabs creator voice ready (${env.CREATOR_ELEVENLABS_VOICE_ID.trim()})`
          : env.LOCAL_TTS_URL?.trim()
            ? `Local TTS server configured (${env.LOCAL_TTS_URL.trim()})`
            : "Not configured — set CREATOR_VOICE_REF_AUDIO or CREATOR_ELEVENLABS_VOICE_ID (+ ELEVENLABS_API_KEY) to avoid stock Edge TTS warnings",
    },
  ]
}

/**
 * Composition ids to lint/render for an aspect mode, vertical first.
 * `both` yields `[<id>-vertical, <id>]` so every rendered aspect is checked.
 */
export function aspectTargets(id: string, aspect: AspectMode): string[] {
  if (aspect === "9:16") return [`${id}-vertical`]
  if (aspect === "16:9") return [id]
  return [`${id}-vertical`, id]
}

export interface LintGateResult {
  ok: boolean
  targets: string[]
  failed: string[]
}

/**
 * Run the visual lint gate on every aspect that will be rendered. Each target is
 * linted (no early exit, so all errors are reported) and the gate fails if any did.
 */
export async function runLintGate(
  id: string,
  aspect: AspectMode,
  lintTarget: (target: string) => Promise<{ ok: boolean }>
): Promise<LintGateResult> {
  const targets = aspectTargets(id, aspect)
  const failed: string[] = []
  for (const target of targets) {
    const res = await lintTarget(target)
    if (!res.ok) failed.push(target)
  }
  return { ok: failed.length === 0, targets, failed }
}
