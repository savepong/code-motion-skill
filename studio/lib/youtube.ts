import { activeYouTubeProfileId, getYouTubeApiAuth, loadWorkspaceEnv, YOUTUBE_REAUTH_HINT } from "./metrics"
import { applySyncedPostStatus, upsertPlatformPerformance } from "./store"
import type {
  DetectedYouTubeVideo,
  ProjectRecord,
  StudioDataFile,
  SubscriberHistoryPoint,
  YouTubeChannelSyncState,
} from "./types"
import { MANUAL_LINK_REASON, UNLINKED, type LinkFields } from "./link-fields"
import {
  getYouTubeChannelState,
  normalizeYouTubeHandle,
  resolveYouTubeProfile,
  setYouTubeChannelState,
} from "./youtube-profiles"

export { normalizeYouTubeHandle }

const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
}

/** Parses an ISO-8601 duration such as `PT1M31S`; returns undefined when it cannot be read. */
export function parseIsoDurationSec(iso: string | undefined): number | undefined {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso ?? "")
  if (!m || iso === "P" || iso === "PT") return undefined
  return Number(m[1] || 0) * 86400 + Number(m[2] || 0) * 3600 + Number(m[3] || 0) * 60 + Number(m[4] || 0)
}

export interface YouTubeVideoAnalytics {
  avgViewDurationSec: number
  avgWatchPercent: number
  subscribersGained: number
}

/**
 * Per-video retention from the YouTube Analytics API (`reports.query`, dimensions=video).
 * Needs an OAuth bearer for the channel owner; an API key cannot read Analytics.
 */
export async function fetchYouTubeVideoAnalytics(
  bearer: string,
  startDate: string,
  endDate: string
): Promise<Map<string, YouTubeVideoAnalytics>> {
  const url = new URL("https://youtubeanalytics.googleapis.com/v2/reports")
  url.search = new URLSearchParams({
    ids: "channel==MINE",
    startDate,
    endDate,
    metrics: "views,averageViewDuration,averageViewPercentage,subscribersGained",
    dimensions: "video",
    sort: "-views",
    maxResults: "200",
  }).toString()
  const res = await fetch(url.toString(), { headers: { Authorization: `Bearer ${bearer}` } })
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } }
    throw new YouTubeAnalyticsError(res.status, body.error?.message)
  }
  return parseYouTubeAnalyticsReport(await res.json())
}

export class YouTubeAnalyticsError extends Error {
  constructor(
    readonly status: number,
    googleMessage?: string
  ) {
    const detail = googleMessage ? `: ${googleMessage}` : ""
    super(`YouTube Analytics request failed (HTTP ${status}${detail}).`)
    this.name = "YouTubeAnalyticsError"
  }
}

/** User-facing warning for a failed Analytics call; only token errors (401) suggest re-authorizing. */
export function describeAnalyticsFailure(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err)
  const hint = err instanceof YouTubeAnalyticsError && err.status === 401 ? ` ${YOUTUBE_REAUTH_HINT}` : ""
  return `${msg} Retention data was not updated.${hint}`
}

export function parseYouTubeAnalyticsReport(report: unknown): Map<string, YouTubeVideoAnalytics> {
  const out = new Map<string, YouTubeVideoAnalytics>()
  const r = report as { columnHeaders?: Array<{ name?: string }>; rows?: unknown[][] }
  const cols = (r.columnHeaders ?? []).map((h) => h.name ?? "")
  const col = (name: string) => cols.indexOf(name)
  const iVideo = col("video")
  const iDur = col("averageViewDuration")
  const iPct = col("averageViewPercentage")
  const iSubs = col("subscribersGained")
  if (iVideo < 0) return out
  for (const row of r.rows ?? []) {
    const id = row[iVideo]
    if (typeof id !== "string") continue
    out.set(id, {
      avgViewDurationSec: Number(row[iDur] ?? 0) || 0,
      avgWatchPercent: Math.round((Number(row[iPct] ?? 0) || 0) * 10) / 10,
      subscribersGained: Number(row[iSubs] ?? 0) || 0,
    })
  }
  return out
}

/**
 * Appends a subscriber count, keeping only points that belong to `channelId`.
 * Untagged legacy points are trusted only when the previous sync was for the same channel.
 */
export function buildSubscriberHistory(
  prev: SubscriberHistoryPoint[],
  prevChannelId: string | undefined,
  channelId: string,
  count: number | undefined,
  at: string,
  limit = 90
): SubscriberHistoryPoint[] {
  const sameChannel = prevChannelId === channelId
  const history = prev.filter((p) => (p.channelId ? p.channelId === channelId : sameChannel))
  if (typeof count === "number") {
    if (history.at(-1)?.count !== count) history.push({ at, count, channelId })
  }
  return history.slice(-limit)
}

