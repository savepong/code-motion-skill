import { activeYouTubeProfileId, MetricsImportError, parseMetricsImport } from "../lib/metrics"
import { isSafeProjectId, scanAllProjects, slugifyProjectId } from "../lib/scanner"
import { isSafeHttpUrl, resolveUniqueProjectId } from "../lib/server-helpers"
import {
  addManualOrOembedChannelPost,
  getAllChannelSyncStates,
  syncSocialChannel,
  updateChannelProfileState,
} from "../lib/social-sync"
import {
  loadStudioData,
  saveStudioData,
  upsertPlatformPerformance,
  upsertProjectOverride,
  withStudioDataLock,
} from "../lib/store"
import type {
  ChannelSyncResultItem,
  DetectedChannelPost,
  PlatformPerformance,
  SocialChannelPlatform,
  StudioDataFile,
  YouTubeProfileSyncResult,
} from "../lib/types"
import { SOCIAL_CHANNEL_PLATFORMS } from "../lib/types"
import { syncYouTubeChannel } from "../lib/youtube"
import {
  syncInactiveYouTubeChannels,
  syncYouTubeProfile,
  UnknownYouTubeProfileError,
} from "../lib/youtube-channels"
import {
  canSyncActiveYouTubeChannel,
  findYouTubeChannelProfile,
} from "../lib/youtube-profiles"
import { manualLinkTo, UNLINKED } from "../lib/link-fields"
import {
  linkYouTubeChannelVideo,
  listYouTubeChannelPosts,
  markYouTubeVideoImported,
  UnknownYouTubeVideoError,
} from "../lib/youtube-video-links"
import {
  buildStatePayload,
  jsonResponse,
  mergeChannelSyncResult,
  parseJsonBody,
  type RouteHandler,
  safeDecodeParam,
  type StudioContext,
} from "./context"

/** Names the YouTube channel a platform-level sync line is about (the active one). */
function youtubeProfileOf(platform: SocialChannelPlatform): { profileId?: string } {
  return platform === "yt" ? { profileId: activeYouTubeProfileId() } : {}
}

/** Performance source for a detected post (public YouTube feeds are stored as "youtube-auto"). */
function performanceSourceOf(post: DetectedChannelPost): NonNullable<PlatformPerformance["source"]> {
  return post.source === "youtube-rss" || post.source === "youtube-public" ? "youtube-auto" : post.source
}

/** Links a video on the active YouTube channel; false when that channel has no such video. */
function linkActiveYouTubeVideo(
  studioData: StudioDataFile,
  videoId: string,
  projectId: string | null | undefined
): boolean {
  try {
    linkYouTubeChannelVideo(studioData, {
      profileId: activeYouTubeProfileId(),
      videoId,
      projectId: projectId || null,
    })
    return true
  } catch (err) {
    if (err instanceof UnknownYouTubeVideoError) return false
    throw err
  }
}

/**
 * Links (or with a null projectId, unlinks) a detected post. YouTube goes through the one link
 * path (linkYouTubeChannelVideo) on the active channel; the others edit their platform posts.
 * Returns false when the post is unknown.
 */
async function linkChannelPost(
  ctx: StudioContext,
  platform: SocialChannelPlatform,
  externalId: string,
  projectId: string | null | undefined
): Promise<boolean> {
  return await withStudioDataLock(ctx.dataPath, () => {
    const studioData = loadStudioData(ctx.dataPath)
    if (platform === "yt") {
      const linked = linkActiveYouTubeVideo(studioData, externalId, projectId)
      if (linked) saveStudioData(ctx.dataPath, studioData)
      return linked
    }

    if (!studioData.channelSyncs) studioData.channelSyncs = {}
    const channel = getAllChannelSyncStates(ctx.repoRoot, studioData)[platform]
    const post = channel.posts.find((p) => p.externalId === externalId)
    if (!post) return false

    if (projectId) {
      for (const other of channel.posts) {
        if (other.externalId !== post.externalId && other.matchedProjectId === projectId) {
          Object.assign(other, UNLINKED)
        }
      }
      Object.assign(post, manualLinkTo(projectId))

      const prev = studioData.overrides[projectId]?.performance?.[platform]
      upsertPlatformPerformance(studioData, projectId, platform, {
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
        source: performanceSourceOf(post),
      })
      upsertProjectOverride(studioData, projectId, { status: "published" })
    } else {
      Object.assign(post, UNLINKED)
    }

    studioData.channelSyncs[platform] = channel
    saveStudioData(ctx.dataPath, studioData)
    return true
  })
}

