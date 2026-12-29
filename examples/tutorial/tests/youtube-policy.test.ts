import { describe, expect, test } from "bun:test"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { resolveCreatorVoicePreset } from "../scripts/tts-engines"
import {
  acquireYouTubeUploadLock,
  auditTvGlobalReadiness,
  auditYouTubePolicy,
  checkCrossChannelDuplicate,
  checkSameChannelDuplicate,
  computeFileSha256,
  detectGenericEdgeTtsInNarration,
  extractTopicKeywords,
  formatPolicyAuditReport,
  formatTvReadinessReport,
  getUploadedChannelsForProject,
  inferChannelProfileFromUploadMeta,
  injectProvenanceIntoDescription,
  isGenericEdgeTtsVoice,
  loadYouTubeUploadLedger,
  recordYouTubeUpload,
  resolveSyntheticMediaDisclosure,
  saveYouTubeUploadLedger,
  type YouTubeUploadLedger,
} from "../scripts/youtube-policy"
import { backfillYouTubeUploadLedger } from "../scripts/lint-policy"
import { parseVariantArgs } from "../scripts/variant-args"

describe("YouTube Policy Guardrails", () => {
  describe("1. Synthetic media disclosure (status.containsSyntheticMedia)", () => {
    test("defaults to false for stylized Canvas 2D motion graphics", () => {
      const res = resolveSyntheticMediaDisclosure({
        description: "How Knight Capital lost $440M in 45 minutes — wireframe animation.",
        tags: ["engineering", "software", "wireframe"],
      })
      expect(res.containsSyntheticMedia).toBe(false)
      expect(res.source).toBe("default")
    })

    test("CLI flags override social.json config", () => {
      const enabled = resolveSyntheticMediaDisclosure({
        cliSynthetic: true,
        configValue: false,
      })
      expect(enabled.containsSyntheticMedia).toBe(true)
      expect(enabled.source).toBe("cli")

      const disabled = resolveSyntheticMediaDisclosure({
        cliNoSynthetic: true,
        configValue: true,
      })
      expect(disabled.containsSyntheticMedia).toBe(false)
      expect(disabled.source).toBe("cli")
    })

    test("respects explicit config value when CLI flag is absent", () => {
      const res = resolveSyntheticMediaDisclosure({ configValue: true })
      expect(res.containsSyntheticMedia).toBe(true)
      expect(res.source).toBe("config")
    })

    test("infers true when realistic synthetic video cues appear in metadata", () => {
      const res = resolveSyntheticMediaDisclosure({
        description: "Photorealistic AI news anchor generated with Veo 3",
      })
      expect(res.containsSyntheticMedia).toBe(true)
      expect(res.source).toBe("inferred")
    })
  })

  describe("2. Human-authorship provenance footer", () => {
    test("injects English provenance by default on secondary channel without personal fallback", () => {
      const savedName = process.env.REMOTION_CREATOR_NAME
      const savedOwner = process.env.REMOTION_COPYRIGHT_OWNER
      const savedYt = process.env.REMOTION_YOUTUBE_HANDLE
      const savedSocial = process.env.REMOTION_SOCIAL_HANDLE
      try {
        delete process.env.REMOTION_CREATOR_NAME
        delete process.env.REMOTION_COPYRIGHT_OWNER
        delete process.env.REMOTION_YOUTUBE_HANDLE
        delete process.env.REMOTION_SOCIAL_HANDLE
        const clean = injectProvenanceIntoDescription("Bug breakdown #shorts", {
          channel: "demo-motion",
          lang: "en",
        })
        expect(clean.injected).toBe(true)
        expect(clean.description).toContain("code-motion-skill")
        expect(clean.description).not.toContain("@")

        process.env.REMOTION_CREATOR_NAME = "Demo Creator"
        process.env.REMOTION_YOUTUBE_HANDLE = "@DemoChannel"
        const named = injectProvenanceIntoDescription("Bug breakdown #shorts", {
          channel: "demo-motion",
          lang: "en",
        })
        expect(named.injected).toBe(true)
        expect(named.description).toContain("Demo Creator (@DemoChannel)")
        expect(named.description).toContain("code-motion-skill")
      } finally {
        if (savedName === undefined) delete process.env.REMOTION_CREATOR_NAME
        else process.env.REMOTION_CREATOR_NAME = savedName
        if (savedOwner === undefined) delete process.env.REMOTION_COPYRIGHT_OWNER
        else process.env.REMOTION_COPYRIGHT_OWNER = savedOwner
        if (savedYt === undefined) delete process.env.REMOTION_YOUTUBE_HANDLE
        else process.env.REMOTION_YOUTUBE_HANDLE = savedYt
        if (savedSocial === undefined) delete process.env.REMOTION_SOCIAL_HANDLE
        else process.env.REMOTION_SOCIAL_HANDLE = savedSocial
      }
    })

    test("injects Thai provenance when lang is th on secondary channel", () => {
      const res = injectProvenanceIntoDescription("เรื่องเล่าเงาอีสาน", {
        channel: "demo-motion",
        lang: "th",
      })
      expect(res.injected).toBe(true)
      expect(res.description).toContain("แอนิเมชันสร้างด้วยโค้ด Canvas 2D")
    })

    test("skips default injection on primary default channel unless opted in", () => {
      const skipped = injectProvenanceIntoDescription("Flutter live talk", {
        channel: "default",
        lang: "th",
      })
      expect(skipped.injected).toBe(false)

      const optedIn = injectProvenanceIntoDescription("Flutter live talk", {
        channel: "default",
        lang: "en",
        provenance: true,
      })
      expect(optedIn.injected).toBe(true)
    })

    test("is idempotent and respects --no-provenance / provenance: false", () => {
      const first = injectProvenanceIntoDescription("Hello", { channel: "demo-motion", lang: "en" })
      const second = injectProvenanceIntoDescription(first.description, { channel: "demo-motion", lang: "en" })
      expect(second.injected).toBe(false)
      expect(second.description).toBe(first.description)

      const disabled = injectProvenanceIntoDescription("Hello", {
        channel: "demo-motion",
        disabledByCli: true,
      })
      expect(disabled.injected).toBe(false)
    })
  })

  describe("3. Cross-channel duplicate upload ledger", () => {
    test("flags duplicate projectId and identical MP4 sha256 across primary and secondary channels", () => {
      let ledger: YouTubeUploadLedger = { version: 1, uploads: [] }
      ledger = recordYouTubeUpload(ledger, {
        projectId: "knight-capital-bug-v2",
        channel: "demo-motion",
        videoId: "abc12345678",
        aspect: "9:16",
        sha256: "deadbeef001122334455",
      })

      // Same channel is fine (re-upload / landscape cut)
      expect(
        checkCrossChannelDuplicate(ledger, {
          projectId: "knight-capital-bug-v2",
          channel: "demo-motion",
          sha256: "deadbeef001122334455",
        }).isDuplicate
      ).toBe(false)

      // Different channel by projectId -> blocked
      const byProject = checkCrossChannelDuplicate(ledger, {
        projectId: "knight-capital-bug-v2",
        channel: "default",
      })
      expect(byProject.isDuplicate).toBe(true)
      expect(byProject.matchedBy).toBe("projectId")

      // Different channel & renamed projectId but same MP4 sha256 -> blocked
      const byHash = checkCrossChannelDuplicate(ledger, {
        projectId: "knight-capital-reupload",
        channel: "default",
        sha256: "deadbeef001122334455",
      })
      expect(byHash.isDuplicate).toBe(true)
      expect(byHash.matchedBy).toBe("sha256")

      expect(getUploadedChannelsForProject(ledger, "knight-capital-bug-v2")).toEqual(["demo-motion"])
    })

    test("persists ledger to disk and hashes files cleanly", () => {
      const tmp = mkdtempSync(join(tmpdir(), "yt-policy-"))
      try {
        const ledgerPath = join(tmp, ".youtube-uploads.json")
        const fakeMp4 = join(tmp, "video.mp4")
        writeFileSync(fakeMp4, "fake-mp4-bytes")
        const sha = computeFileSha256(fakeMp4)
        expect(sha).toBeDefined()
        expect(sha!.length).toBe(64)

        const ledger = recordYouTubeUpload(loadYouTubeUploadLedger(ledgerPath), {
          projectId: "suez-story",
          channel: "demo-motion",
          aspect: "16:9",
          sha256: sha,
        })
        saveYouTubeUploadLedger(ledgerPath, ledger)
        const reloaded = loadYouTubeUploadLedger(ledgerPath)
        expect(reloaded.uploads).toHaveLength(1)
        expect(reloaded.uploads[0]?.sha256).toBe(sha)
      } finally {
        rmSync(tmp, { recursive: true, force: true })
      }
    })

    test("blocks same-channel duplicate project+aspect or identical sha256 while allowing companion aspect", () => {
      const ledger: YouTubeUploadLedger = {
        version: 1,
        uploads: [
          {
            projectId: "horoscope-2027-ep01",
            channel: "demo-motion",
            videoId: "BGAXnFnTnLQ",
            aspect: "9:16",
            sha256: "aaaa1111bbbb2222",
            uploadedAt: "2026-12-07T08:38:23Z",
            publishAt: "2026-12-08T05:00:00Z",
          },
        ],
      }

      // Same channel + same project + same aspect -> blocked
      const sameAspect = checkSameChannelDuplicate(ledger, {
        projectId: "horoscope-2027-ep01",
        channel: "demo-motion",
        aspect: "9:16",
      })
      expect(sameAspect.isDuplicate).toBe(true)
      expect(sameAspect.matchedBy).toBe("projectId")

      // Same channel + same project + different aspect (e.g. 16:9 companion cut) + different sha256 -> allowed
      const companionAspect = checkSameChannelDuplicate(ledger, {
        projectId: "horoscope-2027-ep01",
        channel: "demo-motion",
        aspect: "16:9",
        sha256: "cccc3333dddd4444",
      })
      expect(companionAspect.isDuplicate).toBe(false)

      // Same channel + identical MP4 sha256 under renamed project -> blocked
      const sameHash = checkSameChannelDuplicate(ledger, {
        projectId: "horoscope-copy",
        channel: "demo-motion",
        aspect: "16:9",
        sha256: "aaaa1111bbbb2222",
      })
      expect(sameHash.isDuplicate).toBe(true)
      expect(sameHash.matchedBy).toBe("sha256")

      // auditYouTubePolicy only enforces SAME_CHANNEL_DUPLICATE when blockSameChannelDuplicate is enabled
      const lintAudit = auditYouTubePolicy({
        projectId: "horoscope-2027-ep01",
        channel: "demo-motion",
        aspect: "9:16",
        ledger,
      })
      expect(lintAudit.errors.map((e) => e.code)).not.toContain("SAME_CHANNEL_DUPLICATE")

      const uploadAudit = auditYouTubePolicy({
        projectId: "horoscope-2027-ep01",
        channel: "demo-motion",
        aspect: "9:16",
        blockSameChannelDuplicate: true,
        ledger,
      })
      expect(uploadAudit.ok).toBe(false)
      expect(uploadAudit.errors.map((e) => e.code)).toContain("SAME_CHANNEL_DUPLICATE")
    })

    test("acquires and releases atomic upload lock and reclaims stale locks", () => {
      const tmp = mkdtempSync(join(tmpdir(), "yt-lock-"))
      try {
        const ledgerPath = join(tmp, ".youtube-uploads.json")
        const lock = acquireYouTubeUploadLock(ledgerPath, {
          channel: "demo-motion",
          projectId: "horoscope-2027-ep01",
          aspect: "9:16",
        })

        // Concurrent lock for same (channel, project, aspect) fails immediately
        expect(() =>
          acquireYouTubeUploadLock(ledgerPath, {
            channel: "demo-motion",
            projectId: "horoscope-2027-ep01",
            aspect: "9:16",
          })
        ).toThrow(/already in progress/i)

        // Different aspect on same project is allowed
        const landscapeLock = acquireYouTubeUploadLock(ledgerPath, {
          channel: "demo-motion",
          projectId: "horoscope-2027-ep01",
          aspect: "16:9",
        })
        landscapeLock.release()
        lock.release()

        // Re-acquiring after release succeeds
        const reacquired = acquireYouTubeUploadLock(ledgerPath, {
          channel: "demo-motion",
          projectId: "horoscope-2027-ep01",
          aspect: "9:16",
        })
        reacquired.release()

        // Stale lock from dead PID is reclaimed automatically
        writeFileSync(
          lock.lockPath,
          JSON.stringify({ pid: 99999999, startedAt: "2020-01-01T00:00:00.000Z" }),
          "utf8"
        )
        const reclaimed = acquireYouTubeUploadLock(ledgerPath, {
          channel: "demo-motion",
          projectId: "horoscope-2027-ep01",
          aspect: "9:16",
        })
        reclaimed.release()
      } finally {
        rmSync(tmp, { recursive: true, force: true })
      }
    })
  })

  describe("4. Pre-flight Inauthentic Content policy linter", () => {
    test("detects stock Microsoft Edge TTS voices but allows local/ElevenLabs/GCP", () => {
      expect(isGenericEdgeTtsVoice("edge", "en-US-ChristopherNeural")).toBe(true)
      expect(isGenericEdgeTtsVoice(undefined, "th-TH-NiwatNeural")).toBe(true)
      expect(isGenericEdgeTtsVoice("local", "creator")).toBe(false)
      expect(isGenericEdgeTtsVoice("elevenlabs", "voice123")).toBe(false)

      const edgeCheck = detectGenericEdgeTtsInNarration({
        voice: "en-US-ChristopherNeural",
        beats: [{ text: "Hello" }],
      })
      expect(edgeCheck.usesGenericEdge).toBe(true)

      const localCheck = detectGenericEdgeTtsInNarration({
        engine: "local",
        voice: "creator",
        beats: [{ text: "Hello" }],
      })
      expect(localCheck.usesGenericEdge).toBe(false)
    })

    test("flags YMYL advice, horoscope templates, standalone AI music, and cross-channel duplicates", () => {
      const ledger: YouTubeUploadLedger = {
        version: 1,
        uploads: [
          {
            projectId: "horoscope-2027-ep01",
            channel: "default",
            aspect: "9:16",
            uploadedAt: "2026-12-06T10:00:00.000Z",
          },
        ],
      }

      const audit = auditYouTubePolicy({
        projectId: "horoscope-2027-ep01",
        channel: "demo-motion",
        title: "รหัสดาว 2570 — แนะนำหุ้น การันตีกำไร",
        narration: { voice: "th-TH-NiwatNeural", beats: [{ text: "วิธีรักษาโรคและลงทุนแล้วรวย" }] },
        hasNarration: true,
        ledger,
      })

      expect(audit.ok).toBe(false)
      const codes = audit.findings.map((f) => f.code)
      expect(codes).toContain("CROSS_CHANNEL_DUPLICATE")
      expect(codes).toContain("GENERIC_EDGE_TTS")
      expect(codes).toContain("YMYL_SENSITIVE_ADVICE")
      expect(codes).toContain("TEMPLATE_BURST")

      const report = formatPolicyAuditReport(audit, "horoscope-2027-ep01", "@demo.motion")
      expect(report).toContain("CROSS_CHANNEL_DUPLICATE")
    })

    test("flags standalone AI music videos without narration", () => {
      const audit = auditYouTubePolicy({
        projectId: "eternal-horizon",
        channel: "demo-motion",
        style: "music-video",
        hasNarration: false,
        hasLyrics: true,
        musicSource: "suno-track.mp3",
      })
      expect(audit.ok).toBe(true)
      expect(audit.warnings.map((w) => w.code)).toContain("STANDALONE_AI_MUSIC")
    })

    test("passes cleanly for original narrated tech explainer with creator voice", () => {
      const audit = auditYouTubePolicy({
        projectId: "knight-capital-bug-v2",
        channel: "demo-motion",
        title: "How 1 Forgotten Server Lost $440M in 45 Minutes",
        narration: {
          engine: "local",
          voice: "creator",
          beats: [{ text: "In August 2012, a single deployment flag cost Knight Capital $440 million." }],
        },
        hasNarration: true,
      })
      expect(audit.ok).toBe(true)
      expect(audit.warnings).toHaveLength(0)
    })
  })

  describe("5. Creator Voice Preset resolver", () => {
    test("prefers local voice clone when CREATOR_VOICE_REF_AUDIO is set", () => {
      const preset = resolveCreatorVoicePreset({
        locale: "th-TH",
        env: {
          CREATOR_VOICE_REF_AUDIO: "/voices/mo-ref.wav",
          CREATOR_VOICE_REF_TEXT: "สวัสดีครับ",
          CREATOR_VOICE_NAME: "mo-thai",
        },
      })
      expect(preset.engine).toBe("local")
      expect(preset.refAudio).toBe("/voices/mo-ref.wav")
      expect(preset.voice).toBe("mo-thai")
    })

    test("uses ElevenLabs creator voice clone with eleven_v3 for Thai", () => {
      const preset = resolveCreatorVoicePreset({
        locale: "th-TH",
        sampleText: "สวัสดีครับ",
        env: {
          CREATOR_ELEVENLABS_VOICE_ID: "voice_mo_123",
          ELEVENLABS_API_KEY: "sk-test",
        },
      })
      expect(preset.engine).toBe("elevenlabs")
      expect(preset.voice).toBe("voice_mo_123")
      expect(preset.model).toBe("eleven_v3")
    })

    test("throws an actionable setup error when no creator voice env is configured", () => {
      expect(() => resolveCreatorVoicePreset({ env: {} })).toThrow(/CREATOR_VOICE_REF_AUDIO/)
    })
  })

  describe("6. Ledger backfill & channel inference", () => {
    test("infers primary default vs secondary channel cleanly from Studio notes and oEmbed author_url", () => {
      expect(
        inferChannelProfileFromUploadMeta({
          notes: "@demo.motion (Scheduled Mon Dec 7): https://youtube.com/shorts/VIDEO_ID_01",
          primaryHandle: "@DemoMain",
        })
      ).toBe("demo-motion")
      expect(
        inferChannelProfileFromUploadMeta({
          notes: "@demomain (Public Dec 6): https://youtube.com/shorts/VIDEO_ID_02",
          primaryHandle: "@DemoMain",
        })
      ).toBe("default")
      expect(
        inferChannelProfileFromUploadMeta({
          authorUrl: "https://www.youtube.com/@demo.motion",
          primaryHandle: "@DemoMain",
        })
      ).toBe("demo-motion")
      expect(
        inferChannelProfileFromUploadMeta({
          authorUrl: "https://www.youtube.com/@DemoMain",
          primaryHandle: "@DemoMain",
        })
      ).toBe("default")
      expect(
        inferChannelProfileFromUploadMeta({
          authorName: "Demo Motion",
          primaryHandle: "@DemoMain",
        })
      ).toBe("demo-motion")
      // Email addresses in notes must not be mistaken for YouTube @handles
      expect(
        inferChannelProfileFromUploadMeta({
          notes: "Sponsor inquiry: contact@example.com (Public)",
          fallbackHandle: "default",
          primaryHandle: "@DemoMain",
        })
      ).toBe("default")
    })

    test("backfills YouTube upload ledger from Studio data JSON without network when useOEmbed=false", async () => {
      const tmp = mkdtempSync(join(tmpdir(), "yt-backfill-"))
      const prevYtHandle = process.env.REMOTION_YOUTUBE_HANDLE
      try {
        process.env.REMOTION_YOUTUBE_HANDLE = "@DemoMain"
        const studioPath = join(tmp, ".studio-data.json")
        const ledgerPath = join(tmp, ".youtube-uploads.json")
        writeFileSync(
          studioPath,
          JSON.stringify({
            overrides: {
              "flutter-2026": {
                title: "Flutter in 2026",
                performance: {
                  yt: {
                    externalId: "VIDEO_ID_01",
                    url: "https://www.youtube.com/shorts/VIDEO_ID_01",
                    publishedAt: "2026-12-06T11:37:00Z",
                    notes: "@DemoMain (Public)",
                  },
                },
              },
              "isan-ghost-ep01": {
                title: "เงาอีสาน EP.01",
                performance: {
                  yt: {
                    externalId: "VIDEO_ID_02",
                    url: "https://www.youtube.com/watch?v=VIDEO_ID_02",
                    publishedAt: "2026-12-06T10:17:37Z",
                    notes: "@demo.motion (Public)",
                  },
                },
              },
            },
          })
        )
        const res = await backfillYouTubeUploadLedger({
          useOEmbed: false,
          studioDataPath: studioPath,
          ledgerPath,
        })
        expect(res.totalEntries).toBe(2)
        expect(res.entries.find((e) => e.projectId === "flutter-2026")?.channel).toBe("default")
        expect(res.entries.find((e) => e.projectId === "isan-ghost-ep01")?.channel).toBe("demo-motion")
      } finally {
        if (prevYtHandle === undefined) delete process.env.REMOTION_YOUTUBE_HANDLE
        else process.env.REMOTION_YOUTUBE_HANDLE = prevYtHandle
        rmSync(tmp, { recursive: true, force: true })
      }
    })
  })

  describe("7. Connected TV & Global Long-Form (--tv) preset", () => {
    test("parseVariantArgs --tv defaults to 1920x1080 16:9, hides burned-in captions, and supports --4k & --captions override", () => {
      const tv = parseVariantArgs(["knight-capital-bug-v2", "--tv"])
      expect(tv.tvMode).toBe(true)
      expect(tv.aspect).toBe("16:9")
      expect(tv.dimensions).toEqual({ width: 1920, height: 1080 })
      expect(tv.disableCaptions).toBe(true)
      expect(tv.variant.tv).toBe(true)
      expect(tv.variant.hideCaptions).toBe(true)
      expect(tv.suffix).toBe("tv")

      const tv4k = parseVariantArgs(["saphan-nam-movie", "--tv", "--4k", "--captions"])
      expect(tv4k.dimensions).toEqual({ width: 3840, height: 2160 })
      expect(tv4k.disableCaptions).toBe(false)
      expect(tv4k.variant.hideCaptions).toBeUndefined()

      const noCap = parseVariantArgs(["tutorial", "--no-captions"])
      expect(noCap.tvMode).toBe(false)
      expect(noCap.disableCaptions).toBe(true)
    })

    test("auditTvGlobalReadiness flags 720p, <8m mid-roll, missing spoken keywords, localizations, and CC", () => {
      expect(extractTopicKeywords("How 1 Forgotten Server Lost $440M #shorts")).toContain("server")

      const weak = auditTvGlobalReadiness({
        projectId: "demo-short",
        width: 1280,
        height: 720,
        durationSec: 60,
        title: "Quantum Cryptography Explained",
        narration: {
          duration: 60,
          beats: [{ start: 0, text: "Hello everyone, welcome back to the channel today!" }],
        },
        localizationCount: 0,
        captionTrackCount: 0,
      })
      expect(weak.tvReady).toBe(false)
      expect(weak.midrollEligible).toBe(false)
      const codes = weak.findings.map((f) => f.code)
      expect(codes).toContain("TV_RESOLUTION_LOW")
      expect(codes).toContain("MIDROLL_UNDER_8MIN")
      expect(codes).toContain("OPENING_SPOKEN_KEYWORDS")
      expect(codes).toContain("GLOBAL_LOCALIZATIONS_MISSING")
      expect(codes).toContain("NATIVE_CC_MISSING")

      const strong = auditTvGlobalReadiness({
        projectId: "saphan-nam-movie",
        width: 1920,
        height: 1080,
        durationSec: 600,
        title: "Quantum Cryptography Explained",
        narration: {
          duration: 600,
          beats: [{ start: 0, text: "Quantum cryptography is about to break modern encryption." }],
        },
        localizationCount: 6,
        captionTrackCount: 7,
      })
      expect(strong.tvReady).toBe(true)
      expect(strong.midrollEligible).toBe(true)
      expect(strong.findings).toHaveLength(0)
      expect(formatTvReadinessReport(strong, "saphan-nam-movie")).toContain("TV-ready")

      // Thai vowels & tone marks (\p{M}) must be preserved in keyword extraction
      const thaiKw = extractTopicKeywords("เงาอีสาน EP.01: สายสิญจน์ขาด #shorts")
      expect(thaiKw).toContain("อีสาน")
      expect(thaiKw).toContain("สิญจน์")
      const thaiReady = auditTvGlobalReadiness({
        projectId: "isan-ghost-ep01",
        width: 1920,
        height: 1080,
        durationSec: 520,
        title: "เงาอีสาน EP.01: สายสิญจน์ขาด",
        narration: {
          duration: 520,
          beats: [{ start: 0, text: "คืนนั้นสายสิญจน์ขาดกลางหมู่บ้าน" }],
        },
        localizationCount: 3,
        captionTrackCount: 3,
      })
      expect(thaiReady.findings.map((f) => f.code)).not.toContain("OPENING_SPOKEN_KEYWORDS")

      // Unrendered TV master (missing width) must NOT claim tvReady=true
      const unrendered = auditTvGlobalReadiness({
        projectId: "draft-movie",
        localizationCount: 2,
        captionTrackCount: 2,
      })
      expect(unrendered.tvReady).toBe(false)
      expect(unrendered.findings.map((f) => f.code)).toContain("TV_MASTER_MISSING")

      // Narrowed regexes: CS/tech explainers mentioning minimax / treat / diagnose must not false-positive
      expect(
        resolveSyntheticMediaDisclosure({
          description: "Minimax algorithm with alpha-beta pruning in chess",
        }).containsSyntheticMedia
      ).toBe(false)
      const techAudit = auditYouTubePolicy({
        projectId: "browser-cookies",
        channel: "demo-motion",
        title: "How browsers treat cookies and how to diagnose auth bugs",
        narration: { engine: "local", voice: "creator", beats: [{ text: "Let's diagnose the bug." }] },
        hasNarration: true,
      })
      expect(techAudit.warnings.map((w) => w.code)).not.toContain("YMYL_SENSITIVE_ADVICE")

      // Scheduled episodes spaced 7 days apart uploaded in one session must not false-trigger TEMPLATE_BURST
      let spacedLedger: YouTubeUploadLedger = { version: 1, uploads: [] }
      spacedLedger = recordYouTubeUpload(spacedLedger, {
        projectId: "history-ep01",
        channel: "demo-motion",
        aspect: "16:9",
        uploadedAt: "2026-12-07T10:00:00.000Z",
        publishAt: "2026-12-10T10:00:00.000Z",
      })
      spacedLedger = recordYouTubeUpload(spacedLedger, {
        projectId: "history-ep02",
        channel: "demo-motion",
        aspect: "16:9",
        uploadedAt: "2026-12-07T10:05:00.000Z",
        publishAt: "2026-12-17T10:00:00.000Z",
      })
      const ep3Audit = auditYouTubePolicy({
        projectId: "history-ep03",
        channel: "demo-motion",
        title: "History Episode 3",
        narration: { engine: "local", voice: "creator", beats: [{ text: "History episode 3." }] },
        hasNarration: true,
        ledger: spacedLedger,
        publishAt: "2026-12-24T10:00:00.000Z",
        now: new Date("2026-12-07T10:10:00.000Z"),
      })
      expect(ep3Audit.warnings.map((w) => w.code)).not.toContain("TEMPLATE_BURST")
    })
  })
})
