import { randomBytes } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import {
  DEFAULT_COST_RATES,
  sanitizeCostRates,
  sanitizeProjectCostOverride,
} from "./cost"
import { extractGoogleDriveFolderId } from "./google-drive"
import { isValidLocalTtsPort, resolveDefaultLocalTtsPort } from "./local-tts"
import {
  DEFAULT_SERVICE_BUDGET_SETTINGS,
  sanitizeServiceBudgetConfig,
  sanitizeServiceBudgetSettings,
  slugifyServiceId,
} from "./services-budget"
import type {
  CloudStorageProvider,
  CloudSyncConfig,
  CloudSyncHistoryEntry,
  CostRates,
  IdeaSuggestion,
  MetricSnapshot,
  PlatformCode,
  PlatformPerformance,
  ProjectCostOverride,
  ProjectOverride,
  ServiceBudgetConfig,
  ServiceBudgetSettings,
  StudioDataFile,
  StudioSettings,
} from "./types"

const VALID_CLOUD_PROVIDERS = new Set<CloudStorageProvider>([
  "gdrive",
  "r2",
  "s3",
  "gcs",
  "s3-custom",
  "local-mirror",
])
const VALID_LANGS = new Set(["en", "th", "bilingual"])
const VALID_ASPECTS = new Set(["9:16", "16:9", "1:1"])
const VALID_MONITOR_MODES = new Set(["live", "mp4", "studio"])

export const DEFAULT_CLOUD_SYNC_CONFIG: CloudSyncConfig = {
  enabled: false,
  provider: "r2",
  bucket: "",
  region: "auto",
  endpoint: "",
  prefix: "code-motion-studio",
  publicBaseUrl: "",
  localMirrorDir: "",
  googleDriveFolderId: "",
  syncStudioState: true,
  syncSourceCode: true,
  syncRenderedMedia: true,
  autoSyncAfterRender: false,
  autoPullIntervalMin: 15,
  maxFileSizeMB: 250,
}

export const DEFAULT_STUDIO_SETTINGS: StudioSettings = {
  general: {
    defaultStyle: "tech-glow",
    defaultLang: "en",
    defaultAspect: "9:16",
    autoSyncSocialOnStartup: true,
    autoWatchWorkspace: true,
    socialSyncIntervalMin: 15,
    creditsSyncIntervalMin: 30,
  },
  remotion: {
    studioPort: Number(process.env.REMOTION_STUDIO_PORT || 3003),
    defaultMonitorMode: "live",
    loopLivePreview: true,
    normalizeAudio: true,
    targetLufs: -14,
  },
  localTts: {
    autoStartWithStudio: true,
    port: resolveDefaultLocalTtsPort(),
  },
  cloudSync: { ...DEFAULT_CLOUD_SYNC_CONFIG },
}

export function sanitizeAutoSyncInterval(raw: unknown, fallback: number): number {
  if (raw === undefined || raw === null || raw === "") return fallback
  const n = Number(raw)
  if (!Number.isFinite(n)) return fallback
  if (n <= 0) return 0
  return Math.max(5, Math.min(1440, Math.round(n)))
}

