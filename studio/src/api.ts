import type {
  AutoSyncStatus,
  ChannelSyncResultItem,
  CloudSyncConfig,
  CloudSyncHistoryEntry,
  CloudSyncStatusPayload,
  CostRates,
  DetectedChannelPost,
  EngineActionId,
  EngineJob,
  GoogleDriveAuthStatus,
  GrowthReport,
  IdeaSuggestion,
  IntegrationCheckItem,
  LocalTtsServerStatus,
  LocalTtsVoiceRecord,
  PlatformCode,
  PreviewAssetsInfo,
  ProjectCostOverride,
  ProjectRecord,
  RemotionStudioStatus,
  ServiceBudgetConfig,
  ServiceBudgetSettings,
  ServiceBudgetSummary,
  SocialChannelPlatform,
  SocialChannelSyncState,
  StudioDataFile,
  StudioSettings,
  TokenUsageEvent,
  WorkflowStatus,
  YouTubeChannelSummary,
  YouTubeChannelSyncState,
  YouTubeProfileSyncResult,
} from "../lib/types"
import type { MetaAuthStatus } from "../lib/meta-auth"
import type { StyleMeta } from "../lib/scanner"

export interface StudioStateResponse {
  projects: ProjectRecord[]
  growth: GrowthReport
  styles: StyleMeta[]
  jobs: EngineJob[]
  remotionStudio: RemotionStudioStatus
  localTts: LocalTtsServerStatus
  goals: StudioDataFile["channelGoals"]
  settings: StudioSettings
  cloudSync: CloudSyncStatusPayload
  integrations: IntegrationCheckItem[]
  costRates: CostRates
  serviceBudget: ServiceBudgetSummary
  channels: Record<SocialChannelPlatform, SocialChannelSyncState>
  youtubeChannels: YouTubeChannelSummary[]
  youtubeSync: YouTubeChannelSyncState
  aiAdviceHistory: StudioDataFile["aiAdviceHistory"]
  autoSync?: AutoSyncStatus
}

export const STUDIO_CLIENT_ID = `tab_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      "X-Studio-Request": "1",
      "X-Studio-Client-Id": STUDIO_CLIENT_ID,
      ...(init?.headers ?? {}),
    },
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`)
  }
  return data as T
}

