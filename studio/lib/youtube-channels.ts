import { activeYouTubeProfileId } from "./metrics"
import { syncSocialChannel } from "./social-sync"
import type {
  ProjectRecord,
  StudioDataFile,
  YouTubeChannelSummary,
  YouTubeProfileSyncResult,
} from "./types"
import { syncYouTubeChannel } from "./youtube"
import {
  getYouTubeChannelState,
  canSyncYouTubeProfile,
  findYouTubeChannelProfile,
  listYouTubeChannelProfiles,
  youTubeSignInCommand,
} from "./youtube-profiles"

/** Multi-channel YouTube: syncing channel profiles and summarizing them for the Channel Hub. */

export function summarizeYouTubeChannels(
  repoRoot: string,
  studioData: StudioDataFile,
  env: NodeJS.ProcessEnv = process.env
): YouTubeChannelSummary[] {
  return listYouTubeChannelProfiles(repoRoot, studioData, env).map((profile) => {
    const state = getYouTubeChannelState(studioData, profile.profileId, env)
    const videos = state?.videos ?? []
    return {
      profileId: profile.profileId,
      handle: profile.handle,
      channelUrl: profile.channelUrl,
      active: profile.active,
      signedIn: profile.signedIn,
      channelId: state?.channelId,
      channelTitle: state?.channelTitle,
      subscriberCount: state?.subscriberCount,
      videoCount: videos.length,
      totalViews: videos.reduce((sum, v) => sum + (v.views || 0), 0),
      lastSyncedAt: state?.lastSyncedAt,
      syncMode: state?.syncMode,
      error: state?.error,
      warning: state?.authWarning,
      signInCommand: youTubeSignInCommand(profile.profileId),
    }
  })
}

export class UnknownYouTubeProfileError extends Error {}

/**
 * Syncs one channel profile. The active channel goes through the platform-level YouTube sync,
 * so `channelSyncs.yt` stays in step with its card.
 */
export async function syncYouTubeProfile(
  repoRoot: string,
  projects: ProjectRecord[],
  studioData: StudioDataFile,
  rawProfileId: string,
  env: NodeJS.ProcessEnv = process.env
): Promise<YouTubeProfileSyncResult> {
  const profile = findYouTubeChannelProfile(repoRoot, studioData, rawProfileId, env)
  if (!profile) throw new UnknownYouTubeProfileError(`Unknown YouTube channel profile "${rawProfileId}".`)
  const { profileId } = profile
  if (!canSyncYouTubeProfile(profile)) {
    return {
      profileId,
      ok: false,
      failure: "not-configured",
      detail: "No @handle known for this channel and it is not signed in",
      updatedProjects: [],
    }
  }
  try {
    if (profile.active) {
      const res = await syncSocialChannel(repoRoot, "yt", projects, studioData)
      return {
        profileId,
        ok: true,
        detail: `${res.channel.posts.length} videos (${res.matchedCount} matched)`,
        updatedProjects: res.updatedProjects,
      }
    }
    const res = await syncYouTubeChannel(repoRoot, projects, studioData, { profileId, env })
    return {
      profileId,
      ok: true,
      detail: `${res.sync.videos.length} videos (${res.matchedCount} matched)`,
      updatedProjects: res.updatedProjects,
    }
  } catch (err) {
    return {
      profileId,
      ok: false,
      failure: "upstream",
      detail: err instanceof Error ? err.message : String(err),
      updatedProjects: [],
    }
  }
}

/**
 * Syncs every channel except the active one, which the platform-level YouTube sync covers.
 * Skips channels synced within `skipIfSyncedWithinMs`.
 */
export async function syncInactiveYouTubeChannels(
  repoRoot: string,
  projects: ProjectRecord[],
  studioData: StudioDataFile,
  opts: { skipIfSyncedWithinMs?: number; env?: NodeJS.ProcessEnv } = {}
): Promise<YouTubeProfileSyncResult[]> {
  const env = opts.env ?? process.env
  const activeId = activeYouTubeProfileId(env)
  const results: YouTubeProfileSyncResult[] = []
  for (const profile of listYouTubeChannelProfiles(repoRoot, studioData, env)) {
    if (profile.profileId === activeId) continue
    const last = Date.parse(getYouTubeChannelState(studioData, profile.profileId, env)?.lastSyncedAt ?? "") || 0
    if (opts.skipIfSyncedWithinMs && Date.now() - last <= opts.skipIfSyncedWithinMs) continue
    results.push(await syncYouTubeProfile(repoRoot, projects, studioData, profile.profileId, env))
  }
  return results
}
