export type WorkflowStatus =
  | "draft"
  | "in-progress"
  | "ready-to-review"
  | "scheduled"
  | "published"

export type PlatformCode = "yt" | "tt" | "ig" | "fb" | "x" | "li"
export type SocialChannelPlatform = "yt" | "tt" | "ig" | "fb"

export const SOCIAL_CHANNEL_PLATFORMS: SocialChannelPlatform[] = ["yt", "tt", "ig", "fb"]

export const ALL_PLATFORMS: PlatformCode[] = ["yt", "tt", "ig", "fb", "x", "li"]

export const PLATFORM_META: Record<
  PlatformCode,
  { name: string; short: string; color: string; handleHint: string }
> = {
  yt: { name: "YouTube", short: "YT", color: "#FF4D2E", handleHint: "@yourchannel" },
  tt: { name: "TikTok", short: "TT", color: "#22D3EE", handleHint: "@yourhandle" },
  ig: { name: "Instagram", short: "IG", color: "#F472B6", handleHint: "@yourhandle" },
  fb: { name: "Facebook", short: "FB", color: "#60A5FA", handleHint: "yourpage" },
  x: { name: "X / Twitter", short: "X", color: "#E5E7EB", handleHint: "@yourhandle" },
  li: { name: "LinkedIn", short: "LI", color: "#38BDF8", handleHint: "your-profile" },
}

export const WORKFLOW_COLUMNS: Array<{
  id: WorkflowStatus
  label: string
  code: string
  accent: string
  description: string
}> = [
  {
    id: "draft",
    label: "Draft",
    code: "01 / IDEA",
    accent: "#9AA4B2",
    description: "Concepts, hooks, and queued briefs",
  },
  {
    id: "in-progress",
    label: "In Progress",
    code: "02 / BUILD",
    accent: "#38BDF8",
    description: "Storyboard, visuals.js, score, voiceover",
  },
  {
    id: "ready-to-review",
    label: "Ready to Review",
    code: "03 / PROOF",
    accent: "#FFB020",
    description: "Rendered MP4s awaiting final QA & upload",
  },
  {
    id: "scheduled",
    label: "Scheduled",
    code: "04 / QUEUE",
    accent: "#A78BFA",
    description: "Locked release slots & channel publish queue",
  },
  {
    id: "published",
    label: "Published",
    code: "05 / LIVE",
    accent: "#B8FF3B",
    description: "Live across channels & tracking growth",
  },
]

export interface ReviewChecklist {
  hook3s: boolean
  lintClean: boolean
  audioNormalized: boolean
  captionsSynced: boolean
  thumbnailReady: boolean
  ctaAndSeries: boolean
  syntheticDisclosureReviewed: boolean
  originalVoiceAndScript: boolean
  channelUnique: boolean
}

export const REVIEW_CHECKLIST_KEYS: ReadonlyArray<keyof ReviewChecklist> = [
  "hook3s",
  "lintClean",
  "audioNormalized",
  "captionsSynced",
  "thumbnailReady",
  "ctaAndSeries",
  "syntheticDisclosureReviewed",
  "originalVoiceAndScript",
  "channelUnique",
]

export const REVIEW_CHECKLIST_COUNT = REVIEW_CHECKLIST_KEYS.length

export interface PlatformPerformance {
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
  avgWatchPercent?: number
  ctrPercent?: number
  avgViewDurationSec?: number
  impressions?: number
  notes?: string
  syncedAt?: string
  source?:
    | "manual"
    | "youtube-api"
    | "youtube-auto"
    | "tiktok-api"
    | "instagram-api"
    | "facebook-api"
    | "oembed"
    | "csv"
}

export interface DetectedChannelPost {
  platform: SocialChannelPlatform
  externalId: string
  title: string
  description?: string
  url: string
  thumbnailUrl?: string
  publishedAt?: string
  isShort?: boolean
  durationSec?: number
  language?: string
  views: number
  likes: number
  comments: number
  shares: number
  saves: number
  avgWatchPercent?: number
  source:
    | "youtube-api"
    | "youtube-rss"
    | "youtube-public"
    | "tiktok-api"
    | "instagram-api"
    | "facebook-api"
    | "oembed"
    | "manual"
  matchedProjectId?: string
  matchConfidence: number
  matchReason?: string
  linkedManually?: boolean
}