export function parseCompactCount(text: string | undefined): number {
  if (!text) return 0
  const cleaned = text.replace(/,/g, "").trim()
  const match = cleaned.match(/(\d+(?:\.\d+)?)\s*([KMB])?/i)
  if (!match) return 0
  const base = Number(match[1])
  if (!Number.isFinite(base)) return 0
  const suffix = (match[2] || "").toUpperCase()
  if (suffix === "K") return Math.round(base * 1_000)
  if (suffix === "M") return Math.round(base * 1_000_000)
  if (suffix === "B") return Math.round(base * 1_000_000_000)
  return Math.round(base)
}

function extractYtInitialData(html: string): unknown | null {
  const patterns = [
    /var ytInitialData = (\{[\s\S]*?\});<\/script>/,
    /window\["ytInitialData"\] = (\{[\s\S]*?\});/,
  ]
  for (const re of patterns) {
    const m = html.match(re)
    if (m?.[1]) {
      try {
        return JSON.parse(m[1])
      } catch {
        continue
      }
    }
  }
  return null
}

function collectPublicTabVideos(
  node: unknown,
  isShortTab: boolean,
  out: Map<string, Partial<DetectedYouTubeVideo>>
): void {
  if (!node || typeof node !== "object") return
  if (Array.isArray(node)) {
    for (const item of node) collectPublicTabVideos(item, isShortTab, out)
    return
  }

  const obj = node as Record<string, unknown>

  // Standard videoRenderer
  if (obj.videoRenderer && typeof obj.videoRenderer === "object") {
    const vr = obj.videoRenderer as Record<string, any>
    const videoId = typeof vr.videoId === "string" ? vr.videoId : null
    if (videoId && /^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      const title =
        vr.title?.runs?.map((r: any) => r.text).join("") ||
        vr.title?.simpleText ||
        ""
      const viewText =
        vr.viewCountText?.simpleText ||
        vr.shortViewCountText?.simpleText ||
        vr.viewCountText?.runs?.map((r: any) => r.text).join("") ||
        ""
      const views = parseCompactCount(viewText)
      const prev = out.get(videoId)
      out.set(videoId, {
        ...(prev ?? {}),
        videoId,
        title: title || prev?.title || videoId,
        url: isShortTab
          ? `https://www.youtube.com/shorts/${videoId}`
          : `https://www.youtube.com/watch?v=${videoId}`,
        thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        isShort: isShortTab || Boolean(prev?.isShort) || /#shorts\b/i.test(title),
        views: Math.max(views, prev?.views ?? 0),
        likes: prev?.likes ?? 0,
        comments: prev?.comments ?? 0,
        source: prev?.source ?? "youtube-public",
      })
    }
  }

  // Shorts shortsLockupViewModel
  if (obj.shortsLockupViewModel && typeof obj.shortsLockupViewModel === "object") {
    const sl = obj.shortsLockupViewModel as Record<string, any>
    const entityId = typeof sl.entityId === "string" ? sl.entityId : ""
    const videoId =
      sl.onTap?.innertubeCommand?.reelWatchEndpoint?.videoId ||
      entityId.replace(/^shorts-shelf-item-/, "")
    if (videoId && /^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      const title =
        sl.overlayMetadata?.primaryText?.content ||
        sl.accessibilityText?.split(",")[0] ||
        ""
      const viewText =
        sl.overlayMetadata?.secondaryText?.content || sl.accessibilityText || ""
      const views = parseCompactCount(viewText)
      const prev = out.get(videoId)
      out.set(videoId, {
        ...(prev ?? {}),
        videoId,
        title: title || prev?.title || videoId,
        url: `https://www.youtube.com/shorts/${videoId}`,
        thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        isShort: true,
        views: Math.max(views, prev?.views ?? 0),
        likes: prev?.likes ?? 0,
        comments: prev?.comments ?? 0,
        source: prev?.source ?? "youtube-public",
      })
    }
  }

  for (const val of Object.values(obj)) {
    if (val && typeof val === "object") {
      collectPublicTabVideos(val, isShortTab, out)
    }
  }
}

