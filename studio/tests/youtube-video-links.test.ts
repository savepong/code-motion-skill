import { afterEach, describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { StudioAutoSyncController, StudioEventBus } from "../lib/auto-sync"
import { DEFAULT_STUDIO_DATA, loadStudioData, saveStudioData } from "../lib/store"
import { handleChannelRoutes } from "../routes/channels"
import type { StudioContext } from "../routes/context"
import type {
  DetectedChannelPost,
  DetectedYouTubeVideo,
  StudioDataFile,
  YouTubeChannelSyncState,
} from "../lib/types"
import { applyMatchedVideosToProjects, writeYouTubeVideoToProject } from "../lib/youtube"
import { findYouTubeChannelProfile, setYouTubeChannelState } from "../lib/youtube-profiles"
import {
  IMPORTED_FROM_YOUTUBE_REASON,
  linkYouTubeChannelVideo,
  listYouTubeChannelPosts,
  markYouTubeVideoImported,
  UnknownYouTubeVideoError,
} from "../lib/youtube-video-links"

const ENV = { REMOTION_YOUTUBE_CHANNEL: "kmvsd" } as NodeJS.ProcessEnv

function video(id: string, views = 0, extra: Partial<DetectedYouTubeVideo> = {}): DetectedYouTubeVideo {
  return {
    videoId: id,
    title: id,
    url: `https://youtu.be/${id}`,
    thumbnailUrl: "",
    isShort: true,
    publishedAt: "2026-12-18T13:00:00Z",
    views,
    likes: 0,
    comments: 0,
    source: "youtube-api",
    matchConfidence: 0,
    ...extra,
  }
}

function channel(videos: DetectedYouTubeVideo[]): YouTubeChannelSyncState {
  return { handle: "", channelUrl: "", videos, subscriberHistory: [] }
}

/** kmvsd (active) and kmvsd-motion, with project "ep04" still on the motion channel's old private copy. */
function twoChannels(): StudioDataFile {
  const data = {
    overrides: {
      ep04: {
        id: "ep04",
        notes: "keep",
        performance: { yt: { platform: "yt", externalId: "old", views: 900, notes: "mine", shares: 4 } },
      },
    },
  } as unknown as StudioDataFile
  setYouTubeChannelState(
    data,
    "kmvsd-motion",
    channel([
      video("old", 0, { matchedProjectId: "ep04", matchConfidence: 1, matchReason: "Linked video ID" }),
      video("live", 101, { matchedProjectId: "ep04", matchConfidence: 0.56 }),
    ]),
    ENV
  )
  setYouTubeChannelState(data, "kmvsd", channel([video("main", 5)]), ENV)
  return data
}

function stored(data: StudioDataFile, profileId: string, videoId: string): DetectedYouTubeVideo | undefined {
  return data.youtubeChannels?.[profileId]?.videos.find((v) => v.videoId === videoId)
}

describe("linkYouTubeChannelVideo", () => {
  test("links a video on a non-active channel and moves the project's stats to it", () => {
    const data = twoChannels()
    linkYouTubeChannelVideo(data, { profileId: "kmvsd-motion", videoId: "live", projectId: "ep04" }, ENV)

    expect(stored(data, "kmvsd-motion", "live")).toMatchObject({
      matchedProjectId: "ep04",
      matchConfidence: 1,
      matchReason: "Manual link",
      linkedManually: true,
    })
    const yt = data.overrides.ep04.performance?.yt
    expect(yt?.externalId).toBe("live")
    expect(yt?.url).toBe("https://youtu.be/live")
    // The old copy's counts belong to the old copy; the project's own notes stay.
    expect(yt?.views).toBe(101)
    expect(yt?.shares).toBe(0)
    expect(yt?.notes).toBe("mine")
  })

  test("one project has one video: other videos' links to it are dropped, on every channel", () => {
    const data = twoChannels()
    setYouTubeChannelState(
      data,
      "kmvsd",
      channel([video("main", 5, { matchedProjectId: "ep04", matchConfidence: 1, linkedManually: true })]),
      ENV
    )
    linkYouTubeChannelVideo(data, { profileId: "kmvsd-motion", videoId: "live", projectId: "ep04" }, ENV)

    expect(stored(data, "kmvsd-motion", "old")?.matchedProjectId).toBeUndefined()
    expect(stored(data, "kmvsd", "main")).toMatchObject({ matchedProjectId: undefined, linkedManually: false })
  })

  test("unlinking clears only the video's link", () => {
    const data = twoChannels()
    linkYouTubeChannelVideo(data, { profileId: "kmvsd-motion", videoId: "old", projectId: null }, ENV)

    expect(stored(data, "kmvsd-motion", "old")).toMatchObject({
      matchedProjectId: undefined,
      matchConfidence: 0,
      linkedManually: false,
    })
    expect(stored(data, "kmvsd-motion", "live")?.matchedProjectId).toBe("ep04")
    expect(data.overrides.ep04.performance?.yt?.externalId).toBe("old")
  })

  test("refuses a video the channel does not have", () => {
    const data = twoChannels()
    expect(() =>
      linkYouTubeChannelVideo(data, { profileId: "kmvsd", videoId: "live", projectId: "ep04" }, ENV)
    ).toThrow(UnknownYouTubeVideoError)
    expect(() =>
      linkYouTubeChannelVideo(data, { profileId: "nobody", videoId: "live", projectId: "ep04" }, ENV)
    ).toThrow(UnknownYouTubeVideoError)
  })

  test("a link on the active channel reaches the platform-level YouTube posts too", () => {
    const data = twoChannels()
    data.channelSyncs = {
      yt: { platform: "yt", posts: [{ platform: "yt", externalId: "main", matchConfidence: 0 }] },
    } as unknown as StudioDataFile["channelSyncs"]
    linkYouTubeChannelVideo(data, { profileId: "kmvsd", videoId: "main", projectId: "other" }, ENV)

    const post = data.channelSyncs?.yt?.posts[0] as DetectedChannelPost
    expect(post).toMatchObject({ matchedProjectId: "other", linkedManually: true })
    expect(data.youtubeSync?.videos[0].matchedProjectId).toBe("other")
  })
})

describe("listYouTubeChannelPosts", () => {
  test("lists one channel's videos as posts, and nothing before its first sync", () => {
    const data = twoChannels()
    const posts = listYouTubeChannelPosts(data, "kmvsd-motion", ENV)
    expect(posts.map((p) => p.externalId)).toEqual(["old", "live"])
    expect(posts[1]).toMatchObject({ platform: "yt", views: 101, matchedProjectId: "ep04" })
    expect(listYouTubeChannelPosts(data, "never-synced", ENV)).toEqual([])
  })
})

describe("syncs keep manual links", () => {
  test("an inactive channel's manual link takes the project over from another video", () => {
    const data = twoChannels()
    const manual = [video("live", 120, { matchedProjectId: "ep04", matchConfidence: 1, linkedManually: true })]
    const updated = applyMatchedVideosToProjects(data, manual, {
      active: false,
      otherChannelVideoIds: new Set(["old"]),
      source: "youtube-api",
    })
    expect(updated).toEqual(["ep04"])
    expect(data.overrides.ep04.performance?.yt).toMatchObject({ externalId: "live", views: 120 })
  })

  test("re-syncing the same video never lowers its counts", () => {
    const data = twoChannels()
    writeYouTubeVideoToProject(data, "ep04", video("old", 10), "youtube-api")
    expect(data.overrides.ep04.performance?.yt?.views).toBe(900)
  })
})

describe("findYouTubeChannelProfile", () => {
  test("finds known profiles by normalized id and nothing else", () => {
    const root = mkdtempSync(join(tmpdir(), "yt-links-"))
    const tutorial = join(root, "examples", "tutorial")
    mkdirSync(tutorial, { recursive: true })
    writeFileSync(join(tutorial, ".youtube-token.kmvsd-motion.json"), "{}")
    const data = { overrides: {} } as unknown as StudioDataFile

    expect(findYouTubeChannelProfile(root, data, "KMVSD-Motion", ENV)?.profileId).toBe("kmvsd-motion")
    expect(findYouTubeChannelProfile(root, data, "kmvsd", ENV)?.active).toBe(true)
    expect(findYouTubeChannelProfile(root, data, "stranger", ENV)).toBeUndefined()
    expect(findYouTubeChannelProfile(root, data, "../etc", ENV)).toBeUndefined()
  })
})

describe("markYouTubeVideoImported", () => {
  test("links like a manual link, labelled as an import", () => {
    const data = twoChannels()
    markYouTubeVideoImported(data, { profileId: "kmvsd", videoId: "main", projectId: "fresh" }, ENV)
    expect(stored(data, "kmvsd", "main")).toMatchObject({
      matchedProjectId: "fresh",
      matchReason: IMPORTED_FROM_YOUTUBE_REASON,
      linkedManually: true,
    })
    expect(data.overrides.fresh.performance?.yt?.externalId).toBe("main")
  })
})

describe("the platform-level YouTube link route uses the same link path", () => {
  const savedChannel = process.env.REMOTION_YOUTUBE_CHANNEL
  afterEach(() => {
    if (savedChannel === undefined) delete process.env.REMOTION_YOUTUBE_CHANNEL
    else process.env.REMOTION_YOUTUBE_CHANNEL = savedChannel
  })

  function tempContext(): StudioContext {
    const repoRoot = mkdtempSync(join(tmpdir(), "yt-link-route-"))
    for (const dir of ["studio", "projects", "examples/tutorial/public", "examples/tutorial/src/videos"]) {
      mkdirSync(join(repoRoot, dir), { recursive: true })
    }
    return {
      studioDir: join(repoRoot, "studio"),
      repoRoot,
      tutorialRoot: join(repoRoot, "examples", "tutorial"),
      publicDir: join(repoRoot, "examples", "tutorial", "public"),
      fontsDir: join(repoRoot, "examples", "tutorial", "public"),
      dataPath: join(repoRoot, "studio", ".studio-data.json"),
      host: "127.0.0.1",
      port: 4310,
      getClientJs: async () => "",
      getTikTokRedirectUri: () => "",
      getGoogleDriveRedirectUri: () => "",
      getMetaRedirectUri: () => "",
      eventBus: {} as StudioEventBus,
      autoSync: {
        getStatus: () => ({
          sseClients: 0,
          workspaceWatch: { enabled: false, running: false, watchedDirs: 0 },
          socialSync: { enabled: false, running: false },
          creditsSync: { enabled: false, running: false },
          cloudPull: { enabled: false, running: false },
        }),
        notifyStateChanged: () => {},
      } as unknown as StudioAutoSyncController,
    }
  }

  async function post(ctx: StudioContext, path: string, body: unknown): Promise<Response> {
    const url = new URL(`http://127.0.0.1:4310${path}`)
    const req = new Request(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Studio-Request": "1" },
      body: JSON.stringify(body),
    })
    const res = await handleChannelRoutes(req, url, ctx)
    if (!res) throw new Error(`Expected handleChannelRoutes to handle ${path}`)
    return res
  }

  test("linking on channel B, then on the active channel, leaves one video linked", async () => {
    process.env.REMOTION_YOUTUBE_CHANNEL = "kmvsd"
    const ctx = tempContext()
    const data = twoChannels()
    saveStudioData(ctx.dataPath, { ...DEFAULT_STUDIO_DATA, ...data } as StudioDataFile)

    const onB = await post(ctx, "/api/channels/yt/profiles/kmvsd-motion/link", { externalId: "live", projectId: "ep04" })
    expect(onB.status).toBe(200)
    expect(((await onB.json()) as { profileId: string }).profileId).toBe("kmvsd-motion")

    const onActive = await post(ctx, "/api/channels/yt/link", { externalId: "main", projectId: "ep04" })
    expect(onActive.status).toBe(200)

    const saved = loadStudioData(ctx.dataPath)
    // Saved as JSON, so a cleared link has no matchedProjectId key at all.
    expect(stored(saved, "kmvsd-motion", "live")?.matchedProjectId).toBeUndefined()
    expect(stored(saved, "kmvsd-motion", "live")?.linkedManually).toBe(false)
    expect(stored(saved, "kmvsd", "main")).toMatchObject({ matchedProjectId: "ep04", linkedManually: true })
    expect(saved.overrides.ep04.performance?.yt).toMatchObject({ externalId: "main", views: 5 })
  })

  test("YouTube videos cannot be added by URL", async () => {
    const ctx = tempContext()
    saveStudioData(ctx.dataPath, { ...DEFAULT_STUDIO_DATA, ...twoChannels() } as StudioDataFile)
    const res = await post(ctx, "/api/channels/yt/add-post", { url: "https://youtu.be/abc" })
    expect(res.status).toBe(400)
    expect(((await res.json()) as { error: string }).error).toContain("channel sync")
  })

  test("unknown channels and videos are 404s", async () => {
    process.env.REMOTION_YOUTUBE_CHANNEL = "kmvsd"
    const ctx = tempContext()
    saveStudioData(ctx.dataPath, { ...DEFAULT_STUDIO_DATA, ...twoChannels() } as StudioDataFile)

    expect((await post(ctx, "/api/channels/yt/profiles/stranger/link", { externalId: "x", projectId: null })).status).toBe(404)
    expect((await post(ctx, "/api/channels/yt/profiles/kmvsd/link", { externalId: "nope", projectId: null })).status).toBe(404)
    expect((await post(ctx, "/api/channels/yt/link", { externalId: "nope", projectId: null })).status).toBe(404)
  })
})