export function sanitizeCloudSyncConfig(raw?: Partial<CloudSyncConfig> | null): CloudSyncConfig {
  const src = raw && typeof raw === "object" ? raw : {}
  const provider =
    typeof src.provider === "string" && VALID_CLOUD_PROVIDERS.has(src.provider as CloudStorageProvider)
      ? (src.provider as CloudStorageProvider)
      : DEFAULT_CLOUD_SYNC_CONFIG.provider
  const cleanPrefix =
    typeof src.prefix === "string"
      ? src.prefix.trim().replace(/^\/+|\/+$/g, "").replace(/\.\./g, "")
      : DEFAULT_CLOUD_SYNC_CONFIG.prefix
  const maxMb = Number(src.maxFileSizeMB)
  return {
    enabled: typeof src.enabled === "boolean" ? src.enabled : DEFAULT_CLOUD_SYNC_CONFIG.enabled,
    provider,
    bucket: typeof src.bucket === "string" ? src.bucket.trim().slice(0, 128) : "",
    region:
      typeof src.region === "string" && src.region.trim()
        ? src.region.trim().slice(0, 64)
        : provider === "r2"
          ? "auto"
          : "us-east-1",
    endpoint: typeof src.endpoint === "string" ? src.endpoint.trim().slice(0, 500) : "",
    prefix: cleanPrefix || DEFAULT_CLOUD_SYNC_CONFIG.prefix,
    publicBaseUrl:
      typeof src.publicBaseUrl === "string"
        ? src.publicBaseUrl.trim().replace(/\/+$/, "").slice(0, 500)
        : "",
    localMirrorDir:
      typeof src.localMirrorDir === "string" ? src.localMirrorDir.trim().slice(0, 500) : "",
    googleDriveFolderId:
      typeof src.googleDriveFolderId === "string"
        ? extractGoogleDriveFolderId(src.googleDriveFolderId)
        : "",
    syncStudioState:
      typeof src.syncStudioState === "boolean"
        ? src.syncStudioState
        : DEFAULT_CLOUD_SYNC_CONFIG.syncStudioState,
    syncSourceCode:
      typeof src.syncSourceCode === "boolean"
        ? src.syncSourceCode
        : DEFAULT_CLOUD_SYNC_CONFIG.syncSourceCode,
    syncRenderedMedia:
      typeof src.syncRenderedMedia === "boolean"
        ? src.syncRenderedMedia
        : DEFAULT_CLOUD_SYNC_CONFIG.syncRenderedMedia,
    autoSyncAfterRender:
      typeof src.autoSyncAfterRender === "boolean"
        ? src.autoSyncAfterRender
        : DEFAULT_CLOUD_SYNC_CONFIG.autoSyncAfterRender,
    autoPullIntervalMin: sanitizeAutoSyncInterval(
      src.autoPullIntervalMin,
      DEFAULT_CLOUD_SYNC_CONFIG.autoPullIntervalMin
    ),
    maxFileSizeMB:
      Number.isFinite(maxMb) && maxMb >= 1 && maxMb <= 4096
        ? Math.round(maxMb)
        : DEFAULT_CLOUD_SYNC_CONFIG.maxFileSizeMB,
  }
}

export function sanitizeStudioSettings(
  raw?: Partial<{
    general?: Partial<StudioSettings["general"]>
    remotion?: Partial<StudioSettings["remotion"]>
    localTts?: Partial<StudioSettings["localTts"]>
    cloudSync?: Partial<CloudSyncConfig>
  }> | null
): StudioSettings {
  const src = raw && typeof raw === "object" ? raw : {}
  const gen = src.general && typeof src.general === "object" ? src.general : {}
  const rem = src.remotion && typeof src.remotion === "object" ? src.remotion : {}
  const ltts = src.localTts && typeof src.localTts === "object" ? src.localTts : {}

  const port = Number(rem.studioPort)
  const lufs = Number(rem.targetLufs)
  const localTtsPort =
    typeof ltts.port === "number" || typeof ltts.port === "string"
      ? Number(ltts.port)
      : Number.NaN
  const defaultLocalTtsPort = resolveDefaultLocalTtsPort()

  return {
    general: {
      defaultStyle:
        typeof gen.defaultStyle === "string" && gen.defaultStyle.trim()
          ? gen.defaultStyle.trim().slice(0, 64)
          : DEFAULT_STUDIO_SETTINGS.general.defaultStyle,
      defaultLang:
        typeof gen.defaultLang === "string" && VALID_LANGS.has(gen.defaultLang)
          ? (gen.defaultLang as "en" | "th" | "bilingual")
          : DEFAULT_STUDIO_SETTINGS.general.defaultLang,
      defaultAspect:
        typeof gen.defaultAspect === "string" && VALID_ASPECTS.has(gen.defaultAspect)
          ? (gen.defaultAspect as "9:16" | "16:9" | "1:1")
          : DEFAULT_STUDIO_SETTINGS.general.defaultAspect,
      autoSyncSocialOnStartup:
        typeof gen.autoSyncSocialOnStartup === "boolean"
          ? gen.autoSyncSocialOnStartup
          : DEFAULT_STUDIO_SETTINGS.general.autoSyncSocialOnStartup,
      autoWatchWorkspace:
        typeof gen.autoWatchWorkspace === "boolean"
          ? gen.autoWatchWorkspace
          : DEFAULT_STUDIO_SETTINGS.general.autoWatchWorkspace,
      socialSyncIntervalMin: sanitizeAutoSyncInterval(
        gen.socialSyncIntervalMin,
        DEFAULT_STUDIO_SETTINGS.general.socialSyncIntervalMin
      ),
      creditsSyncIntervalMin: sanitizeAutoSyncInterval(
        gen.creditsSyncIntervalMin,
        DEFAULT_STUDIO_SETTINGS.general.creditsSyncIntervalMin
      ),
    },
    remotion: {
      studioPort:
        Number.isFinite(port) && port >= 1024 && port <= 65535
          ? Math.round(port)
          : DEFAULT_STUDIO_SETTINGS.remotion.studioPort,
      defaultMonitorMode:
        typeof rem.defaultMonitorMode === "string" && VALID_MONITOR_MODES.has(rem.defaultMonitorMode)
          ? (rem.defaultMonitorMode as "live" | "mp4" | "studio")
          : DEFAULT_STUDIO_SETTINGS.remotion.defaultMonitorMode,
      loopLivePreview:
        typeof rem.loopLivePreview === "boolean"
          ? rem.loopLivePreview
          : DEFAULT_STUDIO_SETTINGS.remotion.loopLivePreview,
      normalizeAudio:
        typeof rem.normalizeAudio === "boolean"
          ? rem.normalizeAudio
          : DEFAULT_STUDIO_SETTINGS.remotion.normalizeAudio,
      targetLufs:
        Number.isFinite(lufs) && lufs >= -30 && lufs <= -5
          ? Math.round(lufs * 10) / 10
          : DEFAULT_STUDIO_SETTINGS.remotion.targetLufs,
    },
    localTts: {
      autoStartWithStudio:
        typeof ltts.autoStartWithStudio === "boolean"
          ? ltts.autoStartWithStudio
          : DEFAULT_STUDIO_SETTINGS.localTts.autoStartWithStudio,
      port: isValidLocalTtsPort(localTtsPort) ? localTtsPort : defaultLocalTtsPort,
    },
    cloudSync: sanitizeCloudSyncConfig(src.cloudSync),
  }
}

