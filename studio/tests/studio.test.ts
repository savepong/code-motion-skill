import { describe, expect, test } from "bun:test"
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { buildGrowthReport } from "../lib/advisor"
import { buildStudioClientBundle } from "../lib/bundler"
import {
  buildLocalTtsBaseUrl,
  buildLocalTtsChildEnv,
  getLocalTtsStatus,
  deleteLocalTtsVoice,
  getLocalTtsStatusSync,
  isAllowedLocalTtsPreviewModel,
  isLocalTtsInstalled,
  isValidLocalTtsVoiceName,
  listLocalTtsVoices,
  probeLocalTtsHealth,
  resolveDefaultLocalTtsPort,
  resolveLocalTtsPaths,
  resolveLocalTtsVoiceAudio,
  sanitizeLocalTtsVoiceName,
  saveLocalTtsVoice,
  saveLocalTtsVoiceAsync,
  startLocalTtsServer,
  stopLocalTtsServer,
  stopLocalTtsServerAsync,
  updateLocalTtsVoiceTranscript,
} from "../lib/local-tts"
import {
  buildMonthGrid,
  buildWeekGrid,
  combineLocalDateAndTime,
  computeWeeklyCadence,
  formatShortSlotLabel,
  getProjectCalendarSlot,
  splitIsoToLocalDateTime,
} from "../lib/calendar"
import {
  resolveProjectDir,
  syncProjectAssetsToPublic,
} from "../../examples/tutorial/scripts/project-paths"
import {
  buildIntegrationChecks,
  getCloudCredentialsStatus,
  getCloudSecretsPath,
  isSafeSyncRelPath,
  pullCloudSync,
  pushCloudSync,
  saveCloudSecrets,
  saveGoogleDriveClientCredentials,
  testCloudStorageConnection,
  validateCloudEndpoint,
  validateLocalMirrorDir,
} from "../lib/cloud-sync"
import {
  buildGoogleDriveAuthorizeUrl,
  deleteGoogleDriveToken,
  extractGoogleDriveFolderId,
  generateGoogleCodeChallenge,
  generateGoogleCodeVerifier,
  getGoogleDriveAuthStatus,
  writeGoogleDriveToken,
} from "../lib/google-drive"
import { buildCommandArgs, parseJobProgressLine, startEngineJob } from "../lib/jobs"
import { buildRemotionStudioUrl, getRemotionStudioStatusSync } from "../lib/remotion-studio"
import {
  isAllowedFontPath,
  isAllowedHostHeader,
  isAllowedMediaPath,
  isAllowedPromptFilePath,
  isAllowedPublicAssetPath,
  isAllowedStyleGalleryAssetPath,
  isPrivateOrLoopbackHost,
  isSafeHttpUrl,
  parseByteRange,
  resolveUniqueProjectId,
  sanitizeGoalsPatch,
  sanitizeIdeaSuggestion,
  sanitizeProjectPatch,
  validateMutatingRequest,
} from "../lib/server-helpers"
import {
  backfillProjectCostArtifacts,
  buildCostSummary,
  buildVideoCostArtifact,
  calculateProjectCost,
  COST_RATE_PRESETS,
  DEFAULT_COST_RATES,
  formatCurrency,
  sanitizeCostRates,
} from "../lib/cost"
import {
  computeTokenEventCostUsd,
  extractAnthropicUsage,
  extractGeminiUsage,
  extractOpenAiUsage,
  importLocalAgentSessions,
} from "../lib/tokens"
import { extractYouTubeVideoId, MetricsImportError, parseMetricsImport } from "../lib/metrics"
import { scanAllProjects, slugifyProjectId } from "../lib/scanner"
import {
  extractExternalPostId,
  getAllChannelSyncStates,
  matchChannelPostsToProjects,
  normalizeChannelHandle,
  syncTikTokApi,
  updateChannelProfileState,
} from "../lib/social-sync"
import {
  matchYouTubeVideosToProjects,
  normalizeYouTubeHandle,
  parseCompactCount,
  parseYouTubeRssXml,
  syncYouTubeChannel,
} from "../lib/youtube"
import {
  buildServiceBudgetSummary,
  DEFAULT_SERVICE_BUDGET_SETTINGS,
  sanitizeServiceBudgetSettings,
  syncLiveServiceCredits,
} from "../lib/services-budget"
import {
  applySyncedPostStatus,
  DEFAULT_CLOUD_SYNC_CONFIG,
  DEFAULT_STUDIO_DATA,
  deleteCustomServiceBudget,
  deleteDraftProject,
  loadStudioData,
  recordCloudSyncRun,
  sanitizeStudioSettings,
  saveStudioData,
  updateCostRates,
  updateServiceBudgetSettings,
  updateStudioSettings,
  upsertPlatformPerformance,
  upsertProjectCost,
  upsertProjectOverride,
  upsertServiceBudgetItem,
  withStudioDataLock,
} from "../lib/store"
import { REVIEW_CHECKLIST_COUNT, REVIEW_CHECKLIST_KEYS } from "../lib/types"

const REPO_ROOT = resolve(import.meta.dir, "../..")