/**
 * Creates a published project from a detected post and links the post to it. A YouTube post is
 * one of the active channel's videos and is linked through the YouTube link path.
 */
async function importChannelPost(
  ctx: StudioContext,
  platform: SocialChannelPlatform,
  externalId: string
): Promise<string | null> {
  return await withStudioDataLock(ctx.dataPath, () => {
    const studioData = loadStudioData(ctx.dataPath)
    if (!studioData.channelSyncs) studioData.channelSyncs = {}
    const channel = getAllChannelSyncStates(ctx.repoRoot, studioData)[platform]
    const activeYouTubeId = activeYouTubeProfileId()
    const posts = platform === "yt" ? listYouTubeChannelPosts(studioData, activeYouTubeId) : channel.posts
    const post = posts.find((p) => p.externalId === externalId)
    if (!post) return null

    const existingIds = new Set(scanAllProjects(ctx.repoRoot, studioData).map((p) => p.id))
    const baseId =
      slugifyProjectId(post.title) || `${platform}-${post.externalId.slice(-8).toLowerCase()}`
    const uniqueId = resolveUniqueProjectId(baseId, existingIds, post.externalId)
    upsertProjectOverride(studioData, uniqueId, {
      title: post.title,
      topic: post.title,
      status: "published",
      style: "custom",
      lang: /[\u0E00-\u0E7F]/.test(post.title) ? "th" : "en",
      hookText: post.description?.split("\n")[0]?.slice(0, 180),
      notes: `Auto-imported from ${platform.toUpperCase()} (${post.url})`,
      targetPlatforms: [platform],
      isDraftOnly: true,
    })

    if (platform === "yt") {
      markYouTubeVideoImported(studioData, { profileId: activeYouTubeId, videoId: externalId, projectId: uniqueId })
    } else {
      upsertPlatformPerformance(studioData, uniqueId, platform, {
        url: post.url,
        externalId: post.externalId,
        publishedAt: post.publishedAt,
        views: post.views,
        likes: post.likes,
        comments: post.comments,
        shares: post.shares,
        saves: post.saves,
        followersGained: 0,
        source: performanceSourceOf(post),
      })
      Object.assign(post, manualLinkTo(uniqueId, `Imported from ${platform.toUpperCase()}`))
      studioData.channelSyncs[platform] = channel
    }

    saveStudioData(ctx.dataPath, studioData)
    return uniqueId
  })
}

/** Normalizes a profile URL segment; undefined when Studio knows no such channel. */
function knownProfileId(ctx: StudioContext, studioData: StudioDataFile, rawProfileId: string): string | undefined {
  return findYouTubeChannelProfile(ctx.repoRoot, studioData, safeDecodeParam(rawProfileId, "profile"))?.profileId
}

function unknownProfileResponse(rawProfileId: string): Response {
  return jsonResponse({ error: `Unknown YouTube channel profile "${rawProfileId}".` }, 404)
}

/** GET /api/channels/yt/profiles/:id/videos: one channel's synced videos as Channel Hub posts. */
function listYouTubeProfileVideos(ctx: StudioContext, rawProfileId: string): Response {
  const studioData = loadStudioData(ctx.dataPath)
  const profileId = knownProfileId(ctx, studioData, rawProfileId)
  if (!profileId) return unknownProfileResponse(rawProfileId)
  return jsonResponse({ profileId, posts: listYouTubeChannelPosts(studioData, profileId) })
}

/**
 * POST /api/channels/yt/profiles/:id/link { externalId, projectId }: link a video on any channel.
 * Responds { profileId, posts, state }. The profile is resolved and the posts listed from the data
 * read inside the lock, so the response matches what was saved.
 */