export const DEFAULT_STUDIO_DATA: StudioDataFile = {
  version: 1,
  updatedAt: new Date().toISOString(),
  channelGoals: {
    targetFollowers: 10000,
    weeklyUploadsTarget: 4,
    primaryNiche: "Code-Motion Explainers, Tech Stories & Educational Visuals",
    targetAudience: "both",
  },
  settings: structuredClone(DEFAULT_STUDIO_SETTINGS),
  cloudSyncHistory: [],
  cloudSyncedProjects: {},
  costRates: { ...DEFAULT_COST_RATES },
  serviceBudget: structuredClone(DEFAULT_SERVICE_BUDGET_SETTINGS),
  overrides: {},
  savedIdeas: [],
  aiAdviceHistory: [],
}

export function getStudioDataPath(repoRoot: string): string {
  return join(repoRoot, "projects", ".studio-data.json")
}

export function loadStudioData(dataPath: string): StudioDataFile {
  if (!existsSync(dataPath)) {
    const fresh = structuredClone(DEFAULT_STUDIO_DATA)
    fresh.settings = sanitizeStudioSettings(undefined)
    return fresh
  }
  try {
    const raw = JSON.parse(readFileSync(dataPath, "utf8")) as Partial<StudioDataFile>
    return {
      version: 1,
      updatedAt: raw.updatedAt ?? new Date().toISOString(),
      channelGoals: {
        ...DEFAULT_STUDIO_DATA.channelGoals,
        ...(raw.channelGoals ?? {}),
      },
      settings: sanitizeStudioSettings(raw.settings),
      cloudSyncHistory: Array.isArray(raw.cloudSyncHistory) ? raw.cloudSyncHistory.slice(0, 30) : [],
      cloudSyncedProjects:
        raw.cloudSyncedProjects && typeof raw.cloudSyncedProjects === "object"
          ? raw.cloudSyncedProjects
          : {},
      costRates: sanitizeCostRates(raw.costRates),
      serviceBudget: sanitizeServiceBudgetSettings(raw.serviceBudget),
      overrides: raw.overrides && typeof raw.overrides === "object" ? raw.overrides : {},
      savedIdeas: Array.isArray(raw.savedIdeas) ? raw.savedIdeas : [],
      youtubeSync: raw.youtubeSync,
      youtubeChannels:
        raw.youtubeChannels && typeof raw.youtubeChannels === "object" ? raw.youtubeChannels : {},
      channelSyncs: raw.channelSyncs && typeof raw.channelSyncs === "object" ? raw.channelSyncs : {},
      aiAdviceHistory: Array.isArray(raw.aiAdviceHistory) ? raw.aiAdviceHistory : [],
    }
  } catch {
    return structuredClone(DEFAULT_STUDIO_DATA)
  }
}

