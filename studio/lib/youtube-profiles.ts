import { existsSync } from "node:fs"
import {
  activeYouTubeProfileId,
  listYouTubeProfileTokenIds,
  normalizeYouTubeProfileId,
  youTubeTokenPathForProfile,
  youTubeTokenPathForSync,
} from "./metrics"
import type { StudioDataFile, YouTubeChannelSyncState } from "./types"

/**
 * YouTube channel profiles and where each one's state lives.
 *
 * Every channel is a profile: a slug naming its OAuth token (`.youtube-token.<profile>.json`),
 * matching the upload scripts' `--channel <profile>` and REMOTION_YOUTUBE_CHANNEL.
 * `studioData.youtubeChannels[profile]` is the one stored state for each channel; the legacy
 * `youtubeSync` field is a write-only mirror of the active channel for older readers.
 * Read and write channel state only through getYouTubeChannelState / setYouTubeChannelState.
 */

export interface YouTubeChannelProfile {
  profileId: string
  handle: string
  channelUrl: string
  /** True for the profile named by REMOTION_YOUTUBE_CHANNEL (uploads go here). */
  active: boolean
  /** Token file a sync of this channel uses (the active one may fall back to the legacy token). */
  tokenPath: string
  /**
   * True when the channel has its own token. The legacy fallback does not count: it may belong
   * to another channel, so the card would claim a login the channel does not have.
   */
  signedIn: boolean
}

export function normalizeYouTubeHandle(raw: string | undefined): {
  handle: string
  channelUrl: string
  channelIdDirect?: string
} {
  const input = (raw || "").trim()
  if (!input) {
    return {
      handle: "",
      channelUrl: "",
    }
  }

  // Direct UC... channel ID
  if (/^UC[a-zA-Z0-9_-]{22}$/.test(input)) {
    return {
      handle: input,
      channelUrl: `https://www.youtube.com/channel/${input}`,
      channelIdDirect: input,
    }
  }

  // URL form
  if (/^https?:\/\//i.test(input)) {
    try {
      const u = new URL(input)
      const handleMatch = /\/(@[^/]+)/.exec(u.pathname)
      if (handleMatch) {
        return {
          handle: handleMatch[1],
          channelUrl: `https://www.youtube.com/${handleMatch[1]}`,
        }
      }
      const cidMatch = /\/channel\/(UC[a-zA-Z0-9_-]{22})/.exec(u.pathname)
      if (cidMatch) {
        return {
          handle: cidMatch[1],
          channelUrl: `https://www.youtube.com/channel/${cidMatch[1]}`,
          channelIdDirect: cidMatch[1],
        }
      }
    } catch {
      // Fall through
    }
  }

  const handle = input.startsWith("@") ? input : `@${input.replace(/^\/+/, "")}`
  return {
    handle,
    channelUrl: `https://www.youtube.com/${handle}`,
  }
}

/**
 * Stored state of one channel. For the active channel, falls back to the legacy mirror only when
 * it was written for this profile or predates profiles, so a switched REMOTION_YOUTUBE_CHANNEL
 * never shows the previous channel's videos.
 */
export function getYouTubeChannelState(
  studioData: StudioDataFile,
  profileId: string,
  env: NodeJS.ProcessEnv = process.env
): YouTubeChannelSyncState | undefined {
  const stored = studioData.youtubeChannels?.[profileId]
  if (stored) return stored
  const legacy = studioData.youtubeSync
  if (!legacy || profileId !== activeYouTubeProfileId(env)) return undefined
  return !legacy.profileId || legacy.profileId === profileId ? legacy : undefined
}

/** Stores one channel's state, mirroring it into `youtubeSync` when it is the active channel. */
export function setYouTubeChannelState(
  studioData: StudioDataFile,
  profileId: string,
  state: YouTubeChannelSyncState,
  env: NodeJS.ProcessEnv = process.env
): void {
  const tagged = { ...state, profileId }
  studioData.youtubeChannels = { ...studioData.youtubeChannels, [profileId]: tagged }
  if (profileId === activeYouTubeProfileId(env)) studioData.youtubeSync = tagged
}

function envProfileKey(profileId: string): string {
  return `REMOTION_YOUTUBE_${profileId.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}`
}

/**
 * The one handle rule: last sync (or a handle saved in Channel Hub), then
 * `REMOTION_YOUTUBE_<PROFILE>_URL/_HANDLE`, then for the active channel REMOTION_YOUTUBE_URL/_HANDLE,
 * else none (a signed-in channel then syncs as the token's own channel; nothing is guessed).
 */