export interface SocialChannelSyncState {
  platform: SocialChannelPlatform
  handle: string
  profileUrl: string
  accountId?: string
  displayName?: string
  followerCount?: number
  followerLabel?: string
  videoCount?: number
  lastSyncedAt?: string
  syncMode?: "api" | "public-feed" | "manual"
  apiConfigured: boolean
  missingEnvKeys: string[]
  setupHint: string
  error?: string
  /** Non-fatal sync problem, e.g. an expired OAuth token that forced a public-data fallback. */
  warning?: string
  posts: DetectedChannelPost[]
  followerHistory: Array<{ at: string; count: number }>
}

export interface DetectedYouTubeVideo {
  videoId: string
  title: string
  description?: string
  url: string
  thumbnailUrl: string
  publishedAt?: string
  isShort: boolean
  /** Video length in seconds (YouTube Data API contentDetails.duration). */
  durationSec?: number
  /** BCP-47 audio language (snippet.defaultAudioLanguage, else defaultLanguage). */
  language?: string
  views: number
  likes: number
  comments: number
  /** Per-video retention from YouTube Analytics (OAuth only). */
  avgViewDurationSec?: number
  avgWatchPercent?: number
  subscribersGained?: number
  source: "youtube-api" | "youtube-rss" | "youtube-public"
  matchedProjectId?: string
  matchConfidence: number
  matchReason?: string
  linkedManually?: boolean
}

export interface YouTubeChannelSyncState {
  /** Channel profile slug (REMOTION_YOUTUBE_CHANNEL / `.youtube-token.<profile>.json`) this state belongs to. */
  profileId?: string
  handle: string
  channelUrl: string
  channelId?: string
  channelTitle?: string
  subscriberCount?: number
  subscriberLabel?: string
  lastSyncedAt?: string
  syncMode?: "youtube-api" | "public-feed"
  error?: string
  /** Set when a saved OAuth token exists but can no longer be used (sync fell back to API key / public feed). */
  authWarning?: string
  /** True when per-video retention was pulled from YouTube Analytics on the last sync. */
  analyticsSynced?: boolean
  videos: DetectedYouTubeVideo[]
  subscriberHistory: SubscriberHistoryPoint[]
}

/** One YouTube channel profile as shown in the Channel Hub. */
export interface YouTubeChannelSummary {
  profileId: string
  handle: string
  channelUrl: string
  /** True for the profile named by REMOTION_YOUTUBE_CHANNEL (uploads go here). */
  active: boolean
  /** True when `.youtube-token.<profile>.json` exists, so private analytics can sync. */
  signedIn: boolean
  channelId?: string
  channelTitle?: string
  subscriberCount?: number
  videoCount: number
  totalViews: number
  lastSyncedAt?: string
  syncMode?: "youtube-api" | "public-feed"
  /** The last sync failed. */
  error?: string
  /** The last sync worked with limits, e.g. public stats only because the login expired. */
  warning?: string
  /** CLI command that signs this channel in (saves its token). */
  signInCommand: string
}

/** One line of a "sync all channels" run. YouTube lines name the channel profile. */
export interface ChannelSyncResultItem {
  platform: SocialChannelPlatform
  profileId?: string
  ok: boolean
  detail: string
}

/** Outcome of syncing one YouTube channel profile. */
export type YouTubeProfileSyncResult =
  | { profileId: string; ok: true; detail: string; updatedProjects: string[] }
  | {
      profileId: string
      ok: false
      /** The channel is not set up yet, or YouTube could not be reached or read. */
      failure: "not-configured" | "upstream"
      detail: string
      updatedProjects: string[]
    }

export interface SubscriberHistoryPoint {
  at: string
  count: number
  /** Channel the count belongs to; points from another channel are dropped on sync. */
  channelId?: string
}

