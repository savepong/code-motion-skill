import { existsSync } from "node:fs"
import { join } from "node:path"
import {
  getTikTokTokenPath,
  getValidTikTokAccessToken,
  loadTikTokClientConfig,
  parseTikTokScopes,
  readTikTokTokenFile,
} from "../../examples/tutorial/scripts/tiktok-auth"
import {
  describeGraphError,
  META_GRAPH_BASE,
  metaEnvKeys,
  resolveMetaCredentials,
  type MetaPlatform,
} from "./meta-auth"
import { activeYouTubeProfileId, loadWorkspaceEnv, resolveYouTubeTokenPath } from "./metrics"
import { manualLinkTo, MANUAL_LINK_REASON, UNLINKED, type LinkFields } from "./link-fields"
import { isSafeHttpUrl } from "./server-helpers"
import { applySyncedPostStatus, upsertPlatformPerformance } from "./store"
import type {
  DetectedChannelPost,
  DetectedYouTubeVideo,
  ProjectRecord,
  SocialChannelPlatform,
  SocialChannelSyncState,
  StudioDataFile,
  YouTubeChannelSyncState,
} from "./types"
import { SOCIAL_CHANNEL_PLATFORMS } from "./types"
import {
  normalizeYouTubeHandle,
  scoreYouTubeMatch,
  syncYouTubeChannel,
} from "./youtube"
import { getYouTubeChannelState, setYouTubeChannelState } from "./youtube-profiles"

function tutorialRootOf(repoRoot: string): string {
  return join(repoRoot, "examples", "tutorial")
}

function requireMetaCredentials(platform: MetaPlatform, repoRoot: string) {
  const creds = resolveMetaCredentials(platform, tutorialRootOf(repoRoot))
  if (!creds) {
    throw new Error(
      `${platform.toUpperCase()} is not connected. Click Connect Meta in the ${platform.toUpperCase()} tab, or set ${metaEnvKeys(platform).join(" & ")} in examples/tutorial/.env.`
    )
  }
  return creds
}

export function getPlatformDefaults(
  repoRoot: string,
  platform: SocialChannelPlatform
): {
  handle: string
  profileUrl: string
  apiConfigured: boolean
  missingEnvKeys: string[]
  setupHint: string
} {
  loadWorkspaceEnv(repoRoot)
  const ytTokenExists = existsSync(resolveYouTubeTokenPath(repoRoot))

  switch (platform) {
    case "yt": {
      const norm = normalizeYouTubeHandle(
        process.env.REMOTION_YOUTUBE_URL || process.env.REMOTION_YOUTUBE_HANDLE || ""
      )
      const apiConfigured = Boolean(process.env.YOUTUBE_API_KEY || ytTokenExists)
      return {
        handle: norm.handle,
        profileUrl: norm.channelUrl,
        apiConfigured,
        missingEnvKeys: apiConfigured ? [] : ["YOUTUBE_API_KEY"],
        setupHint: "Uses YouTube Data API v3 (or public RSS + channel tabs fallback).",
      }
    }
    case "tt": {
      const rawHandle = (process.env.REMOTION_TIKTOK_HANDLE || "").trim()
      const clean = rawHandle ? (rawHandle.startsWith("@") ? rawHandle : `@${rawHandle}`) : ""
      const profileUrl =
        (process.env.REMOTION_TIKTOK_URL || (clean ? `https://www.tiktok.com/${clean}` : "")).trim()
      const tutorialRoot = tutorialRootOf(repoRoot)
      const ttTokenExists = existsSync(getTikTokTokenPath(tutorialRoot))
      const ttClient = loadTikTokClientConfig()
      const hasClientCreds = Boolean(ttClient.clientKey && ttClient.clientSecret)
      const apiConfigured = Boolean(process.env.TIKTOK_ACCESS_TOKEN || ttTokenExists)
      const missingEnvKeys: string[] = []
      if (!apiConfigured) {
        if (!ttClient.clientKey) missingEnvKeys.push("TIKTOK_CLIENT_KEY")
        if (!ttClient.clientSecret) missingEnvKeys.push("TIKTOK_CLIENT_SECRET")
        if (missingEnvKeys.length === 0) missingEnvKeys.push("Connect TikTok OAuth")
      }
      return {
        handle: clean,
        profileUrl,
        apiConfigured,
        missingEnvKeys,
        setupHint: hasClientCreds
          ? "Desktop OAuth credentials detected — click Connect TikTok above to authorize via Login Kit for Desktop (PKCE) and save .tiktok-token.json locally."
          : "Set TIKTOK_CLIENT_KEY & TIKTOK_CLIENT_SECRET in .env (Login Kit for Desktop) and click Connect TikTok, or paste any TikTok video URL below (auto-reads title & cover via official TikTok oEmbed).",
      }
    }
    case "ig": {
      const rawHandle = (process.env.REMOTION_INSTAGRAM_HANDLE || "").trim()
      const clean = rawHandle ? (rawHandle.startsWith("@") ? rawHandle : `@${rawHandle}`) : ""
      const bare = clean.replace(/^@/, "")
      const profileUrl =
        (process.env.REMOTION_INSTAGRAM_URL || (bare ? `https://www.instagram.com/${bare}/` : "")).trim()
      const igReady = Boolean(resolveMetaCredentials("ig", tutorialRootOf(repoRoot)))
      return {
        handle: clean,
        profileUrl,
        apiConfigured: igReady,
        missingEnvKeys: igReady ? [] : metaEnvKeys("ig"),
        setupHint:
          "Click Connect Meta to sign in with Facebook (needs META_APP_ID & META_APP_SECRET in examples/tutorial/.env and an Instagram Business/Creator account linked to your Facebook Page), set INSTAGRAM_USER_ID & INSTAGRAM_ACCESS_TOKEN directly, or add Reel URLs/followers manually below.",
      }
    }
    case "fb": {
      const handle = (process.env.REMOTION_FACEBOOK_HANDLE || "").trim()
      const profileUrl =
        (process.env.REMOTION_FACEBOOK_URL || (handle ? `https://www.facebook.com/${handle}/` : "")).trim()
      const fbReady = Boolean(resolveMetaCredentials("fb", tutorialRootOf(repoRoot)))
      return {
        handle,
        profileUrl,
        apiConfigured: fbReady,
        missingEnvKeys: fbReady ? [] : metaEnvKeys("fb"),
        setupHint:
          "Click Connect Meta to sign in with Facebook (needs META_APP_ID & META_APP_SECRET in examples/tutorial/.env), set FACEBOOK_PAGE_ID & FACEBOOK_PAGE_ACCESS_TOKEN directly, or track Reels/followers manually below.",
      }
    }
  }
}