async function linkYouTubeProfileVideo(req: Request, ctx: StudioContext, rawProfileId: string): Promise<Response> {
  const body = await parseJsonBody<{ externalId?: string; projectId?: string | null }>(req)
  if (!body.externalId) return jsonResponse({ error: "externalId is required." }, 400)
  if (body.projectId && !isSafeProjectId(body.projectId)) {
    return jsonResponse({ error: "Invalid projectId." }, 400)
  }
  const videoId = body.externalId
  const outcome = await withStudioDataLock(ctx.dataPath, () => {
    const latest = loadStudioData(ctx.dataPath)
    const profileId = knownProfileId(ctx, latest, rawProfileId)
    if (!profileId) return { kind: "unknown-profile" } as const
    try {
      linkYouTubeChannelVideo(latest, { profileId, videoId, projectId: body.projectId || null })
    } catch (err) {
      if (err instanceof UnknownYouTubeVideoError) return { kind: "unknown-video", message: err.message } as const
      throw err
    }
    saveStudioData(ctx.dataPath, latest)
    return { kind: "linked", profileId, posts: listYouTubeChannelPosts(latest, profileId) } as const
  })
  if (outcome.kind === "unknown-profile") return unknownProfileResponse(rawProfileId)
  if (outcome.kind === "unknown-video") return jsonResponse({ error: outcome.message }, 404)
  return jsonResponse({ profileId: outcome.profileId, posts: outcome.posts, state: buildStatePayload(ctx) })
}