export function parseYouTubeRssXml(xml: string): DetectedYouTubeVideo[] {
  const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)]
  const out: DetectedYouTubeVideo[] = []

  for (const m of entries) {
    const block = m[1]
    const videoId = block.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1]?.trim()
    if (!videoId) continue
    const rawTitle = block.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? videoId
    const title = decodeHtmlEntities(rawTitle.trim())
    const rawDesc = block.match(/<media:description>([\s\S]*?)<\/media:description>/)?.[1] ?? ""
    const description = decodeHtmlEntities(rawDesc.trim())
    const publishedAt = block.match(/<published>([^<]+)<\/published>/)?.[1]?.trim()
    const views = Number(block.match(/<media:statistics[^>]*views="(\d+)"/)?.[1] ?? 0)
    const likes = Number(block.match(/<media:starRating[^>]*count="(\d+)"/)?.[1] ?? 0)
    const isShort = /#shorts?\b/i.test(title) || /#shorts?\b/i.test(description)

    out.push({
      videoId,
      title,
      description,
      url: isShort
        ? `https://www.youtube.com/shorts/${videoId}`
        : `https://www.youtube.com/watch?v=${videoId}`,
      thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      publishedAt,
      isShort,
      views: Number.isFinite(views) ? views : 0,
      likes: Number.isFinite(likes) ? likes : 0,
      comments: 0,
      source: "youtube-rss",
      matchConfidence: 0,
    })
  }
  return out
}

/** The YouTube Data API accepts at most 50 ids per videos.list call. */
const YOUTUBE_VIDEOS_PER_REQUEST = 50
/** Safety cap on uploads pages (50 each) so a runaway pageToken loop can't hang a sync. */
const MAX_UPLOAD_PAGES = 40

type PlaylistItemsPage = {
  items?: Array<{ contentDetails?: { videoId?: string } }>
  nextPageToken?: string
} | null

/**
 * Every video id in an uploads playlist, following nextPageToken. Returns null
 * if any page fails, so a partial list never replaces a good sync.
 */
export async function listPlaylistVideoIds(
  playlistId: string,
  fetchPage: (pageToken: string | undefined) => Promise<PlaylistItemsPage>
): Promise<string[] | null> {
  const ids: string[] = []
  let pageToken: string | undefined
  for (let page = 0; page < MAX_UPLOAD_PAGES; page++) {
    const data = await fetchPage(pageToken)
    if (!data) return null
    for (const item of data.items ?? []) {
      const id = item.contentDetails?.videoId
      if (id && !ids.includes(id)) ids.push(id)
    }
    pageToken = data.nextPageToken
    if (!pageToken) break
  }
  return ids
}

/**
 * Only public videos count toward channel stats. A signed-in owner also sees
 * private and unlisted uploads; items without a status (API-key reads) are public.
 */
export function isPublicVideoItem(item: { status?: { privacyStatus?: string } }): boolean {
  const privacy = item.status?.privacyStatus
  return privacy === undefined || privacy === "public"
}

