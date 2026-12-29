import { describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  activeYouTubeProfileId,
  normalizeYouTubeProfileId,
  youTubeTokenPathForProfile,
  youTubeTokenPathForSync,
} from "../lib/metrics"
import { mergeChannelSyncResult, updateChannelProfileState } from "../lib/social-sync"
import type {
  DetectedYouTubeVideo,
  StudioDataFile,
  YouTubeChannelSummary,
  YouTubeChannelSyncState,
} from "../lib/types"
import { applyMatchedVideosToProjects } from "../lib/youtube"
import {
  combineYouTubeChannelTotals,
  totalFollowersAcrossPlatforms,
  youTubeAudience,
} from "../lib/youtube-channel-totals"
import { summarizeYouTubeChannels } from "../lib/youtube-channels"
import {
  canSyncYouTubeProfile,
  getYouTubeChannelState,
  listYouTubeChannelProfiles,
  setYouTubeChannelState,
} from "../lib/youtube-profiles"

const ENV = {
  REMOTION_YOUTUBE_CHANNEL: "kmvsd",
  REMOTION_YOUTUBE_HANDLE: "@KMVSD",
  REMOTION_YOUTUBE_KMVSD_MOTION_HANDLE: "@kmvsd.motion",
} as NodeJS.ProcessEnv

function tempRepo(tokens: string[]): { root: string; tutorial: string } {
  const root = mkdtempSync(join(tmpdir(), "yt-channels-"))
  const tutorial = join(root, "examples", "tutorial")
  mkdirSync(tutorial, { recursive: true })
  for (const name of tokens) writeFileSync(join(tutorial, name), "{}")
  return { root, tutorial }
}

function video(id: string, views = 0, extra: Partial<DetectedYouTubeVideo> = {}): DetectedYouTubeVideo {
  return {
    videoId: id,
    title: id,
    url: `https://youtu.be/${id}`,
    thumbnailUrl: "",
    isShort: true,
    views,
    likes: 0,
    comments: 0,
    source: "youtube-api",
    matchConfidence: 0,
    ...extra,
  }
}

function syncState(partial: Partial<YouTubeChannelSyncState>): YouTubeChannelSyncState {
  return { handle: "", channelUrl: "", videos: [], subscriberHistory: [], ...partial }
}

function studioData(partial: Partial<StudioDataFile> = {}): StudioDataFile {
  return { overrides: {}, ...partial } as StudioDataFile
}

function summary(partial: Partial<YouTubeChannelSummary>): YouTubeChannelSummary {
  return {
    profileId: "p",
    handle: "@p",
    channelUrl: "",
    active: false,
    signedIn: false,
    videoCount: 0,
    totalViews: 0,
    signInCommand: "",
    ...partial,
  }
}

describe("profile ids and token files", () => {
  test("normalize like the upload scripts' profile slugs", () => {
    expect(normalizeYouTubeProfileId(undefined)).toBe("default")
    expect(normalizeYouTubeProfileId("Main")).toBe("default")
    expect(normalizeYouTubeProfileId("@KMVSD")).toBe("kmvsd")
    expect(normalizeYouTubeProfileId("kmvsd.motion")).toBe("kmvsd-motion")
    expect(normalizeYouTubeProfileId("../escape")).toBeUndefined()
    expect(activeYouTubeProfileId({} as NodeJS.ProcessEnv)).toBe("default")
  })

  test("only the active channel may fall back to the legacy token", () => {
    const { root, tutorial } = tempRepo([".youtube-token.json"])
    const legacy = join(tutorial, ".youtube-token.json")
    expect(youTubeTokenPathForSync(root, "kmvsd", ENV)).toBe(legacy)
    expect(youTubeTokenPathForSync(root, "kmvsd-motion", ENV)).toBe(
      youTubeTokenPathForProfile(root, "kmvsd-motion")
    )
  })
})