export function normalizeChannelHandle(
  platform: SocialChannelPlatform,
  rawInput: string | undefined,
  repoRoot: string
): { handle: string; profileUrl: string } {
  const defaults = getPlatformDefaults(repoRoot, platform)
  const raw = (rawInput || "").trim()
  if (!raw) return { handle: defaults.handle, profileUrl: defaults.profileUrl }

  if (platform === "yt") {
    const n = normalizeYouTubeHandle(raw)
    return { handle: n.handle, profileUrl: n.channelUrl }
  }

  if (/^https?:\/\//i.test(raw)) {
    try {
      const u = new URL(raw)
      const seg = u.pathname.replace(/^\/+|\/+$/g, "").split("/")[0] || defaults.handle
      const handle =
        platform === "fb"
          ? seg.replace(/^@/, "")
          : seg.startsWith("@")
            ? seg
            : `@${seg}`
      return { handle, profileUrl: raw }
    } catch {
      return { handle: raw, profileUrl: defaults.profileUrl }
    }
  }

  if (platform === "tt") {
    const handle = raw.startsWith("@") ? raw : `@${raw}`
    return { handle, profileUrl: `https://www.tiktok.com/${handle}` }
  }
  if (platform === "ig") {
    const handle = raw.startsWith("@") ? raw : `@${raw}`
    return { handle, profileUrl: `https://www.instagram.com/${handle.replace(/^@/, "")}/` }
  }
  const bare = raw.replace(/^@/, "")
  return { handle: bare, profileUrl: `https://www.facebook.com/${bare}/` }
}

/** One YouTube video as a Channel Hub post. */
export function youTubeVideoToChannelPost(v: DetectedYouTubeVideo): DetectedChannelPost {
  return {
    platform: "yt",
    externalId: v.videoId,
    title: v.title,
    description: v.description,
    url: v.url,
    thumbnailUrl: v.thumbnailUrl,
    publishedAt: v.publishedAt,
    isShort: v.isShort,
    durationSec: v.durationSec,
    language: v.language,
    avgWatchPercent: v.avgWatchPercent,
    views: v.views,
    likes: v.likes,
    comments: v.comments,
    shares: 0,
    saves: 0,
    source: v.source,
    matchedProjectId: v.matchedProjectId,
    matchConfidence: v.matchConfidence,
    matchReason: v.matchReason,
    linkedManually: v.linkedManually,
  }
}

/** Platform-level YouTube view (`channelSyncs.yt`) of one channel's stored state. */
export function youTubeStateToSocialChannel(
  yt: YouTubeChannelSyncState,
  def: Pick<SocialChannelSyncState, "handle" | "profileUrl" | "apiConfigured" | "missingEnvKeys" | "setupHint">
): SocialChannelSyncState {
  return {
    platform: "yt",
    handle: yt.handle || def.handle,
    profileUrl: yt.channelUrl || def.profileUrl,
    accountId: yt.channelId,
    displayName: yt.channelTitle,
    followerCount: yt.subscriberCount,
    followerLabel: yt.subscriberLabel,
    videoCount: yt.videos.length,
    lastSyncedAt: yt.lastSyncedAt,
    syncMode: yt.syncMode === "youtube-api" ? "api" : yt.lastSyncedAt ? "public-feed" : undefined,
    apiConfigured: def.apiConfigured,
    missingEnvKeys: def.missingEnvKeys,
    setupHint: def.setupHint,
    error: yt.error,
    warning: yt.authWarning,
    posts: yt.videos.map(youTubeVideoToChannelPost),
    followerHistory: yt.subscriberHistory ?? [],
  }
}

