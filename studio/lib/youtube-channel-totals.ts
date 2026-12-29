import type { SocialChannelPlatform, YouTubeChannelSummary } from "./types"

export interface YouTubeChannelTotals {
  /** Distinct channels (a channel synced under two profiles counts once). */
  count: number
  subscribers: number
  videos: number
  views: number
}

/** Combined totals across YouTube channels. Pure, so both the server and the Studio UI can use it. */
export function combineYouTubeChannelTotals(channels: YouTubeChannelSummary[]): YouTubeChannelTotals {
  const seen = new Set<string>()
  const totals: YouTubeChannelTotals = { count: 0, subscribers: 0, videos: 0, views: 0 }
  for (const c of channels) {
    const key = c.channelId || c.profileId
    if (seen.has(key)) continue
    seen.add(key)
    totals.count += 1
    totals.subscribers += c.subscriberCount ?? 0
    totals.videos += c.videoCount
    totals.views += c.totalViews
  }
  return totals
}

/**
 * YouTube's share of the audience: every channel's subscribers once channels are known,
 * else the platform-level (active channel) count.
 */
export function youTubeAudience(
  activeChannelSubscribers: number | undefined,
  youtubeChannels: YouTubeChannelSummary[]
): number | undefined {
  return youtubeChannels.length > 0
    ? combineYouTubeChannelTotals(youtubeChannels).subscribers
    : activeChannelSubscribers
}

/** Followers across every platform, with YouTube counted across all its channels. */
export function totalFollowersAcrossPlatforms(
  platformFollowers: Array<{ platform: SocialChannelPlatform; followerCount?: number }>,
  youtubeChannels: YouTubeChannelSummary[]
): number {
  return platformFollowers.reduce(
    (sum, c) =>
      sum + ((c.platform === "yt" ? youTubeAudience(c.followerCount, youtubeChannels) : c.followerCount) ?? 0),
    0
  )
}