function resolveProfileHandle(
  profileId: string,
  active: boolean,
  studioData: StudioDataFile,
  env: NodeJS.ProcessEnv
): { handle: string; channelUrl: string } {
  const stored = getYouTubeChannelState(studioData, profileId, env)
  const key = envProfileKey(profileId)
  const candidates = [
    stored?.channelUrl,
    stored?.handle,
    env[`${key}_URL`],
    env[`${key}_HANDLE`],
    active ? env.REMOTION_YOUTUBE_URL : undefined,
    active ? env.REMOTION_YOUTUBE_HANDLE : undefined,
  ]
  const raw = candidates.map((c) => c?.trim()).find((c) => !!c) ?? ""
  if (!raw) return { handle: "", channelUrl: "" }
  const norm = normalizeYouTubeHandle(raw)
  return { handle: stored?.handle?.trim() || norm.handle, channelUrl: norm.channelUrl }
}

/**
 * One profile by id, whether or not it has synced or signed in. The id is normalized here, so
 * no caller can turn an arbitrary string into a token file path.
 */
export function resolveYouTubeProfile(
  repoRoot: string,
  studioData: StudioDataFile,
  rawProfileId: string,
  env: NodeJS.ProcessEnv = process.env
): YouTubeChannelProfile {
  const profileId = normalizeYouTubeProfileId(rawProfileId)
  if (!profileId) throw new Error(`Invalid YouTube channel profile "${rawProfileId}".`)
  const active = profileId === activeYouTubeProfileId(env)
  const tokenPath = youTubeTokenPathForSync(repoRoot, profileId, env)
  return {
    profileId,
    active,
    tokenPath,
    signedIn: existsSync(youTubeTokenPathForProfile(repoRoot, profileId)),
    ...resolveProfileHandle(profileId, active, studioData, env),
  }
}

/**
 * Every YouTube channel profile, active first: the active one, each signed-in token, and any
 * synced before. The legacy "default" profile is listed only when it is active or was synced as
 * itself, because its token may belong to a channel that already has a named profile.
 */
export function listYouTubeChannelProfiles(
  repoRoot: string,
  studioData: StudioDataFile,
  env: NodeJS.ProcessEnv = process.env
): YouTubeChannelProfile[] {
  const ids = new Set<string>([
    activeYouTubeProfileId(env),
    ...listYouTubeProfileTokenIds(repoRoot),
    ...Object.keys(studioData.youtubeChannels ?? {}),
  ])
  return [...ids]
    .map((id) => resolveYouTubeProfile(repoRoot, studioData, id, env))
    .sort((a, b) => Number(b.active) - Number(a.active) || a.profileId.localeCompare(b.profileId))
}

/**
 * A known channel profile by id (raw ids are normalized), or undefined when Studio knows no such
 * channel: not active, not signed in and never synced.
 */
export function findYouTubeChannelProfile(
  repoRoot: string,
  studioData: StudioDataFile,
  rawProfileId: string,
  env: NodeJS.ProcessEnv = process.env
): YouTubeChannelProfile | undefined {
  const profileId = normalizeYouTubeProfileId(rawProfileId)
  if (!profileId) return undefined
  return listYouTubeChannelProfiles(repoRoot, studioData, env).find((p) => p.profileId === profileId)
}

/**
 * The one "can this channel sync" rule: Studio knows its handle, or holds a token a sync would
 * use (that token names its own channel). Unlike `signedIn`, the active channel's legacy
 * fallback counts here, because the sync really can use it.
 */
export function canSyncYouTubeProfile(profile: Pick<YouTubeChannelProfile, "handle" | "tokenPath">): boolean {
  return !!profile.handle || existsSync(profile.tokenPath)
}

/** Whether the active channel can sync (for platform-level YouTube sync gates). */
export function canSyncActiveYouTubeChannel(
  repoRoot: string,
  studioData: StudioDataFile,
  env: NodeJS.ProcessEnv = process.env
): boolean {
  return canSyncYouTubeProfile(resolveYouTubeProfile(repoRoot, studioData, activeYouTubeProfileId(env), env))
}

/** CLI command that signs a profile in (saves its token). */
export function youTubeSignInCommand(profileId: string): string {
  const flag = profileId === "default" ? "" : ` --channel ${profileId}`
  return `cd examples/tutorial && bun run upload:yt --auth-only${flag}`
}
