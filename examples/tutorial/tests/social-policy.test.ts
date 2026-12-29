import { describe, expect, test } from "bun:test"
import {
  auditAllPlatformsPolicy,
  auditMetaPolicy,
  auditTikTokPolicy,
  detectCommercialPromo,
  detectCompetitorPlatformMentions,
  detectEngagementBait,
  detectTrademarkSpecAd,
  formatMultiPlatformAuditReport,
  parsePolicyPlatforms,
} from "../scripts/social-policy"
import { appendBrandFooter } from "../scripts/social-utils"
import { buildTikTokPostInfo } from "../scripts/upload-tiktok"
import { auditYouTubePolicy, resolveSyntheticMediaDisclosure } from "../scripts/youtube-policy"
import { resolveBrandOverlay } from "../src/lib/brandOverlay"

describe("4-Platform Policy Guardrails (YT · TT · IG · FB)", () => {
  test("brandOverlay defaults 9:16 portrait to watermark-safe clean CTA (no competitor logos)", () => {
    const demoAccounts = [
      { short: "YT", platform: "YouTube", handle: "@DemoChannel", url: "https://www.youtube.com/@DemoChannel" },
      { short: "TT", platform: "TikTok", handle: "@demo.motion", url: "https://www.tiktok.com/@demo.motion" },
      { short: "IG", platform: "Instagram", handle: "@demo.ig", url: "https://www.instagram.com/demo.ig/" },
      { short: "FB", platform: "Facebook", handle: "demo.page", url: "https://www.facebook.com/demo.page/" },
    ]
    const portrait = resolveBrandOverlay({
      id: "knight-capital-bug-v2-vertical",
      duration: 62,
      t: 60,
      width: 1080,
      height: 1920,
      config: { socialHandle: "", socialAccounts: demoAccounts },
    })
    expect(portrait.ctaMode).toBe("clean")
    expect(portrait.socialAccounts).toHaveLength(0)
    expect(portrait.ctaHeadline).toBe("Follow for More")
    expect(portrait.ctaSubtext).toBe("@demo.motion")
    expect(portrait.ctaSubtext).not.toContain("YT")
    expect(portrait.ctaSubtext).not.toContain("IG")
    expect(portrait.ctaSubtext).not.toContain("FB")

    // Explicit opt-in still allows multi-platform grid when wanted
    const multiOverride = resolveBrandOverlay({
      id: "knight-capital-bug-v2-vertical",
      duration: 62,
      t: 60,
      width: 1080,
      height: 1920,
      config: { socialAccounts: demoAccounts },
      brand: { ctaMode: "multi-platform" },
    })
    expect(multiOverride.ctaMode).toBe("multi-platform")
    expect(multiOverride.socialAccounts.length).toBeGreaterThan(1)
  })

  test("appendBrandFooter keeps TikTok, Instagram, and Facebook captions native-only", () => {
    const demoAccounts = [
      { short: "YT", platform: "YouTube", handle: "@DemoChannel", url: "https://www.youtube.com/@DemoChannel" },
      { short: "TT", platform: "TikTok", handle: "@demo.motion", url: "https://www.tiktok.com/@demo.motion" },
      { short: "IG", platform: "Instagram", handle: "@demo.ig", url: "https://www.instagram.com/demo.ig/" },
      { short: "FB", platform: "Facebook", handle: "demo.page", url: "https://www.facebook.com/demo.page/" },
    ]
    const tt = appendBrandFooter("Pure code animation!", "tiktok", { socialAccounts: demoAccounts })
    expect(tt).toContain("@demo.motion")
    expect(tt).not.toMatch(/\b(?:YT|IG|FB):/i)
    expect(tt).not.toContain("Subscribe")

    const ig = appendBrandFooter("Pure code animation!", "instagram", { socialAccounts: demoAccounts })
    expect(ig).toContain("@demo.ig")
    expect(ig).not.toMatch(/\b(?:YT|TT|FB):/i)

    const fb = appendBrandFooter("Pure code animation!", "facebook", { socialAccounts: demoAccounts })
    expect(fb).toContain("demo.page")
    expect(fb).not.toMatch(/\b(?:YT|TT|IG):/i)
  })

  test("detects Wan2.2 / MLX live-action AI video clips, legacy voice MP3s, trademark spec ads, and duplicate movie cuts", () => {
    const wanDisclosure = resolveSyntheticMediaDisclosure({
      description: "Official Music Video — Songkran Thai Fusion",
      extraContext: "Local Self-Hosted Official MV Shot Generator using Apple Silicon MLX (Wan2.2-TI2V-5B 8-bit)",
    })
    expect(wanDisclosure.containsSyntheticMedia).toBe(true)
    expect(wanDisclosure.source).toBe("inferred")

    const ytAudit = auditYouTubePolicy({
      projectId: "coca-cola-refresh",
      channel: "demo-motion",
      title: "Coca-Cola Original Sensory Commercial",
      hasNarration: false,
      hasLegacyVoiceFile: true,
      multipleFullMovieVariants: ["saphan-nam-happy-1080p60.mp4", "saphan-nam-sad-1080p60.mp4"],
    })
    const codes = ytAudit.warnings.map((w) => w.code)
    expect(codes).toContain("LEGACY_UNTRACKED_VOICE")
    expect(codes).toContain("TRADEMARK_SPEC_AD")
    expect(codes).toContain("NEAR_DUPLICATE_MOVIE_CUTS")
  })

  test("auditTikTokPolicy blocks undisclosed realistic AI, flags <60s payout cliff, engagement bait, and commercial toggles", () => {
    const res = auditTikTokPolicy({
      projectId: "songkran-splash-mv",
      caption: "Vote in the comments: A or B! Watch full video on youtube.com/@DemoChannel",
      durationSec: 59.6,
      containsSyntheticMedia: true,
      isAigcConfigured: false,
      isCommercial: true,
      hasEngagementPrompts: true,
      hasVerticalVideoPath: false,
    })
    expect(res.ok).toBe(false)
    expect(res.errors.map((e) => e.code)).toContain("TIKTOK_AIGC_REQUIRED")
    const warnCodes = res.warnings.map((w) => w.code)
    expect(warnCodes).toContain("TIKTOK_UNDER_60S_PAYOUT")
    expect(warnCodes).toContain("TIKTOK_COMPETITOR_WATERMARK")
    expect(warnCodes).toContain("TIKTOK_ENGAGEMENT_BAIT")
    expect(warnCodes).toContain("TIKTOK_COMMERCIAL_DISCLOSURE")
    expect(warnCodes).toContain("TIKTOK_VERTICAL_PATH_MISSING")

    // Passing >60s stylized video with clean caption
    const clean = auditTikTokPolicy({
      projectId: "bangkok-pm25-december",
      caption: "ทำไมกรุงเทพฯ ฝุ่น PM2.5 พุ่งทุกเดือนธันวาคม? #science #bangkok",
      durationSec: 61.5,
      containsSyntheticMedia: false,
      hasVerticalVideoPath: true,
    })
    expect(clean.ok).toBe(true)
    expect(clean.warnings).toHaveLength(0)
  })

  test("auditMetaPolicy enforces AI Info label, competitor-logo demotion, engagement bait, and Reels length ceilings", () => {
    const igBlocked = auditMetaPolicy({
      platform: "ig",
      projectId: "songkran-splash-mv",
      caption: "Follow TT: @demo.motion! Comment A or B below!",
      durationSec: 222.4,
      containsSyntheticMedia: true,
      hasVerticalVideoPath: true,
    })
    expect(igBlocked.ok).toBe(false)
    expect(igBlocked.errors.map((e) => e.code)).toContain("META_AI_INFO_REQUIRED")
    expect(igBlocked.errors.map((e) => e.code)).toContain("META_REELS_TOO_LONG")
    expect(igBlocked.warnings.map((w) => w.code)).toContain("META_COMPETITOR_LOGO_DEMOTION")
    expect(igBlocked.warnings.map((w) => w.code)).toContain("META_ENGAGEMENT_BAIT")

    const fbOver90 = auditMetaPolicy({
      platform: "fb",
      projectId: "horoscope-2027-ep02",
      caption: "รหัสดาว 2570 ตอนที่ 2",
      durationSec: 104,
      containsSyntheticMedia: false,
      isTemplateRiskSeries: true,
      hasVerticalVideoPath: true,
    })
    expect(fbOver90.ok).toBe(true)
    expect(fbOver90.warnings.map((w) => w.code)).toContain("META_REELS_OVER_90S")
    expect(fbOver90.warnings.map((w) => w.code)).toContain("META_UNORIGINAL_TEMPLATE_RISK")
  })

  test("buildTikTokPostInfo wires is_aigc, brand_organic_toggle, and brand_content_toggle cleanly", () => {
    const minimal = buildTikTokPostInfo({
      caption: "Clean explainer",
      privacyLevel: "PUBLIC_TO_EVERYONE",
    })
    expect(minimal.is_aigc).toBeUndefined()
    expect(minimal.brand_organic_toggle).toBeUndefined()
    expect(minimal.brand_content_toggle).toBeUndefined()

    const full = buildTikTokPostInfo({
      caption: "AI MV launch",
      privacyLevel: "PUBLIC_TO_EVERYONE",
      isAigc: true,
      brandOrganicToggle: true,
      brandContentToggle: true,
    })
    expect(full.is_aigc).toBe(true)
    expect(full.brand_organic_toggle).toBe(true)
    expect(full.brand_content_toggle).toBe(true)
  })

  test("shared detectors and 4-platform orchestrator parse and format cleanly", () => {
    expect(parsePolicyPlatforms("yt,tt,meta")).toEqual(["yt", "tt", "ig", "fb"])
    expect(detectEngagementBait("พิมพ์เอถ้ารู้แล้ว หรือบีถ้าเพิ่งรู้วันนี้ครับ").detected).toBe(true)
    expect(detectCompetitorPlatformMentions("ig", "Watch on TikTok @demo.motion").detected).toBe(true)
    expect(detectCommercialPromo({ projectId: "code-motion-launch", title: "Launch" })).toBe(true)

    const combined = auditAllPlatformsPolicy({
      platforms: ["yt", "tt", "ig", "fb"],
      youtubeInput: {
        projectId: "thai-constitution-day",
        channel: "demo-motion",
        title: "วันรัฐธรรมนูญ 10 ธ.ค.",
        narration: { engine: "paxa", voice: "khanomkrok", beats: [{ text: "ประวัติศาสตร์รัฐธรรมนูญไทย" }] },
        hasNarration: true,
      },
      tiktokInput: {
        projectId: "thai-constitution-day",
        caption: "ประวัติศาสตร์รัฐธรรมนูญไทย",
        durationSec: 61.5,
        hasVerticalVideoPath: true,
      },
      instagramInput: {
        projectId: "thai-constitution-day",
        caption: "ประวัติศาสตร์รัฐธรรมนูญไทย",
        durationSec: 61.5,
        hasVerticalVideoPath: true,
      },
      facebookInput: {
        projectId: "thai-constitution-day",
        caption: "ประวัติศาสตร์รัฐธรรมนูญไทย",
        durationSec: 61.5,
        hasVerticalVideoPath: true,
      },
    })
    expect(combined.ok).toBe(true)
    expect(combined.allWarnings).toHaveLength(0)
    const report = formatMultiPlatformAuditReport(combined)
    expect(report).toContain("YouTube Policy Guardrails")
    expect(report).toContain("TikTok Policy Guardrails")
    expect(report).toContain("Instagram Reels Policy Guardrails")
    expect(report).toContain("Facebook Reels Policy Guardrails")
  })

  test("regression: catches YT:/IG:/FB: handles, quoted A/B bait, avoids false positives, validates platforms, and flags TikTok brand-content + SELF_ONLY", () => {
    // Competitor handle detection with colons & spaces/@
    expect(detectCompetitorPlatformMentions("tt", "Watch more YT: @DemoChannel").detected).toBe(true)
    expect(detectCompetitorPlatformMentions("tt", "IG: @demo.ig").detected).toBe(true)
    expect(detectCompetitorPlatformMentions("tt", "FB: demo.page").detected).toBe(true)
    expect(detectCompetitorPlatformMentions("ig", "YT: @DemoChannel").detected).toBe(true)
    expect(detectCompetitorPlatformMentions("ig", "FB: demo.page").detected).toBe(true)
    expect(detectCompetitorPlatformMentions("fb", "YT: @DemoChannel").detected).toBe(true)

    // Quoted A/B bait & Thai false-positive guards
    expect(detectEngagementBait('Comment "A"!').detected).toBe(true)
    expect(detectEngagementBait("ฉันพิมพ์เองและพิมพ์เอกสารเสร็จแล้ว").detected).toBe(false)

    // Trademark spec-ad requires commercial context (non-commercial explainer passes)
    expect(detectTrademarkSpecAd("History of Coca-Cola bottle design")).toBeNull()
    expect(detectTrademarkSpecAd("Coca-Cola Refresh Commercial Spec Ad")).toBe("Coca-Cola")

    // Unknown platform throws
    expect(() => parsePolicyPlatforms("ytb")).toThrow(/Unknown policy platform/)

    // TikTok brand_content_toggle + SELF_ONLY conflict
    const conflict = auditTikTokPolicy({
      projectId: "sponsor-demo",
      caption: "Sponsored review",
      durationSec: 65,
      brandContentToggle: true,
      privacyLevel: "SELF_ONLY",
      hasVerticalVideoPath: true,
    })
    expect(conflict.ok).toBe(false)
    expect(conflict.errors.map((e) => e.code)).toContain("TIKTOK_BRAND_CONTENT_PRIVACY_CONFLICT")
  })
})