const dataPathLocks = new Map<string, Promise<unknown>>()

/**
 * Serializes read-modify-write operations on a given Studio data file path
 * so concurrent requests cannot race on temp files or overwrite each other's updates.
 */
export async function withStudioDataLock<T>(
  dataPath: string,
  fn: () => Promise<T> | T
): Promise<T> {
  const key = resolve(dataPath)
  const prev = dataPathLocks.get(key) ?? Promise.resolve()
  let release!: () => void
  const next = new Promise<void>((res) => {
    release = res
  })
  const tail = prev.then(() => next)
  dataPathLocks.set(key, tail)

  await prev
  try {
    return await fn()
  } finally {
    release()
    if (dataPathLocks.get(key) === tail) {
      dataPathLocks.delete(key)
    }
  }
}

export function saveStudioData(dataPath: string, data: StudioDataFile): void {
  mkdirSync(dirname(dataPath), { recursive: true })
  const next: StudioDataFile = {
    ...data,
    version: 1,
    updatedAt: new Date().toISOString(),
  }
  const tmpPath = `${dataPath}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`
  writeFileSync(tmpPath, JSON.stringify(next, null, 2) + "\n", "utf8")
  renameSync(tmpPath, dataPath)
}

export function upsertProjectOverride(
  data: StudioDataFile,
  id: string,
  patch: Partial<ProjectOverride>
): ProjectOverride {
  const existing = data.overrides[id] ?? { id }
  const now = new Date().toISOString()
  const merged: ProjectOverride = {
    ...existing,
    ...patch,
    id,
    checklist: patch.checklist
      ? { ...(existing.checklist ?? {}), ...patch.checklist }
      : existing.checklist,
    performance: patch.performance
      ? { ...(existing.performance ?? {}), ...patch.performance }
      : existing.performance,
    cost: patch.cost
      ? sanitizeProjectCostOverride({ ...(existing.cost ?? {}), ...patch.cost })
      : existing.cost,
    createdAt: existing.createdAt ?? now,
    updatedAt: now,
  }
  data.overrides[id] = merged
  return merged
}

export function updateCostRates(
  data: StudioDataFile,
  patch: Partial<CostRates>,
  reset = false
): CostRates {
  const base = reset ? DEFAULT_COST_RATES : sanitizeCostRates(data.costRates)
  const next = sanitizeCostRates({ ...base, ...patch })
  data.costRates = next
  return next
}

export function updateServiceBudgetSettings(
  data: StudioDataFile,
  patch: Partial<ServiceBudgetSettings>,
  reset = false
): ServiceBudgetSettings {
  const base = reset
    ? structuredClone(DEFAULT_SERVICE_BUDGET_SETTINGS)
    : sanitizeServiceBudgetSettings(data.serviceBudget)
  const mergedServices = reset
    ? structuredClone(DEFAULT_SERVICE_BUDGET_SETTINGS.services)
    : { ...base.services }

  if (!reset && patch.services && typeof patch.services === "object") {
    for (const [rawId, svcPatch] of Object.entries(patch.services)) {
      const id = slugifyServiceId(rawId)
      if (!id) continue
      const existing = mergedServices[id]
      mergedServices[id] = sanitizeServiceBudgetConfig(id, {
        ...(existing ?? {}),
        ...svcPatch,
        id,
        updatedAt: new Date().toISOString(),
      })
    }
  }

  const next = sanitizeServiceBudgetSettings({
    ...base,
    ...patch,
    services: mergedServices,
  })
  if (patch.cycleStartDate === "" || patch.cycleStartDate === undefined) {
    if ("cycleStartDate" in patch) delete next.cycleStartDate
  }
  data.serviceBudget = next
  return next
}

export function upsertServiceBudgetItem(
  data: StudioDataFile,
  idOrName: string,
  patch: Partial<ServiceBudgetConfig>
): ServiceBudgetConfig {
  const settings = sanitizeServiceBudgetSettings(data.serviceBudget)
  const id = slugifyServiceId(patch.id || idOrName)
  if (!id) throw new Error("Service ID or name is required.")
  const existing = settings.services[id]
  const next = sanitizeServiceBudgetConfig(id, {
    ...(existing ?? {}),
    ...patch,
    id,
    updatedAt: new Date().toISOString(),
  })
  settings.services[id] = next
  data.serviceBudget = settings
  return next
}