async function fetchViaYouTubeDataApi(
  auth: { bearer?: string; apiKey?: string },
  handle: string,
  channelIdDirect?: string
): Promise<{
  channelId: string
  channelTitle: string
  subscriberCount?: number
  subscriberLabel?: string
  videos: DetectedYouTubeVideo[]
} | null> {
  const headers: Record<string, string> = {}
  if (auth.bearer) headers.Authorization = `Bearer ${auth.bearer}`

  const chUrl = new URL("https://www.googleapis.com/youtube/v3/channels")
  chUrl.searchParams.set("part", "snippet,statistics,contentDetails")
  if (auth.bearer && !channelIdDirect && !handle) {
    chUrl.searchParams.set("mine", "true")
  } else if (channelIdDirect) {
    chUrl.searchParams.set("id", channelIdDirect)
  } else if (handle.startsWith("@")) {
    chUrl.searchParams.set("forHandle", handle)
  } else if (auth.bearer) {
    chUrl.searchParams.set("mine", "true")
  }
  if (auth.apiKey && !auth.bearer) chUrl.searchParams.set("key", auth.apiKey)

  const chRes = await fetch(chUrl.toString(), { headers })
  if (!chRes.ok) return null
  const chData = (await chRes.json()) as { items?: Array<Record<string, any>> }
  const channel = chData.items?.[0]
  if (!channel) return null

  const channelId = String(channel.id)
  const channelTitle = String(channel.snippet?.title || handle)
  const subscriberCount = channel.statistics?.subscriberCount
    ? Number(channel.statistics.subscriberCount)
    : undefined
  const uploadsPlaylistId = channel.contentDetails?.relatedPlaylists?.uploads
  if (!uploadsPlaylistId) {
    return {
      channelId,
      channelTitle,
      subscriberCount,
      subscriberLabel: subscriberCount !== undefined ? `${subscriberCount.toLocaleString()} subscribers` : undefined,
      videos: [],
    }
  }

  const getJson = async (url: URL): Promise<Record<string, any> | null> => {
    if (auth.apiKey && !auth.bearer) url.searchParams.set("key", auth.apiKey)
    const res = await fetch(url.toString(), { headers })
    return res.ok ? ((await res.json()) as Record<string, any>) : null
  }

  const ids = await listPlaylistVideoIds(uploadsPlaylistId, (pageToken) => {
    const plUrl = new URL("https://www.googleapis.com/youtube/v3/playlistItems")
    plUrl.searchParams.set("part", "contentDetails")
    plUrl.searchParams.set("playlistId", uploadsPlaylistId)
    plUrl.searchParams.set("maxResults", "50")
    if (pageToken) plUrl.searchParams.set("pageToken", pageToken)
    return getJson(plUrl)
  })
  if (ids === null) return null

  if (ids.length === 0) {
    return {
      channelId,
      channelTitle,
      subscriberCount,
      subscriberLabel: subscriberCount !== undefined ? `${subscriberCount.toLocaleString()} subscribers` : undefined,
      videos: [],
    }
  }

  const videoItems: Array<Record<string, any>> = []
  for (let i = 0; i < ids.length; i += YOUTUBE_VIDEOS_PER_REQUEST) {
    const vidUrl = new URL("https://www.googleapis.com/youtube/v3/videos")
    vidUrl.searchParams.set("part", "snippet,statistics,contentDetails,status")
    vidUrl.searchParams.set("id", ids.slice(i, i + YOUTUBE_VIDEOS_PER_REQUEST).join(","))
    const vidData = await getJson(vidUrl)
    if (!vidData) return null
    videoItems.push(...((vidData.items as Array<Record<string, any>> | undefined) ?? []))
  }

  const videos: DetectedYouTubeVideo[] = videoItems.filter(isPublicVideoItem).map((item) => {
    const id = String(item.id)
    const title = String(item.snippet?.title || id)
    const description = String(item.snippet?.description || "")
    const durationSec = parseIsoDurationSec(item.contentDetails?.duration)
    const isShort = (durationSec ?? 999) <= 65 || /#shorts?\b/i.test(title)
    const language = item.snippet?.defaultAudioLanguage || item.snippet?.defaultLanguage || undefined

    return {
      videoId: id,
      title,
      description,
      url: isShort
        ? `https://www.youtube.com/shorts/${id}`
        : `https://www.youtube.com/watch?v=${id}`,
      thumbnailUrl:
        item.snippet?.thumbnails?.high?.url || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      publishedAt: item.snippet?.publishedAt,
      isShort,
      durationSec,
      language,
      views: Number(item.statistics?.viewCount ?? 0),
      likes: Number(item.statistics?.likeCount ?? 0),
      comments: Number(item.statistics?.commentCount ?? 0),
      source: "youtube-api",
      matchConfidence: 0,
    }
  })

  return {
    channelId,
    channelTitle,
    subscriberCount,
    subscriberLabel: subscriberCount !== undefined ? `${subscriberCount.toLocaleString()} subscribers` : undefined,
    videos,
  }
}

