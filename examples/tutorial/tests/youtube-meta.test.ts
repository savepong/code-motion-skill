import { afterEach, describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { buildPlatformArgs } from "../scripts/schedule-social"
import { appendBrandFooter, parseArgs } from "../scripts/social-utils"
import { cleanTitleForCover, inferBadgeFromTitle, resolveThumbnailAiPlatform } from "../scripts/thumbnail"
import {
  computeTierProgress,
  formatDelta,
  parseIsoDurationSec,
  renderMarkdownTracker,
  renderProgressBar,
  YPP_TIERS,
} from "../scripts/track-youtube"
import {
  buildYouTubeCaptionMultipart,
  buildYouTubeSections,
  buildYouTubeUploadUrl,
  captionLanguageDisplayName,
  descriptionHasSections,
  formatSectionTimestamp,
  injectSectionsIntoDescription,
  isRawFrameStillPath,
  mergeYouTubeLocalizations,
  normalizeCaptionLanguage,
  normalizeYouTubeChannelProfile,
  parseCliCaptionSpecs,
  parseSectionTimestamp,
  resolveYouTubeCaptionTracks,
  resolveYouTubeChannelProfile,
  resolveYouTubeLocalizations,
  resolveYouTubeSections,
  resolveYouTubeThumbnailPath,
  resolveYouTubeTokenPath,
} from "../scripts/youtube-meta"
import {
  buildDefaultTargetLangs,
  extractJsonObject,
  parseSrtCues,
  serializeSrtCues,
} from "../scripts/localize-youtube"
import { isEntertainmentProject } from "../src/lib/thumbnailOverlay"

const tempDirs: string[] = []

function makeTempDir() {
  const dir = mkdtempSync(join(tmpdir(), "cm-yt-meta-"))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    rmSync(dir, { recursive: true, force: true })
  }
})