describe("code-motion Studio scanner & analytics", () => {
  test("auto-scans local projects/ and canonical examples with accurate metadata", () => {
    const data = structuredClone(DEFAULT_STUDIO_DATA)
    const projects = scanAllProjects(REPO_ROOT, data)

    expect(projects.length).toBeGreaterThanOrEqual(4)
    // Shared asset directories should never appear as video cards
    expect(projects.some((p) => p.id.endsWith("-shared"))).toBe(false)

    const tutorial = projects.find((p) => p.id === "tutorial")
    expect(tutorial).toBeDefined()
    expect(tutorial?.source).toBe("canonical")
    expect(tutorial?.style).toBe("manga")

    // Check a Wave E local project if present
    const knightV2 = projects.find((p) => p.id === "knight-capital-bug-v2")
    if (knightV2) {
      expect(knightV2.style).toBe("wireframe")
      expect(knightV2.wave).toBe("Wave E")
      expect(knightV2.media.mp4s.length).toBeGreaterThan(0)
      expect(knightV2.status).toBe("ready-to-review")
      expect(knightV2.capabilities.lintStatus).toBe("pass")
    }

    // Local project status should match whether rendered MP4s exist
    const pqc = projects.find((p) => p.id === "pqc-readiness")
    if (pqc) {
      expect(pqc.status).toBe(pqc.media.mp4s.length > 0 ? "ready-to-review" : "in-progress")
      expect(pqc.capabilities.hasStoryboard).toBe(true)
    }

    // Storyboard-only projects should deterministically infer as in-progress
    const tmpRepo = mkdtempSync(join(tmpdir(), "cm-scan-sb-"))
    try {
      const sbProj = join(tmpRepo, "projects", "storyboard-only-demo")
      mkdirSync(sbProj, { recursive: true })
      writeFileSync(join(sbProj, "storyboard.html"), "<html><body>Storyboard</body></html>")
      writeFileSync(join(sbProj, "visuals.js"), "window.VIDEOS = {}")
      const scanned = scanAllProjects(tmpRepo, structuredClone(DEFAULT_STUDIO_DATA))
      const sb = scanned.find((p) => p.id === "storyboard-only-demo")
      expect(sb).toBeDefined()
      expect(sb?.status).toBe("in-progress")
      expect(sb?.capabilities.hasStoryboard).toBe(true)
      expect(sb?.media.mp4s.length).toBe(0)
    } finally {
      rmSync(tmpRepo, { recursive: true, force: true })
    }
  })

  test("store tracks draft creation, workflow moves, performance snapshots, and deletion", () => {
    const data = structuredClone(DEFAULT_STUDIO_DATA)
    const id = slugifyProjectId("Mars Orbiter $125M Bug!")
    expect(id).toBe("mars-orbiter-125m-bug")

    upsertProjectOverride(data, id, {
      title: "Mars Orbiter $125M Bug",
      status: "draft",
      style: "wireframe",
      isDraftOnly: true,
    })
    expect(data.overrides[id]?.status).toBe("draft")

    upsertPlatformPerformance(data, id, "tt", {
      views: 15000,
      likes: 1200,
      comments: 95,
      shares: 210,
      saves: 340,
      followersGained: 240,
      avgWatchPercent: 83.2,
    })

    expect(data.overrides[id]?.performance?.tt?.views).toBe(15000)
    expect(data.overrides[id]?.snapshots?.length).toBe(1)

    const deleted = deleteDraftProject(data, id)
    expect(deleted).toBe(true)
    expect(data.overrides[id]).toBeUndefined()
  })

  test("extracts YouTube video IDs and parses CSV/JSON imports", () => {
    expect(extractYouTubeVideoId("https://www.youtube.com/shorts/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ")
    expect(extractYouTubeVideoId("https://youtu.be/dQw4w9WgXcQ?t=12")).toBe("dQw4w9WgXcQ")
    expect(extractYouTubeVideoId("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ")
    expect(extractYouTubeVideoId("dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ")
    expect(extractYouTubeVideoId("not-a-valid-id")).toBeNull()

    const csv = [
      "projectId,platform,views,likes,comments,shares,saves,followersGained,avgWatchPercent,ctrPercent",
      "knight-capital-bug-v2,yt,12000,900,80,120,150,180,81.5,7.2",
      "demo-motion-intro,tiktok,20000,1500,110,300,400,40,48.0,",
    ].join("\n")

    const rows = parseMetricsImport(csv)
    expect(rows.length).toBe(2)
    expect(rows[0].platform).toBe("yt")
    expect(rows[0].metrics.views).toBe(12000)
    expect(rows[1].platform).toBe("tt")
    expect(rows[1].metrics.followersGained).toBe(40)
  })

  test("growth advisor diagnoses conversion leaks, style winners, remakes, and ideas", () => {
    const data = structuredClone(DEFAULT_STUDIO_DATA)
    upsertPlatformPerformance(data, "knight-capital-bug-v2", "yt", {
      views: 12000,
      likes: 950,
      comments: 110,
      shares: 180,
      saves: 240,
      followersGained: 192,
      avgWatchPercent: 82.0,
      ctrPercent: 7.5,
    })
    upsertPlatformPerformance(data, "demo-motion-intro", "tt", {
      views: 8000,
      likes: 400,
      comments: 20,
      shares: 15,
      saves: 30,
      followersGained: 12,
      avgWatchPercent: 46.0,
    })

    const projects = scanAllProjects(REPO_ROOT, data)
    const report = buildGrowthReport(REPO_ROOT, projects, data)

    expect(report.summary.totalViews).toBe(20000)
    expect(report.summary.totalFollowersGained).toBe(204)
    expect(report.actions.some((a) => a.id.startsWith("conv-leak-"))).toBe(true)
    expect(report.actions.some((a) => a.id.startsWith("retention-"))).toBe(true)
    expect(report.ideas.length).toBeGreaterThan(0)
    expect(report.optimalWindows.length).toBe(8)
  })

  test("YouTube auto-detector parses handles, compact counts, RSS XML, and matches local projects", () => {
    expect(normalizeYouTubeHandle("").handle).toBe("")
    expect(normalizeYouTubeHandle("").channelUrl).toBe("")
    expect(normalizeYouTubeHandle("https://www.youtube.com/@AcmeChannel").handle).toBe("@AcmeChannel")
    expect(normalizeYouTubeHandle("AcmeChannel").channelUrl).toBe("https://www.youtube.com/@AcmeChannel")
    expect(parseCompactCount("445 subscribers")).toBe(445)
    expect(parseCompactCount("1.4K views")).toBe(1400)
    expect(parseCompactCount("2.5M")).toBe(2500000)

    const sampleXml = `<feed>
      <entry>
        <yt:videoId>wRR6j88nmKE</yt:videoId>
        <title>How a zipper actually locks</title>
        <published>2026-10-24T05:57:43+00:00</published>
        <media:group>
          <media:description>Each tooth has a bump on top and a hollow underneath.</media:description>
          <media:community>
            <media:starRating count="18" />
            <media:statistics views="1374" />
          </media:community>
        </media:group>
      </entry>
      <entry>
        <yt:videoId>K2Er_XFVJvc</yt:videoId>
        <title>Why Thailand Floods Every Decade #shorts</title>
        <published>2026-10-25T08:23:21+00:00</published>
        <media:group>
          <media:description>Why does Thailand face devastating floods again and again?</media:description>
          <media:community>
            <media:starRating count="4" />
            <media:statistics views="592" />
          </media:community>
        </media:group>
      </entry>
    </feed>`

    const parsed = parseYouTubeRssXml(sampleXml)
    expect(parsed.length).toBe(2)
    expect(parsed[0].views).toBe(1374)
    expect(parsed[0].likes).toBe(18)
    expect(parsed[1].isShort).toBe(true)

    const projects = scanAllProjects(REPO_ROOT, structuredClone(DEFAULT_STUDIO_DATA))
    const matched = matchYouTubeVideosToProjects(parsed, projects)
    if (projects.some((p) => p.id === "zipper-loop")) {
      expect(matched[0].matchedProjectId).toBe("zipper-loop")
    }
    if (projects.some((p) => p.id === "thailand-flood-loop")) {
      expect(matched[1].matchedProjectId).toBe("thailand-flood-loop")
    }
  })

  test("multi-channel hub handles TikTok, Instagram, and Facebook profiles, post IDs, and matching", async () => {
    const data = structuredClone(DEFAULT_STUDIO_DATA)
    const channels = getAllChannelSyncStates(REPO_ROOT, data)

    const expectedYt = process.env.REMOTION_YOUTUBE_HANDLE?.trim() || ""
    const expectedTt = process.env.REMOTION_TIKTOK_HANDLE?.trim() || ""
    const expectedIg = process.env.REMOTION_INSTAGRAM_HANDLE?.trim() || ""
    const expectedFb = process.env.REMOTION_FACEBOOK_HANDLE?.trim() || ""

    expect(channels.yt.handle).toBe(expectedYt)
    expect(channels.tt.handle).toBe(expectedTt)
    expect(channels.ig.handle).toBe(expectedIg)
    expect(channels.fb.handle).toBe(expectedFb)

    // Verify clean empty defaults when no workspace .env overrides are set (no personal account leakage)
    const savedEnv = {
      // Unset the active channel profile too, so no REMOTION_YOUTUBE_<PROFILE>_* handle applies.
      REMOTION_YOUTUBE_CHANNEL: process.env.REMOTION_YOUTUBE_CHANNEL,
      REMOTION_YOUTUBE_URL: process.env.REMOTION_YOUTUBE_URL,
      REMOTION_YOUTUBE_HANDLE: process.env.REMOTION_YOUTUBE_HANDLE,
      REMOTION_TIKTOK_HANDLE: process.env.REMOTION_TIKTOK_HANDLE,
      REMOTION_TIKTOK_URL: process.env.REMOTION_TIKTOK_URL,
      REMOTION_INSTAGRAM_HANDLE: process.env.REMOTION_INSTAGRAM_HANDLE,
      REMOTION_INSTAGRAM_URL: process.env.REMOTION_INSTAGRAM_URL,
      REMOTION_FACEBOOK_HANDLE: process.env.REMOTION_FACEBOOK_HANDLE,
      REMOTION_FACEBOOK_URL: process.env.REMOTION_FACEBOOK_URL,
    }
    const cleanRepo = mkdtempSync(join(tmpdir(), "cm-chan-defaults-"))
    try {
      for (const k of Object.keys(savedEnv)) delete process.env[k]
      const defaultChannels = getAllChannelSyncStates(cleanRepo, structuredClone(DEFAULT_STUDIO_DATA))
      expect(defaultChannels.yt.handle).toBe("")
      expect(defaultChannels.yt.profileUrl).toBe("")
      expect(defaultChannels.tt.handle).toBe("")
      expect(defaultChannels.tt.profileUrl).toBe("")
      expect(defaultChannels.ig.handle).toBe("")
      expect(defaultChannels.ig.profileUrl).toBe("")
      expect(defaultChannels.fb.handle).toBe("")
      expect(defaultChannels.fb.profileUrl).toBe("")

      // Unconfigured YouTube sync refuses to sync a hardcoded account
      await expect(
        syncYouTubeChannel(cleanRepo, [], structuredClone(DEFAULT_STUDIO_DATA))
      ).rejects.toThrow(/No YouTube channel configured/)

      // When a user sets their own .env handles, Studio surfaces only theirs
      process.env.REMOTION_YOUTUBE_HANDLE = "@userstudio"
      process.env.REMOTION_TIKTOK_HANDLE = "@user.motion"
      process.env.REMOTION_INSTAGRAM_HANDLE = "@user.ig"
      process.env.REMOTION_FACEBOOK_HANDLE = "user.page"
      const userChannels = getAllChannelSyncStates(cleanRepo, structuredClone(DEFAULT_STUDIO_DATA))
      expect(userChannels.yt.handle).toBe("@userstudio")
      expect(userChannels.tt.handle).toBe("@user.motion")
      expect(userChannels.ig.handle).toBe("@user.ig")
      expect(userChannels.fb.handle).toBe("user.page")
    } finally {
      for (const [k, v] of Object.entries(savedEnv)) {
        if (v === undefined) delete process.env[k]
        else process.env[k] = v
      }
      rmSync(cleanRepo, { recursive: true, force: true })
    }

    expect(normalizeChannelHandle("tt", "demo.motion", REPO_ROOT).profileUrl).toBe(
      "https://www.tiktok.com/@demo.motion"
    )
    expect(normalizeChannelHandle("ig", "https://www.instagram.com/demo.creator/", REPO_ROOT).handle).toBe(
      "@demo.creator"
    )
    expect(extractExternalPostId("tt", "https://www.tiktok.com/@demo.motion/video/7445123456789012345")).toBe(
      "7445123456789012345"
    )
    expect(extractExternalPostId("ig", "https://www.instagram.com/reel/DD123AbCdEf/")).toBe(
      "DD123AbCdEf"
    )
    expect(extractExternalPostId("fb", "https://www.facebook.com/reel/987654321012345")).toBe(
      "987654321012345"
    )

    const updatedTt = updateChannelProfileState(REPO_ROOT, "tt", data, { followerCount: 320 })
    expect(updatedTt.followerCount).toBe(320)
    expect(updatedTt.followerHistory.length).toBe(1)

    // Updating YT profile via Save Profile keeps legacy youtubeSync handle/url in sync
    data.youtubeSync = {
      handle: "@OldChannel",
      channelUrl: "https://www.youtube.com/@OldChannel",
      videos: [],
      subscriberHistory: [],
    }
    const updatedYt = updateChannelProfileState(REPO_ROOT, "yt", data, {
      handleOrUrl: "@NewUserChannel",
    })
    expect(updatedYt.handle).toBe("@NewUserChannel")
    expect(data.youtubeSync.handle).toBe("@NewUserChannel")
    expect(data.youtubeSync.channelUrl).toBe("https://www.youtube.com/@NewUserChannel")

    const projects = scanAllProjects(REPO_ROOT, data)
    const matched = matchChannelPostsToProjects(
      "tt",
      [
        {
          platform: "tt",
          externalId: "7445123456789012345",
          title: "How 1 Forgotten Server Lost $440M in 45 Minutes Knight Capital",
          url: "https://www.tiktok.com/@demo.motion/video/7445123456789012345",
          views: 14500,
          likes: 1120,
          comments: 95,
          shares: 210,
          saves: 330,
          source: "tiktok-api",
          matchConfidence: 0,
        },
      ],
      projects
    )
    if (projects.some((p) => p.id === "knight-capital-bug-v2" || p.id === "knight-capital-bug")) {
      expect(matched[0].matchedProjectId).toMatch(/^knight-capital-bug/)
    }
  })

  test("calculates itemized video costs across TTS, music, AI tokens, render, custom items, and modes", () => {
    const emptyTotals = {
      views: 10000,
      likes: 800,
      comments: 60,
      shares: 120,
      saves: 200,
      followersGained: 100,
      engagementRate: 11.8,
      followersPer1k: 10,
      avgWatchPercent: 80,
      avgCtrPercent: 6.5,
      platformsPublished: ["yt" as const],
    }

    // ElevenLabs v3 (1.0x) + Flash (0.5x) mixed cast + Suno music + 2 MP4s + custom ad boost
    const full = calculateProjectCost({
      signals: {
        narrationSpecs: [
          {
            engine: "elevenlabs",
            elevenlabs: { model: "eleven_v3" },
            cast: {
              fast: { engine: "elevenlabs", elevenlabs: { model: "eleven_flash_v2_5" } },
              free: { engine: "edge" },
            },
            beats: [
              { text: "a".repeat(1000) }, // 1000 chars @ $0.20 = $0.20
              { speaker: "fast", text: "b".repeat(1000) }, // 1000 chars @ $0.10 = $0.10
              { speaker: "free", text: "c".repeat(500) }, // 500 chars @ $0.00 = $0.00
            ],
          },
        ],
        hasVoice: true,
        hasScore: true,
        hasMusicMp3: true,
        hasLyrics: true,
        authoredChars: 16000,
        detectedAiPlatform: "gemini",
      },
      durationSec: 60,
      fps: 60,
      mp4s: [
        { name: "v-vertical.mp4", relPath: "projects/v/out/v-vertical.mp4", aspect: "9:16", sizeMB: 25, updatedAt: new Date().toISOString() },
        { name: "v.mp4", relPath: "projects/v/out/v.mp4", aspect: "16:9", sizeMB: 30, updatedAt: new Date().toISOString() },
      ],
      totals: emptyTotals,
      rates: DEFAULT_COST_RATES,
      override: {
        voiceRuns: 2,
        customItems: [{ id: "ad1", label: "TikTok Promote", category: "ads", amountUsd: 5.0 }],
      },
    })

    expect(full.voiceChars).toBe(2500)
    expect(full.voiceoverUsd).toBeCloseTo(0.6, 4) // ($0.20 + $0.10) * 2 runs
    expect(full.musicProvider).toBe("suno")
    expect(full.musicUsd).toBeCloseTo(0.05, 4)
    expect(full.renderedFrames).toBe(7200)
    expect(full.renderUsd).toBeCloseTo(0.036, 4)
    expect(full.aiUsd).toBeGreaterThan(0)
    expect(full.customUsd).toBe(5)
    expect(full.totalUsd).toBeCloseTo(full.fullTotalUsd, 4)
    expect(full.apiOnlyUsd).toBeCloseTo(0.6 + 0.05 + 5.0, 4)
    expect(full.costPer1kViewsUsd).toBeCloseTo((full.totalUsd / 10000) * 1000, 4)
    expect(full.costPerFollowerUsd).toBeCloseTo(full.totalUsd / 100, 4)

    // Paid Starter defaults cover Paxa ($0.01/1K), Gemini ($0.015/1K), GCP Chirp 3 ($0.03/1K), & OpenAI TTS ($0.015/1K)
    const paidTts = calculateProjectCost({
      signals: {
        narrationSpecs: [
          {
            engine: "paxa",
            cast: {
              gem: { engine: "gemini" },
              gcp: { engine: "gcp" },
              oa: { engine: "openai" },
              loc: { engine: "local" },
            },
            beats: [
              { text: "ก".repeat(1000) }, // 1000 chars @ $0.01 = $0.01
              { speaker: "gem", text: "a".repeat(1000) }, // 1000 chars @ $0.015 = $0.015
              { speaker: "gcp", text: "ข".repeat(1000) }, // 1000 chars @ $0.03 = $0.03
              { speaker: "oa", text: "b".repeat(1000) }, // 1000 chars @ $0.015 = $0.015
              { speaker: "loc", text: "ค".repeat(1000) }, // 1000 chars @ $0.00 = $0.00
            ],
          },
        ],
        hasVoice: true,
        hasScore: true,
        hasMusicMp3: false,
        hasLyrics: false,
        authoredChars: 0,
      },
      durationSec: 60,
      fps: 60,
      mp4s: [],
      totals: emptyTotals,
      rates: { ...DEFAULT_COST_RATES, mode: "api-only" },
    })
    expect(paidTts.voiceoverUsd).toBeCloseTo(0.07, 4)
    expect(paidTts.apiOnlyUsd).toBeCloseTo(0.07, 4)

    // Forced local TTS engine produces $0 voiceover cost even on legacy signal fallback
    const localLegacy = calculateProjectCost({
      signals: {
        narrationSpecs: [],
        hasVoice: true,
        hasScore: false,
        hasMusicMp3: false,
        hasLyrics: false,
        authoredChars: 0,
      },
      durationSec: 30,
      fps: 60,
      mp4s: [],
      totals: emptyTotals,
      rates: { ...DEFAULT_COST_RATES, mode: "api-only" },
      override: { voiceEngine: "local" },
    })
    expect(localLegacy.voiceoverUsd).toBe(0)
    expect(localLegacy.voiceEngine).toBe("local")

    // sanitizeCostRates preserves & clamps gcpPer1kChars and openaiTtsPer1kChars
    const sanitizedTtsRates = sanitizeCostRates({ gcpPer1kChars: 0.045, openaiTtsPer1kChars: -5 })
    expect(sanitizedTtsRates.gcpPer1kChars).toBe(0.045)
    expect(sanitizedTtsRates.openaiTtsPer1kChars).toBe(DEFAULT_COST_RATES.openaiTtsPer1kChars)

    expect(COST_RATE_PRESETS.map((p) => p.id)).toEqual([
      "paid-starter-lean",
      "paid-starter-pro",
      "free-local",
    ])
    expect(COST_RATE_PRESETS.find((p) => p.id === "paid-starter-lean")?.rates.gcpPer1kChars).toBe(0)
    expect(COST_RATE_PRESETS.find((p) => p.id === "paid-starter-pro")?.rates.gcpPer1kChars).toBe(0.03)

    // Switching to api-only mode excludes estimated AI tokens & local render
    const apiOnly = calculateProjectCost({
      signals: {
        narrationSpecs: [{ engine: "elevenlabs", elevenlabs: { model: "eleven_v3" }, beats: [{ text: "x".repeat(1000) }] }],
        hasVoice: true,
        hasScore: true,
        hasMusicMp3: false,
        hasLyrics: false,
        authoredChars: 16000,
      },
      durationSec: 60,
      fps: 60,
      mp4s: [
        { name: "v.mp4", relPath: "projects/v/out/v.mp4", aspect: "16:9", sizeMB: 20, updatedAt: new Date().toISOString() },
      ],
      totals: emptyTotals,
      rates: { ...DEFAULT_COST_RATES, mode: "api-only" },
    })

    expect(apiOnly.voiceoverUsd).toBeCloseTo(0.2, 4)
    expect(apiOnly.aiUsd).toBe(0)
    expect(apiOnly.renderUsd).toBe(0)
    expect(apiOnly.totalUsd).toBeCloseTo(0.2, 4)
    expect(apiOnly.fullTotalUsd).toBeGreaterThan(apiOnly.totalUsd)

    // Currency formatting
    expect(formatCurrency(1.5, { currency: "USD", thbPerUsd: 34.5 })).toBe("$1.50")
    expect(formatCurrency(1, { currency: "THB", thbPerUsd: 35 })).toBe("฿35.00")
    expect(formatCurrency(0, DEFAULT_COST_RATES, { zeroLabel: "FREE" })).toBe("FREE")
  })

  test("scans real workspace video costs, persists per-video overrides, and computes aggregate summary", () => {
    const data = structuredClone(DEFAULT_STUDIO_DATA)
    upsertProjectCost(data, "demo-motion-intro", {
      customItems: [{ id: "boost", label: "IG Boost", category: "ads", amountUsd: 3.5 }],
    })
    updateCostRates(data, { currency: "THB", thbPerUsd: 35 })

    const projects = scanAllProjects(REPO_ROOT, data)
    const report = buildGrowthReport(REPO_ROOT, projects, data)
    const summary = buildCostSummary(projects)

    expect(data.costRates.currency).toBe("THB")
    expect(report.costSummary.totalCostUsd).toBeCloseTo(summary.totalCostUsd, 4)
    expect(summary.totalCostUsd).toBeGreaterThan(0)

    const intro = projects.find((p) => p.id === "demo-motion-intro")
    if (intro) {
      expect(intro.cost.customUsd).toBe(3.5)
      expect(intro.cost.hasOverrides).toBe(true)
      if (intro.source !== "draft-only") {
        expect(intro.cost.musicProvider).toBe("acestep")
        expect(intro.cost.musicUsd).toBe(0)
      }
    }

    const ghost = projects.find((p) => p.id === "isan-ghost-ep01")
    if (ghost) {
      expect(ghost.cost.voiceEngine).toBe("elevenlabs")
      expect(ghost.cost.voiceoverUsd).toBeGreaterThan(0)
      const artifact = buildVideoCostArtifact(ghost, DEFAULT_COST_RATES)
      expect(artifact.schemaVersion).toBe(1)
      expect(artifact.totals.totalUsd).toBeCloseTo(ghost.cost.totalUsd, 4)
      expect(artifact.totals.apiOnlyUsd).toBeCloseTo(ghost.cost.apiOnlyUsd, 4)
    }

    // Verify any existing backfilled cost.json on disk is valid, and test backfill in a temp dir
    const diskProjects = projects.filter((p) => p.source !== "draft-only" && p.dirPath)
    for (const p of diskProjects) {
      const costPath = join(REPO_ROOT, p.dirPath!, "cost.json")
      if (!existsSync(costPath)) continue
      const parsed = JSON.parse(readFileSync(costPath, "utf8"))
      expect(parsed.id).toBe(p.id)
      expect(typeof parsed.totals.fullTotalUsd).toBe("number")
      expect(typeof parsed.totals.apiOnlyUsd).toBe("number")
    }

    const tmpCostRepo = mkdtempSync(join(tmpdir(), "cm-cost-backfill-"))
    try {
      const sample = diskProjects[0]
      expect(sample).toBeDefined()
      if (sample) {
        const fakeDir = join(tmpCostRepo, "projects", sample.id)
        mkdirSync(fakeDir, { recursive: true })
        const fakeProj = { ...sample, source: "local" as const, dirPath: `projects/${sample.id}` }
        const res = backfillProjectCostArtifacts(tmpCostRepo, [fakeProj], DEFAULT_COST_RATES)
        expect(res.written.length).toBe(1)
        const writtenPath = join(fakeDir, "cost.json")
        expect(existsSync(writtenPath)).toBe(true)
        const parsed = JSON.parse(readFileSync(writtenPath, "utf8"))
        expect(parsed.id).toBe(sample.id)
        expect(typeof parsed.totals.fullTotalUsd).toBe("number")
        expect(typeof parsed.totals.apiOnlyUsd).toBe("number")
      }
    } finally {
      rmSync(tmpCostRepo, { recursive: true, force: true })
    }
  })

  test("tracks exact per-video token usage from API responses, model pricing, and local session imports", () => {
    // 1. Provider response extractors
    expect(
      extractGeminiUsage({
        usageMetadata: { promptTokenCount: 12000, cachedContentTokenCount: 4000, candidatesTokenCount: 3000 },
      })
    ).toEqual({ inputTokens: 8000, outputTokens: 3000, cachedInputTokens: 4000 })

    expect(
      extractAnthropicUsage({
        usage: { input_tokens: 5000, output_tokens: 2000, cache_read_input_tokens: 20000, cache_creation_input_tokens: 1000 },
      })
    ).toEqual({
      inputTokens: 5000,
      outputTokens: 2000,
      cachedInputTokens: 20000,
      cacheCreationTokens: 1000,
    })

    expect(
      extractOpenAiUsage({
        usage: {
          prompt_tokens: 10000,
          completion_tokens: 2500,
          prompt_tokens_details: { cached_tokens: 3000 },
        },
      })
    ).toEqual({ inputTokens: 7000, outputTokens: 2500, cachedInputTokens: 3000 })

    // 2. Model-aware pricing
    const sonnetCost = computeTokenEventCostUsd(
      {
        model: "claude-sonnet-4-20250514",
        inputTokens: 100_000, // $0.30
        outputTokens: 20_000, // $0.30
        cachedInputTokens: 100_000, // $0.03
      },
      DEFAULT_COST_RATES
    )
    expect(sonnetCost).toBeCloseTo(0.63, 4)

    const flashCost = computeTokenEventCostUsd(
      {
        model: "gemini-2.5-flash",
        inputTokens: 100_000, // $0.03
        outputTokens: 20_000, // $0.05
        cachedInputTokens: 0,
      },
      DEFAULT_COST_RATES
    )
    expect(flashCost).toBeCloseTo(0.08, 4)

    // 3. Tracked events override artifact-size estimate & count as direct API spend
    const calc = calculateProjectCost({
      signals: {
        narrationSpecs: [],
        hasVoice: false,
        hasScore: true,
        hasMusicMp3: false,
        hasLyrics: false,
        authoredChars: 12_000,
        tokenEvents: [
          {
            id: "ev1",
            at: "2026-12-06T01:00:00.000Z",
            source: "api",
            stage: "generate",
            provider: "gemini",
            model: "gemini-2.5-flash",
            inputTokens: 100_000,
            outputTokens: 20_000,
            cachedInputTokens: 0,
          },
        ],
      },
      durationSec: 40,
      fps: 60,
      mp4s: [],
      totals: {
        views: 0,
        likes: 0,
        comments: 0,
        shares: 0,
        saves: 0,
        followersGained: 0,
        engagementRate: 0,
        followersPer1k: 0,
        avgWatchPercent: null,
        avgCtrPercent: null,
        platformsPublished: [],
      },
      rates: { ...DEFAULT_COST_RATES, mode: "api-only" },
    })

    expect(calc.tokenSource).toBe("tracked")
    expect(calc.inputTokens).toBe(100_000)
    expect(calc.outputTokens).toBe(20_000)
    expect(calc.totalTokens).toBe(120_000)
    expect(calc.aiUsd).toBeCloseTo(0.08, 4)
    expect(calc.apiOnlyUsd).toBeCloseTo(0.08, 4)
    expect(calc.totalUsd).toBeCloseTo(0.08, 4)

    // 4. Local Claude Code JSONL importer attributes turns touching projects/<id>/ idempotently
    const tmp = mkdtempSync(join(tmpdir(), "cm-tok-test-"))
    try {
      const fakeRepo = join(tmp, "repo")
      const projDir = join(fakeRepo, "projects", "demo-vid")
      mkdirSync(projDir, { recursive: true })
      const encoded = resolve(fakeRepo).replace(/[^a-zA-Z0-9]/g, "-")
      const claudeBase = join(tmp, "claude-projects")
      const claudeDir = join(claudeBase, encoded)
      mkdirSync(claudeDir, { recursive: true })

      const jsonl = [
        JSON.stringify({
          timestamp: "2026-12-06T01:10:00.000Z",
          message: { role: "user", content: "Edit projects/demo-vid/visuals.js" },
        }),
        JSON.stringify({
          timestamp: "2026-12-06T01:10:15.000Z",
          uuid: "msg-1",
          message: {
            id: "msg_01",
            role: "assistant",
            model: "claude-sonnet-4-20250514",
            usage: { input_tokens: 15000, output_tokens: 4000, cache_read_input_tokens: 30000 },
          },
        }),
      ].join("\n")
      writeFileSync(join(claudeDir, "sess-abc.jsonl"), jsonl + "\n", "utf8")

      const mockProjects = [
        { id: "demo-vid", source: "local" as const, dirPath: "projects/demo-vid" },
      ] as any

      const first = importLocalAgentSessions(fakeRepo, mockProjects, {
        sources: ["claude-code"],
        claudeDir: claudeBase,
      })
      expect(first.importedEvents).toBe(1)
      expect(first.affectedProjects).toEqual(["demo-vid"])
      expect(first.byProject["demo-vid"]?.inputTokens).toBe(15000)
      expect(first.byProject["demo-vid"]?.outputTokens).toBe(4000)

      // Second run must dedupe completely
      const second = importLocalAgentSessions(fakeRepo, mockProjects, {
        sources: ["claude-code"],
        claudeDir: claudeBase,
      })
      expect(second.importedEvents).toBe(0)
      expect(second.skippedDuplicates).toBe(1)
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })

  test("server security helpers block hidden files, secrets, traversal, and symlink escapes", () => {
    const tmp = mkdtempSync(join(tmpdir(), "cm-studio-sec-"))
    try {
      const repo = join(tmp, "repo")
      const projectsDir = join(repo, "projects", "demo", "out")
      const fontsDir = join(repo, "examples", "tutorial", "public", "fonts")
      mkdirSync(projectsDir, { recursive: true })
      mkdirSync(fontsDir, { recursive: true })

      const okMp4 = join(projectsDir, "demo.mp4")
      const okHtml = join(projectsDir, "storyboard.html")
      const blockedTs = join(repo, "examples", "tutorial", "scripts", "render.ts")
      const blockedJson = join(projectsDir, "social.json")
      const hiddenStudioData = join(repo, "projects", ".studio-data.json")
      const secretEnv = join(repo, "examples", "tutorial", ".env")
      const tokenFile = join(repo, "examples", "tutorial", "tiktok-token.json")
      const outsideSecret = join(tmp, "outside.txt")
      const escapedLink = join(projectsDir, "escape.mp4")
      const okFont = join(fontsDir, "test.woff2")
      const escapedFont = join(fontsDir, "escape.woff2")

      mkdirSync(join(repo, "examples", "tutorial", "scripts"), { recursive: true })
      writeFileSync(okMp4, "mp4")
      writeFileSync(okHtml, "<html></html>")
      writeFileSync(blockedTs, "console.log('src')")
      writeFileSync(blockedJson, "{}")
      writeFileSync(hiddenStudioData, "{}")
      writeFileSync(secretEnv, "SECRET=1")
      writeFileSync(tokenFile, "{}")
      writeFileSync(outsideSecret, "top-secret")
      writeFileSync(okFont, "woff2")
      symlinkSync(outsideSecret, escapedLink)
      symlinkSync(outsideSecret, escapedFont)

      expect(isAllowedMediaPath(repo, okMp4)).toBe(true)
      expect(isAllowedMediaPath(repo, okHtml)).toBe(true)
      expect(isAllowedMediaPath(repo, blockedTs)).toBe(false)
      expect(isAllowedMediaPath(repo, blockedJson)).toBe(false)
      expect(isAllowedMediaPath(repo, hiddenStudioData)).toBe(false)
      expect(isAllowedMediaPath(repo, secretEnv)).toBe(false)
      expect(isAllowedMediaPath(repo, tokenFile)).toBe(false)
      expect(isAllowedMediaPath(repo, join(repo, "projects", "..", "README.md"))).toBe(false)
      expect(isAllowedMediaPath(repo, escapedLink)).toBe(false)

      expect(isAllowedFontPath(fontsDir, okFont)).toBe(true)
      expect(isAllowedFontPath(fontsDir, join(fontsDir, ".hidden"))).toBe(false)
      expect(isAllowedFontPath(fontsDir, join(fontsDir, "..", "secret.txt"))).toBe(false)
      expect(isAllowedFontPath(fontsDir, escapedFont)).toBe(false)
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })

  test("parseByteRange and sanitizeProjectPatch validate HTTP ranges and project PATCH payloads", () => {
    expect(parseByteRange("bytes=0-99", 1000)).toEqual({ ok: true, start: 0, end: 99 })
    expect(parseByteRange("bytes=500-", 1000)).toEqual({ ok: true, start: 500, end: 999 })
    expect(parseByteRange("bytes=-200", 1000)).toEqual({ ok: true, start: 800, end: 999 })
    expect(parseByteRange("bytes=1000-1200", 1000)).toEqual({ ok: false })
    expect(parseByteRange("bytes=500-100", 1000)).toEqual({ ok: false })
    expect(parseByteRange("items=0-5", 1000)).toBeNull()

    const valid = sanitizeProjectPatch({
      status: "ready-to-review",
      notes: "Checked audio",
      priority: "high",
      checklist: {
        hook3s: true,
        syntheticDisclosureReviewed: true,
        originalVoiceAndScript: false,
        channelUnique: true,
        ignoredKey: true,
      } as any,
      isDraftOnly: true,
      arbitraryInjected: "nope",
    })
    expect(valid.ok).toBe(true)
    if (valid.ok) {
      expect(valid.patch.status).toBe("ready-to-review")
      expect(valid.patch.notes).toBe("Checked audio")
      expect(valid.patch.priority).toBe("high")
      expect(valid.patch.checklist).toEqual({
        hook3s: true,
        syntheticDisclosureReviewed: true,
        originalVoiceAndScript: false,
        channelUnique: true,
      })
      expect("isDraftOnly" in valid.patch).toBe(false)
      expect("arbitraryInjected" in valid.patch).toBe(false)
    }

    const badStatus = sanitizeProjectPatch({ status: "hacked" })
    expect(badStatus.ok).toBe(false)
    const badPriority = sanitizeProjectPatch({ priority: "urgent" })
    expect(badPriority.ok).toBe(false)
  })

  test("jobs buildCommandArgs covers engine actions and rejects unsafe project IDs", () => {
    expect(
      buildCommandArgs({ repoRoot: REPO_ROOT, projectId: "demo-vid", action: "render-vertical" }).args
    ).toEqual(["bun", "run", "render", "demo-vid-vertical"])
    expect(
      buildCommandArgs({ repoRoot: REPO_ROOT, projectId: "demo-vid", action: "tiktok-inbox" }).args
    ).toEqual(["bun", "run", "upload:tt", "demo-vid", "--inbox", "--non-interactive"])
    expect(
      buildCommandArgs({
        repoRoot: REPO_ROOT,
        projectId: "demo-vid",
        action: "generate",
        topic: "DNS",
        style: "blueprint",
        lang: "th",
        series: "net",
        episode: 2,
      }).args
    ).toEqual([
      "bun",
      "run",
      "generate",
      "--id",
      "demo-vid",
      "--topic",
      "DNS",
      "--style",
      "blueprint",
      "--lang",
      "th",
      "--series",
      "net",
      "--episode",
      "2",
    ])

    expect(() =>
      startEngineJob({ repoRoot: REPO_ROOT, projectId: "../evil", action: "stills" })
    ).toThrow(/Invalid project id/)
  })

  test("syncTikTokApi surfaces /v2/user/info/ auth failures instead of silently returning empty posts", async () => {
    const origFetch = globalThis.fetch
    try {
      globalThis.fetch = (async () =>
        new Response(JSON.stringify({ error: { code: "access_token_invalid", message: "Token expired" } }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        })) as unknown as typeof fetch

      await expect(
        syncTikTokApi("expired-token", new Set(["user.info.basic", "video.upload"]))
      ).rejects.toThrow(/TikTok user info error \(401\)/)
    } finally {
      globalThis.fetch = origFetch
    }
  })

  test("CSRF, Host, URL, goals, and unique project ID helpers enforce Studio API boundaries", () => {
    expect(isAllowedHostHeader("127.0.0.1:4310", "127.0.0.1", 4310)).toBe(true)
    expect(isAllowedHostHeader("localhost:4310", "127.0.0.1", 4310)).toBe(true)
    expect(isAllowedHostHeader("evil.example:4310", "127.0.0.1", 4310)).toBe(false)

    // Cross-origin simple POST (text/plain) must be rejected
    const csrfReq = new Request("http://127.0.0.1:4310/api/projects/demo/actions", {
      method: "POST",
      headers: {
        Host: "127.0.0.1:4310",
        Origin: "https://evil.example",
        "Content-Type": "text/plain",
      },
      body: JSON.stringify({ action: "tiktok-inbox" }),
    })
    expect(validateMutatingRequest(csrfReq, "127.0.0.1", 4310).ok).toBe(false)

    // Same-origin text/plain without X-Studio-Request or application/json is rejected
    const noHeaderReq = new Request("http://127.0.0.1:4310/api/projects/demo/actions", {
      method: "POST",
      headers: {
        Host: "127.0.0.1:4310",
        Origin: "http://127.0.0.1:4310",
        "Content-Type": "text/plain",
      },
      body: "{}",
    })
    expect(validateMutatingRequest(noHeaderReq, "127.0.0.1", 4310).ok).toBe(false)

    // Valid Studio UI request passes
    const validReq = new Request("http://127.0.0.1:4310/api/projects/demo/actions", {
      method: "POST",
      headers: {
        Host: "127.0.0.1:4310",
        Origin: "http://127.0.0.1:4310",
        "Content-Type": "application/json",
        "X-Studio-Request": "1",
      },
      body: "{}",
    })
    expect(validateMutatingRequest(validReq, "127.0.0.1", 4310)).toEqual({ ok: true })

    // URL scheme validation
    expect(isSafeHttpUrl("https://www.tiktok.com/@demo.motion/video/123")).toBe(true)
    expect(isSafeHttpUrl("http://localhost:4310/test")).toBe(true)
    expect(isSafeHttpUrl("javascript:alert(1)")).toBe(false)
    expect(isSafeHttpUrl("data:text/html,<script>alert(1)</script>")).toBe(false)

    // Goals sanitization
    const goodGoals = sanitizeGoalsPatch({
      targetFollowers: 25000,
      weeklyUploadsTarget: 5,
      primaryNiche: "Explainers",
      targetAudience: "th",
      injected: "ignored",
    })
    expect(goodGoals.ok).toBe(true)
    if (goodGoals.ok) {
      expect(goodGoals.patch).toEqual({
        targetFollowers: 25000,
        weeklyUploadsTarget: 5,
        primaryNiche: "Explainers",
        targetAudience: "th",
      })
    }
    expect(sanitizeGoalsPatch({ targetFollowers: -5 }).ok).toBe(false)
    expect(sanitizeGoalsPatch({ targetAudience: "mars" }).ok).toBe(false)

    // Unique project ID avoids clobbering existing projects on import
    const existing = new Set(["tutorial", "tutorial-abc123"])
    expect(resolveUniqueProjectId("new-vid", existing, "xyz999")).toBe("new-vid")
    expect(resolveUniqueProjectId("tutorial", existing, "xyz999")).toBe("tutorial-xyz999")
    expect(resolveUniqueProjectId("tutorial", existing, "abc123")).toBe("tutorial-2")

    // Clearing hookText, series, and aiIterations via null works
    const cleared = sanitizeProjectPatch({ hookText: null, series: null })
    expect(cleared.ok).toBe(true)
    if (cleared.ok) {
      expect("hookText" in cleared.patch).toBe(true)
      expect(cleared.patch.hookText).toBeUndefined()
      expect("series" in cleared.patch).toBe(true)
      expect(cleared.patch.series).toBeUndefined()
    }
    const costStore = structuredClone(DEFAULT_STUDIO_DATA)
    upsertProjectCost(costStore, "demo", { aiIterations: 4 })
    expect(costStore.overrides.demo?.cost?.aiIterations).toBe(4)
    upsertProjectCost(costStore, "demo", { aiIterations: null })
    expect(costStore.overrides.demo?.cost?.aiIterations).toBeUndefined()

    // Malformed JSON throws MetricsImportError instead of raw SyntaxError
    expect(() => parseMetricsImport("{bad json")).toThrow(MetricsImportError)
  })

  test("withStudioDataLock and saveStudioData serialize concurrent writes without temp-file races", async () => {
    const tmp = mkdtempSync(join(tmpdir(), "cm-store-lock-"))
    try {
      const dataPath = join(tmp, ".studio-data.json")
      saveStudioData(dataPath, structuredClone(DEFAULT_STUDIO_DATA))

      await Promise.all(
        Array.from({ length: 8 }, (_, idx) =>
          withStudioDataLock(dataPath, async () => {
            const d = loadStudioData(dataPath)
            await new Promise((r) => setTimeout(r, 2))
            upsertProjectOverride(d, `proj-${idx}`, { title: `Project ${idx}`, isDraftOnly: true })
            saveStudioData(dataPath, d)
          })
        )
      )

      const finalData = loadStudioData(dataPath)
      for (let i = 0; i < 8; i++) {
        expect(finalData.overrides[`proj-${i}`]?.title).toBe(`Project ${i}`)
      }
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })

  test("Remotion integration validates public assets, parses render progress, builds studio URLs, and bundles UI", async () => {
    // 1. Public asset path validation for staticFile(...)
    const tmp = mkdtempSync(join(tmpdir(), "cm-public-assets-"))
    try {
      const publicDir = join(tmp, "public")
      mkdirSync(join(publicDir, "images"), { recursive: true })
      const okPng = join(publicDir, "images", "logo.png")
      const okWav = join(publicDir, "demo.wav")
      const okJson = join(publicDir, "demo-captions.json")
      const blockedEnv = join(publicDir, ".env")
      const blockedToken = join(publicDir, "tiktok-token.json")
      const blockedTs = join(publicDir, "evil.ts")
      const outside = join(tmp, "outside.png")
      writeFileSync(okPng, "png")
      writeFileSync(okWav, "wav")
      writeFileSync(okJson, "{}")
      writeFileSync(blockedEnv, "SECRET=1")
      writeFileSync(blockedToken, "{}")
      writeFileSync(blockedTs, "export {}")
      writeFileSync(outside, "png")
      const escapedLink = join(publicDir, "escaped.png")
      symlinkSync(outside, escapedLink)

      expect(isAllowedPublicAssetPath(publicDir, okPng)).toBe(true)
      expect(isAllowedPublicAssetPath(publicDir, okWav)).toBe(true)
      expect(isAllowedPublicAssetPath(publicDir, okJson)).toBe(true)
      expect(isAllowedPublicAssetPath(publicDir, blockedEnv)).toBe(false)
      expect(isAllowedPublicAssetPath(publicDir, blockedToken)).toBe(false)
      expect(isAllowedPublicAssetPath(publicDir, blockedTs)).toBe(false)
      expect(isAllowedPublicAssetPath(publicDir, outside)).toBe(false)
      expect(isAllowedPublicAssetPath(publicDir, escapedLink)).toBe(false)
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }

    // 2. Structured render progress parsing + render-audio command
    expect(parseJobProgressLine("normal log line")).toBeNull()
    expect(parseJobProgressLine("[PROGRESS] {bad json")).toBeNull()
    const prog = parseJobProgressLine(
      '[PROGRESS] {"stage":"render","pct":58,"stagePct":50,"renderedFrames":900,"encodedFrames":860,"totalFrames":1800,"label":"Rendering 900/1800 frames"}'
    )
    expect(prog).not.toBeNull()
    expect(prog?.stage).toBe("render")
    expect(prog?.pct).toBe(58)
    expect(prog?.renderedFrames).toBe(900)
    expect(prog?.totalFrames).toBe(1800)
    expect(prog?.label).toBe("Rendering 900/1800 frames")

    const clamped = parseJobProgressLine('[PROGRESS] {"stage":"done","pct":145}')
    expect(clamped?.pct).toBe(100)

    const audioCmd = buildCommandArgs({
      repoRoot: REPO_ROOT,
      projectId: "tutorial",
      action: "render-audio",
    })
    expect(audioCmd.args).toEqual(["bun", "run", "render", "tutorial", "--audio"])

    // 3. Remotion Studio status & URL builder
    expect(buildRemotionStudioUrl(3003, "tutorial-vertical")).toBe(
      "http://127.0.0.1:3003/tutorial-vertical"
    )
    const studioStatus = getRemotionStudioStatusSync()
    expect(["stopped", "starting", "running", "error"]).toContain(studioStatus.status)
    expect(studioStatus.port).toBeGreaterThan(0)

    // 4. Studio client bundle builds cleanly with @remotion/player + virtual:local-projects
    const studioDir = resolve(import.meta.dir, "..")
    const js = await buildStudioClientBundle(studioDir, REPO_ROOT)
    expect(js.length).toBeGreaterThan(50_000)
  })

  test("Studio settings persistence, 0600 cloud secrets, and incremental Cloud Storage push/pull sync", async () => {
    // 1. Settings sanitization, clamping & reset
    const data = structuredClone(DEFAULT_STUDIO_DATA)
    const updated = updateStudioSettings(data, {
      general: { defaultStyle: "wireframe", defaultLang: "th", defaultAspect: "1:1" },
      remotion: { studioPort: 3099, defaultMonitorMode: "studio", targetLufs: -16 },
      cloudSync: { enabled: true, provider: "r2", bucket: "my-bucket", prefix: "/studio///" },
    })
    expect(updated.general.defaultStyle).toBe("wireframe")
    expect(updated.general.defaultLang).toBe("th")
    expect(updated.remotion.studioPort).toBe(3099)
    expect(updated.remotion.targetLufs).toBe(-16)
    expect(updated.cloudSync.prefix).toBe("studio")

    const reset = updateStudioSettings(data, {}, true)
    expect(reset.general.defaultStyle).toBe("tech-glow")
    expect(reset.cloudSync.enabled).toBe(false)

    // 2. Sync path & mirror dir security guards
    expect(isSafeSyncRelPath("studio-data.json")).toBe(true)
    expect(isSafeSyncRelPath("projects/demo-video/visuals.js")).toBe(true)
    expect(isSafeSyncRelPath("projects/demo-video/out/demo-video-vertical.mp4")).toBe(true)
    expect(isSafeSyncRelPath("projects/demo-video/.env")).toBe(false)
    expect(isSafeSyncRelPath("projects/.studio-secrets.json")).toBe(false)
    expect(isSafeSyncRelPath("projects/demo-video/tiktok-token.json")).toBe(false)
    expect(isSafeSyncRelPath("../outside.txt")).toBe(false)

    // 3. End-to-end isolated workspace test: secrets + incremental push + skip + pull restore
    const tmp = mkdtempSync(join(tmpdir(), "cm-cloud-sync-"))
    try {
      const fakeRepo = join(tmp, "repo")
      const mirrorDir = join(tmp, "cloud-mirror")
      const projDir = join(fakeRepo, "projects", "demo-clip")
      mkdirSync(join(projDir, "out"), { recursive: true })
      saveStudioData(join(fakeRepo, "projects", ".studio-data.json"), structuredClone(DEFAULT_STUDIO_DATA))
      writeFileSync(join(projDir, "visuals.js"), "window.VIDEOS['demo-clip'] = { duration: 10 }\n")
      writeFileSync(join(projDir, "out", "demo-clip-vertical.mp4"), "FAKE_MP4_BYTES_12345")
      writeFileSync(join(projDir, ".env"), "SUPER_SECRET=should_never_sync\n")

      // Mirror dir cannot overlap projects/
      expect(() => validateLocalMirrorDir(fakeRepo, join(fakeRepo, "projects", "backup"))).toThrow()

      // Save 0600 credentials and verify masked status
      const savedCreds = saveCloudSecrets(fakeRepo, {
        accessKeyId: "AKIA1234567890TEST",
        secretAccessKey: "super-secret-value-xyz",
      })
      expect(savedCreds.source).toBe("secrets-file")
      expect(savedCreds.hasAccessKey).toBe(true)
      expect(savedCreds.hasSecretKey).toBe(true)
      expect(savedCreds.accessKeyPreview).toBe("AKIA••••TEST")
      expect(existsSync(getCloudSecretsPath(fakeRepo))).toBe(true)

      const cloudCfg = {
        ...DEFAULT_CLOUD_SYNC_CONFIG,
        enabled: true,
        provider: "local-mirror" as const,
        localMirrorDir: mirrorDir,
        prefix: "studio-backup",
      }

      // Connection test
      const conn = await testCloudStorageConnection(fakeRepo, cloudCfg)
      expect(conn.ok).toBe(true)
      expect(conn.hasManifest).toBe(false)

      // First push: uploads studio-data.json + visuals.js + mp4, excludes .env and .studio-secrets.json
      const push1 = await pushCloudSync(fakeRepo, cloudCfg)
      expect(push1.entry.ok).toBe(true)
      expect(push1.entry.uploaded).toBe(3)
      expect(push1.uploadedFiles.some((f) => f.includes(".env") || f.includes("secrets"))).toBe(false)
      expect(existsSync(join(mirrorDir, "studio-backup", "manifest.json"))).toBe(true)

      recordCloudSyncRun(data, push1.entry, push1.projectUpdates)
      expect(data.cloudSyncHistory.length).toBe(1)
      expect(data.cloudSyncedProjects["demo-clip"]?.fileCount).toBe(2)

      // Second push with no changes: 0 uploads, 3 skipped via SHA-256 diff
      const push2 = await pushCloudSync(fakeRepo, cloudCfg)
      expect(push2.entry.uploaded).toBe(0)
      expect(push2.entry.skipped).toBe(3)

      // Delete local mp4, then pull from cloud mirror to restore it
      rmSync(join(projDir, "out", "demo-clip-vertical.mp4"))
      expect(existsSync(join(projDir, "out", "demo-clip-vertical.mp4"))).toBe(false)
      const pull1 = await pullCloudSync(fakeRepo, cloudCfg, { projectId: "demo-clip" })
      expect(pull1.entry.ok).toBe(true)
      expect(pull1.entry.downloaded).toBe(1)
      expect(readFileSync(join(projDir, "out", "demo-clip-vertical.mp4"), "utf8")).toBe(
        "FAKE_MP4_BYTES_12345"
      )

      // Clear credentials removes .studio-secrets.json
      saveCloudSecrets(fakeRepo, { clear: true })
      expect(existsSync(getCloudSecretsPath(fakeRepo))).toBe(false)
      expect(getCloudCredentialsStatus(fakeRepo).source).not.toBe("secrets-file")

      // Integration checks return structured rows
      const checks = buildIntegrationChecks(fakeRepo, data)
      expect(checks.some((c) => c.id === "cloud")).toBe(true)
      expect(checks.some((c) => c.id === "gemini")).toBe(true)
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })

  test("supports Scheduled workflow stage, schedule PATCH validation, and calendar grid/cadence helpers", () => {
    // 1. sanitizeProjectPatch validates scheduled status + schedule metadata
    const schedPatch = sanitizeProjectPatch({
      status: "scheduled",
      scheduledAt: "2026-12-10T19:30:00+07:00",
      targetDate: "2026-12-10",
      scheduledPlatforms: ["yt", "tt", "yt", "invalid" as any],
      scheduleNotes: "Pin A/B poll 5m after drop",
    })
    expect(schedPatch.ok).toBe(true)
    if (schedPatch.ok) {
      expect(schedPatch.patch.status).toBe("scheduled")
      expect(schedPatch.patch.scheduledAt).toBe("2026-12-10T19:30:00+07:00")
      expect(schedPatch.patch.targetDate).toBe("2026-12-10")
      expect(schedPatch.patch.scheduledPlatforms).toEqual(["yt", "tt"])
      expect(schedPatch.patch.scheduleNotes).toBe("Pin A/B poll 5m after drop")
    }

    const clearPatch = sanitizeProjectPatch({
      scheduledAt: null,
      targetDate: "",
      scheduledPlatforms: null,
      scheduleNotes: null,
    })
    expect(clearPatch.ok).toBe(true)
    if (clearPatch.ok) {
      expect(clearPatch.patch.scheduledAt).toBeUndefined()
      expect(clearPatch.patch.targetDate).toBeUndefined()
      expect(clearPatch.patch.scheduledPlatforms).toBeUndefined()
      expect(clearPatch.patch.scheduleNotes).toBeUndefined()
    }

    expect(sanitizeProjectPatch({ scheduledAt: "not-a-date" }).ok).toBe(false)
    expect(sanitizeProjectPatch({ targetDate: "not-a-date" }).ok).toBe(false)

    // 2. Date/time roundtrip and month/week grids
    const iso = combineLocalDateAndTime("2026-12-10", "19:30")
    const split = splitIsoToLocalDateTime(iso)
    expect(split).toEqual({ dateKey: "2026-12-10", timeHHmm: "19:30" })
    expect(formatShortSlotLabel(iso)).toBe("DEC 10 · 19:30")

    const now = new Date(2026, 11, 6, 12, 0, 0) // Sun Dec 6, 2026
    const monthGrid = buildMonthGrid(2026, 11, now, 1)
    expect(monthGrid.length === 35 || monthGrid.length === 42).toBe(true)
    expect(monthGrid[0].dayOfWeek).toBe(1) // Monday first
    expect(monthGrid.some((c) => c.dateKey === "2026-12-06" && c.isToday)).toBe(true)

    const weekGrid = buildWeekGrid(now, now, 1)
    expect(weekGrid.length).toBe(7)
    expect(weekGrid[0].dateKey).toBe("2026-11-30")
    expect(weekGrid[6].dateKey).toBe("2026-12-06")

    // 3. Scanner + growth report + calendar slots + weekly cadence
    const data = structuredClone(DEFAULT_STUDIO_DATA)
    upsertProjectOverride(data, "sched-upcoming", {
      title: "Upcoming Scheduled Ep",
      status: "scheduled",
      scheduledAt: combineLocalDateAndTime("2026-12-06", "19:30"),
      targetDate: "2026-12-06",
      scheduledPlatforms: ["yt", "tt"],
      scheduleNotes: "Evening drop",
      isDraftOnly: true,
    })
    upsertProjectOverride(data, "sched-overdue", {
      title: "Overdue Scheduled Ep",
      status: "scheduled",
      scheduledAt: combineLocalDateAndTime("2026-12-02", "18:00"),
      targetDate: "2026-12-02",
      isDraftOnly: true,
    })

    const projects = scanAllProjects(REPO_ROOT, data)
    const report = buildGrowthReport(REPO_ROOT, projects, data)
    expect(report.summary.countsByStatus.scheduled).toBe(2)

    const upcomingProj = projects.find((p) => p.id === "sched-upcoming")!
    const overdueProj = projects.find((p) => p.id === "sched-overdue")!
    const upSlot = getProjectCalendarSlot(upcomingProj, now)
    const ovSlot = getProjectCalendarSlot(overdueProj, now)

    expect(upSlot?.kind).toBe("scheduled")
    expect(upSlot?.isOverdue).toBe(false)
    expect(upSlot?.dateKey).toBe("2026-12-06")
    expect(upSlot?.platforms).toEqual(["yt", "tt"])
    expect(ovSlot?.kind).toBe("scheduled")
    expect(ovSlot?.isOverdue).toBe(true)

    const cadence = computeWeeklyCadence([upcomingProj, overdueProj], 4, now)
    expect(cadence.scheduledCount).toBe(2)
    expect(cadence.totalPlannedOrLive).toBe(2)
    expect(cadence.pct).toBe(50)
  })

  test("tracks per-service usage, total budget, remaining credits, custom services, and live ElevenLabs sync", async () => {
    const data = structuredClone(DEFAULT_STUDIO_DATA)
    updateServiceBudgetSettings(data, {
      totalBudgetUsd: 40,
      budgetPeriod: "monthly",
      alertThresholdPct: 75,
    })

    // Add a custom service and verify CRUD (built-ins protected from delete)
    const custom = upsertServiceBudgetItem(data, "Kling AI", {
      name: "Kling AI",
      category: "other",
      planName: "Pro Video Credits",
      monthlyBudgetUsd: 12,
      creditUnit: "credits",
      totalCredits: 660,
      usedCreditsManualOffset: 220,
      usedUsdManualOffset: 4,
    })
    expect(custom.id).toBe("kling-ai")
    expect(deleteCustomServiceBudget(data, "elevenlabs")).toBe(false)

    // Mock a project with ElevenLabs TTS, Suno music, and tracked Anthropic tokens
    const mockCost = calculateProjectCost({
      signals: {
        narrationSpecs: [
          {
            engine: "elevenlabs",
            elevenlabs: { model: "eleven_v3" },
            beats: [{ text: "x".repeat(5000) }], // 5,000 chars -> 5,000 credits, $1.00
          },
        ],
        hasVoice: true,
        hasScore: false,
        hasMusicMp3: true,
        hasLyrics: true,
        authoredChars: 10_000,
        tokenEvents: [
          {
            id: "ev-1",
            at: new Date().toISOString(),
            source: "api",
            stage: "visuals",
            provider: "anthropic",
            model: "claude-sonnet-4-20250514",
            inputTokens: 100_000,
            outputTokens: 20_000,
            cachedInputTokens: 0,
            costUsd: 0.6,
          },
        ],
      },
      durationSec: 45,
      fps: 60,
      mp4s: [],
      totals: {
        views: 0,
        likes: 0,
        comments: 0,
        shares: 0,
        saves: 0,
        followersGained: 0,
        engagementRate: 0,
        followersPer1k: 0,
        avgWatchPercent: null,
        avgCtrPercent: null,
        platformsPublished: [],
      },
      rates: DEFAULT_COST_RATES,
    })

    const mockProject = {
      ...scanAllProjects(REPO_ROOT, structuredClone(DEFAULT_STUDIO_DATA))[0],
      id: "budget-demo",
      cost: mockCost,
      updatedAt: new Date().toISOString(),
    }

    const summary = buildServiceBudgetSummary(
      REPO_ROOT,
      [mockProject],
      buildCostSummary([mockProject]),
      DEFAULT_COST_RATES,
      data.serviceBudget,
      { ELEVENLABS_API_KEY: "el-test", ANTHROPIC_API_KEY: "ant-test" }
    )

    expect(summary.totalBudgetUsd).toBe(40)
    const el = summary.services.find((s) => s.id === "elevenlabs")!
    expect(el.trackedVideosCount).toBe(1)
    expect(el.usedCredits).toBe(5000)
    expect(el.remainingCredits).toBe(25_000)
    expect(el.totalSpendUsd).toBe(1)

    const suno = summary.services.find((s) => s.id === "suno")!
    expect(suno.usedCredits).toBe(10)
    expect(suno.remainingCredits).toBe(2490)

    const ant = summary.services.find((s) => s.id === "anthropic")!
    expect(ant.totalSpendUsd).toBe(0.6)
    expect(ant.remainingCredits).toBe(19.4)

    const kling = summary.services.find((s) => s.id === "kling-ai")!
    expect(kling.remainingCredits).toBe(440)
    expect(kling.remainingBudgetUsd).toBe(8)

    // Total spent includes ElevenLabs ($1) + Suno ($0.05) + Anthropic ($0.60) + Kling manual ($4) = $5.65
    expect(summary.totalSpentUsd).toBeCloseTo(5.65, 2)
    expect(summary.remainingBudgetUsd).toBeCloseTo(34.35, 2)
    expect(summary.overBudget).toBe(false)

    // Live sync mock for ElevenLabs subscription API
    const mockFetch = (async () =>
      new Response(
        JSON.stringify({
          character_count: 12_345,
          character_limit: 30_000,
          tier: "starter",
          next_character_count_reset_unix: 1_800_000_000,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )) as unknown as typeof fetch

    const syncRes = await syncLiveServiceCredits(
      REPO_ROOT,
      { ELEVENLABS_API_KEY: "el-test" },
      mockFetch
    )
    const elSync = syncRes.find((r) => r.serviceId === "elevenlabs")!
    expect(elSync.ok).toBe(true)
    expect(elSync.patch?.liveUsedCredits).toBe(12_345)
    expect(elSync.patch?.liveRemainingCredits).toBe(17_655)
    expect(elSync.patch?.liveTier).toBe("starter")

    // Delete custom service works cleanly
    expect(deleteCustomServiceBudget(data, "kling-ai")).toBe(true)
    expect(sanitizeServiceBudgetSettings(data.serviceBudget).services["kling-ai"]).toBeUndefined()
    expect(DEFAULT_SERVICE_BUDGET_SETTINGS.totalBudgetUsd).toBe(50)

    // Built-in GCP Chirp 3 HD, OpenAI TTS, and Local ($0 -> edge bucket) voiceover attribution
    const gcpCost = calculateProjectCost({
      signals: {
        narrationSpecs: [{ engine: "gcp", beats: [{ text: "ก".repeat(2000) }] }],
        hasVoice: true,
        hasScore: false,
        hasMusicMp3: false,
        hasLyrics: false,
        authoredChars: 0,
      },
      durationSec: 20,
      fps: 60,
      mp4s: [],
      totals: {
        views: 0,
        likes: 0,
        comments: 0,
        shares: 0,
        saves: 0,
        followersGained: 0,
        engagementRate: 0,
        followersPer1k: 0,
        avgWatchPercent: null,
        avgCtrPercent: null,
        platformsPublished: [],
      },
      rates: { ...DEFAULT_COST_RATES, mode: "api-only" },
    })
    const localCost = calculateProjectCost({
      signals: {
        narrationSpecs: [{ engine: "local", beats: [{ text: "ข".repeat(1500) }] }],
        hasVoice: true,
        hasScore: false,
        hasMusicMp3: false,
        hasLyrics: false,
        authoredChars: 0,
      },
      durationSec: 20,
      fps: 60,
      mp4s: [],
      totals: {
        views: 0,
        likes: 0,
        comments: 0,
        shares: 0,
        saves: 0,
        followersGained: 0,
        engagementRate: 0,
        followersPer1k: 0,
        avgWatchPercent: null,
        avgCtrPercent: null,
        platformsPublished: [],
      },
      rates: { ...DEFAULT_COST_RATES, mode: "api-only" },
    })
    const gcpProj = { ...mockProject, id: "gcp-demo", cost: gcpCost }
    const localProj = { ...mockProject, id: "local-demo", cost: localCost }
    const ttsSummary = buildServiceBudgetSummary(
      REPO_ROOT,
      [gcpProj, localProj],
      buildCostSummary([gcpProj, localProj]),
      DEFAULT_COST_RATES,
      DEFAULT_SERVICE_BUDGET_SETTINGS,
      { GOOGLE_CLOUD_TTS_API_KEY: "gcp-key" }
    )
    const gcpSvc = ttsSummary.services.find((s) => s.id === "gcp")!
    expect(gcpSvc).toBeDefined()
    expect(gcpSvc.configured).toBe(true)
    expect(gcpSvc.usedCredits).toBe(2000)
    expect(gcpSvc.remainingCredits).toBe(998_000)
    expect(gcpSvc.totalSpendUsd).toBeCloseTo(0.06, 4)

    const edgeSvc = ttsSummary.services.find((s) => s.id === "edge")!
    expect(edgeSvc.usedCredits).toBe(1500)
    expect(edgeSvc.totalSpendUsd).toBe(0)
  })

  test("aggregates creditsSummary, Gemini multi-modality breakdown (LLM + TTS + Lyria), expiresAt, and gemini-3.5-flash-lite pricing", () => {
    const data = structuredClone(DEFAULT_STUDIO_DATA)
    upsertServiceBudgetItem(data, "gemini", {
      billingCycle: "total",
      monthlyBudgetUsd: 40,
      creditUnit: "usd",
      totalCredits: 310,
      expiresAt: "2027-01-28",
    })
    expect(data.serviceBudget?.services?.gemini?.expiresAt).toBe("2027-01-28")

    const geminiCost = calculateProjectCost({
      signals: {
        narrationSpecs: [
          {
            engine: "gemini",
            gemini: { model: "gemini-3.8-flash-tts" },
            beats: [{ text: "a".repeat(2000) }], // 2,000 chars -> $0.03
          },
        ],
        hasVoice: true,
        hasScore: false,
        hasMusicMp3: true,
        musicProviderDetected: "lyria",
        musicDurationSec: 60, // 1.0 min -> $0.12
        hasLyrics: false,
        authoredChars: 0,
        tokenEvents: [
          {
            id: "ev-gem-1",
            at: new Date().toISOString(),
            source: "api",
            stage: "generate",
            provider: "gemini",
            model: "gemini-3.5-flash-lite",
            inputTokens: 1_000_000, // $0.30
            outputTokens: 100_000, // $0.25
            cachedInputTokens: 0,
          },
        ],
      },
      durationSec: 60,
      fps: 60,
      mp4s: [],
      totals: {
        views: 0,
        likes: 0,
        comments: 0,
        shares: 0,
        saves: 0,
        followersGained: 0,
        engagementRate: 0,
        followersPer1k: 0,
        avgWatchPercent: null,
        avgCtrPercent: null,
        platformsPublished: [],
      },
      rates: { ...DEFAULT_COST_RATES, mode: "api-only" },
    })

    // gemini-3.5-flash-lite priced at $0.30/1M in + $2.50/1M out = $0.55 (not Gemini Pro $2/$12)
    expect(geminiCost.tokenEvents[0]?.costUsd).toBeCloseTo(0.55, 4)

    const baseProject = scanAllProjects(REPO_ROOT, structuredClone(DEFAULT_STUDIO_DATA))[0]
    const gemProj = {
      ...baseProject,
      id: "gemini-credits-demo",
      durationSec: 60,
      cost: geminiCost,
      updatedAt: new Date().toISOString(),
    }

    const summary = buildServiceBudgetSummary(
      REPO_ROOT,
      [gemProj],
      buildCostSummary([gemProj]),
      DEFAULT_COST_RATES,
      data.serviceBudget,
      { GEMINI_API_KEY: "gem-test" }
    )

    const gemRow = summary.services.find((s) => s.id === "gemini")!
    expect(gemRow.expiresAt).toBe("2027-01-28")
    expect(gemRow.totalCredits).toBe(310)
    expect(gemRow.usedCredits).toBeCloseTo(0.7, 3) // $0.55 LLM + $0.03 TTS + $0.12 Lyria
    expect(gemRow.remainingCredits).toBeCloseTo(309.3, 3)
    expect(gemRow.usageBreakdown?.map((b) => b.kind)).toEqual(["llm", "tts", "music"])
    expect(gemRow.trackedUnitsLabel).toContain("LLM")
    expect(gemRow.trackedUnitsLabel).toContain("TTS")
    expect(gemRow.trackedUnitsLabel).toContain("Lyria")

    const cm = summary.creditsSummary
    expect(cm.geminiPoolUsd).toBe(310)
    expect(cm.geminiUsedUsd).toBeCloseTo(0.7, 3)
    expect(cm.geminiRemainingUsd).toBeCloseTo(309.3, 3)
    expect(cm.geminiLlmTokens).toBe(1_100_000)
    expect(cm.geminiLlmSpendUsd).toBeCloseTo(0.55, 4)
    expect(cm.geminiTtsChars).toBe(2000)
    expect(cm.geminiTtsSpendUsd).toBeCloseTo(0.03, 4)
    expect(cm.geminiLyriaMinutes).toBe(1)
    expect(cm.geminiLyriaSpendUsd).toBeCloseTo(0.12, 4)
    expect(cm.totalCreditPoolUsd).toBe(340) // 310 Gemini + 20 Anthropic + 10 OpenAI
    expect(cm.remainingCreditPoolUsd).toBeCloseTo(339.3, 3)
    expect(cm.estCreditRunwayVideos).toBeGreaterThan(400)

    // Clearing expiresAt via empty string removes it cleanly
    upsertServiceBudgetItem(data, "gemini", { expiresAt: "" })
    expect(data.serviceBudget?.services?.gemini?.expiresAt).toBeUndefined()
  })

  test("Google Drive sync supports OAuth PKCE helpers, folder URL parsing, and incremental Drive v3 push/pull", async () => {
    expect(
      extractGoogleDriveFolderId("https://drive.google.com/drive/folders/1AbC_dEfGhIjK12345?usp=sharing")
    ).toBe("1AbC_dEfGhIjK12345")
    expect(extractGoogleDriveFolderId("1AbC_dEfGhIjK12345")).toBe("1AbC_dEfGhIjK12345")
    expect(extractGoogleDriveFolderId("not valid / !!")).toBe("")

    const verifier = generateGoogleCodeVerifier()
    const challenge = generateGoogleCodeChallenge(verifier)
    const authUrl = buildGoogleDriveAuthorizeUrl({
      clientId: "cid-123.apps.googleusercontent.com",
      redirectUri: "http://127.0.0.1:4310/api/gdrive/callback",
      state: "st-abc",
      codeChallenge: challenge,
    })
    expect(authUrl).toContain("https://accounts.google.com/o/oauth2/v2/auth")
    expect(authUrl).toContain("drive.file")
    expect(authUrl).toContain("code_challenge_method=S256")

    const tmp = mkdtempSync(join(tmpdir(), "cm-gdrive-sync-"))
    try {
      const fakeRepo = join(tmp, "repo")
      const projDir = join(fakeRepo, "projects", "drive-vid")
      mkdirSync(join(projDir, "out"), { recursive: true })
      writeFileSync(join(projDir, "visuals.js"), "// drive test visuals", "utf8")
      writeFileSync(join(projDir, "out", "drive-vid-vertical.mp4"), "FAKE_GDRIVE_MP4", "utf8")

      const data = structuredClone(DEFAULT_STUDIO_DATA)
      saveStudioData(join(fakeRepo, "projects", ".studio-data.json"), data)
      saveGoogleDriveClientCredentials(fakeRepo, {
        clientId: "cid-123.apps.googleusercontent.com",
        clientSecret: "csec-456",
      })
      writeGoogleDriveToken(fakeRepo, {
        access_token: "ya29.mock-access-token",
        refresh_token: "1//mock-refresh-token",
        expires_at: new Date(Date.now() + 3600_000).toISOString(),
        email: "creator@example.com",
        updated_at: new Date().toISOString(),
      })

      const authStatus = getGoogleDriveAuthStatus(
        fakeRepo,
        "http://127.0.0.1:4310/api/gdrive/callback",
        { googleDriveClientId: "cid-123.apps.googleusercontent.com", googleDriveClientSecret: "csec-456" }
      )
      expect(authStatus.connected).toBe(true)
      expect(authStatus.email).toBe("creator@example.com")
      expect(authStatus.clientSource).toBe("secrets-file")

      // In-memory mock Google Drive v3 API
      let nextId = 1
      const driveNodes = new Map<
        string,
        { id: string; name: string; parentId: string; mimeType: string; bytes?: Uint8Array }
      >()

      const mockDriveFetch = (async (input: string | URL | Request, init?: RequestInit) => {
        const urlStr = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url
        const parsedUrl = new URL(urlStr)
        const method = (init?.method || "GET").toUpperCase()

        // GET /drive/v3/files?q=... (search / list)
        if (method === "GET" && parsedUrl.pathname === "/drive/v3/files") {
          const q = parsedUrl.searchParams.get("q") || ""
          const parentMatch = q.match(/'([^']+)' in parents/)
          const nameMatch = q.match(/name = '([^']+)'/)
          const wantFolder = q.includes("mimeType = 'application/vnd.google-apps.folder'")
          const wantFile = q.includes("mimeType != 'application/vnd.google-apps.folder'")
          const matched = Array.from(driveNodes.values()).filter((n) => {
            if (parentMatch && n.parentId !== parentMatch[1]) return false
            if (nameMatch && n.name !== nameMatch[1]) return false
            if (wantFolder && n.mimeType !== "application/vnd.google-apps.folder") return false
            if (wantFile && n.mimeType === "application/vnd.google-apps.folder") return false
            return true
          })
          return new Response(
            JSON.stringify({
              files: matched.map((m) => ({ id: m.id, name: m.name, mimeType: m.mimeType })),
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        }

        // GET /drive/v3/files/:id?alt=media (download)
        if (method === "GET" && parsedUrl.pathname.startsWith("/drive/v3/files/")) {
          const id = decodeURIComponent(parsedUrl.pathname.split("/").pop() || "")
          const node = driveNodes.get(id)
          if (!node || !node.bytes) return new Response("Not found", { status: 404 })
          return new Response(new Uint8Array(node.bytes), { status: 200 })
        }

        // POST /drive/v3/files (create folder)
        if (method === "POST" && parsedUrl.pathname === "/drive/v3/files") {
          const body = JSON.parse(String(init?.body || "{}")) as {
            name: string
            mimeType: string
            parents?: string[]
          }
          const id = `gd_${nextId++}`
          driveNodes.set(id, {
            id,
            name: body.name,
            parentId: body.parents?.[0] ?? "root",
            mimeType: body.mimeType,
          })
          return new Response(JSON.stringify({ id, name: body.name }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        }

        // POST /upload/drive/v3/files?uploadType=multipart
        if (method === "POST" && parsedUrl.pathname === "/upload/drive/v3/files") {
          const ct = String((init?.headers as Record<string, string>)?.["Content-Type"] || "")
          const bMatch = ct.match(/boundary=([^\s;]+)/)
          const rawBytes: Uint8Array =
            init?.body instanceof Uint8Array ? new Uint8Array(init.body) : new Uint8Array()
          const text = new TextDecoder().decode(rawBytes)
          const boundary = `--${bMatch?.[1] || ""}`
          const parts = text.split(boundary)
          const metaPart = parts[1] || ""
          const metaJsonStr = metaPart.slice(metaPart.indexOf("\r\n\r\n") + 4).trim()
          const meta = JSON.parse(metaJsonStr) as { name: string; parents?: string[] }

          // Extract exact payload bytes from the second multipart section
          const marker = new TextEncoder().encode("\r\n\r\n")
          const findSub = (buf: Uint8Array, needle: Uint8Array, from = 0) => {
            for (let i = from; i <= buf.length - needle.length; i++) {
              let ok = true
              for (let j = 0; j < needle.length; j++) {
                if (buf[i + j] !== needle[j]) {
                  ok = false
                  break
                }
              }
              if (ok) return i
            }
            return -1
          }
          const firstEnd = findSub(rawBytes, marker, 0)
          const secondHeaderStart = findSub(rawBytes, new TextEncoder().encode(boundary), firstEnd + 4)
          const payloadStart = findSub(rawBytes, marker, secondHeaderStart) + 4
          const closingStart = findSub(rawBytes, new TextEncoder().encode(`\r\n${boundary}--`), payloadStart)
          const payload = rawBytes.slice(payloadStart, closingStart)

          const id = `gd_${nextId++}`
          driveNodes.set(id, {
            id,
            name: meta.name,
            parentId: meta.parents?.[0] ?? "root",
            mimeType: "application/octet-stream",
            bytes: payload,
          })
          return new Response(JSON.stringify({ id }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        }

        // PATCH /upload/drive/v3/files/:id?uploadType=media (update existing)
        if (method === "PATCH" && parsedUrl.pathname.startsWith("/upload/drive/v3/files/")) {
          const id = decodeURIComponent(parsedUrl.pathname.split("/").pop() || "")
          const node = driveNodes.get(id)
          if (!node) return new Response("Not found", { status: 404 })
          node.bytes = init?.body instanceof Uint8Array ? new Uint8Array(init.body) : new Uint8Array()
          return new Response(JSON.stringify({ id }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        }

        return new Response("Unhandled mock Drive route", { status: 404 })
      }) as unknown as typeof fetch

      const gdriveCfg = {
        ...DEFAULT_CLOUD_SYNC_CONFIG,
        enabled: true,
        provider: "gdrive" as const,
        prefix: "code-motion-studio",
      }

      // Test connection succeeds before any files uploaded
      const testRes = await testCloudStorageConnection(fakeRepo, gdriveCfg, mockDriveFetch)
      expect(testRes.ok).toBe(true)
      expect(testRes.objectCount).toBe(0)

      // Push uploads studio-data.json + visuals.js + mp4
      const push1 = await pushCloudSync(fakeRepo, gdriveCfg, { fetchImpl: mockDriveFetch })
      expect(push1.entry.ok).toBe(true)
      expect(push1.entry.uploaded).toBe(3)

      // Second push skips all unchanged files via SHA-256 manifest
      const push2 = await pushCloudSync(fakeRepo, gdriveCfg, { fetchImpl: mockDriveFetch })
      expect(push2.entry.uploaded).toBe(0)
      expect(push2.entry.skipped).toBe(3)

      // Delete local mp4, then pull from Google Drive to restore exact bytes
      rmSync(join(projDir, "out", "drive-vid-vertical.mp4"))
      const pull1 = await pullCloudSync(fakeRepo, gdriveCfg, {
        projectId: "drive-vid",
        fetchImpl: mockDriveFetch,
      })
      expect(pull1.entry.ok).toBe(true)
      expect(pull1.entry.downloaded).toBe(1)
      expect(readFileSync(join(projDir, "out", "drive-vid-vertical.mp4"), "utf8")).toBe(
        "FAKE_GDRIVE_MP4"
      )

      // Disconnect cleans token file
      expect(deleteGoogleDriveToken(fakeRepo)).toBe(true)
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })

  test("Local TTS port validation, env allowlist, strict health probe, and deterministic lifecycle", async () => {
    const savedEnv = {
      LOCAL_TTS_URL: process.env.LOCAL_TTS_URL,
      LOCAL_TTS_PORT: process.env.LOCAL_TTS_PORT,
      LOCAL_TTS_DIR: process.env.LOCAL_TTS_DIR,
      LOCAL_TTS_STUB_SPAWN_LOG: process.env.LOCAL_TTS_STUB_SPAWN_LOG,
      LOCAL_TTS_STUB_ENV_LOG: process.env.LOCAL_TTS_STUB_ENV_LOG,
      OPENAI_API_KEY: process.env.OPENAI_API_KEY,
    }
    const tmp = mkdtempSync(join(tmpdir(), "cm-local-tts-stub-"))
    let unrelatedServer: ReturnType<typeof Bun.serve> | null = null
    let validHealthServer: ReturnType<typeof Bun.serve> | null = null

    try {
      // 1. Lazy & validated LOCAL_TTS_PORT resolution + settings sanitization
      delete process.env.LOCAL_TTS_PORT
      expect(resolveDefaultLocalTtsPort()).toBe(8880)

      process.env.LOCAL_TTS_PORT = "not-a-port"
      expect(resolveDefaultLocalTtsPort()).toBe(8880)
      expect(sanitizeStudioSettings(undefined).localTts.port).toBe(8880)

      process.env.LOCAL_TTS_PORT = "80"
      expect(resolveDefaultLocalTtsPort()).toBe(8880)

      process.env.LOCAL_TTS_PORT = "99999"
      expect(resolveDefaultLocalTtsPort()).toBe(8880)

      process.env.LOCAL_TTS_PORT = "8880.5"
      expect(resolveDefaultLocalTtsPort()).toBe(8880)

      process.env.LOCAL_TTS_PORT = "9123"
      expect(resolveDefaultLocalTtsPort()).toBe(9123)
      expect(sanitizeStudioSettings(undefined).localTts.port).toBe(9123)

      delete process.env.LOCAL_TTS_PORT
      const data = structuredClone(DEFAULT_STUDIO_DATA)
      const updated = updateStudioSettings(data, {
        localTts: { autoStartWithStudio: false, port: 8910 },
      })
      expect(updated.localTts.autoStartWithStudio).toBe(false)
      expect(updated.localTts.port).toBe(8910)

      const clamped = updateStudioSettings(data, {
        localTts: { port: 80 }, // below 1024 falls back to default
      })
      expect(clamped.localTts.port).toBe(8880)

      const reset = updateStudioSettings(data, {}, true)
      expect(reset.localTts.autoStartWithStudio).toBe(true)
      expect(reset.localTts.port).toBe(8880)

      // 2. Env allowlist excludes API secrets
      process.env.OPENAI_API_KEY = "sk-secret-must-not-leak"
      const childEnv = buildLocalTtsChildEnv(9123, join(tmp, "voices"))
      expect(childEnv.OPENAI_API_KEY).toBeUndefined()
      expect(childEnv.LOCAL_TTS_HOST).toBe("127.0.0.1")
      expect(childEnv.LOCAL_TTS_PORT).toBe("9123")
      expect(childEnv.PYTORCH_ENABLE_MPS_FALLBACK).toBe("1")

      // 3. Path & URL helpers
      expect(buildLocalTtsBaseUrl(8880)).toBe("http://127.0.0.1:8880/v1")
      expect(resolveLocalTtsPaths(REPO_ROOT).serverScript.endsWith("local-tts-server.py")).toBe(true)

      // 4. Strict probeLocalTtsHealth rejects unrelated servers returning { ok: true }
      unrelatedServer = Bun.serve({
        hostname: "127.0.0.1",
        port: 0,
        fetch(req) {
          if (new URL(req.url).pathname === "/health") {
            return Response.json({ ok: true })
          }
          return new Response("Not found", { status: 404 })
        },
      })
      expect(await probeLocalTtsHealth(unrelatedServer.port!)).toBeNull()

      validHealthServer = Bun.serve({
        hostname: "127.0.0.1",
        port: 0,
        fetch(req) {
          if (new URL(req.url).pathname === "/health") {
            return Response.json({
              ok: true,
              backends: { f5_thai: false, mlx_audio: true },
              voices: ["stub_voice"],
            })
          }
          return new Response("Not found", { status: 404 })
        },
      })
      const validHealth = await probeLocalTtsHealth(validHealthServer.port!)
      expect(validHealth?.ok).toBe(true)
      expect(validHealth?.voices).toEqual(["stub_voice"])
      unrelatedServer.stop(true)
      unrelatedServer = null
      validHealthServer.stop(true)
      validHealthServer = null

      // 5. Deterministic stub subprocess: concurrent start coalescing, health, stop, env restoration
      const fakeRepo = join(tmp, "fake-repo")
      const installDir = join(tmp, "local-tts-install")
      const venvBin = join(installDir, ".venv", "bin")
      mkdirSync(fakeRepo, { recursive: true })
      mkdirSync(venvBin, { recursive: true })

      const spawnLog = join(tmp, "spawns.log")
      const envLog = join(tmp, "child-env.json")
      const stubScript = join(installDir, "stub-server.ts")
      writeFileSync(
        stubScript,
        `
import { appendFileSync, writeFileSync } from "node:fs"
const port = Number(process.env.LOCAL_TTS_PORT || 0)
if (process.env.LOCAL_TTS_STUB_SPAWN_LOG) {
  appendFileSync(process.env.LOCAL_TTS_STUB_SPAWN_LOG, String(process.pid) + "\\n")
}
if (process.env.LOCAL_TTS_STUB_ENV_LOG) {
  writeFileSync(process.env.LOCAL_TTS_STUB_ENV_LOG, JSON.stringify(Object.keys(process.env)))
}
const srv = Bun.serve({
  hostname: "127.0.0.1",
  port,
  fetch(req) {
    if (new URL(req.url).pathname === "/health") {
      return Response.json({
        ok: true,
        backends: { f5_thai: false, mlx_audio: true },
        voices: ["creator_stub"],
      })
    }
    return new Response("Not found", { status: 404 })
  },
})
console.log("Uvicorn running on http://127.0.0.1:" + srv.port)
process.on("SIGTERM", () => {
  srv.stop(true)
  process.exit(0)
})
`,
        "utf8"
      )
      const stubPython = join(venvBin, "python")
      writeFileSync(
        stubPython,
        `#!/bin/sh\nexec "${process.execPath}" "${stubScript}"\n`,
        "utf8"
      )
      chmodSync(stubPython, 0o755)
      writeFileSync(join(installDir, "local-tts-server.py"), "# stub placeholder\n", "utf8")

      process.env.LOCAL_TTS_DIR = installDir
      process.env.LOCAL_TTS_STUB_SPAWN_LOG = spawnLog
      process.env.LOCAL_TTS_STUB_ENV_LOG = envLog
      process.env.LOCAL_TTS_URL = "http://127.0.0.1:7777/v1"
      expect(isLocalTtsInstalled(fakeRepo)).toBe(true)

      // Reserve an ephemeral free port
      const portProbe = Bun.serve({
        hostname: "127.0.0.1",
        port: 0,
        fetch: () => new Response("ok"),
      })
      const ephemeralPort = portProbe.port!
      portProbe.stop(true)

      // Concurrent starts must coalesce into a single spawned process
      const [s1, s2, s3] = await Promise.all([
        startLocalTtsServer(fakeRepo, { port: ephemeralPort }),
        startLocalTtsServer(fakeRepo, { port: ephemeralPort }),
        startLocalTtsServer(fakeRepo, { port: ephemeralPort }),
      ])
      expect(s1.status).toBe("running")
      expect(s2.status).toBe("running")
      expect(s3.status).toBe("running")
      expect(s1.port).toBe(ephemeralPort)
      expect(s1.url).toBe(`http://127.0.0.1:${ephemeralPort}/v1`)
      expect(s1.external).toBe(false)
      expect(s1.voices).toEqual(["creator_stub"])
      expect(process.env.LOCAL_TTS_URL).toBe(`http://127.0.0.1:${ephemeralPort}/v1`)

      const spawnLines = readFileSync(spawnLog, "utf8").trim().split("\n").filter(Boolean)
      expect(spawnLines.length).toBe(1)

      const childEnvKeys = JSON.parse(readFileSync(envLog, "utf8")) as string[]
      expect(childEnvKeys).not.toContain("OPENAI_API_KEY")
      expect(childEnvKeys).toContain("LOCAL_TTS_PORT")

      const polled = await getLocalTtsStatus(fakeRepo, ephemeralPort)
      expect(polled.status).toBe("running")
      expect(polled.backends?.mlx_audio).toBe(true)

      const stopped = await stopLocalTtsServerAsync(2000)
      expect(stopped.status).toBe("stopped")
      expect(process.env.LOCAL_TTS_URL).toBe("http://127.0.0.1:7777/v1")
      expect(getLocalTtsStatusSync(fakeRepo, 9090).port).toBe(9090)

      // Verify LOCAL_TTS_URL is deleted on stop when initially unset, and restart on new port works
      const readLocalTtsUrl = (): string | undefined => process.env.LOCAL_TTS_URL
      delete process.env.LOCAL_TTS_URL
      const started2 = await startLocalTtsServer(fakeRepo, { port: ephemeralPort })
      expect(started2.status).toBe("running")
      expect(readLocalTtsUrl()).toBe(`http://127.0.0.1:${ephemeralPort}/v1`)

      const portProbe2 = Bun.serve({
        hostname: "127.0.0.1",
        port: 0,
        fetch: () => new Response("ok"),
      })
      const ephemeralPort2 = portProbe2.port!
      portProbe2.stop(true)
      const restarted = await startLocalTtsServer(fakeRepo, { port: ephemeralPort2 })
      expect(restarted.status).toBe("running")
      expect(restarted.port).toBe(ephemeralPort2)
      expect(readLocalTtsUrl()).toBe(`http://127.0.0.1:${ephemeralPort2}/v1`)

      const syncStopped = stopLocalTtsServer()
      expect(syncStopped.status).toBe("stopped")
      expect(readLocalTtsUrl()).toBeUndefined()
      await stopLocalTtsServerAsync(2000)
      expect(readLocalTtsUrl()).toBeUndefined()
    } finally {
      await stopLocalTtsServerAsync(1500)
      if (unrelatedServer) unrelatedServer.stop(true)
      if (validHealthServer) validHealthServer.stop(true)
      for (const [k, v] of Object.entries(savedEnv)) {
        if (v === undefined) delete process.env[k]
        else process.env[k] = v
      }
      rmSync(tmp, { recursive: true, force: true })
    }
  })

  test("scanner handles malformed YouTube ledger, normalizes channels, detects Edge TTS in cast/beats, and emits all 9 checklist keys", () => {
    expect(REVIEW_CHECKLIST_COUNT).toBe(9)
    const tmp = mkdtempSync(join(tmpdir(), "cm-scanner-policy-"))
    try {
      const projectsRoot = join(tmp, "projects")
      mkdirSync(projectsRoot, { recursive: true })

      const createProj = (id: string, narration: Record<string, unknown>, withVoice = true) => {
        const dir = join(projectsRoot, id)
        mkdirSync(dir, { recursive: true })
        writeFileSync(join(dir, "visuals.js"), "window.VIDEOS = {}")
        writeFileSync(join(dir, "narration.json"), JSON.stringify(narration, null, 2))
        if (withVoice) writeFileSync(join(dir, `${id}-voice.mp3`), "FAKE_MP3")
      }

      createProj("local-clean", {
        engine: "local",
        voice: "creator_th",
        beats: [{ start: 0, text: "A clear opening hook over twelve chars" }],
      })
      createProj("cast-edge", {
        engine: "local",
        voice: "creator_th",
        cast: {
          host: { engine: "local", voice: "creator_th" },
          guest: { engine: "edge", voice: "en-US-AndrewNeural" },
        },
        beats: [{ start: 0, text: "Guest beat uses edge tts" }],
      })
      createProj("beat-edge-engine", {
        engine: "local",
        voice: "creator_th",
        beats: [
          { start: 0, text: "Opening line with local voice" },
          { start: 5, text: "Override beat with edge engine", engine: "edge" },
        ],
      })
      createProj("beat-edge-voice", {
        voice: "custom-paxa-voice",
        beats: [
          { start: 0, text: "Opening line with custom voice" },
          { start: 5, text: "Override beat with neural voice", voice: "th-TH-NiwatNeural" },
        ],
      })
      createProj("chan-normalized-main", {
        engine: "local",
        voice: "creator_th",
        beats: [{ start: 0, text: "Main channel video" }],
      })
      createProj("chan-normalized-motion", {
        engine: "local",
        voice: "creator_th",
        beats: [{ start: 0, text: "Motion channel video" }],
      })
      createProj("chan-cross-dup", {
        engine: "local",
        voice: "creator_th",
        beats: [{ start: 0, text: "Duplicate channel video" }],
      })

      // 1. Malformed ledger (non-array uploads) must not crash
      writeFileSync(
        join(projectsRoot, ".youtube-uploads.json"),
        JSON.stringify({ uploads: "corrupted-not-an-array" })
      )
      const scannedBadLedger = scanAllProjects(tmp, structuredClone(DEFAULT_STUDIO_DATA))
      expect(scannedBadLedger.length).toBe(7)

      // 2. Malformed ledger entries (null, numeric projectId) + channel normalization aliases
      writeFileSync(
        join(projectsRoot, ".youtube-uploads.json"),
        JSON.stringify({
          uploads: [
            null,
            42,
            { projectId: 12345, channel: "@AcmeMain" },
            { projectId: "chan-normalized-main", channel: "default" },
            { projectId: "chan-normalized-main", channel: "main" },
            { projectId: "chan-normalized-motion", channel: "@acme.motion" },
            { projectId: "chan-normalized-motion", channel: "acme-motion" },
            { projectId: "chan-cross-dup", channel: "default" },
            { projectId: "chan-cross-dup", channel: "@acme.motion" },
          ],
        })
      )

      const projects = scanAllProjects(tmp, structuredClone(DEFAULT_STUDIO_DATA))
      const byId = new Map(projects.map((p) => [p.id, p]))

      // All 9 ReviewChecklist keys present on every project
      const expectedKeys = [...REVIEW_CHECKLIST_KEYS].sort()
      for (const proj of projects) {
        expect(Object.keys(proj.checklist).sort()).toEqual(expectedKeys)
      }

      // Edge TTS detection across root, cast, and per-beat overrides
      expect(byId.get("local-clean")?.checklist.originalVoiceAndScript).toBe(true)
      expect(byId.get("cast-edge")?.checklist.originalVoiceAndScript).toBe(false)
      expect(byId.get("beat-edge-engine")?.checklist.originalVoiceAndScript).toBe(false)
      expect(byId.get("beat-edge-voice")?.checklist.originalVoiceAndScript).toBe(false)

      // Channel normalization: default == main, @acme.motion == acme-motion, cross-channel == false
      expect(byId.get("chan-normalized-main")?.checklist.channelUnique).toBe(true)
      expect(byId.get("chan-normalized-motion")?.checklist.channelUnique).toBe(true)
      expect(byId.get("chan-cross-dup")?.checklist.channelUnique).toBe(false)
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })

  test("Local TTS voice library validates names, normalizes uploads via ffmpeg, edits transcripts, and deletes cleanly", () => {
    expect(isValidLocalTtsVoiceName("my-voice-th")).toBe(true)
    expect(isValidLocalTtsVoiceName("creator_en.v1")).toBe(true)
    expect(isValidLocalTtsVoiceName("../escape")).toBe(false)
    expect(isValidLocalTtsVoiceName(".hidden")).toBe(false)
    expect(isValidLocalTtsVoiceName("")).toBe(false)
    expect(sanitizeLocalTtsVoiceName("  My Voice (TH)! ")).toBe("my-voice-th")

    const tmp = mkdtempSync(join(tmpdir(), "cm-voice-lib-"))
    const prevVoicesDir = process.env.LOCAL_TTS_VOICES_DIR
    try {
      const voicesDir = join(tmp, "voices")
      process.env.LOCAL_TTS_VOICES_DIR = voicesDir

      // Build a valid 1-second 44.1kHz stereo PCM WAV in memory so ffmpeg normalizes it to 24kHz mono
      const sampleRate = 44100
      const numChannels = 2
      const numSamples = sampleRate
      const dataSize = numSamples * numChannels * 2
      const wav = Buffer.alloc(44 + dataSize)
      wav.write("RIFF", 0, "ascii")
      wav.writeUInt32LE(36 + dataSize, 4)
      wav.write("WAVE", 8, "ascii")
      wav.write("fmt ", 12, "ascii")
      wav.writeUInt32LE(16, 16)
      wav.writeUInt16LE(1, 20)
      wav.writeUInt16LE(numChannels, 22)
      wav.writeUInt32LE(sampleRate, 24)
      wav.writeUInt32LE(sampleRate * numChannels * 2, 28)
      wav.writeUInt16LE(numChannels * 2, 32)
      wav.writeUInt16LE(16, 34)
      wav.write("data", 36, "ascii")
      wav.writeUInt32LE(dataSize, 40)
      for (let i = 0; i < numSamples; i++) {
        const val = Math.round(Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 12000)
        wav.writeInt16LE(val, 44 + i * 4)
        wav.writeInt16LE(val, 44 + i * 4 + 2)
      }

      const saved = saveLocalTtsVoice(tmp, {
        name: "creator-test",
        audioBytes: new Uint8Array(wav),
        sourceExt: ".wav",
        transcript: "Hello local voice cloning",
      })
      expect(saved.name).toBe("creator-test")
      expect(saved.fileName).toBe("creator-test.wav")
      expect(saved.transcript).toBe("Hello local voice cloning")
      expect(saved.durationSec).toBeCloseTo(1.0, 1)

      const listed = listLocalTtsVoices(tmp)
      expect(listed.voices.map((v) => v.name)).toEqual(["creator-test"])

      const audio = resolveLocalTtsVoiceAudio(tmp, "creator-test")
      expect(audio?.contentType).toBe("audio/wav")
      expect(resolveLocalTtsVoiceAudio(tmp, "../etc/passwd")).toBeNull()

      const updated = updateLocalTtsVoiceTranscript(tmp, "creator-test", "Updated transcript line")
      expect(updated.transcript).toBe("Updated transcript line")

      expect(deleteLocalTtsVoice(tmp, "creator-test")).toBe(true)
      expect(listLocalTtsVoices(tmp).voices).toEqual([])
    } finally {
      if (prevVoicesDir === undefined) delete process.env.LOCAL_TTS_VOICES_DIR
      else process.env.LOCAL_TTS_VOICES_DIR = prevVoicesDir
      rmSync(tmp, { recursive: true, force: true })
    }
  })

  test("Local TTS preview model allowlist, async voice save, symlink rejection, and multi-platform scheduled/published status guard", async () => {
    // 1. Preview model allowlist blocks arbitrary repos and local paths
    expect(isAllowedLocalTtsPreviewModel("auto")).toBe(true)
    expect(isAllowedLocalTtsPreviewModel("f5-tts-th")).toBe(true)
    expect(isAllowedLocalTtsPreviewModel("qwen3-tts")).toBe(true)
    expect(isAllowedLocalTtsPreviewModel("kokoro")).toBe(true)
    expect(isAllowedLocalTtsPreviewModel("mlx-community/Qwen3-TTS-12Hz-1.7B-Base-8bit")).toBe(true)
    expect(isAllowedLocalTtsPreviewModel("evil-org/qwen3-tts-backdoor")).toBe(false)
    expect(isAllowedLocalTtsPreviewModel("/tmp/qwen3-tts")).toBe(false)
    expect(isAllowedLocalTtsPreviewModel("mlx-community/../escape")).toBe(false)
    expect(sanitizeLocalTtsVoiceName("..")).toBe("")

    // 2. Async voice normalization + symlink escape rejection
    const tmp = mkdtempSync(join(tmpdir(), "cm-voice-async-"))
    const prevVoicesDir = process.env.LOCAL_TTS_VOICES_DIR
    try {
      const voicesDir = join(tmp, "voices")
      const outsideSecret = join(tmp, "outside.wav")
      writeFileSync(outsideSecret, "RIFFfake")
      mkdirSync(voicesDir, { recursive: true })
      symlinkSync(outsideSecret, join(voicesDir, "escaped.wav"))
      process.env.LOCAL_TTS_VOICES_DIR = voicesDir

      // Symlink pointing outside voicesDir must be rejected
      expect(resolveLocalTtsVoiceAudio(tmp, "escaped")).toBeNull()

      const sampleRate = 24000
      const dataSize = sampleRate * 2
      const wav = Buffer.alloc(44 + dataSize)
      wav.write("RIFF", 0, "ascii")
      wav.writeUInt32LE(36 + dataSize, 4)
      wav.write("WAVE", 8, "ascii")
      wav.write("fmt ", 12, "ascii")
      wav.writeUInt32LE(16, 16)
      wav.writeUInt16LE(1, 20)
      wav.writeUInt16LE(1, 22)
      wav.writeUInt32LE(sampleRate, 24)
      wav.writeUInt32LE(sampleRate * 2, 28)
      wav.writeUInt16LE(2, 32)
      wav.writeUInt16LE(16, 34)
      wav.write("data", 36, "ascii")
      wav.writeUInt32LE(dataSize, 40)
      for (let i = 0; i < sampleRate; i++) {
        wav.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 330 * i) / sampleRate) * 10000), 44 + i * 2)
      }

      const saved = await saveLocalTtsVoiceAsync(tmp, {
        name: "async-voice",
        audioBytes: new Uint8Array(wav),
        sourceExt: ".wav",
        transcript: "Async normalized voice",
      })
      expect(saved.name).toBe("async-voice")
      expect(saved.durationSec).toBeCloseTo(1.0, 1)
    } finally {
      if (prevVoicesDir === undefined) delete process.env.LOCAL_TTS_VOICES_DIR
      else process.env.LOCAL_TTS_VOICES_DIR = prevVoicesDir
      rmSync(tmp, { recursive: true, force: true })
    }

    // 3. applySyncedPostStatus prevents multi-platform published <-> scheduled ping-pong
    const nowMs = Date.parse("2026-12-07T12:00:00.000Z")
    const pastIso = "2026-12-05T10:00:00.000Z"
    const futureIso1 = "2026-12-10T10:00:00.000Z"
    const futureIso2 = "2026-12-12T10:00:00.000Z"
    const store = structuredClone(DEFAULT_STUDIO_DATA)

    // Case A: single future YouTube upload mistakenly marked published -> corrected to scheduled
    upsertProjectOverride(store, "single-sched", { status: "published" })
    upsertPlatformPerformance(store, "single-sched", "yt", {
      views: 0,
      likes: 0,
      comments: 0,
      shares: 0,
      saves: 0,
      followersGained: 0,
      publishedAt: futureIso1,
    })
    applySyncedPostStatus(store, "single-sched", "yt", futureIso1, nowMs)
    expect(store.overrides["single-sched"]?.status).toBe("scheduled")
    expect(store.overrides["single-sched"]?.scheduledAt).toBe(futureIso1)

    // Rescheduled to a later date -> updates scheduledAt
    applySyncedPostStatus(store, "single-sched", "yt", futureIso2, nowMs)
    expect(store.overrides["single-sched"]?.status).toBe("scheduled")
    expect(store.overrides["single-sched"]?.scheduledAt).toBe(futureIso2)

    // Case B: already live on YouTube (past publishedAt), then scheduled on TikTok (future)
    // MUST remain published (no ping-pong), while still tracking TikTok in scheduledPlatforms
    upsertPlatformPerformance(store, "multi-live", "yt", {
      views: 500,
      likes: 20,
      comments: 3,
      shares: 2,
      saves: 5,
      followersGained: 1,
      publishedAt: pastIso,
      url: "https://youtu.be/abc12345678",
    })
    applySyncedPostStatus(store, "multi-live", "yt", pastIso, nowMs)
    expect(store.overrides["multi-live"]?.status).toBe("published")

    upsertPlatformPerformance(store, "multi-live", "tt", {
      views: 0,
      likes: 0,
      comments: 0,
      shares: 0,
      saves: 0,
      followersGained: 0,
      publishedAt: futureIso1,
    })
    applySyncedPostStatus(store, "multi-live", "tt", futureIso1, nowMs)
    expect(store.overrides["multi-live"]?.status).toBe("published")
    expect(store.overrides["multi-live"]?.scheduledPlatforms).toContain("tt")
    expect(store.overrides["multi-live"]?.scheduledAt).toBe(futureIso1)
  })

  test("security hardening blocks missing Host, S3 SSRF/cred exfil, sensitive mirror dirs, symlink asset leaks, and unsanitized ideas", async () => {
    // Missing/empty Host header must be rejected
    expect(isAllowedHostHeader(null, "127.0.0.1", 4310)).toBe(false)
    expect(isAllowedHostHeader("", "127.0.0.1", 4310)).toBe(false)

    // Private/loopback SSRF detection
    expect(isPrivateOrLoopbackHost("127.0.0.1")).toBe(true)
    expect(isPrivateOrLoopbackHost("169.254.169.254")).toBe(true)
    expect(isPrivateOrLoopbackHost("10.0.0.1")).toBe(true)
    expect(isPrivateOrLoopbackHost("192.168.1.10")).toBe(true)
    expect(isPrivateOrLoopbackHost("172.16.0.5")).toBe(true)
    expect(isPrivateOrLoopbackHost("localhost")).toBe(true)
    expect(isPrivateOrLoopbackHost("[::1]")).toBe(true)
    expect(isPrivateOrLoopbackHost("abc123.r2.cloudflarestorage.com")).toBe(false)

    // Cloud S3 endpoint SSRF & credential exfiltration guards
    const prevAllowLocal = process.env.STUDIO_ALLOW_LOCAL_S3_ENDPOINT
    delete process.env.STUDIO_ALLOW_LOCAL_S3_ENDPOINT
    try {
      expect(() => validateCloudEndpoint("http://169.254.169.254/latest/meta-data")).toThrow()
      expect(() => validateCloudEndpoint("https://127.0.0.1:9000")).toThrow()
      expect(() => validateCloudEndpoint("http://s3.us-east-1.amazonaws.com")).toThrow()
      // Unsaved endpoint origin mismatch with stored credentials must throw
      expect(() =>
        validateCloudEndpoint("https://attacker.example.com", {
          savedEndpoint: "https://acct.r2.cloudflarestorage.com",
        })
      ).toThrow(/Save your Cloud Sync settings/)
      // Matching saved HTTPS public endpoint succeeds
      expect(() =>
        validateCloudEndpoint("https://acct.r2.cloudflarestorage.com", {
          savedEndpoint: "https://acct.r2.cloudflarestorage.com",
        })
      ).not.toThrow()
    } finally {
      if (prevAllowLocal !== undefined) process.env.STUDIO_ALLOW_LOCAL_S3_ENDPOINT = prevAllowLocal
    }

    // Local mirror guards: block studio/, examples/, ~/.ssh, and avoid mkdirSync on read-only /test
    const tmpBase = mkdtempSync(join(tmpdir(), "cm-sec-hardening-"))
    try {
      const fakeRepo = join(tmpBase, "repo")
      const fakeTutorial = join(fakeRepo, "examples", "tutorial")
      mkdirSync(join(fakeRepo, "projects", "demo-proj"), { recursive: true })
      mkdirSync(join(fakeRepo, "studio"), { recursive: true })
      mkdirSync(join(fakeTutorial, "public"), { recursive: true })

      expect(() => validateLocalMirrorDir(fakeRepo, join(fakeRepo, "studio"))).toThrow()
      expect(() => validateLocalMirrorDir(fakeRepo, join(fakeRepo, "examples"))).toThrow()
      expect(() => validateLocalMirrorDir(fakeRepo, "~/.ssh")).toThrow()
      expect(() => validateLocalMirrorDir(fakeRepo, "~/.aws")).toThrow()

      const nonExistentMirror = join(tmpBase, "not-created-yet")
      const conn = await testCloudStorageConnection(fakeRepo, {
        ...DEFAULT_CLOUD_SYNC_CONFIG,
        enabled: true,
        provider: "local-mirror",
        localMirrorDir: nonExistentMirror,
      })
      expect(conn.ok).toBe(true)
      expect(conn.objectCount).toBe(0)
      expect(existsSync(nonExistentMirror)).toBe(false)

      // resolveProjectDir blocks path traversal; syncProjectAssetsToPublic blocks escaping symlinks
      expect(resolveProjectDir(fakeTutorial, "../studio")).toBeNull()
      expect(resolveProjectDir(fakeTutorial, "a/b")).toBeNull()
      const resolvedDemo = resolveProjectDir(fakeTutorial, "demo-proj")
      expect(resolvedDemo).not.toBeNull()

      const outsideSecret = join(tmpBase, "outside-secret.mp3")
      writeFileSync(outsideSecret, "secret-audio")
      const insideAudio = join(fakeRepo, "projects", "demo-proj", "demo-proj-voice.mp3")
      writeFileSync(insideAudio, "valid-audio")
      const escapingLink = join(fakeRepo, "projects", "demo-proj", "escape.mp3")
      symlinkSync(outsideSecret, escapingLink)

      syncProjectAssetsToPublic(fakeTutorial, resolvedDemo!)
      expect(existsSync(join(fakeTutorial, "public", "demo-proj-voice.mp3"))).toBe(true)
      expect(existsSync(join(fakeTutorial, "public", "escape.mp3"))).toBe(false)
    } finally {
      rmSync(tmpBase, { recursive: true, force: true })
    }

    // Idea suggestion sanitization strips unknown keys and clamps values
    expect(sanitizeIdeaSuggestion({}).ok).toBe(false)
    const cleanIdea = sanitizeIdeaSuggestion({
      title: "Why DNS Rebinding Breaks Localhost Tools",
      viralScore: 999,
      targetDurationSec: 999999,
      platforms: ["yt", "tt", "evil-platform"],
      maliciousPayload: "should-be-stripped",
    })
    expect(cleanIdea.ok).toBe(true)
    if (cleanIdea.ok) {
      expect(cleanIdea.idea.viralScore).toBe(100)
      expect(cleanIdea.idea.targetDurationSec).toBe(7200)
      expect(cleanIdea.idea.platforms).toEqual(["yt", "tt"])
      expect("maliciousPayload" in cleanIdea.idea).toBe(false)
    }
  })

  test("isAllowedStyleGalleryAssetPath strictly allows only gallery HTML, style/lib scripts, and fonts", () => {
    const tutorialRoot = join(REPO_ROOT, "examples", "tutorial")
    expect(isAllowedStyleGalleryAssetPath(tutorialRoot, join(tutorialRoot, "style-gallery.html"))).toBe(true)
    expect(isAllowedStyleGalleryAssetPath(tutorialRoot, join(tutorialRoot, "src/style/manga.js"))).toBe(true)
    expect(isAllowedStyleGalleryAssetPath(tutorialRoot, join(tutorialRoot, "src/style/registry.js"))).toBe(true)
    expect(isAllowedStyleGalleryAssetPath(tutorialRoot, join(tutorialRoot, "src/lib/harness.js"))).toBe(true)
    expect(isAllowedStyleGalleryAssetPath(tutorialRoot, join(tutorialRoot, "public/fonts/fonts.css"))).toBe(true)

    // Blocks traversal, secrets, package files, non-gallery scripts, and arbitrary assets
    expect(isAllowedStyleGalleryAssetPath(tutorialRoot, join(tutorialRoot, "../.."))).toBe(false)
    expect(isAllowedStyleGalleryAssetPath(tutorialRoot, join(tutorialRoot, "package.json"))).toBe(false)
    expect(isAllowedStyleGalleryAssetPath(tutorialRoot, join(tutorialRoot, ".env"))).toBe(false)
    expect(isAllowedStyleGalleryAssetPath(tutorialRoot, join(tutorialRoot, "client_secrets.json"))).toBe(false)
    expect(isAllowedStyleGalleryAssetPath(tutorialRoot, join(tutorialRoot, "scripts/render.ts"))).toBe(false)
    expect(isAllowedStyleGalleryAssetPath(tutorialRoot, join(tutorialRoot, "src/videos/index.ts"))).toBe(false)
    expect(isAllowedStyleGalleryAssetPath(tutorialRoot, join(tutorialRoot, "public/fonts/evil.js"))).toBe(false)

    // Blocks symlink escaping outside tutorialRoot
    const tmpBase = mkdtempSync(join(tmpdir(), "code-motion-gallery-test-"))
    try {
      const fakeTutorial = join(tmpBase, "tutorial")
      mkdirSync(join(fakeTutorial, "src", "style"), { recursive: true })
      const outsideSecret = join(tmpBase, "outside.js")
      writeFileSync(outsideSecret, "console.log('secret')")
      const escapingLink = join(fakeTutorial, "src", "style", "escape.js")
      symlinkSync(outsideSecret, escapingLink)
      expect(isAllowedStyleGalleryAssetPath(fakeTutorial, escapingLink)).toBe(false)

      // isAllowedPromptFilePath strictly allows flat prompts/*.md and blocks traversal/symlinks
      expect(isAllowedPromptFilePath(REPO_ROOT, join(REPO_ROOT, "prompts", "brutalist.md"))).toBe(true)
      expect(isAllowedPromptFilePath(REPO_ROOT, join(REPO_ROOT, "prompts", "satellite-mapcast.md"))).toBe(true)
      expect(isAllowedPromptFilePath(REPO_ROOT, join(REPO_ROOT, "README.md"))).toBe(false)
      expect(isAllowedPromptFilePath(REPO_ROOT, join(REPO_ROOT, "prompts", "../README.md"))).toBe(false)
      expect(isAllowedPromptFilePath(REPO_ROOT, join(REPO_ROOT, "prompts", "nested/foo.md"))).toBe(false)
      expect(isAllowedPromptFilePath(REPO_ROOT, join(REPO_ROOT, "prompts", "evil.js"))).toBe(false)

      const fakeRepo = join(tmpBase, "repo")
      mkdirSync(join(fakeRepo, "prompts"), { recursive: true })
      const outsideMd = join(tmpBase, "secret.md")
      writeFileSync(outsideMd, "# secret")
      const escapingPrompt = join(fakeRepo, "prompts", "escape.md")
      symlinkSync(outsideMd, escapingPrompt)
      expect(isAllowedPromptFilePath(fakeRepo, escapingPrompt)).toBe(false)
    } finally {
      rmSync(tmpBase, { recursive: true, force: true })
    }
  })
})
