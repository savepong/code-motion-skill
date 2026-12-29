import { describe, expect, test } from "bun:test"
import type { MetricSnapshot } from "../lib/types"
import { viewsAtAge } from "../lib/velocity"
import {
  buildSubscriberHistory,
  describeAnalyticsFailure,
  YouTubeAnalyticsError,
  parseIsoDurationSec,
  parseYouTubeAnalyticsReport,
} from "../lib/youtube"

const CH = "UCRge0nzBmaUWtd7Jw0Ifd2Q"
const OTHER = "UCxxxxxxxxxxxxxxxxxxxxxx"

describe("parseIsoDurationSec", () => {
  test("reads Shorts and long-form durations", () => {
    expect(parseIsoDurationSec("PT27S")).toBe(27)
    expect(parseIsoDurationSec("PT1M31S")).toBe(91)
    expect(parseIsoDurationSec("PT1H2M3S")).toBe(3723)
    expect(parseIsoDurationSec("P1DT1S")).toBe(86401)
  })

  test("returns undefined for missing or malformed values", () => {
    expect(parseIsoDurationSec(undefined)).toBeUndefined()
    expect(parseIsoDurationSec("")).toBeUndefined()
    expect(parseIsoDurationSec("PT")).toBeUndefined()
    expect(parseIsoDurationSec("1:31")).toBeUndefined()
  })
})

describe("parseYouTubeAnalyticsReport", () => {
  test("maps rows by column name, whatever the column order", () => {
    const map = parseYouTubeAnalyticsReport({
      columnHeaders: [
        { name: "video" },
        { name: "views" },
        { name: "averageViewPercentage" },
        { name: "averageViewDuration" },
        { name: "subscribersGained" },
      ],
      rows: [
        ["BGAXnFnTnLQ", 1337, 71.234, 65, 4],
        ["oDgQ14UQRYc", 15, 12, 9, 0],
      ],
    })
    expect(map.get("BGAXnFnTnLQ")).toEqual({ avgViewDurationSec: 65, avgWatchPercent: 71.2, subscribersGained: 4 })
    expect(map.get("oDgQ14UQRYc")?.avgWatchPercent).toBe(12)
  })

  test("returns an empty map for an empty or video-less report", () => {
    expect(parseYouTubeAnalyticsReport({}).size).toBe(0)
    expect(parseYouTubeAnalyticsReport({ columnHeaders: [{ name: "day" }], rows: [["2026-12-01"]] }).size).toBe(0)
  })
})

describe("buildSubscriberHistory", () => {
  const at = "2026-12-14T00:00:00.000Z"

  test("tags new points with the channel and skips unchanged counts", () => {
    const h1 = buildSubscriberHistory([], undefined, CH, 16, at)
    expect(h1).toEqual([{ at, count: 16, channelId: CH }])
    expect(buildSubscriberHistory(h1, CH, CH, 16, "2026-12-15T00:00:00.000Z")).toEqual(h1)
  })

  test("drops another channel's points, tagged or legacy, when the channel changes", () => {
    const prev = [
      { at: "2026-12-05T00:00:00.000Z", count: 445 },
      { at: "2026-12-06T00:00:00.000Z", count: 446, channelId: OTHER },
    ]
    expect(buildSubscriberHistory(prev, OTHER, CH, 2, at)).toEqual([{ at, count: 2, channelId: CH }])
  })

  test("keeps legacy untagged points when the channel is unchanged", () => {
    const prev = [{ at: "2026-12-08T00:00:00.000Z", count: 10 }]
    expect(buildSubscriberHistory(prev, CH, CH, 16, at)).toHaveLength(2)
  })
})

describe("viewsAtAge", () => {
  const pub = "2026-12-08T05:00:00.000Z"
  const snap = (hoursAfter: number, views: number, platform: "yt" | "tt" = "yt"): MetricSnapshot => ({
    at: new Date(Date.parse(pub) + hoursAfter * 3_600_000).toISOString(),
    platform,
    views,
    likes: 0,
    comments: 0,
    shares: 0,
    saves: 0,
    followersGained: 0,
  })

  test("interpolates between the snapshots around the target age", () => {
    expect(viewsAtAge([snap(24, 800), snap(72, 1200)], "yt", pub, 48)).toBe(1000)
  })

  test("interpolates from zero views at publish when the first snapshot is later", () => {
    expect(viewsAtAge([snap(96, 1000)], "yt", pub, 48)).toBe(500)
  })

  test("returns null when the age has not been observed yet, or there is no publish date", () => {
    expect(viewsAtAge([snap(10, 300)], "yt", pub, 48)).toBeNull()
    expect(viewsAtAge([snap(60, 300)], "yt", undefined, 48)).toBeNull()
  })

  test("ignores other platforms' snapshots", () => {
    expect(viewsAtAge([snap(48, 999, "tt")], "yt", pub, 48)).toBeNull()
  })
})

describe("resolveYouTubeTokenPath", () => {
  test("prefers the channel profile token when it exists, else the legacy file", async () => {
    const { mkdtempSync, mkdirSync, writeFileSync } = await import("node:fs")
    const { join } = await import("node:path")
    const { tmpdir } = await import("node:os")
    const { resolveYouTubeTokenPath } = await import("../lib/metrics")
    const root = mkdtempSync(join(tmpdir(), "yt-token-"))
    const tutorial = join(root, "examples", "tutorial")
    mkdirSync(tutorial, { recursive: true })
    const prev = process.env.REMOTION_YOUTUBE_CHANNEL
    try {
      process.env.REMOTION_YOUTUBE_CHANNEL = "kmvsd-motion"
      expect(resolveYouTubeTokenPath(root)).toBe(join(tutorial, ".youtube-token.json"))
      writeFileSync(join(tutorial, ".youtube-token.kmvsd-motion.json"), "{}")
      expect(resolveYouTubeTokenPath(root)).toBe(join(tutorial, ".youtube-token.kmvsd-motion.json"))
      process.env.REMOTION_YOUTUBE_CHANNEL = "../escape"
      expect(resolveYouTubeTokenPath(root)).toBe(join(tutorial, ".youtube-token.json"))
    } finally {
      if (prev === undefined) delete process.env.REMOTION_YOUTUBE_CHANNEL
      else process.env.REMOTION_YOUTUBE_CHANNEL = prev
    }
  })
})

describe("describeAnalyticsFailure", () => {
  test("passes Google's reason through and suggests re-auth only for 401", () => {
    const disabled = describeAnalyticsFailure(new YouTubeAnalyticsError(403, "YouTube Analytics API has not been used in project 1"))
    expect(disabled).toContain("HTTP 403: YouTube Analytics API has not been used")
    expect(disabled).not.toContain("re-authorize")
    expect(describeAnalyticsFailure(new YouTubeAnalyticsError(401))).toContain("re-authorize")
  })
})