describe("YouTube Sections (Video Chapters)", () => {
  test("parses numeric seconds, M:SS, and H:MM:SS timestamps", () => {
    expect(parseSectionTimestamp(0)).toBe(0)
    expect(parseSectionTimestamp(95.8)).toBe(95)
    expect(parseSectionTimestamp("1:30")).toBe(90)
    expect(parseSectionTimestamp("03:45")).toBe(225)
    expect(parseSectionTimestamp("1:02:05")).toBe(3725)
    expect(() => parseSectionTimestamp("bad")).toThrow()
    expect(() => parseSectionTimestamp("1:75")).toThrow()
  })

  test("formats M:SS and H:MM:SS cleanly", () => {
    expect(formatSectionTimestamp(0)).toBe("0:00")
    expect(formatSectionTimestamp(90)).toBe("1:30")
    expect(formatSectionTimestamp(1625)).toBe("27:05")
    expect(formatSectionTimestamp(3665)).toBe("1:01:05")
    expect(formatSectionTimestamp(90, true)).toBe("0:01:30")
  })

  test("validates YouTube chapter requirements (>=3, starts at 0:00, >=10s each)", () => {
    const valid = buildYouTubeSections(
      [
        { start: 0, title: "เปิดเรื่อง" },
        { start: "1:30", title: "บทที่ 1 เจ็ดปีที่ไม่ได้ข้ามฝั่ง" },
        { start: 215, title: "บทที่ 2 สมุดระดับน้ำของพ่อ" },
      ],
      { durationSec: 340 }
    )
    expect(valid.validForYouTube).toBe(true)
    expect(valid.warnings).toEqual([])
    expect(valid.formattedBlock).toBe(
      "0:00 เปิดเรื่อง\n1:30 บทที่ 1 เจ็ดปีที่ไม่ได้ข้ามฝั่ง\n3:35 บทที่ 2 สมุดระดับน้ำของพ่อ"
    )

    const tooFew = buildYouTubeSections([
      { start: 0, title: "Intro" },
      { start: 30, title: "Outro" },
    ])
    expect(tooFew.validForYouTube).toBe(false)
    expect(tooFew.warnings.some((w) => w.includes("at least 3"))).toBe(true)

    const shortChapter = buildYouTubeSections(
      [
        { start: 0, title: "Intro" },
        { start: 5, title: "Part 1" },
        { start: 30, title: "Part 2" },
      ],
      { durationSec: 60 }
    )
    expect(shortChapter.validForYouTube).toBe(false)
    expect(shortChapter.warnings.some((w) => w.includes("under 10 seconds"))).toBe(true)
  })

  test("injects sections before trailing hashtags without duplicating existing chapters", () => {
    const block = "0:00 เปิดเรื่อง\n1:30 บทที่ 1\n3:35 บทที่ 2"
    const desc = "เรื่องย่อหนังใหญ่\n\n#ท่าเรือที่ไม่มีในแผนที่ #แอนิเมชัน"
    const injected = injectSectionsIntoDescription(desc, block, { heading: "สารบัญตอน:" })
    expect(injected.injected).toBe(true)
    expect(injected.description).toBe(
      "เรื่องย่อหนังใหญ่\n\nสารบัญตอน:\n0:00 เปิดเรื่อง\n1:30 บทที่ 1\n3:35 บทที่ 2\n\n#ท่าเรือที่ไม่มีในแผนที่ #แอนิเมชัน"
    )
    expect(descriptionHasSections(injected.description)).toBe(true)

    // Calling again should be a no-op
    const again = injectSectionsIntoDescription(injected.description, block)
    expect(again.injected).toBe(false)
    expect(again.description).toBe(injected.description)
  })

  test("resolves sections from social.json, CLI --sections file, or narration.json", () => {
    const dir = makeTempDir()
    const root = join(dir, "root")
    const proj = join(dir, "proj")
    mkdirSync(join(proj, "out"), { recursive: true })
    mkdirSync(root, { recursive: true })

    // Narration fallback
    writeFileSync(
      join(proj, "narration.json"),
      JSON.stringify({
        duration: 120,
        beats: [
          { start: 0.5, text: "a", chapter: "Intro" },
          { start: 40, text: "b", chapter: "Middle" },
          { start: 80, text: "c", chapter: "Ending" },
        ],
      })
    )
    const fromNarration = resolveYouTubeSections({ id: "demo", root, projectDir: proj })
    expect(fromNarration.validForYouTube).toBe(true)
    expect(fromNarration.sections.map((s) => `${s.timestamp} ${s.title}`)).toEqual([
      "0:00 Intro",
      "0:40 Middle",
      "1:20 Ending",
    ])

    // Explicit JSON file wins over narration
    const secFile = join(proj, "sections.json")
    writeFileSync(
      secFile,
      JSON.stringify({
        sections: [
          { start: "0:00", title: "Prologue" },
          { start: "2:00", title: "Chapter 1" },
          { start: "4:00", title: "Chapter 2" },
        ],
      })
    )
    const fromFile = resolveYouTubeSections({
      id: "demo",
      root,
      projectDir: proj,
      sectionsFileFlag: "sections.json",
    })
    expect(fromFile.sections[0]!.title).toBe("Prologue")
  })
})