describe("listYouTubeChannelProfiles", () => {
  test("lists the active profile first, then every signed-in profile, skipping the legacy token", () => {
    const { root } = tempRepo([".youtube-token.json", ".youtube-token.kmvsd-motion.json"])
    const profiles = listYouTubeChannelProfiles(root, studioData(), ENV)
    expect(profiles.map((p) => [p.profileId, p.handle, p.active, p.signedIn])).toEqual([
      // The legacy token the active profile falls back to is not its own login.
      ["kmvsd", "@KMVSD", true, false],
      ["kmvsd-motion", "@kmvsd.motion", false, true],
    ])
  })

  test("keeps channels synced before even without a token, using the stored handle", () => {
    const { root } = tempRepo([])
    const data = studioData({ youtubeChannels: { archive: syncState({ handle: "@OldChannel" }) } })
    const archive = listYouTubeChannelProfiles(root, data, ENV).find((p) => p.profileId === "archive")
    expect(archive?.handle).toBe("@OldChannel")
    expect(archive?.signedIn).toBe(false)
  })
})

describe("channel state has one source of truth", () => {
  test("setting the active channel mirrors it into youtubeSync; other channels do not", () => {
    const data = studioData()
    setYouTubeChannelState(data, "kmvsd-motion", syncState({ handle: "@kmvsd.motion" }), ENV)
    expect(data.youtubeSync).toBeUndefined()
    setYouTubeChannelState(data, "kmvsd", syncState({ handle: "@KMVSD" }), ENV)
    expect(data.youtubeSync?.handle).toBe("@KMVSD")
    expect(data.youtubeChannels?.kmvsd?.profileId).toBe("kmvsd")
  })

  test("the legacy mirror is used only when it belongs to the active profile or predates profiles", () => {
    const old = syncState({ handle: "@old", videos: [video("a")] })
    expect(getYouTubeChannelState(studioData({ youtubeSync: old }), "kmvsd", ENV)).toBe(old)
    const other = { ...old, profileId: "kmvsd-motion" }
    expect(getYouTubeChannelState(studioData({ youtubeSync: other }), "kmvsd", ENV)).toBeUndefined()
  })

  test("summaries read each channel's own state", () => {
    const { root } = tempRepo([".youtube-token.kmvsd-motion.json"])
    const data = studioData()
    setYouTubeChannelState(
      data,
      "kmvsd",
      syncState({ handle: "@KMVSD", channelId: "A", subscriberCount: 5, videos: [video("a", 10)] }),
      ENV
    )
    setYouTubeChannelState(
      data,
      "kmvsd-motion",
      syncState({ handle: "@kmvsd.motion", channelId: "B", subscriberCount: 20, videos: [video("b", 3), video("c", 4)] }),
      ENV
    )
    const rows = summarizeYouTubeChannels(root, data, ENV)
    expect(rows.map((r) => [r.profileId, r.subscriberCount, r.videoCount, r.totalViews])).toEqual([
      ["kmvsd", 5, 1, 10],
      ["kmvsd-motion", 20, 2, 7],
    ])
    expect(rows[1].signInCommand).toContain("--channel kmvsd-motion")
  })
})

describe("mergeChannelSyncResult for YouTube", () => {
  test("copies only the synced channel, never stale copies of the others", () => {
    const prev = process.env.REMOTION_YOUTUBE_CHANNEL
    process.env.REMOTION_YOUTUBE_CHANNEL = "kmvsd"
    try {
      const scratch = studioData({
        youtubeChannels: {
          kmvsd: syncState({ handle: "@KMVSD", subscriberCount: 1 }),
          "kmvsd-motion": syncState({ handle: "@kmvsd.motion", subscriberCount: 99 }),
        },
      })
      const latest = studioData({
        youtubeChannels: {
          kmvsd: syncState({ handle: "@KMVSD", subscriberCount: 400 }),
          "kmvsd-motion": syncState({ handle: "@kmvsd.motion", subscriberCount: 20 }),
        },
      })
      mergeChannelSyncResult(latest, scratch, "yt", [], "kmvsd-motion")
      expect(latest.youtubeChannels?.["kmvsd-motion"]?.subscriberCount).toBe(99)
      expect(latest.youtubeChannels?.kmvsd?.subscriberCount).toBe(400)
      expect(latest.youtubeSync).toBeUndefined()
    } finally {
      if (prev === undefined) delete process.env.REMOTION_YOUTUBE_CHANNEL
      else process.env.REMOTION_YOUTUBE_CHANNEL = prev
    }
  })
})

