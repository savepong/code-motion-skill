import { activeYouTubeProfileId } from "./metrics"
import { youTubeVideoToChannelPost } from "./social-sync"
import type { DetectedChannelPost, DetectedYouTubeVideo, StudioDataFile } from "./types"
import { statsSourceOf, writeYouTubeVideoToProject } from "./youtube"
import { linkFieldsOf, MANUAL_LINK_REASON, manualLinkTo, UNLINKED } from "./link-fields"
import { getYouTubeChannelState, setYouTubeChannelState } from "./youtube-profiles"

/**
 * Linking YouTube videos to projects by hand, on any channel profile. This is the only place a
 * YouTube video is linked or unlinked outside a sync: the platform-level routes delegate here.
 *
 * A manual link is the user's explicit choice: it takes the project's YouTube stats over from
 * whatever video they came from, and later syncs keep it (see applyMatchedVideosToProjects).
 * One project has one YouTube video, so linking drops every other video's link to that project,
 * on every channel.
 */

export class UnknownYouTubeVideoError extends Error {}

/** One manual link request. `projectId: null` removes the video's link. */
export interface YouTubeVideoLink {
  profileId: string
  videoId: string
  projectId: string | null
}

export const IMPORTED_FROM_YOUTUBE_REASON = "Imported from YouTube"

/** A channel's stored videos as Channel Hub posts; empty before the channel's first sync. */
export function listYouTubeChannelPosts(
  studioData: StudioDataFile,
  profileId: string,
  env: NodeJS.ProcessEnv = process.env
): DetectedChannelPost[] {
  return (getYouTubeChannelState(studioData, profileId, env)?.videos ?? []).map(youTubeVideoToChannelPost)
}

/**
 * Applies a manual link (or unlink) to one channel's video and writes the video's stats into the
 * linked project. Throws UnknownYouTubeVideoError when the channel has no such stored video.
 */
export function linkYouTubeChannelVideo(
  studioData: StudioDataFile,
  link: YouTubeVideoLink,
  env: NodeJS.ProcessEnv = process.env
): void {
  if (link.projectId === null) {
    requireVideo(studioData, link, env)
    updateChannelVideos(studioData, link.profileId, env, (v) =>
      v.videoId === link.videoId ? { ...v, ...UNLINKED } : v
    )
    mirrorActiveChannelLinks(studioData, env)
    return
  }
  linkVideoToProject(studioData, { ...link, projectId: link.projectId }, MANUAL_LINK_REASON, env)
}

/**
 * Links a video to a project just imported from it (the project's override must already exist),
 * the same way as a manual link but labelled as an import.
 */
export function markYouTubeVideoImported(
  studioData: StudioDataFile,
  link: YouTubeVideoLink & { projectId: string },
  env: NodeJS.ProcessEnv = process.env
): void {
  linkVideoToProject(studioData, link, IMPORTED_FROM_YOUTUBE_REASON, env)
}

function linkVideoToProject(
  studioData: StudioDataFile,
  link: YouTubeVideoLink & { projectId: string },
  reason: string,
  env: NodeJS.ProcessEnv
): void {
  const video = requireVideo(studioData, link, env)
  unlinkProjectFromOtherVideos(studioData, link, env)
  const linked = { ...video, ...manualLinkTo(link.projectId, reason) }
  updateChannelVideos(studioData, link.profileId, env, (v) => (v.videoId === link.videoId ? linked : v))
  writeYouTubeVideoToProject(studioData, link.projectId, linked, statsSourceOf(video))
  mirrorActiveChannelLinks(studioData, env)
}

function requireVideo(
  studioData: StudioDataFile,
  link: YouTubeVideoLink,
  env: NodeJS.ProcessEnv
): DetectedYouTubeVideo {
  const video = getYouTubeChannelState(studioData, link.profileId, env)?.videos.find(
    (v) => v.videoId === link.videoId
  )
  if (!video) {
    throw new UnknownYouTubeVideoError(
      `Video "${link.videoId}" is not among channel "${link.profileId}"'s synced videos.`
    )
  }
  return video
}

/** Every channel profile with stored videos, plus the one being linked (it may be legacy-only). */
function storedProfileIds(studioData: StudioDataFile, profileId: string): string[] {
  return [...new Set([profileId, ...Object.keys(studioData.youtubeChannels ?? {})])]
}

function unlinkProjectFromOtherVideos(
  studioData: StudioDataFile,
  keep: YouTubeVideoLink & { projectId: string },
  env: NodeJS.ProcessEnv
): void {
  for (const profileId of storedProfileIds(studioData, keep.profileId)) {
    updateChannelVideos(studioData, profileId, env, (v) => {
      const isKept = profileId === keep.profileId && v.videoId === keep.videoId
      return !isKept && v.matchedProjectId === keep.projectId ? { ...v, ...UNLINKED } : v
    })
  }
}

/** Rewrites one channel's stored videos, storing the state only when a video changed. */
function updateChannelVideos(
  studioData: StudioDataFile,
  profileId: string,
  env: NodeJS.ProcessEnv,
  update: (video: DetectedYouTubeVideo) => DetectedYouTubeVideo
): void {
  const state = getYouTubeChannelState(studioData, profileId, env)
  if (!state) return
  let changed = false
  const videos = state.videos.map((v) => {
    const next = update(v)
    if (next !== v) changed = true
    return next
  })
  if (changed) setYouTubeChannelState(studioData, profileId, { ...state, videos }, env)
}

/**
 * The one copier of YouTube links into the platform-level view (`channelSyncs.yt`, the active
 * channel's posts), so both lists agree. YouTube posts cannot be added by URL (the add-post route
 * refuses them), so every post here is one of the active channel's videos; only link fields are
 * copied, leaving the view's other fields to the next sync.
 */
function mirrorActiveChannelLinks(studioData: StudioDataFile, env: NodeJS.ProcessEnv): void {
  const yt = studioData.channelSyncs?.yt
  const active = getYouTubeChannelState(studioData, activeYouTubeProfileId(env), env)
  if (!yt || !active) return
  const byId = new Map(active.videos.map((v) => [v.videoId, v]))
  yt.posts = yt.posts.map((post) => {
    const v = byId.get(post.externalId)
    return v ? { ...post, ...linkFieldsOf(v) } : post
  })
}