describe("YouTube Multi-Language Closed Captions (CC)", () => {
  test("normalizes BCP-47 language codes and maps display names", () => {
    expect(normalizeCaptionLanguage("TH")).toBe("th")
    expect(normalizeCaptionLanguage("en_us")).toBe("en-US")
    expect(normalizeCaptionLanguage("zh_hans")).toBe("zh-Hans")
    expect(captionLanguageDisplayName("th")).toBe("ไทย")
    expect(captionLanguageDisplayName("en")).toBe("English")
    expect(captionLanguageDisplayName("ja")).toBe("日本語")
    expect(captionLanguageDisplayName("zh-Hans")).toBe("中文（简体）")
    expect(captionLanguageDisplayName("en", "English (Director CC)")).toBe("English (Director CC)")
  })

  test("parses repeated and comma-separated --cc CLI flags", () => {
    const specs = parseCliCaptionSpecs([
      "saphan-nam",
      "--cc",
      "th:out/saphan-nam.th.srt,en:out/saphan-nam.en.srt:English CC",
      "--cc=ja:out/saphan-nam.ja.vtt",
    ])
    expect(specs).toEqual([
      { lang: "th", file: "out/saphan-nam.th.srt", name: undefined },
      { lang: "en", file: "out/saphan-nam.en.srt", name: "English CC" },
      { lang: "ja", file: "out/saphan-nam.ja.vtt", name: undefined },
    ])
  })

  test("auto-discovers multi-language .srt, .vtt, and -captions.json tracks and deduplicates", () => {
    const dir = makeTempDir()
    const root = join(dir, "root")
    const proj = join(dir, "proj")
    mkdirSync(join(proj, "out"), { recursive: true })
    mkdirSync(join(root, "public"), { recursive: true })

    const srtSample = "1\n00:00:00,000 --> 00:00:02,000\nสวัสดี\n"
    const enSrt = "1\n00:00:00,000 --> 00:00:02,000\nHello\n"
    const jaVtt = "WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nこんにちは\n"
    const koJson = JSON.stringify({
      locale: "ko-KR",
      words: [{ word: "안녕하세요", start: 0, end: 1.5 }],
    })

    writeFileSync(join(proj, "out", "movie.th.srt"), srtSample)
    writeFileSync(join(proj, "out", "movie.en.srt"), enSrt)
    writeFileSync(join(proj, "out", "movie-ja.vtt"), jaVtt)
    writeFileSync(join(proj, "movie-ko-captions.json"), koJson)
    // Should NOT be mistaken for a language code
    writeFileSync(join(proj, "out", "movie-vertical.srt"), srtSample)

    const tracks = resolveYouTubeCaptionTracks({
      id: "movie",
      root,
      projectDir: proj,
      defaultLanguage: "th",
    })

    expect(tracks.map((t) => t.lang)).toEqual(["th", "en", "ja", "ko"])
    expect(tracks.find((t) => t.lang === "ja")!.format).toBe("vtt")
    expect(tracks.find((t) => t.lang === "ko")!.format).toBe("srt")
    expect(tracks.find((t) => t.lang === "ko")!.content).toContain("안녕하세요")

    // Filtering by --cc-langs
    const filtered = resolveYouTubeCaptionTracks({
      id: "movie",
      root,
      projectDir: proj,
      defaultLanguage: "th",
      filterLangs: ["th", "en"],
    })
    expect(filtered.map((t) => t.lang)).toEqual(["th", "en"])
  })

  test("builds multipart/related caption upload payload and forwards flags in schedule-social", () => {
    const mp = buildYouTubeCaptionMultipart("abc123", {
      lang: "en",
      name: "English",
      isDraft: false,
      content: "1\n00:00:00,000 --> 00:00:02,000\nHello",
      format: "srt",
      sourceLabel: "out/movie.en.srt",
    })
    expect(mp.contentType).toContain("multipart/related; boundary=")
    expect(mp.body).toContain('"videoId":"abc123"')
    expect(mp.body).toContain('"language":"en"')
    expect(mp.body).toContain('"name":"English"')
    expect(mp.body).toContain("Hello")

    const ytArgs = buildPlatformArgs("yt", {
      dryRun: true,
      landscape: true,
      sections: "sections.json",
      ccSpecs: ["th:out/m.th.srt", "en:out/m.en.srt"],
      ccLangs: "th,en",
    })
    expect(ytArgs).toContain("--sections")
    expect(ytArgs).toContain("sections.json")
    expect(ytArgs).toContain("--cc")
    expect(ytArgs).toContain("th:out/m.th.srt")
    expect(ytArgs).toContain("--cc-langs")
    expect(ytArgs).toContain("th,en")
  })
})