describe("applyMatchedVideosToProjects", () => {
  function withProjectOn(videoId: string): StudioDataFile {
    return studioData({
      overrides: {
        proj: { performance: { yt: { platform: "yt", externalId: videoId, views: 5 } } },
      } as unknown as StudioDataFile["overrides"],
    })
  }
  const matched = [video("new", 50, { matchedProjectId: "proj", matchConfidence: 0.9 })]

  test("an inactive channel never takes over a project's stats from another video", () => {
    const data = withProjectOn("old")
    const updated = applyMatchedVideosToProjects(data, matched, {
      active: false,
      otherChannelVideoIds: new Set(),
      source: "youtube-api",
    })
    expect(updated).toEqual([])
    expect(data.overrides.proj.performance?.yt?.externalId).toBe("old")
  })

  test("the active channel takes over a re-upload, but not another channel's video", () => {
    const reupload = withProjectOn("old")
    expect(
      applyMatchedVideosToProjects(reupload, matched, {
        active: true,
        otherChannelVideoIds: new Set(),
        source: "youtube-api",
      })
    ).toEqual(["proj"])
    expect(reupload.overrides.proj.performance?.yt?.externalId).toBe("new")

    const otherChannels = withProjectOn("old")
    expect(
      applyMatchedVideosToProjects(otherChannels, matched, {
        active: true,
        otherChannelVideoIds: new Set(["old"]),
        source: "youtube-api",
      })
    ).toEqual([])
  })
})

describe("YouTube totals", () => {
  test("count a channel synced under two profiles once", () => {
    const totals = combineYouTubeChannelTotals([
      summary({ profileId: "a", channelId: "X", subscriberCount: 10, videoCount: 2, totalViews: 100 }),
      summary({ profileId: "b", channelId: "X", subscriberCount: 10, videoCount: 2, totalViews: 100 }),
      summary({ profileId: "c", channelId: "Y", subscriberCount: 5, videoCount: 1, totalViews: 7 }),
    ])
    expect(totals).toEqual({ count: 2, subscribers: 15, videos: 3, views: 107 })
  })

  test("audience counts every YouTube channel, falling back to the active one", () => {
    const channels = [
      summary({ profileId: "a", channelId: "X", subscriberCount: 5 }),
      summary({ profileId: "b", channelId: "Y", subscriberCount: 20 }),
    ]
    expect(youTubeAudience(5, channels)).toBe(25)
    expect(youTubeAudience(5, [])).toBe(5)
    const platforms = [
      { platform: "yt" as const, followerCount: 5 },
      { platform: "tt" as const, followerCount: 3 },
    ]
    expect(totalFollowersAcrossPlatforms(platforms, channels)).toBe(28)
    expect(totalFollowersAcrossPlatforms(platforms, [])).toBe(8)
  })
})

describe("syncability and saved handles", () => {
  test("a channel can sync with a handle or with a token a sync would use", () => {
    const { root, tutorial } = tempRepo([".youtube-token.json"])
    expect(canSyncYouTubeProfile({ handle: "@x", tokenPath: join(tutorial, "missing.json") })).toBe(true)
    expect(canSyncYouTubeProfile({ handle: "", tokenPath: join(tutorial, ".youtube-token.json") })).toBe(true)
    expect(canSyncYouTubeProfile({ handle: "", tokenPath: join(root, "missing.json") })).toBe(false)
  })

  test("a handle saved in Channel Hub before the first sync reaches the active channel's profile", () => {
    const prev = process.env.REMOTION_YOUTUBE_CHANNEL
    process.env.REMOTION_YOUTUBE_CHANNEL = "kmvsd"
    try {
      const { root } = tempRepo([])
      const data = studioData({ channelSyncs: {} })
      updateChannelProfileState(root, "yt", data, { handleOrUrl: "@FreshChannel" })
      expect(getYouTubeChannelState(data, "kmvsd")?.handle).toBe("@FreshChannel")
      expect(listYouTubeChannelProfiles(root, data)[0].handle).toBe("@FreshChannel")
    } finally {
      if (prev === undefined) delete process.env.REMOTION_YOUTUBE_CHANNEL
      else process.env.REMOTION_YOUTUBE_CHANNEL = prev
    }
  })
})