export interface MetricSnapshot {
  at: string
  platform: PlatformCode
  views: number
  likes: number
  comments: number
  shares: number
  saves: number
  followersGained: number
  avgWatchPercent?: number
  ctrPercent?: number
}

export interface ProjectBeat {
  start?: number
  chapter?: string
  text: string
}

export interface MediaMp4 {
  name: string
  relPath: string
  aspect: "16:9" | "9:16" | "1:1"
  sizeMB: number
  updatedAt: string
}

export interface ProjectCapabilities {
  hasVisuals: boolean
  hasScore: boolean
  hasTiming: boolean
  hasNarration: boolean
  hasVoice: boolean
  hasCaptions: boolean
  hasSrt: boolean
  hasSocial: boolean
  hasStoryboard: boolean
  hasExplainer: boolean
  hasThumb: boolean
  hasVerticalCover: boolean
  hasTiktokKit: boolean
  hasCreatorOverlay: boolean
  hasLayoutZones: boolean
  hasSfx: boolean
  lintStatus: "pass" | "issues" | "none"
  lintIssueCount: number
}

export interface ProjectMedia {
  mp4s: MediaMp4[]
  thumbnail?: string
  coverVertical?: string
  stills: Array<{ name: string; relPath: string }>
  storyboard?: string
  explainer?: string
  lintSheet?: string
}

export interface ProjectTotals {
  views: number
  likes: number
  comments: number
  shares: number
  saves: number
  followersGained: number
  engagementRate: number
  followersPer1k: number
  avgWatchPercent: number | null
  avgCtrPercent: number | null
  platformsPublished: PlatformCode[]
}

export type CostCurrency = "USD" | "THB"
export type CostMode = "full" | "api-only"
export type VoiceCostEngine = "auto" | "edge" | "elevenlabs" | "paxa" | "gemini" | "gcp" | "openai" | "local" | "say"
export type MusicCostProvider =
  | "auto"
  | "procedural"
  | "acestep"
  | "acestep-hf"
  | "suno"
  | "lyria"
  | "elevenlabs"
export type AiCostProvider = "auto" | "aipass" | "gemini" | "anthropic" | "openai" | "local-free"
export type CustomCostCategory = "ads" | "assets" | "labor" | "tools" | "other"

export interface CostRates {
  currency: CostCurrency
  thbPerUsd: number
  mode: CostMode
  // TTS rates (USD per 1,000 characters)
  edgePer1kChars: number
  elevenlabsPer1kChars: number
  paxaPer1kChars: number
  geminiPer1kChars: number
  gcpPer1kChars: number
  openaiTtsPer1kChars: number
  sayPer1kChars: number
  // Music generation rates (USD)
  proceduralPerTrack: number
  acestepPerTrack: number
  acestepHfPerTrack: number
  sunoPerTrack: number
  lyriaPerMin: number
  elevenlabsMusicPerMin: number
  // AI scripting & canvas coding rates (USD per 1M tokens)
  aiInputPer1MTokens: number
  aiOutputPer1MTokens: number
  aiContextBaseTokens: number
  aiIterationsPerVideo: number
  // Local compute / Remotion render (USD per 1,000 rendered frames)
  renderPer1kFrames: number
}

export type CostRatePresetId = "paid-starter-lean" | "paid-starter-pro" | "free-local"

export interface CostRatePreset {
  id: CostRatePresetId
  label: string
  description: string
  rates: Partial<CostRates>
}