export const handleChannelRoutes: RouteHandler = async (req, url, ctx) => {
  const { pathname } = url

  if (pathname === "/api/metrics/import" && req.method === "POST") {
    const body = await parseJsonBody<{ content?: string }>(req)
    if (!body.content?.trim()) {
      return jsonResponse({ error: "Paste CSV or JSON performance data to import." }, 400)
    }
    let rows: ReturnType<typeof parseMetricsImport>
    try {
      rows = parseMetricsImport(body.content)
    } catch (err) {
      if (err instanceof MetricsImportError) {
        return jsonResponse({ error: err.message }, 400)
      }
      throw err
    }
    if (rows.length === 0) {
      return jsonResponse(
        { error: "No valid rows found. Check column headers (projectId, platform, views, ...)." },
        400
      )
    }
    const imported = await withStudioDataLock(ctx.dataPath, () => {
      const studioData = loadStudioData(ctx.dataPath)
      let count = 0
      for (const row of rows) {
        if (!isSafeProjectId(row.projectId)) continue
        if (row.metrics.url && !isSafeHttpUrl(row.metrics.url)) {
          row.metrics.url = undefined
        }
        upsertPlatformPerformance(studioData, row.projectId, row.platform, row.metrics)
        count += 1
      }
      saveStudioData(ctx.dataPath, studioData)
      return count
    })
    return jsonResponse({ imported, state: buildStatePayload(ctx) })
  }

  if (pathname === "/api/channels/sync-all" && req.method === "POST") {
    const scratchData = loadStudioData(ctx.dataPath)
    const projects = scanAllProjects(ctx.repoRoot, scratchData)
    const channels = getAllChannelSyncStates(ctx.repoRoot, scratchData)
    const results: ChannelSyncResultItem[] = []
    const syncedPlatforms: Array<{
      platform: SocialChannelPlatform
      updatedProjects: string[]
      youtubeProfileId?: string
    }> = []

    for (const p of SOCIAL_CHANNEL_PLATFORMS) {
      if (p === "yt" && !canSyncActiveYouTubeChannel(ctx.repoRoot, scratchData)) {
        results.push({
          platform: p,
          ok: false,
          detail: "Set your YouTube @handle or REMOTION_YOUTUBE_HANDLE first",
        })
        continue
      }
      if (p !== "yt" && !channels[p].apiConfigured) {
        results.push({
          platform: p,
          ok: false,
          detail: `Missing ${channels[p].missingEnvKeys.join(" & ")}`,
        })
        continue
      }
      try {
        const res = await syncSocialChannel(ctx.repoRoot, p, projects, scratchData)
        syncedPlatforms.push({ platform: p, updatedProjects: res.updatedProjects })
        results.push({
          platform: p,
          ...youtubeProfileOf(p),
          ok: true,
          detail: `${res.channel.posts.length} posts (${res.matchedCount} matched)`,
        })
      } catch (err) {
        results.push({
          platform: p,
          ...youtubeProfileOf(p),
          ok: false,
          detail: err instanceof Error ? err.message : String(err),
        })
      }
    }
    for (const r of await syncInactiveYouTubeChannels(ctx.repoRoot, projects, scratchData)) {
      results.push({ platform: "yt", profileId: r.profileId, ok: r.ok, detail: r.detail })
      if (r.ok) {
        syncedPlatforms.push({ platform: "yt", updatedProjects: r.updatedProjects, youtubeProfileId: r.profileId })
      }
    }
    if (syncedPlatforms.length > 0) {
      await withStudioDataLock(ctx.dataPath, () => {
        const latest = loadStudioData(ctx.dataPath)
        for (const { platform: p, updatedProjects, youtubeProfileId } of syncedPlatforms) {
          mergeChannelSyncResult(latest, scratchData, p, updatedProjects, youtubeProfileId)
        }
        saveStudioData(ctx.dataPath, latest)
      })
    }
    return jsonResponse({ results, state: buildStatePayload(ctx) })
  }

  const ytProfileMatch = /^\/api\/channels\/yt\/profiles\/([^/]+)\/sync$/.exec(pathname)
  if (ytProfileMatch && req.method === "POST") {
    const profileId = safeDecodeParam(ytProfileMatch[1], "profile")
    const scratchData = loadStudioData(ctx.dataPath)
    const projects = scanAllProjects(ctx.repoRoot, scratchData)
    let result: YouTubeProfileSyncResult
    try {
      result = await syncYouTubeProfile(ctx.repoRoot, projects, scratchData, profileId)
    } catch (err) {
      if (err instanceof UnknownYouTubeProfileError) return jsonResponse({ error: err.message }, 404)
      throw err
    }
    if (!result.ok) {
      const status = result.failure === "not-configured" ? 422 : 502
      return jsonResponse({ error: result.detail }, status)
    }
    await withStudioDataLock(ctx.dataPath, () => {
      const latest = loadStudioData(ctx.dataPath)
      mergeChannelSyncResult(latest, scratchData, "yt", result.updatedProjects, result.profileId)
      saveStudioData(ctx.dataPath, latest)
    })
    return jsonResponse({ result, state: buildStatePayload(ctx) })
  }

  const ytProfileVideosMatch = /^\/api\/channels\/yt\/profiles\/([^/]+)\/(videos|link)$/.exec(pathname)
  if (ytProfileVideosMatch) {
    const [, rawProfileId, op] = ytProfileVideosMatch
    if (op === "videos" && req.method === "GET") return listYouTubeProfileVideos(ctx, rawProfileId)
    if (op === "link" && req.method === "POST") return await linkYouTubeProfileVideo(req, ctx, rawProfileId)
  }

  const chanMatch = pathname.match(
    /^\/api\/channels\/(yt|tt|ig|fb)\/(sync|profile|add-post|link|import)$/
  )
  if (chanMatch) {
    const platform = chanMatch[1] as SocialChannelPlatform
    const op = chanMatch[2]

    if (op === "sync" && req.method === "POST") {
      const body = await parseJsonBody<{ handleOrUrl?: string }>(req, { allowEmpty: true })
      const scratchData = loadStudioData(ctx.dataPath)
      const projects = scanAllProjects(ctx.repoRoot, scratchData)
      const result = await syncSocialChannel(
        ctx.repoRoot,
        platform,
        projects,
        scratchData,
        body.handleOrUrl
      )
      await withStudioDataLock(ctx.dataPath, () => {
        const latest = loadStudioData(ctx.dataPath)
        mergeChannelSyncResult(latest, scratchData, platform, result.updatedProjects)
        saveStudioData(ctx.dataPath, latest)
      })
      return jsonResponse({ ...result, state: buildStatePayload(ctx) })
    }

    if (op === "profile" && req.method === "PATCH") {
      const body = await parseJsonBody<{ handleOrUrl?: string; followerCount?: number }>(req)
      const channel = await withStudioDataLock(ctx.dataPath, () => {
        const studioData = loadStudioData(ctx.dataPath)
        const updated = updateChannelProfileState(ctx.repoRoot, platform, studioData, body)
        saveStudioData(ctx.dataPath, studioData)
        return updated
      })
      return jsonResponse({ channel, state: buildStatePayload(ctx) })
    }

    if (op === "add-post" && req.method === "POST") {
      if (platform === "yt") {
        return jsonResponse(
          { error: "YouTube videos come from channel sync; link them in the YouTube tab." },
          400
        )
      }
      const body = await parseJsonBody<{
        url?: string
        title?: string
        views?: number
        likes?: number
        comments?: number
        shares?: number
        saves?: number
        followersGained?: number
        projectId?: string
      }>(req)
      if (!body.url?.trim()) {
        return jsonResponse({ error: "Post URL is required." }, 400)
      }
      if (!isSafeHttpUrl(body.url)) {
        return jsonResponse({ error: "Post URL must start with http:// or https://." }, 400)
      }
      if (body.projectId && !isSafeProjectId(body.projectId)) {
        return jsonResponse({ error: "Invalid projectId." }, 400)
      }
      const res = await withStudioDataLock(ctx.dataPath, async () => {
        const studioData = loadStudioData(ctx.dataPath)
        const projects = scanAllProjects(ctx.repoRoot, studioData)
        const added = await addManualOrOembedChannelPost(ctx.repoRoot, platform, projects, studioData, {
          url: body.url!,
          title: body.title,
          views: body.views,
          likes: body.likes,
          comments: body.comments,
          shares: body.shares,
          saves: body.saves,
          followersGained: body.followersGained,
          projectId: body.projectId,
        })
        saveStudioData(ctx.dataPath, studioData)
        return added
      })
      return jsonResponse({ ...res, state: buildStatePayload(ctx) }, 201)
    }

    if (op === "link" && req.method === "POST") {
      const body = await parseJsonBody<{ externalId?: string; projectId?: string | null }>(req)
      if (!body.externalId) return jsonResponse({ error: "externalId is required." }, 400)
      if (body.projectId && !isSafeProjectId(body.projectId)) {
        return jsonResponse({ error: "Invalid projectId." }, 400)
      }
      const found = await linkChannelPost(ctx, platform, body.externalId, body.projectId)
      if (!found) return jsonResponse({ error: "Post not found." }, 404)
      return jsonResponse({ state: buildStatePayload(ctx) })
    }

    if (op === "import" && req.method === "POST") {
      const body = await parseJsonBody<{ externalId?: string }>(req)
      if (!body.externalId) return jsonResponse({ error: "externalId is required." }, 400)
      const id = await importChannelPost(ctx, platform, body.externalId)
      if (!id) return jsonResponse({ error: "Post not found." }, 404)
      return jsonResponse({ id, state: buildStatePayload(ctx) }, 201)
    }
  }

  // Legacy /api/youtube/* aliases delegating to unified channel handlers
  if (pathname === "/api/youtube/sync" && req.method === "POST") {
    const body = await parseJsonBody<{ handleOrUrl?: string }>(req, { allowEmpty: true })
    const scratchData = loadStudioData(ctx.dataPath)
    const projects = scanAllProjects(ctx.repoRoot, scratchData)
    const result = await syncYouTubeChannel(ctx.repoRoot, projects, scratchData, {
      handleOrUrl: body.handleOrUrl,
    })
    await withStudioDataLock(ctx.dataPath, () => {
      const latest = loadStudioData(ctx.dataPath)
      mergeChannelSyncResult(latest, scratchData, "yt", result.updatedProjects, result.profileId)
      saveStudioData(ctx.dataPath, latest)
    })
    return jsonResponse({ ...result, state: buildStatePayload(ctx) })
  }

  if (pathname === "/api/youtube/link" && req.method === "POST") {
    const body = await parseJsonBody<{ videoId?: string; projectId?: string | null }>(req)
    if (!body.videoId) return jsonResponse({ error: "videoId is required." }, 400)
    if (body.projectId && !isSafeProjectId(body.projectId)) {
      return jsonResponse({ error: "Invalid projectId." }, 400)
    }
    const found = await linkChannelPost(ctx, "yt", body.videoId, body.projectId)
    if (!found) return jsonResponse({ error: `Detected video "${body.videoId}" not found.` }, 404)
    return jsonResponse({ state: buildStatePayload(ctx) })
  }

  if (pathname === "/api/youtube/import" && req.method === "POST") {
    const body = await parseJsonBody<{ videoId?: string }>(req)
    if (!body.videoId) return jsonResponse({ error: "videoId is required." }, 400)
    const id = await importChannelPost(ctx, "yt", body.videoId)
    if (!id) return jsonResponse({ error: "Detected video not found." }, 404)
    return jsonResponse({ id, state: buildStatePayload(ctx) }, 201)
  }

  return null
}