async function fetchViaPublicChannel(
  channelUrl: string,
  channelIdDirect?: string
): Promise<{
  channelId: string
  channelTitle: string
  subscriberCount?: number
  subscriberLabel?: string
  videos: DetectedYouTubeVideo[]
}> {
  const headers = {
    "User-Agent": USER_AGENT,
    "Accept-Language": "en-US,en;q=0.9",
  }

  const homeRes = await fetch(channelUrl, { headers })
  if (!homeRes.ok) {
    throw new Error(`Could not load YouTube channel ${channelUrl} (HTTP ${homeRes.status}).`)
  }
  const homeHtml = await homeRes.text()
  const channelId =
    channelIdDirect ||
    homeHtml.match(/"channelId":"(UC[a-zA-Z0-9_-]{22})"/)?.[1] ||
    homeHtml.match(/channel_id=(UC[a-zA-Z0-9_-]{22})/)?.[1] ||
    homeHtml.match(/"externalId":"(UC[a-zA-Z0-9_-]{22})"/)?.[1]

  if (!channelId) {
    throw new Error(`Could not resolve YouTube channel ID from ${channelUrl}.`)
  }

  const channelTitle = decodeHtmlEntities(
    homeHtml.match(/<meta property="og:title" content="([^"]+)"/)?.[1] || channelId
  )
  const subMatch = homeHtml.match(/(\d+(?:,\d+)*(?:\.\d+)?[KMB]?)\s+subscribers?/i)
  const subscriberLabel = subMatch?.[0]
  const subscriberCount = subMatch ? parseCompactCount(subMatch[1]) : undefined

  // Fetch RSS + /shorts + /videos in parallel
  const [rssRes, shortsRes, videosRes] = await Promise.allSettled([
    fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`, { headers }),
    fetch(`${channelUrl.replace(/\/+$/, "")}/shorts`, { headers }),
    fetch(`${channelUrl.replace(/\/+$/, "")}/videos`, { headers }),
  ])

  const merged = new Map<string, DetectedYouTubeVideo>()

  // 1. Parse official Atom RSS (exact views, likes, publish date, full description)
  if (rssRes.status === "fulfilled" && rssRes.value.ok) {
    const xml = await rssRes.value.text()
    for (const entry of parseYouTubeRssXml(xml)) {
      merged.set(entry.videoId, entry)
    }
  }

  // 2. Parse /shorts and /videos tabs for full catalog beyond RSS 15-item limit + accurate isShort flag
  const tabCollector = new Map<string, Partial<DetectedYouTubeVideo>>()
  if (shortsRes.status === "fulfilled" && shortsRes.value.ok) {
    const data = extractYtInitialData(await shortsRes.value.text())
    if (data) collectPublicTabVideos(data, true, tabCollector)
  }
  if (videosRes.status === "fulfilled" && videosRes.value.ok) {
    const data = extractYtInitialData(await videosRes.value.text())
    if (data) collectPublicTabVideos(data, false, tabCollector)
  }

  for (const [videoId, tabInfo] of tabCollector.entries()) {
    const existing = merged.get(videoId)
    if (existing) {
      merged.set(videoId, {
        ...existing,
        isShort: existing.isShort || Boolean(tabInfo.isShort),
        url: tabInfo.isShort ? `https://www.youtube.com/shorts/${videoId}` : existing.url,
        views: Math.max(existing.views, tabInfo.views ?? 0),
      })
    } else {
      merged.set(videoId, {
        videoId,
        title: tabInfo.title || videoId,
        url: tabInfo.url || `https://www.youtube.com/watch?v=${videoId}`,
        thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        isShort: Boolean(tabInfo.isShort),
        views: tabInfo.views ?? 0,
        likes: tabInfo.likes ?? 0,
        comments: 0,
        source: "youtube-public",
        matchConfidence: 0,
      })
    }
  }

  const videos = Array.from(merged.values()).sort((a, b) => {
    const ta = a.publishedAt ? Date.parse(a.publishedAt) : 0
    const tb = b.publishedAt ? Date.parse(b.publishedAt) : 0
    if (ta !== tb) return tb - ta
    return b.views - a.views
  })

  return {
    channelId,
    channelTitle,
    subscriberCount,
    subscriberLabel,
    videos,
  }
}

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "this", "that", "from", "into", "your", "you", "how",
  "why", "what", "when", "where", "who", "are", "was", "were", "have", "has", "not",
  "but", "all", "can", "will", "just", "more", "about", "shorts", "short", "video",
  "videos", "youtube", "loop", "vertical", "square", "code", "motion", "every",
  "one", "two", "minutes", "minute", "seconds", "second", "explained",
])

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/#shorts?\b/gi, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t))
}

function buildProjectFingerprint(p: ProjectRecord): {
  idTokens: Set<string>
  titleTokens: Set<string>
  bodyTokens: Set<string>
  normalizedTitle: string
} {
  const idTokens = new Set(tokenize(p.id.replace(/[-_]/g, " ")))
  const titleTokens = new Set(tokenize(`${p.title} ${p.topic} ${p.series ?? ""}`))
  const beatsText = p.beats.slice(0, 4).map((b) => b.text).join(" ")
  const bodyTokens = new Set(tokenize(`${p.hookText ?? ""} ${beatsText} ${p.tags.join(" ")}`))
  return {
    idTokens,
    titleTokens,
    bodyTokens,
    normalizedTitle: p.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim(),
  }
}