export function getAllChannelSyncStates(
  repoRoot: string,
  studioData: StudioDataFile
): Record<SocialChannelPlatform, SocialChannelSyncState> {
  const out = {} as Record<SocialChannelPlatform, SocialChannelSyncState>

  for (const platform of SOCIAL_CHANNEL_PLATFORMS) {
    const def = getPlatformDefaults(repoRoot, platform)
    const saved = studioData.channelSyncs?.[platform]

    // Hydrate YT from the active channel's stored state if channelSyncs.yt isn't populated yet
    const activeYt = platform === "yt" ? getYouTubeChannelState(studioData, activeYouTubeProfileId()) : undefined
    if (activeYt && !saved) {
      out.yt = youTubeStateToSocialChannel(activeYt, def)
      continue
    }

    out[platform] = {
      platform,
      handle: saved?.handle || def.handle,
      profileUrl: saved?.profileUrl || def.profileUrl,
      accountId: saved?.accountId,
      displayName: saved?.displayName,
      followerCount: saved?.followerCount,
      followerLabel:
        saved?.followerLabel ??
        (typeof saved?.followerCount === "number"
          ? `${saved.followerCount.toLocaleString()} followers`
          : undefined),
      videoCount: saved?.videoCount ?? saved?.posts?.length,
      lastSyncedAt: saved?.lastSyncedAt,
      syncMode: saved?.syncMode,
      apiConfigured: def.apiConfigured,
      missingEnvKeys: def.missingEnvKeys,
      setupHint: def.setupHint,
      error: saved?.error,
      warning: saved?.warning,
      posts: saved?.posts ?? [],
      followerHistory: saved?.followerHistory ?? [],
    }
  }

  return out
}