export const COST_RATE_PRESETS: CostRatePreset[] = [
  {
    id: "paid-starter-lean",
    label: "Paid Starter (Lean)",
    description: "GCP Chirp 3 (1M free = $0) + Paxa $0.01 + OpenAI/Gemini $0.015 + ElevenLabs $0.20 + Gemini Flash LLM",
    rates: {
      elevenlabsPer1kChars: 0.2,
      paxaPer1kChars: 0.01,
      geminiPer1kChars: 0.015,
      gcpPer1kChars: 0,
      openaiTtsPer1kChars: 0.015,
      edgePer1kChars: 0,
      sayPer1kChars: 0,
      sunoPerTrack: 0.05,
      lyriaPerMin: 0.12,
      elevenlabsMusicPerMin: 0.4,
      aiInputPer1MTokens: 0.3,
      aiOutputPer1MTokens: 2.5,
      renderPer1kFrames: 0.005,
    },
  },
  {
    id: "paid-starter-pro",
    label: "Paid Starter (Pro)",
    description: "ElevenLabs $0.20 + GCP Chirp 3 $0.03 + OpenAI/Gemini $0.015 + Paxa $0.01 + Sonnet/Pro LLM",
    rates: {
      elevenlabsPer1kChars: 0.2,
      paxaPer1kChars: 0.01,
      geminiPer1kChars: 0.015,
      gcpPer1kChars: 0.03,
      openaiTtsPer1kChars: 0.015,
      edgePer1kChars: 0,
      sayPer1kChars: 0,
      sunoPerTrack: 0.05,
      lyriaPerMin: 0.12,
      elevenlabsMusicPerMin: 0.4,
      aiInputPer1MTokens: 3.0,
      aiOutputPer1MTokens: 15.0,
      renderPer1kFrames: 0.005,
    },
  },
  {
    id: "free-local",
    label: "Free / Local Tier",
    description: "Edge/Gemini/GCP Free TTS ($0) + Local Procedural Music + Zero Local Render",
    rates: {
      elevenlabsPer1kChars: 0.2,
      paxaPer1kChars: 0,
      geminiPer1kChars: 0,
      gcpPer1kChars: 0,
      openaiTtsPer1kChars: 0,
      edgePer1kChars: 0,
      sayPer1kChars: 0,
      sunoPerTrack: 0,
      lyriaPerMin: 0,
      elevenlabsMusicPerMin: 0,
      aiInputPer1MTokens: 0,
      aiOutputPer1MTokens: 0,
      renderPer1kFrames: 0,
    },
  },
]

export interface CustomCostItem {
  id: string
  label: string
  category: CustomCostCategory
  amountUsd: number
  notes?: string
}

export type TokenUsageSource = "api" | "manual" | "claude-code" | "codex"
export type TokenUsageStage =
  | "generate"
  | "script"
  | "visuals"
  | "audio"
  | "review"
  | "fix"
  | "advisor"
  | "other"
export type TokenUsageProvider = "aipass" | "gemini" | "anthropic" | "openai" | "other"

export interface TokenUsageEvent {
  id: string
  at: string
  source: TokenUsageSource
  stage: TokenUsageStage
  provider: TokenUsageProvider
  model: string
  inputTokens: number
  outputTokens: number
  cachedInputTokens: number
  cacheCreationTokens?: number
  costUsd?: number
  sessionId?: string
  notes?: string
}

export interface TokenUsageFile {
  schemaVersion: 1
  projectId: string
  updatedAt: string
  events: TokenUsageEvent[]
}

export interface ProjectCostOverride {
  voiceEngine?: VoiceCostEngine
  voiceRuns?: number
  musicProvider?: MusicCostProvider
  musicRuns?: number
  aiProvider?: AiCostProvider
  aiIterations?: number | null
  aiCostOverrideUsd?: number | null
  renderCostOverrideUsd?: number | null
  customItems?: CustomCostItem[]
  tokenEvents?: TokenUsageEvent[]
  notes?: string
}

export interface CostLineItem {
  key: "voiceover" | "music" | "ai" | "render" | "custom"
  label: string
  provider: string
  detail: string
  unitsLabel: string
  amountUsd: number
  isApiSpend: boolean
  isEstimated: boolean
}

export interface ProjectCostBreakdown {
  totalUsd: number
  fullTotalUsd: number
  apiOnlyUsd: number
  voiceoverUsd: number
  musicUsd: number
  aiUsd: number
  renderUsd: number
  customUsd: number
  voiceEngine: string
  voiceModel?: string
  voiceChars: number
  voiceRuns: number
  musicProvider: string
  musicRuns: number
  aiProvider: string
  aiIterations: number
  tokenSource: "tracked" | "estimated" | "none"
  inputTokens: number
  outputTokens: number
  cachedInputTokens: number
  totalTokens: number
  estimatedInputTokens: number
  estimatedOutputTokens: number
  tokenEvents: TokenUsageEvent[]
  renderedFrames: number
  costPerMinuteUsd: number | null
  costPer1kViewsUsd: number | null
  costPerFollowerUsd: number | null
  hasOverrides: boolean
  items: CostLineItem[]
  customItems: CustomCostItem[]
  override?: ProjectCostOverride
}