export function scoreYouTubeMatch(
  video: DetectedYouTubeVideo,
  project: ProjectRecord
): { score: number; reason: string } {
  // 1. Already explicitly linked by videoId or URL
  const existingYt = project.performance.yt
  if (
    existingYt?.externalId === video.videoId ||
    (existingYt?.url && existingYt.url.includes(video.videoId))
  ) {
    return { score: 1.0, reason: "Linked video ID" }
  }

  const fp = buildProjectFingerprint(project)
  const ytTitleNorm = video.title
    .toLowerCase()
    .replace(/#shorts?\b/gi, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()

  if (ytTitleNorm.length >= 8 && fp.normalizedTitle.length >= 8) {
    if (ytTitleNorm === fp.normalizedTitle) {
      return { score: 0.98, reason: "Exact title match" }
    }
    if (ytTitleNorm.includes(fp.normalizedTitle) || fp.normalizedTitle.includes(ytTitleNorm)) {
      return { score: 0.86, reason: "Title phrase match" }
    }
  }

  const ytTitleTokens = new Set(tokenize(video.title))
  const ytDescTokens = new Set(tokenize(video.description || ""))
  const ytAllTokens = new Set([...ytTitleTokens, ...ytDescTokens])

  let idHits = 0
  for (const t of fp.idTokens) {
    if (ytTitleTokens.has(t)) idHits += 1.4
    else if (ytDescTokens.has(t)) idHits += 0.9
  }
  const idScore = fp.idTokens.size > 0 ? Math.min(1, idHits / Math.max(1.2, fp.idTokens.size)) : 0

  let titleHits = 0
  for (const t of fp.titleTokens) {
    if (ytTitleTokens.has(t)) titleHits += 1.2
    else if (ytDescTokens.has(t)) titleHits += 0.6
  }
  const titleScore =
    fp.titleTokens.size > 0
      ? Math.min(1, titleHits / Math.max(2, Math.min(fp.titleTokens.size, 5)))
      : 0

  let bodyHits = 0
  for (const t of fp.bodyTokens) {
    if (ytAllTokens.has(t)) bodyHits += 1
  }
  const bodyScore =
    fp.bodyTokens.size >= 4
      ? Math.min(1, bodyHits / Math.max(4, Math.min(fp.bodyTokens.size, 10)))
      : 0

  // Bonus for direct narration phrase overlap (e.g., zipper-loop description = beat 1 narration!)
  let narrationPhraseBonus = 0
  if (project.hookText && video.description) {
    const hookNorm = project.hookText.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()
    const descNorm = video.description.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()
    if (hookNorm.length >= 20 && descNorm.includes(hookNorm.slice(0, 32))) {
      narrationPhraseBonus = 0.45
    }
  }

  // Penalize explicit year mismatch (e.g. project "flutter-2026" vs video "Meetup 2024")
  const projYears = new Set((`${project.id} ${project.title}`).match(/\b20\d{2}\b/g) ?? [])
  const ytYears = new Set(video.title.match(/\b20\d{2}\b/g) ?? [])
  let yearPenalty = 0
  if (projYears.size > 0 && ytYears.size > 0) {
    const anyShared = [...projYears].some((y) => ytYears.has(y))
    if (!anyShared) yearPenalty = 0.4
  }

  const matchedWords = [...fp.idTokens, ...fp.titleTokens].filter((t) => ytAllTokens.has(t))
  const uniqueWords = Array.from(new Set(matchedWords)).slice(0, 4)

  // Require at least 2 distinct keyword matches unless there is a direct narration phrase match
  const weakSingleWordPenalty = narrationPhraseBonus === 0 && uniqueWords.length < 2 ? 0.25 : 0

  const combined = Math.max(
    0,
    Math.min(
      0.96,
      idScore * 0.48 +
        titleScore * 0.34 +
        bodyScore * 0.22 +
        narrationPhraseBonus -
        yearPenalty -
        weakSingleWordPenalty
    )
  )

  const reason =
    narrationPhraseBonus > 0
      ? "Narration script match"
      : uniqueWords.length > 0
        ? `Matched keywords: ${uniqueWords.join(", ")}`
        : "Low overlap"

  return { score: Math.round(combined * 100) / 100, reason }
}

export function matchYouTubeVideosToProjects(
  videos: DetectedYouTubeVideo[],
  projects: ProjectRecord[],
  prevVideos: DetectedYouTubeVideo[] = []
): DetectedYouTubeVideo[] {
  const prevManualLinks = new Map<string, string>()
  for (const pv of prevVideos) {
    if (pv.linkedManually && pv.matchedProjectId) {
      prevManualLinks.set(pv.videoId, pv.matchedProjectId)
    }
  }

  const projectIds = new Set(projects.map((p) => p.id))
  const assignedVideos = new Map<string, { projectId: string; confidence: number; reason: string; manual?: boolean }>()
  const usedProjects = new Set<string>()

  // 1. Respect explicit/manual links & existing performance.yt.externalId links first
  for (const video of videos) {
    const manualProj = prevManualLinks.get(video.videoId)
    if (manualProj && projectIds.has(manualProj)) {
      assignedVideos.set(video.videoId, {
        projectId: manualProj,
        confidence: 1,
        reason: MANUAL_LINK_REASON,
        manual: true,
      })
      usedProjects.add(manualProj)
      continue
    }
    const alreadyLinked = projects.find(
      (p) =>
        p.performance.yt?.externalId === video.videoId ||
        (p.performance.yt?.url && p.performance.yt.url.includes(video.videoId))
    )
    if (alreadyLinked) {
      assignedVideos.set(video.videoId, {
        projectId: alreadyLinked.id,
        confidence: 1,
        reason: "Linked video ID",
      })
      usedProjects.add(alreadyLinked.id)
    }
  }

  // 2. Greedy 1-to-1 best match for remaining videos
  const candidates: Array<{
    videoId: string
    projectId: string
    score: number
    reason: string
  }> = []

  for (const video of videos) {
    if (assignedVideos.has(video.videoId)) continue
    for (const proj of projects) {
      if (usedProjects.has(proj.id)) continue
      const { score, reason } = scoreYouTubeMatch(video, proj)
      if (score >= 0.48) {
        candidates.push({ videoId: video.videoId, projectId: proj.id, score, reason })
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score)

  for (const c of candidates) {
    if (assignedVideos.has(c.videoId) || usedProjects.has(c.projectId)) continue
    assignedVideos.set(c.videoId, {
      projectId: c.projectId,
      confidence: c.score,
      reason: c.reason,
    })
    usedProjects.add(c.projectId)
  }

  return videos.map((v) => {
    const match = assignedVideos.get(v.videoId)
    if (!match) return { ...v, ...UNLINKED }
    const link: LinkFields = {
      matchedProjectId: match.projectId,
      matchConfidence: match.confidence,
      matchReason: match.reason,
      linkedManually: match.manual,
    }
    return { ...v, ...link }
  })
}

/** What a YouTube sync is asked to do. Both fields are optional. */
export interface YouTubeSyncRequest {
  /** Channel profile to sync; defaults to the active one (REMOTION_YOUTUBE_CHANNEL). */
  profileId?: string
  /** Handle or URL to use instead of the profile's own. */
  handleOrUrl?: string
  /** Environment that decides the active channel and per-profile handles (default process.env). */
  env?: NodeJS.ProcessEnv
}

/** Where a project's YouTube stats came from: the Data API, or public pages and feeds. */
export type YouTubeStatsSource = "youtube-api" | "youtube-auto"

export function statsSourceOf(video: Pick<DetectedYouTubeVideo, "source">): YouTubeStatsSource {
  return video.source === "youtube-api" ? "youtube-api" : "youtube-auto"
}

/**
 * Writes one video's stats into a project's YouTube performance, then moves the project to
 * Scheduled or Published from the video's publish date. Counts already stored for the same video
 * are never lowered; counts stored for a different video belong to that video and are dropped.
 * Notes are the project's own and are always kept.
 */
export function writeYouTubeVideoToProject(
  studioData: StudioDataFile,
  projectId: string,
  video: DetectedYouTubeVideo,
  source: YouTubeStatsSource
): void {
  const existingYt = studioData.overrides[projectId]?.performance?.yt
  const sameVideo = existingYt?.externalId === video.videoId
  // Counts from a different video belong to that video, so they are not carried over.
  const prev = sameVideo ? existingYt : undefined
  upsertPlatformPerformance(studioData, projectId, "yt", {
    url: video.url,
    externalId: video.videoId,
    publishedAt: video.publishedAt ?? prev?.publishedAt,
    views: Math.max(video.views, prev?.views ?? 0),
    likes: Math.max(video.likes, prev?.likes ?? 0),
    comments: Math.max(video.comments, prev?.comments ?? 0),
    shares: prev?.shares ?? 0,
    saves: prev?.saves ?? 0,
    followersGained: Math.max(video.subscribersGained ?? 0, prev?.followersGained ?? 0),
    avgWatchPercent: video.avgWatchPercent ?? prev?.avgWatchPercent,
    avgViewDurationSec: video.avgViewDurationSec ?? prev?.avgViewDurationSec,
    ctrPercent: prev?.ctrPercent,
    notes: existingYt?.notes,
    source,
  })
  applySyncedPostStatus(studioData, projectId, "yt", video.publishedAt ?? prev?.publishedAt)
}

/**
 * Writes matched videos' stats into their projects and returns the projects it updated.
 *
 * A project's YouTube stats are taken over only by the video they already come from, unless the
 * video was linked to the project by hand (the user's choice wins, on any channel), or the sync is
 * of the active channel and the old video is not on another known channel (so a re-upload on the
 * active channel moves the stats over, but no automatic match steals another channel's project).
 */
export function applyMatchedVideosToProjects(
  studioData: StudioDataFile,
  videos: DetectedYouTubeVideo[],
  opts: { active: boolean; otherChannelVideoIds: Set<string>; source: YouTubeStatsSource }
): string[] {
  const updatedProjects: string[] = []
  for (const video of videos) {
    const projId = video.matchedProjectId
    if (!projId) continue
    const currentVideo = studioData.overrides[projId]?.performance?.yt?.externalId
    if (currentVideo && currentVideo !== video.videoId && !video.linkedManually) {
      if (!opts.active || opts.otherChannelVideoIds.has(currentVideo)) continue
    }
    writeYouTubeVideoToProject(studioData, projId, video, opts.source)
    updatedProjects.push(projId)
  }
  return updatedProjects
}

function videoIdsOfOtherChannels(studioData: StudioDataFile, profileId: string): Set<string> {
  const ids = new Set<string>()
  for (const [id, state] of Object.entries(studioData.youtubeChannels ?? {})) {
    if (id === profileId) continue
    for (const v of state.videos ?? []) ids.add(v.videoId)
  }
  return ids
}

/**
 * Syncs one YouTube channel with its own token and stores it under its profile
 * (see youtube-profiles.ts). Defaults to the active channel.
 */
export async function syncYouTubeChannel(
  repoRoot: string,
  projects: ProjectRecord[],
  studioData: StudioDataFile,
  request: YouTubeSyncRequest = {}
): Promise<{
  profileId: string
  sync: YouTubeChannelSyncState
  matchedCount: number
  updatedProjects: string[]
}> {
  loadWorkspaceEnv(repoRoot)
  const env = request.env ?? process.env
  const profile = resolveYouTubeProfile(
    repoRoot,
    studioData,
    request.profileId ?? activeYouTubeProfileId(env),
    env
  )
  const previous = getYouTubeChannelState(studioData, profile.profileId, env)
  const handleSource = request.handleOrUrl?.trim() || profile.channelUrl || profile.handle
  const auth = await getYouTubeApiAuth(repoRoot, profile.tokenPath)

  // With no handle, only a signed-in sync can work: it reads the token's own channel.
  if (!handleSource && !auth.bearer) {
    throw new Error(
      "No YouTube channel configured. Enter your YouTube @handle or channel URL in Channel Hub, or set REMOTION_YOUTUBE_HANDLE in examples/tutorial/.env."
    )
  }

  const { handle, channelUrl, channelIdDirect } = normalizeYouTubeHandle(handleSource)

  let syncMode: "youtube-api" | "public-feed" = "public-feed"
  let fetched: {
    channelId: string
    channelTitle: string
    subscriberCount?: number
    subscriberLabel?: string
    videos: DetectedYouTubeVideo[]
  } | null = null

  if (auth.bearer || auth.apiKey) {
    try {
      fetched = await fetchViaYouTubeDataApi(auth, handle, channelIdDirect)
      if (fetched) syncMode = "youtube-api"
    } catch {
      fetched = null
    }
  }

  if (!fetched) {
    fetched = await fetchViaPublicChannel(channelUrl, channelIdDirect)
    syncMode = "public-feed"
  }

  const analytics = await loadVideoAnalytics(auth.bearer, fetched.videos)
  if (analytics.data.size > 0) {
    fetched.videos = fetched.videos.map((v) => {
      const a = analytics.data.get(v.videoId)
      return a ? { ...v, ...a } : v
    })
  }

  const matchedVideos = matchYouTubeVideosToProjects(fetched.videos, projects, previous?.videos ?? [])
  const updatedProjects = applyMatchedVideosToProjects(studioData, matchedVideos, {
    active: profile.active,
    otherChannelVideoIds: videoIdsOfOtherChannels(studioData, profile.profileId),
    source: syncMode === "youtube-api" ? "youtube-api" : "youtube-auto",
  })

  const now = new Date().toISOString()
  const subscriberHistory = buildSubscriberHistory(
    previous?.subscriberHistory ?? [],
    previous?.channelId,
    fetched.channelId,
    fetched.subscriberCount,
    now
  )

  const sync: YouTubeChannelSyncState = {
    profileId: profile.profileId,
    handle: handle || fetched.channelId,
    channelUrl: channelUrl || `https://www.youtube.com/channel/${fetched.channelId}`,
    channelId: fetched.channelId,
    channelTitle: fetched.channelTitle,
    subscriberCount: fetched.subscriberCount,
    subscriberLabel: fetched.subscriberLabel,
    lastSyncedAt: now,
    syncMode,
    authWarning: auth.authWarning ?? analytics.warning,
    analyticsSynced: analytics.data.size > 0,
    videos: matchedVideos,
    subscriberHistory,
  }
  setYouTubeChannelState(studioData, profile.profileId, sync, env)

  return {
    profileId: profile.profileId,
    sync,
    matchedCount: updatedProjects.length,
    updatedProjects,
  }
}

async function loadVideoAnalytics(
  bearer: string | undefined,
  videos: DetectedYouTubeVideo[]
): Promise<{ data: Map<string, YouTubeVideoAnalytics>; warning?: string }> {
  if (!bearer || videos.length === 0) return { data: new Map() }
  const earliest = videos
    .map((v) => (v.publishedAt ? Date.parse(v.publishedAt) : Number.NaN))
    .filter(Number.isFinite)
    .reduce((min, t) => Math.min(min, t), Date.now())
  const day = (t: number) => new Date(t).toISOString().slice(0, 10)
  try {
    return { data: await fetchYouTubeVideoAnalytics(bearer, day(earliest), day(Date.now())) }
  } catch (err) {
    return { data: new Map(), warning: describeAnalyticsFailure(err) }
  }
}