export function deleteCustomServiceBudget(data: StudioDataFile, id: string): boolean {
  const settings = sanitizeServiceBudgetSettings(data.serviceBudget)
  const existing = settings.services[id]
  if (!existing || existing.isBuiltIn) return false
  delete settings.services[id]
  data.serviceBudget = settings
  return true
}

export function updateStudioSettings(
  data: StudioDataFile,
  patch: Partial<{
    general?: Partial<StudioSettings["general"]>
    remotion?: Partial<StudioSettings["remotion"]>
    localTts?: Partial<StudioSettings["localTts"]>
    cloudSync?: Partial<CloudSyncConfig>
  }>,
  reset = false
): StudioSettings {
  const base = reset
    ? sanitizeStudioSettings(undefined)
    : sanitizeStudioSettings(data.settings)
  const next = sanitizeStudioSettings({
    general: { ...base.general, ...(patch.general ?? {}) },
    remotion: { ...base.remotion, ...(patch.remotion ?? {}) },
    localTts: { ...base.localTts, ...(patch.localTts ?? {}) },
    cloudSync: { ...base.cloudSync, ...(patch.cloudSync ?? {}) },
  })
  data.settings = next
  return next
}

export function recordCloudSyncRun(
  data: StudioDataFile,
  entry: CloudSyncHistoryEntry,
  projectUpdates?: Record<
    string,
    { lastSyncedAt: string; fileCount: number; bytes: number; publicUrls: string[] }
  >
): void {
  data.cloudSyncHistory = [entry, ...(data.cloudSyncHistory ?? [])].slice(0, 30)
  if (projectUpdates) {
    data.cloudSyncedProjects = {
      ...(data.cloudSyncedProjects ?? {}),
      ...projectUpdates,
    }
  }
}

export function upsertProjectCost(
  data: StudioDataFile,
  projectId: string,
  patch: Partial<ProjectCostOverride>,
  reset = false
): ProjectOverride {
  const existing = data.overrides[projectId] ?? { id: projectId }
  const now = new Date().toISOString()
  const nextCost = reset
    ? undefined
    : sanitizeProjectCostOverride({ ...(existing.cost ?? {}), ...patch })
  if (nextCost) {
    if (patch.aiIterations === null) delete nextCost.aiIterations
    if (patch.aiCostOverrideUsd === null) delete nextCost.aiCostOverrideUsd
    if (patch.renderCostOverrideUsd === null) delete nextCost.renderCostOverrideUsd
  }
  const merged: ProjectOverride = {
    ...existing,
    id: projectId,
    cost: nextCost && Object.keys(nextCost).length > 0 ? nextCost : undefined,
    createdAt: existing.createdAt ?? now,
    updatedAt: now,
  }
  data.overrides[projectId] = merged
  return merged
}

export function upsertPlatformPerformance(
  data: StudioDataFile,
  projectId: string,
  platform: PlatformCode,
  metrics: Omit<PlatformPerformance, "platform">
): ProjectOverride {
  const existing = data.overrides[projectId] ?? { id: projectId }
  const now = new Date().toISOString()
  const prevPlatform = existing.performance?.[platform]

  const entry: PlatformPerformance = {
    ...(prevPlatform ?? {}),
    ...metrics,
    platform,
    views: Math.max(0, Math.round(Number(metrics.views) || 0)),
    likes: Math.max(0, Math.round(Number(metrics.likes) || 0)),
    comments: Math.max(0, Math.round(Number(metrics.comments) || 0)),
    shares: Math.max(0, Math.round(Number(metrics.shares) || 0)),
    saves: Math.max(0, Math.round(Number(metrics.saves) || 0)),
    followersGained: Math.max(0, Math.round(Number(metrics.followersGained) || 0)),
    avgWatchPercent:
      metrics.avgWatchPercent !== undefined && Number.isFinite(Number(metrics.avgWatchPercent))
        ? Math.max(0, Math.min(200, Number(metrics.avgWatchPercent)))
        : prevPlatform?.avgWatchPercent,
    ctrPercent:
      metrics.ctrPercent !== undefined && Number.isFinite(Number(metrics.ctrPercent))
        ? Math.max(0, Math.min(100, Number(metrics.ctrPercent)))
        : prevPlatform?.ctrPercent,
    syncedAt: metrics.syncedAt ?? now,
  }

  const snapshot: MetricSnapshot = {
    at: now,
    platform,
    views: entry.views,
    likes: entry.likes,
    comments: entry.comments,
    shares: entry.shares,
    saves: entry.saves,
    followersGained: entry.followersGained,
    avgWatchPercent: entry.avgWatchPercent,
    ctrPercent: entry.ctrPercent,
  }

  const snapshots = [...(existing.snapshots ?? []), snapshot].slice(-60)

  const pubMs = entry.publishedAt ? Date.parse(entry.publishedAt) : NaN
  const isFutureScheduled = Number.isFinite(pubMs) && pubMs > Date.now()
  const shouldPromoteToPublished =
    !existing.status && !isFutureScheduled && (entry.views > 0 || Boolean(entry.url?.trim()))

  const merged: ProjectOverride = {
    ...existing,
    id: projectId,
    status: shouldPromoteToPublished ? "published" : existing.status,
    performance: {
      ...(existing.performance ?? {}),
      [platform]: entry,
    },
    snapshots,
    createdAt: existing.createdAt ?? now,
    updatedAt: now,
  }
  data.overrides[projectId] = merged
  return merged
}