export interface CostSummary {
  totalCostUsd: number
  totalFullCostUsd: number
  totalApiOnlyUsd: number
  avgCostPerVideoUsd: number
  avgCostPerMinuteUsd: number | null
  totalVoiceoverUsd: number
  totalMusicUsd: number
  totalAiUsd: number
  totalRenderUsd: number
  totalCustomUsd: number
  totalTokens: number
  totalInputTokens: number
  totalOutputTokens: number
  totalCachedTokens: number
  trackedTokenVideos: number
  estimatedTokenVideos: number
  paidVideosCount: number
  freeVideosCount: number
  blendedCostPer1kViewsUsd: number | null
  blendedCostPerFollowerUsd: number | null
  highestCostProject?: {
    id: string
    title: string
    totalUsd: number
  }
}

export interface ProjectOverride {
  id: string
  title?: string
  topic?: string
  status?: WorkflowStatus
  style?: string
  lang?: "en" | "th" | "bilingual"
  series?: string
  episode?: number
  hookText?: string
  tags?: string[]
  notes?: string
  priority?: "high" | "medium" | "low"
  targetDate?: string
  scheduledAt?: string
  scheduledPlatforms?: PlatformCode[]
  scheduleNotes?: string
  targetPlatforms?: PlatformCode[]
  checklist?: Partial<ReviewChecklist>
  performance?: Partial<Record<PlatformCode, PlatformPerformance>>
  snapshots?: MetricSnapshot[]
  cost?: ProjectCostOverride
  createdAt?: string
  updatedAt?: string
  isDraftOnly?: boolean
}

export interface IdeaSuggestion {
  id: string
  title: string
  hook: string
  pillar: string
  style: string
  styleName: string
  lang: "en" | "th" | "bilingual"
  targetDurationSec: number
  series?: string
  pollPrompt?: string
  rationale: string
  followerAngle: string
  viralScore: number
  followerScore: number
  source: "heuristic" | "remake" | "ai"
  remakeOf?: string
  platforms: PlatformCode[]
  saved?: boolean
  promotedProjectId?: string
}

export interface GrowthAction {
  id: string
  severity: "high" | "medium" | "win"
  category: "followers" | "retention" | "packaging" | "consistency" | "remake" | "distribution"
  title: string
  metricLabel?: string
  detail: string
  actionLabel: string
  targetProjectId?: string
}

export interface StylePerformanceRow {
  style: string
  styleName: string
  projectCount: number
  publishedCount: number
  totalViews: number
  totalFollowers: number
  avgViews: number
  followersPer1k: number
  avgWatchPercent: number | null
  avgEngagementRate: number
  totalCostUsd: number
  avgCostUsd: number
}

export interface PlatformPerformanceSummary {
  platform: PlatformCode
  videos: number
  views: number
  likes: number
  comments: number
  shares: number
  saves: number
  followersGained: number
  followersPer1k: number
  engagementRate: number
  avgWatchPercent: number | null
}

export interface OptimalWindowInfo {
  platform: PlatformCode
  audience: "global" | "th"
  iso: string
  utcLabel: string
  bangkokLabel: string
  reason: string
}