export const api = {
  getState: () => requestJson<StudioStateResponse>("/api/state"),
  getJobs: () => requestJson<{ jobs: EngineJob[] }>("/api/jobs"),
  getRemotionStudio: () =>
    requestJson<{ remotionStudio: RemotionStudioStatus }>("/api/remotion-studio"),
  startRemotionStudio: (port?: number) =>
    requestJson<{ remotionStudio: RemotionStudioStatus }>("/api/remotion-studio/start", {
      method: "POST",
      body: JSON.stringify(port ? { port } : {}),
    }),
  stopRemotionStudio: () =>
    requestJson<{ remotionStudio: RemotionStudioStatus }>("/api/remotion-studio/stop", {
      method: "POST",
      body: JSON.stringify({}),
    }),
  getLocalTts: () =>
    requestJson<{ localTts: LocalTtsServerStatus }>("/api/local-tts"),
  startLocalTts: (port?: number) =>
    requestJson<{ localTts: LocalTtsServerStatus }>("/api/local-tts/start", {
      method: "POST",
      body: JSON.stringify(port ? { port } : {}),
    }),
  stopLocalTts: () =>
    requestJson<{ localTts: LocalTtsServerStatus }>("/api/local-tts/stop", {
      method: "POST",
      body: JSON.stringify({}),
    }),
  listLocalTtsVoices: () =>
    requestJson<{
      voices: LocalTtsVoiceRecord[]
      voicesDir: string
      localTts: LocalTtsServerStatus
    }>("/api/local-tts/voices"),
  saveLocalTtsVoice: async (payload: {
    name: string
    transcript: string
    audio: Blob
    fileName?: string
  }) => {
    const form = new FormData()
    form.set("name", payload.name)
    form.set("transcript", payload.transcript)
    form.set("audio", payload.audio, payload.fileName || `${payload.name}.webm`)
    const res = await fetch("/api/local-tts/voices", {
      method: "POST",
      headers: {
        "X-Studio-Request": "1",
      },
      body: form,
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      throw new Error((data as { error?: string }).error || `Upload failed (${res.status})`)
    }
    return data as {
      voice: LocalTtsVoiceRecord
      voices: LocalTtsVoiceRecord[]
      voicesDir: string
      localTts: LocalTtsServerStatus
    }
  },
  updateLocalTtsVoiceTranscript: (name: string, transcript: string) =>
    requestJson<{
      voice: LocalTtsVoiceRecord
      voices: LocalTtsVoiceRecord[]
      voicesDir: string
    }>(`/api/local-tts/voices/${encodeURIComponent(name)}`, {
      method: "PATCH",
      body: JSON.stringify({ transcript }),
    }),
  deleteLocalTtsVoice: (name: string) =>
    requestJson<{
      deleted: boolean
      voices: LocalTtsVoiceRecord[]
      voicesDir: string
      localTts: LocalTtsServerStatus
    }>(`/api/local-tts/voices/${encodeURIComponent(name)}`, {
      method: "DELETE",
    }),
  previewLocalTts: async (
    payload: {
      text: string
      voice: string
      model?: string
      speed?: number
    },
    signal?: AbortSignal
  ): Promise<Blob> => {
    const res = await fetch("/api/local-tts/preview", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Studio-Request": "1",
      },
      body: JSON.stringify(payload),
      signal,
    })
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      throw new Error((data as { error?: string }).error || `Preview failed (${res.status})`)
    }
    return await res.blob()
  },
  getPreviewAssets: (id: string, files: string[] = []) =>
    requestJson<PreviewAssetsInfo>(`/api/projects/${encodeURIComponent(id)}/preview-assets`, {
      method: "POST",
      body: JSON.stringify({ files }),
    }),
  createProject: (payload: {
    id?: string
    title: string
    topic?: string
    style?: string
    lang?: "en" | "th" | "bilingual"
    series?: string
    episode?: number
    hookText?: string
    notes?: string
    priority?: "high" | "medium" | "low"
    targetDate?: string
    scheduledAt?: string
    scheduledPlatforms?: PlatformCode[]
    scheduleNotes?: string
    targetPlatforms?: PlatformCode[]
    tags?: string[]
    status?: WorkflowStatus
    scaffold?: boolean
  }) =>
    requestJson<{ id: string; job: EngineJob | null; state: StudioStateResponse }>("/api/projects", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateProject: (id: string, patch: Record<string, unknown>) =>
    requestJson<{ state: StudioStateResponse }>(`/api/projects/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),
  deleteDraft: (id: string) =>
    requestJson<{ state: StudioStateResponse }>(`/api/projects/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
  savePerformance: (
    id: string,
    payload: {
      platform: PlatformCode
      url?: string
      externalId?: string
      publishedAt?: string
      views: number
      likes: number
      comments: number
      shares: number
      saves: number
      followersGained: number
      avgWatchPercent?: number | string
      ctrPercent?: number | string
      notes?: string
      markPublished?: boolean
    }
  ) =>
    requestJson<{ state: StudioStateResponse }>(
      `/api/projects/${encodeURIComponent(id)}/performance`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),
  syncYouTube: (id: string, urlOrId?: string) =>
    requestJson<{ synced: unknown; state: StudioStateResponse }>(
      `/api/projects/${encodeURIComponent(id)}/sync-youtube`,
      {
        method: "POST",
        body: JSON.stringify({ urlOrId }),
      }
    ),
  importMetrics: (content: string) =>
    requestJson<{ imported: number; state: StudioStateResponse }>("/api/metrics/import", {
      method: "POST",
      body: JSON.stringify({ content }),
    }),
  runAction: (
    id: string,
    action: EngineActionId,
    extra?: { topic?: string; style?: string; lang?: string; series?: string; episode?: number }
  ) =>
    requestJson<{ job: EngineJob; jobs: EngineJob[] }>(
      `/api/projects/${encodeURIComponent(id)}/actions`,
      {
        method: "POST",
        body: JSON.stringify({ action, ...(extra ?? {}) }),
      }
    ),
  promoteIdea: (idea: IdeaSuggestion, scaffold = false) =>
    requestJson<{ id: string; job: EngineJob | null; state: StudioStateResponse }>(
      "/api/ideas/promote",
      {
        method: "POST",
        body: JSON.stringify({ idea, scaffold }),
      }
    ),
  saveIdea: (idea: IdeaSuggestion) =>
    requestJson<{ state: StudioStateResponse }>("/api/ideas/save", {
      method: "POST",
      body: JSON.stringify(idea),
    }),
  runAiAdvisor: (focus: string) =>
    requestJson<{
      result: { provider: string; summary: string; followerTactics: string[]; ideas: IdeaSuggestion[] }
      state: StudioStateResponse
    }>("/api/advisor/ai", {
      method: "POST",
      body: JSON.stringify({ focus }),
    }),
  updateGoals: (goals: Partial<StudioDataFile["channelGoals"]>) =>
    requestJson<{ goals: StudioDataFile["channelGoals"] }>("/api/goals", {
      method: "PATCH",
      body: JSON.stringify(goals),
    }),
  updateSettings: (payload: {
    general?: Partial<StudioSettings["general"]>
    remotion?: Partial<StudioSettings["remotion"]>
    localTts?: Partial<StudioSettings["localTts"]>
    cloudSync?: Partial<CloudSyncConfig>
    goals?: Partial<StudioDataFile["channelGoals"]>
    cloudCredentials?: { accessKeyId?: string; secretAccessKey?: string; clear?: boolean }
    googleDriveCredentials?: { clientId?: string; clientSecret?: string; clear?: boolean }
    reset?: boolean
  }) =>
    requestJson<{
      settings: StudioSettings
      goals: StudioDataFile["channelGoals"]
      cloudSync: CloudSyncStatusPayload
      integrations: IntegrationCheckItem[]
      state: StudioStateResponse
    }>("/api/settings", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  testCloudSync: (config?: Partial<CloudSyncConfig>) =>
    requestJson<{
      result: {
        ok: boolean
        provider: CloudSyncConfig["provider"]
        target: string
        latencyMs: number
        objectCount: number
        hasManifest: boolean
        message: string
      }
    }>("/api/cloud-sync/test", {
      method: "POST",
      body: JSON.stringify(config ? { config } : {}),
    }),
  pushCloudSync: (opts?: { projectId?: string; dryRun?: boolean }) =>
    requestJson<{
      result: {
        entry: CloudSyncHistoryEntry
        dryRun: boolean
        uploadedFiles: string[]
        skippedFiles: string[]
        failedFiles: Array<{ relPath: string; error: string }>
        publicUrls: Record<string, string[]>
      }
      state: StudioStateResponse
    }>("/api/cloud-sync/push", {
      method: "POST",
      body: JSON.stringify(opts ?? {}),
    }),
  pullCloudSync: (opts?: { projectId?: string; dryRun?: boolean }) =>
    requestJson<{
      result: {
        entry: CloudSyncHistoryEntry
        dryRun: boolean
        downloadedFiles: string[]
        skippedFiles: string[]
        failedFiles: Array<{ relPath: string; error: string }>
      }
      state: StudioStateResponse
    }>("/api/cloud-sync/pull", {
      method: "POST",
      body: JSON.stringify(opts ?? {}),
    }),
  updateCostRates: (patch: Partial<CostRates> & { reset?: boolean }) =>
    requestJson<{ costRates: CostRates; state: StudioStateResponse }>("/api/cost-rates", {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),
  updateServiceBudget: (patch: Partial<ServiceBudgetSettings> & { reset?: boolean }) =>
    requestJson<{ serviceBudget: ServiceBudgetSummary; state: StudioStateResponse }>(
      "/api/services/budget",
      {
        method: "PATCH",
        body: JSON.stringify(patch),
      }
    ),
  upsertServiceBudgetItem: (
    payload: Partial<ServiceBudgetConfig> & {
      topUpCredits?: number
      topUpBudgetUsd?: number
      clearLiveSnapshot?: boolean
    }
  ) =>
    requestJson<{
      service: ServiceBudgetConfig
      serviceBudget: ServiceBudgetSummary
      state: StudioStateResponse
    }>("/api/services/budget/service", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  deleteCustomService: (id: string) =>
    requestJson<{ serviceBudget: ServiceBudgetSummary; state: StudioStateResponse }>(
      `/api/services/budget/service/${encodeURIComponent(id)}`,
      { method: "DELETE" }
    ),
  syncLiveServiceCredits: () =>
    requestJson<{
      results: Array<{ serviceId: string; ok: boolean; detail: string }>
      serviceBudget: ServiceBudgetSummary
      state: StudioStateResponse
    }>("/api/services/budget/sync", { method: "POST" }),
  updateProjectCost: (
    id: string,
    patch: Partial<ProjectCostOverride> & { reset?: boolean }
  ) =>
    requestJson<{ state: StudioStateResponse }>(
      `/api/projects/${encodeURIComponent(id)}/cost`,
      {
        method: "PATCH",
        body: JSON.stringify(patch),
      }
    ),
  backfillCosts: () =>
    requestJson<{
      written: string[]
      skipped: string[]
      state: StudioStateResponse
    }>("/api/costs/backfill", { method: "POST" }),
  logProjectTokens: (id: string, payload: Partial<TokenUsageEvent>) =>
    requestJson<{ event: TokenUsageEvent; state: StudioStateResponse }>(
      `/api/projects/${encodeURIComponent(id)}/tokens`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),
  deleteProjectTokenEvent: (id: string, eventId: string) =>
    requestJson<{ state: StudioStateResponse }>(
      `/api/projects/${encodeURIComponent(id)}/tokens/${encodeURIComponent(eventId)}`,
      { method: "DELETE" }
    ),
  importLocalTokenSessions: (sources?: Array<"claude-code" | "codex">) =>
    requestJson<{
      scannedFiles: number
      importedEvents: number
      skippedDuplicates: number
      affectedProjects: string[]
      state: StudioStateResponse
    }>("/api/tokens/import", {
      method: "POST",
      body: JSON.stringify({ sources }),
    }),
  syncYouTubeChannel: (handleOrUrl?: string) =>
    requestJson<{
      sync: YouTubeChannelSyncState
      matchedCount: number
      updatedProjects: string[]
      state: StudioStateResponse
    }>("/api/youtube/sync", {
      method: "POST",
      body: JSON.stringify({ handleOrUrl }),
    }),
  linkYouTubeVideo: (videoId: string, projectId: string | null) =>
    requestJson<{ state: StudioStateResponse }>("/api/youtube/link", {
      method: "POST",
      body: JSON.stringify({ videoId, projectId }),
    }),
  importYouTubeVideo: (videoId: string) =>
    requestJson<{ id: string; state: StudioStateResponse }>("/api/youtube/import", {
      method: "POST",
      body: JSON.stringify({ videoId }),
    }),
  syncYouTubeProfile: (profileId: string) =>
    requestJson<{ result: YouTubeProfileSyncResult; state: StudioStateResponse }>(`/api/channels/yt/profiles/${encodeURIComponent(profileId)}/sync`, { method: "POST" }),
  listYouTubeProfileVideos: (profileId: string) =>
    requestJson<{ profileId: string; posts: DetectedChannelPost[] }>(
      `/api/channels/yt/profiles/${encodeURIComponent(profileId)}/videos`
    ),
  linkYouTubeProfileVideo: (profileId: string, externalId: string, projectId: string | null) =>
    requestJson<{ profileId: string; posts: DetectedChannelPost[]; state: StudioStateResponse }>(
      `/api/channels/yt/profiles/${encodeURIComponent(profileId)}/link`,
      { method: "POST", body: JSON.stringify({ externalId, projectId }) }
    ),
  syncAllChannels: () =>
    requestJson<{
      results: ChannelSyncResultItem[]
      state: StudioStateResponse
    }>("/api/channels/sync-all", { method: "POST" }),
  syncChannel: (platform: SocialChannelPlatform, handleOrUrl?: string) =>
    requestJson<{
      channel: SocialChannelSyncState
      matchedCount: number
      updatedProjects: string[]
      state: StudioStateResponse
    }>(`/api/channels/${platform}/sync`, {
      method: "POST",
      body: JSON.stringify({ handleOrUrl }),
    }),
  updateChannelProfile: (
    platform: SocialChannelPlatform,
    patch: { handleOrUrl?: string; followerCount?: number }
  ) =>
    requestJson<{ channel: SocialChannelSyncState; state: StudioStateResponse }>(
      `/api/channels/${platform}/profile`,
      {
        method: "PATCH",
        body: JSON.stringify(patch),
      }
    ),
  addChannelPost: (
    platform: SocialChannelPlatform,
    payload: {
      url: string
      title?: string
      views?: number
      likes?: number
      comments?: number
      shares?: number
      saves?: number
      followersGained?: number
      projectId?: string
    }
  ) =>
    requestJson<{ state: StudioStateResponse }>(`/api/channels/${platform}/add-post`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  linkChannelPost: (
    platform: SocialChannelPlatform,
    externalId: string,
    projectId: string | null
  ) =>
    requestJson<{ state: StudioStateResponse }>(`/api/channels/${platform}/link`, {
      method: "POST",
      body: JSON.stringify({ externalId, projectId }),
    }),
  importChannelPost: (platform: SocialChannelPlatform, externalId: string) =>
    requestJson<{ id: string; state: StudioStateResponse }>(`/api/channels/${platform}/import`, {
      method: "POST",
      body: JSON.stringify({ externalId }),
    }),
  getTikTokAuthStatus: () =>
    requestJson<{
      connected: boolean
      source: "oauth-file" | "env" | "none"
      hasClientCredentials: boolean
      openId?: string
      scopes: string[]
      expiresAt?: string
      redirectUri: string
    }>("/api/tiktok/auth/status"),
  disconnectTikTok: () =>
    requestJson<{
      status: {
        connected: boolean
        source: "oauth-file" | "env" | "none"
        hasClientCredentials: boolean
        openId?: string
        scopes: string[]
        expiresAt?: string
        redirectUri: string
      }
      state: StudioStateResponse
    }>("/api/tiktok/auth/disconnect", { method: "POST" }),
  getMetaAuthStatus: () => requestJson<MetaAuthStatus>("/api/meta/auth/status"),
  disconnectMeta: () =>
    requestJson<{ status: MetaAuthStatus; state: StudioStateResponse }>("/api/meta/auth/disconnect", {
      method: "POST",
    }),
  getGoogleDriveAuthStatus: () =>
    requestJson<GoogleDriveAuthStatus>("/api/gdrive/auth/status"),
  disconnectGoogleDrive: () =>
    requestJson<{
      status: GoogleDriveAuthStatus
      state: StudioStateResponse
    }>("/api/gdrive/auth/disconnect", { method: "POST" }),
}

export function mediaUrl(relPath: string | undefined): string | undefined {
  if (!relPath) return undefined
  return `/media/${relPath.split("/").map(encodeURIComponent).join("/")}`
}

export function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return "0"
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 10_000) return `${(n / 1_000).toFixed(1)}K`
  return n.toLocaleString()
}

export function formatTokens(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n) || n <= 0) return "0"
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`
  return Math.round(n).toLocaleString()
}

export function formatCost(
  usd: number | null | undefined,
  rates?: Pick<CostRates, "currency" | "thbPerUsd">,
  opts?: { zeroLabel?: string; compact?: boolean }
): string {
  if (usd === null || usd === undefined || !Number.isFinite(usd)) return "—"
  if (usd <= 0 && opts?.zeroLabel) return opts.zeroLabel
  const isThb = rates?.currency === "THB"
  const val = isThb ? usd * (rates?.thbPerUsd || 34.5) : usd
  const sym = isThb ? "฿" : "$"
  if (val === 0) return `${sym}0.00`
  if (val < 0.01 && !opts?.compact) return `${sym}${val.toFixed(4)}`
  if (val >= 1000) {
    return `${sym}${val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  }
  return `${sym}${val.toFixed(2)}`
}