/**
 * Updates a project's workflow status (`scheduled` vs `published`) after syncing a platform post.
 * Prevents multi-platform ping-pong: a future-scheduled post on Platform B will record its schedule
 * without demoting a project that is already live on Platform A, while still correcting a project
 * mistakenly marked `published` when its only synced posts are in the future.
 */
export function applySyncedPostStatus(
  data: StudioDataFile,
  projectId: string,
  platform: PlatformCode,
  effectivePubAt?: string,
  nowMs = Date.now()
): void {
  const ov = data.overrides[projectId]
  const pubMs = effectivePubAt ? Date.parse(effectivePubAt) : NaN
  const isFutureScheduled = Number.isFinite(pubMs) && pubMs > nowMs

  if (isFutureScheduled) {
    const hasAlreadyLivePlatform = Object.entries(ov?.performance ?? {}).some(([plat, perf]) => {
      if (plat === platform || !perf) return false
      const ts = perf.publishedAt ? Date.parse(perf.publishedAt) : NaN
      if (Number.isFinite(ts)) return ts <= nowMs
      return Boolean(perf.url || perf.externalId)
    })

    const nextPlatforms = Array.from(new Set([...(ov?.scheduledPlatforms ?? []), platform]))
    const prevSchedMs = ov?.scheduledAt ? Date.parse(ov.scheduledAt) : NaN
    const shouldUpdateScheduledAt =
      !ov?.scheduledAt ||
      !Number.isFinite(prevSchedMs) ||
      prevSchedMs <= nowMs ||
      nextPlatforms.length === 1 ||
      pubMs < prevSchedMs

    const nextScheduledAt = shouldUpdateScheduledAt ? effectivePubAt : ov?.scheduledAt

    if (
      !hasAlreadyLivePlatform &&
      (!ov?.status || ov.status === "ready-to-review" || ov.status === "scheduled" || ov.status === "published")
    ) {
      upsertProjectOverride(data, projectId, {
        status: "scheduled",
        scheduledAt: nextScheduledAt,
        scheduledPlatforms: nextPlatforms,
      })
    } else if (ov?.status === "published" && hasAlreadyLivePlatform) {
      // Keep published status intact while recording the upcoming cross-platform schedule
      upsertProjectOverride(data, projectId, {
        scheduledAt: nextScheduledAt,
        scheduledPlatforms: nextPlatforms,
      })
    }
  } else if (!ov?.status || ov.status === "ready-to-review" || ov.status === "scheduled") {
    upsertProjectOverride(data, projectId, { status: "published" })
  }
}

export function deleteDraftProject(data: StudioDataFile, id: string): boolean {
  const existing = data.overrides[id]
  if (!existing || !existing.isDraftOnly) return false
  delete data.overrides[id]
  return true
}

export function saveOrUpdateIdea(data: StudioDataFile, idea: IdeaSuggestion): IdeaSuggestion {
  const idx = data.savedIdeas.findIndex((x) => x.id === idea.id)
  if (idx >= 0) {
    data.savedIdeas[idx] = { ...data.savedIdeas[idx], ...idea, saved: true }
    return data.savedIdeas[idx]
  }
  const saved = { ...idea, saved: true }
  data.savedIdeas.unshift(saved)
  return saved
}