export interface GrowthReport {
  generatedAt: string
  summary: {
    totalProjects: number
    countsByStatus: Record<WorkflowStatus, number>
    trackedPerformanceVideos: number
    totalViews: number
    totalFollowersGained: number
    totalEngagements: number
    overallFollowersPer1k: number
    overallEngagementRate: number
    avgWatchPercent: number | null
    avgCtrPercent: number | null
    readyToShipCount: number
    remakeOpportunityCount: number
  }
  costSummary: CostSummary
  byPlatform: PlatformPerformanceSummary[]
  byStyle: StylePerformanceRow[]
  topPerformers: Array<{
    id: string
    title: string
    styleName: string
    views: number
    followersGained: number
    followersPer1k: number
    engagementRate: number
    avgWatchPercent: number | null
  }>
  actions: GrowthAction[]
  remakeCandidates: Array<{
    id: string
    title: string
    wave: string
    styleName: string
    missingFeatures: string[]
    reason: string
  }>
  ideas: IdeaSuggestion[]
  optimalWindows: OptimalWindowInfo[]
  aiStatus: {
    available: boolean
    provider: "aipass" | "gemini" | "anthropic" | "openai" | null
    youtubeApiConfigured: boolean
    youtubeTokenPresent: boolean
    aipassQuota?: {
      configured: boolean
      cycleKey: string
      resetAtIso: string
      usedTokens: number
      dailyTokenLimit: number
      remainingTokens: number | null
      requests: number
      exceeded: boolean
      daysSinceLastUse: number | null
      model: string
    }
  }
}

export interface ProjectRecord {
  id: string
  title: string
  topic: string
  source: "local" | "canonical" | "draft-only"
  dirPath?: string
  status: WorkflowStatus
  statusSource: "manual" | "inferred"
  style: string
  styleName: string
  wave: string
  lang: "en" | "th" | "bilingual"
  series?: string
  episode?: number
  durationSec?: number
  fps?: number
  beatCount: number
  hookText?: string
  beats: ProjectBeat[]
  tags: string[]
  notes: string
  priority: "high" | "medium" | "low"
  targetDate?: string
  scheduledAt?: string
  scheduledPlatforms?: PlatformCode[]
  scheduleNotes?: string
  targetPlatforms: PlatformCode[]
  checklist: ReviewChecklist
  capabilities: ProjectCapabilities
  media: ProjectMedia
  pipelineUploads: Record<
    string,
    { status: string; at: string; mode: string; scheduleAt?: string; error?: string }
  >
  performance: Partial<Record<PlatformCode, PlatformPerformance>>
  snapshots: MetricSnapshot[]
  totals: ProjectTotals
  cost: ProjectCostBreakdown
  updatedAt: string
}

export type CloudStorageProvider =
  | "gdrive"
  | "r2"
  | "s3"
  | "gcs"
  | "s3-custom"
  | "local-mirror"

export interface CloudSyncConfig {
  enabled: boolean
  provider: CloudStorageProvider
  bucket: string
  region: string
  endpoint: string
  prefix: string
  publicBaseUrl: string
  localMirrorDir: string
  googleDriveFolderId?: string
  syncStudioState: boolean
  syncSourceCode: boolean
  syncRenderedMedia: boolean
  autoSyncAfterRender: boolean
  autoPullIntervalMin: number
  maxFileSizeMB: number
}

export interface CloudSyncHistoryEntry {
  id: string
  at: string
  direction: "push" | "pull"
  provider: CloudStorageProvider
  scope: string
  uploaded: number
  downloaded: number
  skipped: number
  failed: number
  bytesTransferred: number
  durationMs: number
  ok: boolean
  error?: string
}

export interface StudioSettings {
  general: {
    defaultStyle: string
    defaultLang: "en" | "th" | "bilingual"
    defaultAspect: "9:16" | "16:9" | "1:1"
    autoSyncSocialOnStartup: boolean
    autoWatchWorkspace: boolean
    socialSyncIntervalMin: number
    creditsSyncIntervalMin: number
  }
  remotion: {
    studioPort: number
    defaultMonitorMode: "live" | "mp4" | "studio"
    loopLivePreview: boolean
    normalizeAudio: boolean
    targetLufs: number
  }
  localTts: {
    autoStartWithStudio: boolean
    port: number
  }
  cloudSync: CloudSyncConfig
}

export interface AutoSyncLayerStatus {
  enabled: boolean
  running: boolean
  intervalMin?: number
  lastRunAt?: string
  lastSuccessAt?: string
  lastDetail?: string
  lastError?: string
}

export interface AutoSyncStatus {
  sseClients: number
  workspaceWatch: AutoSyncLayerStatus & { watchedDirs: number }
  socialSync: AutoSyncLayerStatus
  creditsTokensSync: AutoSyncLayerStatus
  cloudPull: AutoSyncLayerStatus
}