export function matchChannelPostsToProjects(
  platform: SocialChannelPlatform,
  posts: DetectedChannelPost[],
  projects: ProjectRecord[],
  prevPosts: DetectedChannelPost[] = []
): DetectedChannelPost[] {
  const prevManual = new Map<string, string>()
  for (const pp of prevPosts) {
    if (pp.linkedManually && pp.matchedProjectId) {
      prevManual.set(pp.externalId, pp.matchedProjectId)
    }
  }

  const projectIds = new Set(projects.map((p) => p.id))
  const assigned = new Map<
    string,
    { projectId: string; confidence: number; reason: string; manual?: boolean }
  >()
  const usedProjects = new Set<string>()

  for (const post of posts) {
    const manualId = prevManual.get(post.externalId)
    if (manualId && projectIds.has(manualId)) {
      assigned.set(post.externalId, {
        projectId: manualId,
        confidence: 1,
        reason: MANUAL_LINK_REASON,
        manual: true,
      })
      usedProjects.add(manualId)
      continue
    }

    const linked = projects.find((p) => {
      const m = p.performance[platform]
      if (!m) return false
      return (
        (m.externalId && m.externalId === post.externalId) ||
        (m.url && post.url && (m.url === post.url || m.url.includes(post.externalId)))
      )
    })
    if (linked) {
      assigned.set(post.externalId, {
        projectId: linked.id,
        confidence: 1,
        reason: "Linked post ID",
      })
      usedProjects.add(linked.id)
    }
  }

  const candidates: Array<{
    externalId: string
    projectId: string
    score: number
    reason: string
  }> = []

  for (const post of posts) {
    if (assigned.has(post.externalId)) continue
    for (const proj of projects) {
      if (usedProjects.has(proj.id)) continue
      const { score, reason } = scoreYouTubeMatch(
        {
          videoId: post.externalId,
          title: post.title,
          description: post.description,
          url: post.url,
          thumbnailUrl: post.thumbnailUrl || "",
          isShort: Boolean(post.isShort),
          views: post.views,
          likes: post.likes,
          comments: post.comments,
          source: "youtube-api",
          matchConfidence: 0,
        },
        proj
      )
      if (score >= 0.48) {
        candidates.push({ externalId: post.externalId, projectId: proj.id, score, reason })
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score)
  for (const c of candidates) {
    if (assigned.has(c.externalId) || usedProjects.has(c.projectId)) continue
    assigned.set(c.externalId, {
      projectId: c.projectId,
      confidence: c.score,
      reason: c.reason,
    })
    usedProjects.add(c.projectId)
  }

  return posts.map((post) => {
    const match = assigned.get(post.externalId)
    if (!match) return { ...post, ...UNLINKED }
    const link: LinkFields = {
      matchedProjectId: match.projectId,
      matchConfidence: match.confidence,
      matchReason: match.reason,
      linkedManually: match.manual,
    }
    return { ...post, ...link }
  })
}

function applyMatchedPostsToStore(
  studioData: StudioDataFile,
  platform: SocialChannelPlatform,
  posts: DetectedChannelPost[]
): string[] {
  const updated: string[] = []
  for (const post of posts) {
    if (!post.matchedProjectId) continue
    const projId = post.matchedProjectId
    const prev = studioData.overrides[projId]?.performance?.[platform]
    const perfSource =
      post.source === "youtube-rss" || post.source === "youtube-public"
        ? "youtube-auto"
        : post.source

    upsertPlatformPerformance(studioData, projId, platform, {
      url: post.url,
      externalId: post.externalId,
      publishedAt: post.publishedAt ?? prev?.publishedAt,
      views: Math.max(post.views, prev?.views ?? 0),
      likes: Math.max(post.likes, prev?.likes ?? 0),
      comments: Math.max(post.comments, prev?.comments ?? 0),
      shares: Math.max(post.shares, prev?.shares ?? 0),
      saves: Math.max(post.saves, prev?.saves ?? 0),
      followersGained: prev?.followersGained ?? 0,
      avgWatchPercent: prev?.avgWatchPercent,
      ctrPercent: prev?.ctrPercent,
      notes: prev?.notes,
      source: perfSource,
    })

    const effectivePubAt = post.publishedAt ?? prev?.publishedAt
    applySyncedPostStatus(studioData, projId, platform, effectivePubAt)
    updated.push(projId)
  }
  return updated
}

export async function syncTikTokApi(
  token: string,
  grantedScopes?: Set<string>
): Promise<{
  accountId?: string
  displayName?: string
  handle?: string
  followerCount?: number
  videoCount?: number
  posts: DetectedChannelPost[]
}> {
  const headers = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  }

  let accountId: string | undefined
  let displayName: string | undefined
  let handle: string | undefined
  let followerCount: number | undefined
  let videoCount: number | undefined

  const userFields = ["open_id", "display_name"]
  if (!grantedScopes || grantedScopes.has("user.info.profile")) {
    userFields.push("username")
  }
  if (!grantedScopes || grantedScopes.has("user.info.stats")) {
    userFields.push("follower_count", "video_count")
  }

  const userRes = await fetch(
    `https://open.tiktokapis.com/v2/user/info/?fields=${userFields.join(",")}`,
    { headers }
  )
  const userText = await userRes.text()
  if (!userRes.ok) {
    throw new Error(`TikTok user info error (${userRes.status}): ${userText.slice(0, 180)}`)
  }
  let uj: { data?: { user?: Record<string, any> }; error?: { code?: string; message?: string } }
  try {
    uj = JSON.parse(userText)
  } catch {
    throw new Error(`TikTok user info returned non-JSON response: ${userText.slice(0, 180)}`)
  }
  if (uj.error && uj.error.code && uj.error.code !== "ok") {
    throw new Error(`TikTok user info error (${uj.error.code}): ${uj.error.message || "unknown"}`)
  }
  const u = uj.data?.user
  if (u) {
    accountId = u.open_id
    displayName = u.display_name
    handle = u.username ? `@${String(u.username).replace(/^@/, "")}` : undefined
    if (typeof u.follower_count === "number") followerCount = u.follower_count
    if (typeof u.video_count === "number") videoCount = u.video_count
  }

  // Only query /v2/video/list/ when Display API `video.list` scope is granted
  if (grantedScopes && !grantedScopes.has("video.list")) {
    return {
      accountId,
      displayName,
      handle,
      followerCount,
      videoCount,
      posts: [],
    }
  }

  const listRes = await fetch(
    "https://open.tiktokapis.com/v2/video/list/?fields=id,title,video_description,cover_image_url,share_url,create_time,view_count,like_count,comment_count,share_count",
    {
      method: "POST",
      headers,
      body: JSON.stringify({ max_count: 20 }),
    }
  )

  if (!listRes.ok) {
    const errText = await listRes.text()
    if (errText.includes("scope_not_authorized")) {
      return { accountId, displayName, handle, followerCount, videoCount, posts: [] }
    }
    throw new Error(`TikTok API error (${listRes.status}): ${errText.slice(0, 180)}`)
  }

  const lj = (await listRes.json()) as {
    data?: { videos?: Array<Record<string, any>> }
    error?: { code?: string; message?: string }
  }
  if (lj.error && lj.error.code && lj.error.code !== "ok") {
    if (lj.error.code === "scope_not_authorized") {
      return { accountId, displayName, handle, followerCount, videoCount, posts: [] }
    }
    throw new Error(`TikTok API error (${lj.error.code}): ${lj.error.message || "unknown"}`)
  }

  const posts: DetectedChannelPost[] = (lj.data?.videos ?? []).map((v) => {
    const id = String(v.id)
    const rawTitle = String(v.title || v.video_description || `TikTok ${id}`).split("\n")[0].trim()
    return {
      platform: "tt",
      externalId: id,
      title: rawTitle.slice(0, 140),
      description: String(v.video_description || v.title || ""),
      url: String(
        v.share_url ||
          (handle ? `https://www.tiktok.com/${handle}/video/${id}` : `https://www.tiktok.com/video/${id}`)
      ),
      thumbnailUrl: v.cover_image_url || undefined,
      publishedAt:
        typeof v.create_time === "number"
          ? new Date(v.create_time * 1000).toISOString()
          : undefined,
      isShort: true,
      views: Number(v.view_count ?? 0),
      likes: Number(v.like_count ?? 0),
      comments: Number(v.comment_count ?? 0),
      shares: Number(v.share_count ?? 0),
      saves: 0,
      source: "tiktok-api",
      matchConfidence: 0,
    }
  })

  return { accountId, displayName, handle, followerCount, videoCount, posts }
}

async function syncInstagramApi(userId: string, token: string): Promise<{
  accountId: string
  displayName?: string
  handle?: string
  followerCount?: number
  videoCount?: number
  posts: DetectedChannelPost[]
}> {
  const base = META_GRAPH_BASE
  const headers = { Authorization: `Bearer ${token}` }
  const profRes = await fetch(
    `${base}/${encodeURIComponent(userId)}?fields=id,username,name,followers_count,media_count`,
    { headers }
  )
  if (!profRes.ok) {
    throw new Error(`Instagram Graph API error (${profRes.status}): ${describeGraphError(await profRes.text())}`)
  }
  const prof = (await profRes.json()) as Record<string, any>

  const mediaRes = await fetch(
    `${base}/${encodeURIComponent(userId)}/media?fields=id,caption,media_type,media_product_type,permalink,timestamp,thumbnail_url,media_url,like_count,comments_count&limit=30`,
    { headers }
  )
  if (!mediaRes.ok) {
    throw new Error(`Instagram media error (${mediaRes.status}): ${describeGraphError(await mediaRes.text())}`)
  }
  const mediaJson = (await mediaRes.json()) as { data?: Array<Record<string, any>> }
  const videoItems = (mediaJson.data ?? []).filter(
    (m) => m.media_type === "VIDEO" || m.media_product_type === "REELS"
  )

  const posts: DetectedChannelPost[] = await Promise.all(
    videoItems.map(async (m) => {
      const id = String(m.id)
      let views = 0
      let shares = 0
      let saves = 0
      try {
        const insRes = await fetch(
          `${base}/${encodeURIComponent(id)}/insights?metric=views,plays,shares,saved`,
          { headers }
        )
        if (insRes.ok) {
          const ins = (await insRes.json()) as {
            data?: Array<{ name: string; values?: Array<{ value: number }> }>
          }
          for (const metric of ins.data ?? []) {
            const val = Number(metric.values?.[0]?.value ?? 0)
            if (metric.name === "views" || metric.name === "plays") views = Math.max(views, val)
            if (metric.name === "shares") shares = val
            if (metric.name === "saved") saves = val
          }
        }
      } catch {
        // Insights are optional per token scope
      }

      const caption = String(m.caption || "")
      const firstLine = caption.split("\n").find((l) => l.trim())?.trim() || `Instagram Reel ${id}`
      return {
        platform: "ig" as const,
        externalId: id,
        title: firstLine.slice(0, 140),
        description: caption,
        url: String(m.permalink || ""),
        thumbnailUrl: m.thumbnail_url || m.media_url || undefined,
        publishedAt: m.timestamp,
        isShort: true,
        views,
        likes: Number(m.like_count ?? 0),
        comments: Number(m.comments_count ?? 0),
        shares,
        saves,
        source: "instagram-api" as const,
        matchConfidence: 0,
      }
    })
  )

  return {
    accountId: String(prof.id || userId),
    displayName: prof.name || prof.username,
    handle: prof.username ? `@${String(prof.username).replace(/^@/, "")}` : undefined,
    followerCount: typeof prof.followers_count === "number" ? prof.followers_count : undefined,
    videoCount: typeof prof.media_count === "number" ? prof.media_count : posts.length,
    posts,
  }
}

async function syncFacebookApi(pageId: string, token: string): Promise<{
  accountId: string
  displayName?: string
  followerCount?: number
  videoCount?: number
  posts: DetectedChannelPost[]
}> {
  const base = META_GRAPH_BASE
  const headers = { Authorization: `Bearer ${token}` }
  const profRes = await fetch(
    `${base}/${encodeURIComponent(pageId)}?fields=id,name,followers_count,fan_count,link`,
    { headers }
  )
  if (!profRes.ok) {
    throw new Error(`Facebook Graph API error (${profRes.status}): ${describeGraphError(await profRes.text())}`)
  }
  const prof = (await profRes.json()) as Record<string, any>

  const vidRes = await fetch(
    `${base}/${encodeURIComponent(pageId)}/videos?fields=id,title,description,permalink_url,created_time,views,likes.summary(true),comments.summary(true),thumbnails&limit=30`,
    { headers }
  )
  if (!vidRes.ok) {
    throw new Error(`Facebook videos error (${vidRes.status}): ${describeGraphError(await vidRes.text())}`)
  }
  const vidJson = (await vidRes.json()) as { data?: Array<Record<string, any>> }

  const posts: DetectedChannelPost[] = (vidJson.data ?? []).map((v) => {
    const id = String(v.id)
    const desc = String(v.description || "")
    const title = String(v.title || desc.split("\n")[0] || `Facebook Video ${id}`).trim()
    const permalink = String(v.permalink_url || "")
    const url = permalink.startsWith("http")
      ? permalink
      : `https://www.facebook.com${permalink.startsWith("/") ? permalink : `/${pageId}/videos/${id}`}`
    const thumb = v.thumbnails?.data?.[0]?.uri

    return {
      platform: "fb",
      externalId: id,
      title: title.slice(0, 140),
      description: desc,
      url,
      thumbnailUrl: thumb,
      publishedAt: v.created_time,
      isShort: /\/reel\//i.test(url),
      views: Number(v.views ?? 0),
      likes: Number(v.likes?.summary?.total_count ?? 0),
      comments: Number(v.comments?.summary?.total_count ?? 0),
      shares: 0,
      saves: 0,
      source: "facebook-api",
      matchConfidence: 0,
    }
  })

  const followerCount =
    typeof prof.followers_count === "number"
      ? prof.followers_count
      : typeof prof.fan_count === "number"
        ? prof.fan_count
        : undefined

  return {
    accountId: String(prof.id || pageId),
    displayName: prof.name,
    followerCount,
    videoCount: posts.length,
    posts,
  }
}

export async function lookupTikTokOembed(url: string): Promise<{
  externalId: string
  title: string
  thumbnailUrl?: string
  authorName?: string
} | null> {
  const trimmed = url.trim()
  if (!/^https?:\/\/(?:www\.|vm\.|vt\.)?tiktok\.com\//i.test(trimmed)) return null
  try {
    const res = await fetch(
      `https://www.tiktok.com/oembed?url=${encodeURIComponent(trimmed)}`
    )
    if (!res.ok) return null
    const data = (await res.json()) as {
      title?: string
      thumbnail_url?: string
      author_name?: string
      embed_product_id?: string
    }
    const idFromUrl = trimmed.match(/\/video\/(\d+)/)?.[1]
    const externalId = data.embed_product_id || idFromUrl || `tt-${Date.now()}`
    return {
      externalId,
      title: (data.title || `TikTok ${externalId}`).trim(),
      thumbnailUrl: data.thumbnail_url,
      authorName: data.author_name,
    }
  } catch {
    return null
  }
}

export function extractExternalPostId(platform: SocialChannelPlatform, url: string): string {
  const trimmed = url.trim()
  if (platform === "tt") {
    return trimmed.match(/\/video\/(\d+)/)?.[1] || `tt-${Date.now()}`
  }
  if (platform === "ig") {
    return trimmed.match(/\/(?:reel|p|tv)\/([a-zA-Z0-9_-]+)/)?.[1] || `ig-${Date.now()}`
  }
  if (platform === "fb") {
    return (
      trimmed.match(/\/(?:reel|videos)\/(\d+)/)?.[1] ||
      trimmed.match(/[?&]v=(\d+)/)?.[1] ||
      `fb-${Date.now()}`
    )
  }
  return trimmed.match(/(?:v=|youtu\.be\/|shorts\/)([a-zA-Z0-9_-]{11})/)?.[1] || `yt-${Date.now()}`
}

export async function syncSocialChannel(
  repoRoot: string,
  platform: SocialChannelPlatform,
  projects: ProjectRecord[],
  studioData: StudioDataFile,
  handleOrUrl?: string
): Promise<{
  channel: SocialChannelSyncState
  matchedCount: number
  updatedProjects: string[]
}> {
  loadWorkspaceEnv(repoRoot)
  if (!studioData.channelSyncs) studioData.channelSyncs = {}

  if (platform === "yt") {
    const ytRes = await syncYouTubeChannel(repoRoot, projects, studioData, { handleOrUrl })
    const channel = youTubeStateToSocialChannel(ytRes.sync, getPlatformDefaults(repoRoot, "yt"))
    studioData.channelSyncs.yt = channel
    return { channel, matchedCount: ytRes.matchedCount, updatedProjects: ytRes.updatedProjects }
  }

  const def = getPlatformDefaults(repoRoot, platform)
  const existing = studioData.channelSyncs[platform]
  const norm = normalizeChannelHandle(platform, handleOrUrl ?? existing?.handle, repoRoot)

  if (!def.apiConfigured) {
    throw new Error(
      `${platform.toUpperCase()} API sync requires ${def.missingEnvKeys.join(" & ")} in examples/tutorial/.env. Meanwhile you can paste post URLs or follower counts directly in the ${platform.toUpperCase()} tab.`
    )
  }

  let fetched: {
    accountId?: string
    displayName?: string
    handle?: string
    followerCount?: number
    videoCount?: number
    posts: DetectedChannelPost[]
  }

  if (platform === "tt") {
    const tutorialRoot = tutorialRootOf(repoRoot)
    const token = await getValidTikTokAccessToken(tutorialRoot)
    if (!token) {
      throw new Error(
        "TikTok OAuth token missing or expired. Click Connect TikTok in the TT tab (or run `bun run upload:tt --auth-only`)."
      )
    }
    const tokenFile = readTikTokTokenFile(tutorialRoot)
    const grantedScopes = tokenFile?.scope ? new Set(parseTikTokScopes(tokenFile.scope)) : undefined
    fetched = await syncTikTokApi(token, grantedScopes)
  } else {
    const creds = requireMetaCredentials(platform, repoRoot)
    fetched =
      platform === "ig"
        ? await syncInstagramApi(creds.accountId, creds.accessToken)
        : await syncFacebookApi(creds.accountId, creds.accessToken)
  }

  // Merge manually added posts with newly fetched API posts
  const byId = new Map<string, DetectedChannelPost>()
  for (const prev of existing?.posts ?? []) {
    if (prev.source === "manual" || prev.source === "oembed") {
      byId.set(prev.externalId, prev)
    }
  }
  for (const post of fetched.posts) {
    byId.set(post.externalId, post)
  }

  const matchedPosts = matchChannelPostsToProjects(
    platform,
    Array.from(byId.values()),
    projects,
    existing?.posts ?? []
  )
  const updatedProjects = applyMatchedPostsToStore(studioData, platform, matchedPosts)

  const now = new Date().toISOString()
  const followerHistory = [...(existing?.followerHistory ?? [])]
  if (typeof fetched.followerCount === "number") {
    const last = followerHistory[followerHistory.length - 1]
    if (!last || last.count !== fetched.followerCount) {
      followerHistory.push({ at: now, count: fetched.followerCount })
    }
  }

  const channel: SocialChannelSyncState = {
    platform,
    handle: fetched.handle || norm.handle,
    profileUrl: norm.profileUrl,
    accountId: fetched.accountId,
    displayName: fetched.displayName || norm.handle,
    followerCount: fetched.followerCount ?? existing?.followerCount,
    followerLabel:
      typeof (fetched.followerCount ?? existing?.followerCount) === "number"
        ? `${(fetched.followerCount ?? existing?.followerCount)!.toLocaleString()} followers`
        : undefined,
    videoCount: fetched.videoCount ?? matchedPosts.length,
    lastSyncedAt: now,
    syncMode: "api",
    apiConfigured: true,
    missingEnvKeys: [],
    setupHint: def.setupHint,
    posts: matchedPosts,
    followerHistory: followerHistory.slice(-90),
  }

  studioData.channelSyncs[platform] = channel
  return { channel, matchedCount: updatedProjects.length, updatedProjects }
}

export async function addManualOrOembedChannelPost(
  repoRoot: string,
  platform: SocialChannelPlatform,
  projects: ProjectRecord[],
  studioData: StudioDataFile,
  input: {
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
): Promise<{ post: DetectedChannelPost; channel: SocialChannelSyncState }> {
  if (!isSafeHttpUrl(input.url)) {
    throw new Error("Post URL must be a valid http:// or https:// URL.")
  }
  if (!studioData.channelSyncs) studioData.channelSyncs = {}
  const all = getAllChannelSyncStates(repoRoot, studioData)
  const channel = { ...all[platform], posts: [...all[platform].posts] }

  let externalId = extractExternalPostId(platform, input.url)
  let title = input.title?.trim() || ""
  let thumbnailUrl: string | undefined
  let source: DetectedChannelPost["source"] = "manual"

  if (platform === "tt") {
    const oe = await lookupTikTokOembed(input.url)
    if (oe) {
      externalId = oe.externalId
      if (!title) title = oe.title
      thumbnailUrl = oe.thumbnailUrl
      source = "oembed"
    }
  }

  if (!title) {
    title = `${platform.toUpperCase()} Post ${externalId}`
  }

  const newPost: DetectedChannelPost = {
    platform,
    externalId,
    title,
    url: input.url.trim(),
    thumbnailUrl,
    publishedAt: new Date().toISOString(),
    isShort: true,
    views: Math.max(0, Math.round(Number(input.views) || 0)),
    likes: Math.max(0, Math.round(Number(input.likes) || 0)),
    comments: Math.max(0, Math.round(Number(input.comments) || 0)),
    shares: Math.max(0, Math.round(Number(input.shares) || 0)),
    saves: Math.max(0, Math.round(Number(input.saves) || 0)),
    source,
    ...(input.projectId ? manualLinkTo(input.projectId) : UNLINKED),
  }

  const idx = channel.posts.findIndex((p) => p.externalId === externalId)
  if (idx >= 0) channel.posts[idx] = { ...channel.posts[idx], ...newPost }
  else channel.posts.unshift(newPost)

  channel.posts = matchChannelPostsToProjects(platform, channel.posts, projects, channel.posts)
  const finalPost = channel.posts.find((p) => p.externalId === externalId)!

  if (finalPost.matchedProjectId) {
    applyMatchedPostsToStore(studioData, platform, [finalPost])
    if (input.followersGained && Number(input.followersGained) > 0) {
      const prev = studioData.overrides[finalPost.matchedProjectId]?.performance?.[platform]
      if (prev) {
        upsertPlatformPerformance(studioData, finalPost.matchedProjectId, platform, {
          ...prev,
          followersGained: Number(input.followersGained),
        })
      }
    }
  }

  channel.videoCount = channel.posts.length
  channel.lastSyncedAt = new Date().toISOString()
  if (!channel.syncMode) channel.syncMode = "manual"
  studioData.channelSyncs[platform] = channel

  return { post: finalPost, channel }
}

export function updateChannelProfileState(
  repoRoot: string,
  platform: SocialChannelPlatform,
  studioData: StudioDataFile,
  patch: { handleOrUrl?: string; followerCount?: number }
): SocialChannelSyncState {
  if (!studioData.channelSyncs) studioData.channelSyncs = {}
  const all = getAllChannelSyncStates(repoRoot, studioData)
  const cur = { ...all[platform] }

  if (patch.handleOrUrl !== undefined && patch.handleOrUrl.trim()) {
    const norm = normalizeChannelHandle(platform, patch.handleOrUrl, repoRoot)
    cur.handle = norm.handle
    cur.profileUrl = norm.profileUrl
    if (platform === "yt") {
      const profileId = activeYouTubeProfileId()
      // Saved even before the first sync, so the channel card and every sync use this handle.
      const yt = getYouTubeChannelState(studioData, profileId) ?? {
        handle: "",
        channelUrl: "",
        videos: [],
        subscriberHistory: [],
      }
      setYouTubeChannelState(studioData, profileId, {
        ...yt,
        handle: norm.handle,
        channelUrl: norm.profileUrl,
      })
    }
  }

  if (typeof patch.followerCount === "number" && Number.isFinite(patch.followerCount)) {
    const count = Math.max(0, Math.round(patch.followerCount))
    cur.followerCount = count
    cur.followerLabel = `${count.toLocaleString()} followers`
    const now = new Date().toISOString()
    const history = [...(cur.followerHistory ?? [])]
    const last = history[history.length - 1]
    if (!last || last.count !== count) {
      history.push({ at: now, count })
    }
    cur.followerHistory = history.slice(-90)
    cur.lastSyncedAt = now
    if (!cur.syncMode) cur.syncMode = "manual"
  }

  studioData.channelSyncs[platform] = cur
  return cur
}

/**
 * Copies one sync's results from the scratch copy it ran on into the latest saved data.
 * For YouTube only the synced channel is copied (`youtubeProfileId`, default the active one),
 * so a slow sync never writes stale copies of other channels back.
 */
export function mergeChannelSyncResult(
  target: StudioDataFile,
  scratch: StudioDataFile,
  platform: SocialChannelPlatform,
  updatedProjects: string[],
  youtubeProfileId: string = activeYouTubeProfileId()
): void {
  if (!target.channelSyncs) target.channelSyncs = {}
  const syncsActiveChannel = platform !== "yt" || youtubeProfileId === activeYouTubeProfileId()
  if (syncsActiveChannel && scratch.channelSyncs?.[platform]) {
    target.channelSyncs[platform] = scratch.channelSyncs[platform]
  }
  if (platform === "yt") {
    const synced = scratch.youtubeChannels?.[youtubeProfileId]
    if (synced) setYouTubeChannelState(target, youtubeProfileId, synced)
  }
  for (const projId of updatedProjects) {
    const syncedPerf = scratch.overrides[projId]?.performance?.[platform]
    if (syncedPerf) {
      const { platform: _p, ...metrics } = syncedPerf
      upsertPlatformPerformance(target, projId, platform, metrics)
    }
    applySyncedPostStatus(target, projId, platform, syncedPerf?.publishedAt)
  }
}