describe("High-CTR Thumbnails & Multi-Channel YouTube Routing", () => {
  test("prefers generated -thumb.png over stale raw -0.png frames in social.json", () => {
    const dir = makeTempDir()
    const proj = join(dir, "isan-ghost-ep01")
    mkdirSync(join(proj, "out"), { recursive: true })
    writeFileSync(join(proj, "out", "isan-ghost-ep01-0.png"), "raw-frame")
    writeFileSync(join(proj, "out", "isan-ghost-ep01-thumb.png"), "high-ctr-thumb")

    expect(isRawFrameStillPath("out/isan-ghost-ep01-0.png")).toBe(true)
    expect(isRawFrameStillPath("out/isan-ghost-ep01-thumb.png")).toBe(false)

    const resolved = resolveYouTubeThumbnailPath({
      projectDir: proj,
      id: "isan-ghost-ep01",
      configThumbnail: "out/isan-ghost-ep01-0.png",
    })
    expect(resolved.path).toBe(join(proj, "out", "isan-ghost-ep01-thumb.png"))
    expect(resolved.source).toBe("generated-thumb")
    expect(resolved.isRawFrame).toBe(false)
    expect(resolved.warning).toContain("Preferred high-CTR")

    // Falls back to raw frame with warning when -thumb.png hasn't been rendered yet
    rmSync(join(proj, "out", "isan-ghost-ep01-thumb.png"))
    const fallback = resolveYouTubeThumbnailPath({
      projectDir: proj,
      id: "isan-ghost-ep01",
      configThumbnail: "out/isan-ghost-ep01-0.png",
    })
    expect(fallback.path).toBe(join(proj, "out", "isan-ghost-ep01-0.png"))
    expect(fallback.source).toBe("config-raw-frame")
    expect(fallback.isRawFrame).toBe(true)
    expect(fallback.warning).toContain("bun run thumbnail")
  })

  test("extracts punchy cover headlines, auto EP badges, and hides AI badge on entertainment projects", () => {
    expect(inferBadgeFromTitle("3 กฎงานศพอีสาน | เงาอีสาน EP.01 สายสิญจน์ขาด")).toBe("EP.01")
    expect(cleanTitleForCover("เงาอีสาน EP.01: สายสิญจน์ขาด — 3 กฎงานศพ | The Broken Thread #shorts")).toBe("สายสิญจน์ขาด")
    expect(cleanTitleForCover("**ลองใช้งาน Agent Browser CLI** #shorts", 24).length).toBeLessThanOrEqual(24)

    expect(isEntertainmentProject("isan-ghost-ep01")).toBe(true)
    expect(isEntertainmentProject("horoscope-2027-ep01")).toBe(true)
    expect(isEntertainmentProject("flutter-2026")).toBe(false)

    expect(resolveThumbnailAiPlatform({ id: "isan-ghost-ep01" })).toBe("none")
    expect(resolveThumbnailAiPlatform({ id: "isan-ghost-ep01", cliFlag: "gemini" })).toBe("gemini")
    expect(resolveThumbnailAiPlatform({ id: "flutter-2026", configAiPlatform: "none" })).toBe("none")
    expect(resolveThumbnailAiPlatform({ id: "flutter-2026", configAiPlatform: false })).toBe("none")
    expect(resolveThumbnailAiPlatform({ id: "isan-ghost-ep01", configAiPlatform: { id: "claude", name: "Claude" } })).toBe(
      "claude"
    )
  })

  test("routes multi-channel YouTube profiles generically and supports --no-notify", () => {
    expect(normalizeYouTubeChannelProfile(undefined)).toBe("default")
    expect(normalizeYouTubeChannelProfile("main")).toBe("default")
    expect(normalizeYouTubeChannelProfile("motion")).toBe("motion")
    expect(normalizeYouTubeChannelProfile("@demo.motion")).toBe("demo-motion")
    expect(() => normalizeYouTubeChannelProfile("../evil")).toThrow()

    const motionProfile = resolveYouTubeChannelProfile("demo-motion", {
      REMOTION_YOUTUBE_DEMO_MOTION_HANDLE: "@demo.motion",
      REMOTION_TIKTOK_HANDLE: "@demo.motion",
    })
    expect(motionProfile.id).toBe("demo-motion")
    expect(motionProfile.handle).toBe("@demo.motion")
    expect(motionProfile.url).toBe("https://www.youtube.com/@demo.motion")
    expect(motionProfile.alignedTikTok).toBe("@demo.motion")
    expect(motionProfile.tokenFileName).toBe(".youtube-token.demo-motion.json")

    const defaultProfile = resolveYouTubeChannelProfile(undefined, {})
    expect(defaultProfile.id).toBe("default")
    expect(defaultProfile.handle).toBe("")
    expect(defaultProfile.url).toBe("")
    expect(defaultProfile.tokenFileName).toBe(".youtube-token.json")
    expect(resolveYouTubeTokenPath("/tmp/root", "demo-motion", {})).toBe("/tmp/root/.youtube-token.demo-motion.json")

    expect(buildYouTubeUploadUrl()).toBe(
      "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet%2Cstatus"
    )
    expect(buildYouTubeUploadUrl({ notifySubscribers: false })).toContain("notifySubscribers=false")

    // Footer links align to user's configured channel and suppress #buildwith when aiPlatform is "none"
    const prevTt = process.env.REMOTION_TIKTOK_HANDLE
    const prevTtUrl = process.env.REMOTION_TIKTOK_URL
    const prevYtAlt = process.env.REMOTION_YOUTUBE_DEMO_MOTION_HANDLE
    try {
      process.env.REMOTION_TIKTOK_HANDLE = "@demo.motion"
      process.env.REMOTION_TIKTOK_URL = "https://www.tiktok.com/@demo.motion"
      process.env.REMOTION_YOUTUBE_DEMO_MOTION_HANDLE = "@demo.motion"
      const footer = appendBrandFooter("เรื่องผีพื้นบ้าน", "youtube", {
        youtubeChannel: "demo-motion",
        aiPlatform: "none",
      })
      expect(footer).toContain("https://www.youtube.com/@demo.motion")
      expect(footer).toContain("https://www.tiktok.com/@demo.motion")
      expect(footer).not.toMatch(/#buildwith/i)
    } finally {
      if (prevTt === undefined) delete process.env.REMOTION_TIKTOK_HANDLE
      else process.env.REMOTION_TIKTOK_HANDLE = prevTt
      if (prevTtUrl === undefined) delete process.env.REMOTION_TIKTOK_URL
      else process.env.REMOTION_TIKTOK_URL = prevTtUrl
      if (prevYtAlt === undefined) delete process.env.REMOTION_YOUTUBE_DEMO_MOTION_HANDLE
      else process.env.REMOTION_YOUTUBE_DEMO_MOTION_HANDLE = prevYtAlt
    }

    // CLI boolean parsing + schedule-social forwarding
    const parsed = parseArgs(["isan-ghost-ep01", "--channel", "demo-motion", "--no-notify", "--dry-run"])
    expect(parsed.positional).toEqual(["isan-ghost-ep01"])
    expect(parsed.flags.channel).toBe("demo-motion")
    expect(parsed.flags["no-notify"]).toBe(true)

    const forwarded = buildPlatformArgs("yt", {
      dryRun: true,
      channel: "demo-motion",
      noNotify: true,
    })
    expect(forwarded).toContain("--channel")
    expect(forwarded).toContain("demo-motion")
    expect(forwarded).toContain("--no-notify")
  })

  test("computes YPP Tier 1 & Tier 2 monetization eligibility and renders tracker markdown", () => {
    expect(parseIsoDurationSec("PT1M45S")).toBe(105)
    expect(parseIsoDurationSec("PT36S")).toBe(36)
    expect(parseIsoDurationSec("PT1H2M3S")).toBe(3723)
    expect(parseIsoDurationSec("P0D")).toBe(0)

    const early = computeTierProgress(
      { subscribers: 120, publicUploads90d: 4, publicShortsViews90d: 50_000, publicWatchHours365d: 25 },
      YPP_TIERS.fanFunding
    )
    expect(early.eligible).toBe(false)
    expect(early.subscribersPct).toBe(24)
    expect(early.subscribersRemaining).toBe(380)
    expect(early.uploads90dPct).toBe(100)

    const eligibleTier2 = computeTierProgress(
      { subscribers: 1_200, publicUploads90d: 5, publicShortsViews90d: 10_500_000, publicWatchHours365d: 100 },
      YPP_TIERS.adRevenue
    )
    expect(eligibleTier2.eligible).toBe(true)
    expect(eligibleTier2.subscribersRemaining).toBe(0)

    expect(renderProgressBar(50, 10)).toBe("[█████░░░░░] 50.0%")
    expect(formatDelta(12, undefined)).toBe("baseline")
    expect(formatDelta(15, 12)).toBe("+3")
    expect(formatDelta(10, 12)).toBe("-2")

    const md = renderMarkdownTracker({
      updatedAt: "2026-12-06T11:00:00Z",
      channels: {
        "demo-motion": [
          {
            timestamp: "2026-12-06T11:00:00Z",
            channelProfile: "demo-motion",
            channelId: "UC_DEMO_CHANNEL_000001",
            title: "Demo Motion",
            handle: "@demo.motion",
            subscribers: 12,
            totalViews: 500,
            totalPublicVideos: 1,
            scheduledVideos: 9,
            publicUploads90d: 1,
            publicShortsViews90d: 500,
            publicLongFormViews90d: 0,
            publicWatchHours365d: null,
            watchHoursSource: "unavailable",
            tier1: early,
            tier2: eligibleTier2,
            topRecentVideos: [],
          },
        ],
      },
    })
    expect(md).toContain("Demo Motion")
    expect(md).toContain("@demo.motion")
    expect(md).toContain("Monetization Eligibility (YPP)")
  })
})

describe("YouTube Multi-Language Localizations (Global Audience)", () => {
  test("buildYouTubeUploadUrl includes localizations part only when present", () => {
    expect(buildYouTubeUploadUrl()).toContain("part=snippet%2Cstatus")
    expect(buildYouTubeUploadUrl({ hasLocalizations: false })).not.toContain("localizations")
    expect(buildYouTubeUploadUrl({ hasLocalizations: true })).toContain("part=snippet%2Cstatus%2Clocalizations")
    expect(buildYouTubeUploadUrl({ hasLocalizations: true, notifySubscribers: false })).toContain("notifySubscribers=false")
  })

  test("resolves localizations from narration-<lang>.json, social.json, and --localize-file with clamping & filtering", () => {
    const dir = makeTempDir()
    writeFileSync(
      join(dir, "narration-ja.json"),
      JSON.stringify({ social: { title: "1台のサーバーで4.4億ドル損失 #shorts", description: "日本語解説" } })
    )
    writeFileSync(
      join(dir, "extra-locs.json"),
      JSON.stringify({
        localizations: {
          pt_br: { title: "O bug de US$ 440M em 45 minutos #shorts", description: "Resumo em português" },
        },
      })
    )

    const longTitle = "A".repeat(120)
    const res = resolveYouTubeLocalizations({
      projectDir: dir,
      defaultLanguage: "en",
      defaultTitle: "How 1 Server Lost $440M #shorts",
      defaultDescription: "Default English description",
      configLocalizations: {
        en: { title: "How 1 Server Lost $440M #shorts", description: "Default English description" },
        es: { title: longTitle, description: "Resumen en español" },
      },
      localizeFileFlag: "extra-locs.json",
    })

    expect(res.languages).toEqual(["es", "ja", "pt-BR"])
    expect(res.localizations["ja"]?.title).toBe("1台のサーバーで4.4億ドル損失 #shorts")
    expect(res.localizations["pt-BR"]?.title).toBe("O bug de US$ 440M em 45 minutos #shorts")
    expect(res.localizations["es"]?.title.length).toBeLessThanOrEqual(100)
    expect(res.warnings.some((w) => w.includes('Localization "es" title exceeded 100'))).toBe(true)

    const filtered = resolveYouTubeLocalizations({
      projectDir: dir,
      defaultLanguage: "en",
      configLocalizations: {
        es: { title: "Título ES", description: "Desc ES" },
        th: { title: "ชื่อภาษาไทย", description: "คำอธิบาย" },
      },
      filterLocales: ["th"],
    })
    expect(filtered.languages).toEqual(["th"])
  })

  test("mergeYouTubeLocalizations preserves existing languages while updating new ones", () => {
    const merged = mergeYouTubeLocalizations(
      {
        ja: { title: "Old JA", description: "Old JA desc" },
        fr: { title: "Keep FR", description: "Keep FR desc" },
      },
      {
        ja: { title: "New JA", description: "New JA desc" },
        es: { title: "Add ES", description: "Add ES desc" },
      }
    )
    expect(Object.keys(merged).sort()).toEqual(["es", "fr", "ja"])
    expect(merged.fr.title).toBe("Keep FR")
    expect(merged.ja.title).toBe("New JA")
    expect(merged.es.title).toBe("Add ES")
  })

  test("localize-youtube helpers build target languages, round-trip SRT cues, and extract JSON", () => {
    expect(buildDefaultTargetLangs("en")).toEqual(["th", "es", "pt", "ja", "id", "ko"])
    expect(buildDefaultTargetLangs("th")).toEqual(["en", "es", "pt", "ja", "id", "ko"])
    expect(buildDefaultTargetLangs("en", "en,ja,pt_br,ja")).toEqual(["ja", "pt-BR"])

    const srt = "1\n00:00:00,000 --> 00:00:02,500\nOne forgotten server.\n\n2\n00:00:02,600 --> 00:00:05,000\n440 million dollars gone.\n"
    const cues = parseSrtCues(srt)
    expect(cues).toHaveLength(2)
    expect(cues[0]?.timing).toBe("00:00:00,000 --> 00:00:02,500")
    expect(serializeSrtCues(cues)).toBe(srt)

    expect(extractJsonObject('```json\n{"es":{"title":"Hola"}}\n```')).toEqual({ es: { title: "Hola" } })
  })

  test("regression: excludes defaultLanguage even when description differs, ignores narration-old.json, validates langs, and parses new boolean flags", () => {
    const dir = makeTempDir()
    writeFileSync(
      join(dir, "narration-old.json"),
      JSON.stringify({ social: { title: "Old backup", description: "Should be ignored" } })
    )
    writeFileSync(
      join(dir, "narration-en.json"),
      JSON.stringify({ social: { title: "Different EN title", description: "Different EN desc" } })
    )
    const res = resolveYouTubeLocalizations({
      projectDir: dir,
      defaultLanguage: "en",
      defaultTitle: "Primary EN title",
      defaultDescription: "Primary EN desc + Brand Footer + Provenance",
      configLocalizations: {
        en: { title: "Primary EN title", description: "Primary EN desc without footer" },
        ja: { title: "日本語タイトル", description: "日本語説明" },
      },
    })
    expect(res.languages).toEqual(["ja"])
    expect(res.localizations["old"]).toBeUndefined()
    expect(res.localizations["en"]).toBeUndefined()

    // Path traversal or invalid language codes in buildDefaultTargetLangs must throw
    expect(() => buildDefaultTargetLangs("en", "../evil")).toThrow(/Invalid language code/)

    // extractJsonObject handles triple backticks inside translated description strings
    expect(
      extractJsonObject('{"es":{"title":"Código","description":"Ejemplo:\\n```ts\\nconst x = 1\\n```"}}')
    ).toEqual({
      es: { title: "Código", description: "Ejemplo:\n```ts\nconst x = 1\n```" },
    })

    // All new boolean CLI flags placed before <projectId> must NOT swallow <projectId>
    for (const flag of [
      "--no-provenance",
      "--no-localizations",
      "--allow-duplicate",
      "--backfill-ledger",
      "--no-oembed",
      "--with-srt",
      "--no-fallback",
    ]) {
      const parsed = parseArgs([flag, "my-proj"])
      expect(parsed.positional).toEqual(["my-proj"])
      expect(parsed.flags[flag.slice(2)]).toBe(true)
    }

    // schedule-social forwards new policy, TV, and localization flags
    const ytArgs = buildPlatformArgs("yt", {
      tv: true,
      synthetic: true,
      noProvenance: true,
      allowDuplicate: true,
      skipPolicy: true,
      locales: "es,ja",
    })
    expect(ytArgs).toContain("--tv")
    expect(ytArgs).toContain("--synthetic")
    expect(ytArgs).toContain("--no-provenance")
    expect(ytArgs).toContain("--allow-duplicate")
    expect(ytArgs).toContain("--skip-policy")
    expect(ytArgs).toContain("--locales")
    expect(ytArgs).toContain("es,ja")

    const ttArgs = buildPlatformArgs("tt", {
      aigc: true,
      brandOrganic: true,
      skipPolicy: true,
    })
    expect(ttArgs).toEqual(["--aigc", "--brand-organic", "--skip-policy"])
  })
})