export interface CloudSyncCredentialsStatus {
  hasAccessKey: boolean
  hasSecretKey: boolean
  accessKeyPreview?: string
  source: "secrets-file" | "env" | "none"
}

export interface GoogleDriveAuthStatus {
  connected: boolean
  hasClientCredentials: boolean
  clientSource: "secrets-file" | "env" | "client-secrets-json" | "none"
  clientIdPreview?: string
  email?: string
  displayName?: string
  expiresAt?: string
  scopes: string[]
  redirectUri: string
}

export interface CloudSyncStatusPayload {
  configured: boolean
  provider: CloudStorageProvider
  credentials: CloudSyncCredentialsStatus
  googleDrive: GoogleDriveAuthStatus
  lastSync?: CloudSyncHistoryEntry
  history: CloudSyncHistoryEntry[]
  syncedProjects: Record<
    string,
    {
      lastSyncedAt: string
      fileCount: number
      bytes: number
      publicUrls: string[]
    }
  >
}

export interface IntegrationCheckItem {
  id: string
  group: "ai" | "audio" | "social" | "cloud" | "brand"
  label: string
  configured: boolean
  source: string
  detail: string
}

export type ServiceCategory = "ai" | "tts" | "music" | "cloud" | "other"
export type ServiceCreditUnit = "usd" | "credits" | "chars" | "tokens" | "tracks" | "minutes"
export type ServiceBillingCycle = "monthly" | "total" | "daily"

export interface ServiceBudgetConfig {
  id: string
  name: string
  category: ServiceCategory
  enabled: boolean
  isBuiltIn?: boolean
  planName: string
  billingCycle: ServiceBillingCycle
  monthlyBudgetUsd: number
  creditUnit: ServiceCreditUnit
  totalCredits: number
  creditsPer1kUnits?: number
  usedCreditsManualOffset: number
  usedUsdManualOffset: number
  liveRemainingCredits?: number | null
  liveUsedCredits?: number | null
  liveTotalCredits?: number | null
  liveSyncedAt?: string
  liveTier?: string
  liveNextResetAt?: string
  /** Optional grant/credit expiration date (YYYY-MM-DD) */
  expiresAt?: string
  notes?: string
  updatedAt?: string
}

export interface ServiceBudgetSettings {
  totalBudgetUsd: number
  budgetPeriod: "monthly" | "total"
  alertThresholdPct: number
  cycleStartDate?: string
  services: Record<string, ServiceBudgetConfig>
}

export interface ServiceUsageBreakdownItem {
  kind: "llm" | "tts" | "music" | "other"
  label: string
  units: string
  spendUsd: number
}

export interface CreditMetricsSummary {
  totalCreditPoolUsd: number
  usedCreditPoolUsd: number
  remainingCreditPoolUsd: number
  creditPoolUsedPct: number
  geminiPoolUsd: number
  geminiUsedUsd: number
  geminiRemainingUsd: number
  geminiUsedPct: number
  geminiLlmTokens: number
  geminiLlmSpendUsd: number
  geminiTtsChars: number
  geminiTtsSpendUsd: number
  geminiLyriaMinutes: number
  geminiLyriaSpendUsd: number
  meteredServicesCount: number
  estCreditRunwayVideos: number | null
}

export interface ServiceUsageRow {
  id: string
  name: string
  category: ServiceCategory
  enabled: boolean
  isBuiltIn: boolean
  configured: boolean
  planName: string
  billingCycle: ServiceBillingCycle
  creditUnit: ServiceCreditUnit
  monthlyBudgetUsd: number
  trackedVideosCount: number
  trackedSpendUsd: number
  trackedUnits: number
  trackedUnitsLabel: string
  trackedCredits: number
  usedCreditsManualOffset: number
  usedUsdManualOffset: number
  totalCredits: number
  usedCredits: number
  remainingCredits: number | null
  creditUsedPct: number | null
  totalSpendUsd: number
  remainingBudgetUsd: number | null
  budgetUsedPct: number | null
  status: "healthy" | "warning" | "critical" | "free" | "unconfigured"
  source: "live-api" | "quota-ledger" | "workspace-tracked" | "manual"
  supportsLiveSync: boolean
  liveSyncedAt?: string
  liveTier?: string
  liveNextResetAt?: string
  expiresAt?: string
  usageBreakdown?: ServiceUsageBreakdownItem[]
  notes?: string
}

export interface ServiceBudgetSummary {
  config: ServiceBudgetSettings
  totalBudgetUsd: number
  allocatedServicesBudgetUsd: number
  totalSpentUsd: number
  totalTrackedApiUsd: number
  totalTrackedFullUsd: number
  remainingBudgetUsd: number
  budgetUsedPct: number
  overBudget: boolean
  estRemainingVideos: number | null
  warningServicesCount: number
  criticalServicesCount: number
  creditsSummary: CreditMetricsSummary
  services: ServiceUsageRow[]
}

export interface StudioDataFile {
  version: 1
  updatedAt: string
  channelGoals: {
    targetFollowers: number
    weeklyUploadsTarget: number
    primaryNiche: string
    targetAudience: "global" | "th" | "both"
  }
  settings: StudioSettings
  cloudSyncHistory: CloudSyncHistoryEntry[]
  cloudSyncedProjects: Record<
    string,
    {
      lastSyncedAt: string
      fileCount: number
      bytes: number
      publicUrls: string[]
    }
  >
  costRates: CostRates
  serviceBudget?: ServiceBudgetSettings
  overrides: Record<string, ProjectOverride>
  savedIdeas: IdeaSuggestion[]
  /** Active YouTube channel (mirror of `youtubeChannels[active profile]`), kept for existing readers. */
  youtubeSync?: YouTubeChannelSyncState
  /** Last sync of every YouTube channel profile, keyed by profile slug. */
  youtubeChannels?: Record<string, YouTubeChannelSyncState>
  channelSyncs?: Partial<Record<SocialChannelPlatform, SocialChannelSyncState>>
  aiAdviceHistory: Array<{
    at: string
    provider: string
    focus: string
    summary: string
    ideas: IdeaSuggestion[]
    followerTactics: string[]
  }>
}

export type EngineActionId =
  | "render-vertical"
  | "render-landscape"
  | "render-audio"
  | "stills"
  | "lint-stills"
  | "thumbnail"
  | "voiceover"
  | "captions"
  | "tiktok-kit"
  | "tiktok-inbox"
  | "schedule-dry-run"
  | "generate"

export type EngineJobProgressStage =
  | "bundle"
  | "audio"
  | "render"
  | "encoding"
  | "polish"
  | "done"

export interface EngineJobProgress {
  stage: EngineJobProgressStage
  pct: number
  stagePct?: number
  renderedFrames?: number
  encodedFrames?: number
  totalFrames?: number
  label?: string
  updatedAt: string
}

export interface EngineJob {
  id: string
  projectId: string
  action: EngineActionId
  command: string
  status: "running" | "done" | "failed"
  startedAt: string
  finishedAt?: string
  exitCode?: number
  progress?: EngineJobProgress
  logs: string[]
}

export interface RemotionStudioStatus {
  status: "stopped" | "starting" | "running" | "error"
  port: number
  url: string
  pid?: number
  external?: boolean
  startedAt?: string
  error?: string
  logs: string[]
}

export interface LocalTtsVoiceRecord {
  name: string
  fileName: string
  transcript: string
  sizeBytes: number
  durationSec?: number
  updatedAt: string
  audioUrl: string
}

export interface LocalTtsServerStatus {
  status: "stopped" | "starting" | "running" | "error"
  port: number
  url: string
  installed: boolean
  pid?: number
  external?: boolean
  startedAt?: string
  error?: string
  backends?: {
    f5_thai: boolean
    mlx_audio: boolean
    en_clone?: boolean
  }
  enCloneModel?: string
  voices?: string[]
  logs: string[]
}

export interface PreviewAssetsInfo {
  projectId: string
  synced: boolean
  publicFiles: Record<string, boolean>
}
