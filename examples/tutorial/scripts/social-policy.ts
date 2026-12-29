// Multi-Platform 2025–2026 Policy Guardrails for Faceless & AI-Assisted Content
// Covers: YouTube (yt), TikTok (tt), Instagram Reels (ig), and Facebook Reels (fb)
// Pure, deterministic policy evaluators suitable for CLI linting, uploaders, and unit tests.

import {
  auditYouTubePolicy,
  COMMERCIAL_SPEC_CONTEXT_RE,
  TRADEMARK_BRAND_SPEC_RE,
  type PolicyAuditInput,
  type PolicyAuditResult,
  type PolicyFinding,
  type PolicySeverity,
} from "./youtube-policy"

export type PolicyPlatform = "yt" | "tt" | "ig" | "fb"

export const ALL_POLICY_PLATFORMS: PolicyPlatform[] = ["yt", "tt", "ig", "fb"]

export interface PlatformPolicyFinding {
  platform: PolicyPlatform
  code: string
  severity: PolicySeverity
  message: string
  remediation: string
}

export interface PlatformPolicyAuditResult {
  platform: PolicyPlatform
  ok: boolean
  errors: PlatformPolicyFinding[]
  warnings: PlatformPolicyFinding[]
  info: PlatformPolicyFinding[]
  findings: PlatformPolicyFinding[]
}

export interface MultiPlatformAuditResult {
  projectId: string
  ok: boolean
  platforms: Partial<Record<PolicyPlatform, PlatformPolicyAuditResult>>
  allErrors: PlatformPolicyFinding[]
  allWarnings: PlatformPolicyFinding[]
  allInfo: PlatformPolicyFinding[]
}

export interface TikTokPolicyInput {
  projectId: string
  caption?: string
  durationSec?: number
  containsSyntheticMedia?: boolean
  isAigcConfigured?: boolean
  brandOrganicToggle?: boolean
  brandContentToggle?: boolean
  privacyLevel?: string
  isCommercial?: boolean
  hasCompetitorWatermarkOverlay?: boolean
  hasEngagementPrompts?: boolean
  hasVerticalVideoPath?: boolean
  isStandaloneAiMusic?: boolean
  isTrademarkSpecAd?: boolean
  hasLegacyUntrackedVoice?: boolean
  scriptText?: string
}

export interface MetaPolicyInput {
  platform: "ig" | "fb"
  projectId: string
  caption?: string
  durationSec?: number
  containsSyntheticMedia?: boolean
  isCommercial?: boolean
  hasCompetitorWatermarkOverlay?: boolean
  hasEngagementPrompts?: boolean
  hasVerticalVideoPath?: boolean
  isTrademarkSpecAd?: boolean
  hasLegacyUntrackedVoice?: boolean
  isTemplateRiskSeries?: boolean
  scriptText?: string
}

// ----------------------------------------------------------------------------
// Shared Signal Detectors (Engagement Bait, Competitor Logos, Commercials)
// ----------------------------------------------------------------------------

const ENGAGEMENT_BAIT_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  {
    label: "A/B comment vote-bait",
    regex:
      /\b(?:comment|type|vote)\s+(?:["']?[ab]["']?(?:\s+or\s+["']?[ab]["']?)?(?=$|[\s!?.…,:;])|in\s+the\s+comments?\b|below\s*:\s*a\s*=)|พิมพ์\s*(?:เอ(?!ง|กสาร|า)|บี|[ab](?=$|[\s!?.…"'/])|เขียว|เหลือง|ส้ม|แดง)|โหวต(?:ในคอมเมนต์|ตอนต่อไป)/i,
  },
  {
    label: "double-tap / like-bait",
    regex: /\b(?:double\s+tap|tag\s+\d+\s+friends|comment\s+["']?\w+["']?\s+for\s+part\s*\d)\b|กดหัวใจถ้าชอบ/i,
  },
]

const COMPETITOR_MENTION_PATTERNS: Record<Exclude<PolicyPlatform, "yt">, Array<{ label: string; regex: RegExp }>> = {
  tt: [
    { label: "YouTube link/handle", regex: /(?:\b(?:youtube\.com|youtu\.be|subscribe\s+on\s+youtube)\b|\byt\s*:)/i },
    { label: "Instagram link/handle", regex: /(?:\binstagram\.com\b|\big\s*:)/i },
    { label: "Facebook link/handle", regex: /(?:\bfacebook\.com\b|\bfb\s*:)/i },
  ],
  ig: [
    { label: "TikTok handle/link", regex: /(?:\b(?:tiktok\.com|tiktok)\b|\btt\s*:)/i },
    { label: "YouTube handle/link", regex: /(?:\b(?:youtube\.com|youtu\.be)\b|\byt\s*:)/i },
    { label: "Facebook handle/link", regex: /(?:\bfacebook\.com\b|\bfb\s*:)/i },
  ],
  fb: [
    { label: "TikTok handle/link", regex: /(?:\b(?:tiktok\.com|tiktok)\b|\btt\s*:)/i },
    { label: "YouTube handle/link", regex: /(?:\b(?:youtube\.com|youtu\.be)\b|\byt\s*:)/i },
  ],
}

const COMMERCIAL_PROMO_RE =
  /\b(product\s+launch|grand\s+launch|official\s+launch|promo|commercial|sponsor(?:ed)?|shop\s+now|limited[- ]time\s+offer|dinner\s+talk|event\s+ad|gen-e2)\b|(?:^|[-_])launch(?=$|[\s-_])|ข้อเสนอพิเศษ|สั่งซื้อเลย/i

export function detectEngagementBait(text: string): { detected: boolean; matches: string[] } {
  const matches: string[] = []
  for (const { label, regex } of ENGAGEMENT_BAIT_PATTERNS) {
    if (regex.test(text)) matches.push(label)
  }
  return { detected: matches.length > 0, matches }
}

export function detectCompetitorPlatformMentions(
  platform: Exclude<PolicyPlatform, "yt">,
  text: string
): { detected: boolean; matches: string[] } {
  const matches: string[] = []
  for (const { label, regex } of COMPETITOR_MENTION_PATTERNS[platform]) {
    if (regex.test(text)) matches.push(label)
  }
  return { detected: matches.length > 0, matches }
}

export function detectCommercialPromo(opts: {
  projectId: string
  title?: string
  caption?: string
  visualsCode?: string
}): boolean {
  if (/ctaStyle\s*:\s*['"]commercial['"]|safeMode\s*:\s*['"]ad['"]|\bADKIT\b/i.test(opts.visualsCode ?? "")) {
    return true
  }
  const combined = `${opts.projectId} ${opts.title ?? ""} ${opts.caption ?? ""}`
  return COMMERCIAL_PROMO_RE.test(combined)
}

export function detectTrademarkSpecAd(text: string): string | null {
  const m = text.match(TRADEMARK_BRAND_SPEC_RE)
  if (!m) return null
  return COMMERCIAL_SPEC_CONTEXT_RE.test(text) ? (m[1] ?? null) : null
}

export function parsePolicyPlatforms(raw?: string): PolicyPlatform[] {
  if (!raw || raw.trim().toLowerCase() === "all") return [...ALL_POLICY_PLATFORMS]
  const map: Record<string, PolicyPlatform> = {
    yt: "yt",
    youtube: "yt",
    tt: "tt",
    tiktok: "tt",
    ig: "ig",
    instagram: "ig",
    fb: "fb",
    facebook: "fb",
  }
  const out = new Set<PolicyPlatform>()
  const unknown: string[] = []
  for (const part of raw.split(",")) {
    const clean = part.trim().toLowerCase()
    if (!clean) continue
    if (clean === "meta") {
      out.add("ig")
      out.add("fb")
    } else if (map[clean]) {
      out.add(map[clean]!)
    } else {
      unknown.push(part.trim())
    }
  }
  if (unknown.length > 0) {
    throw new Error(
      `Unknown policy platform(s): ${unknown.join(", ")}. Expected any of: all, yt, youtube, tt, tiktok, ig, instagram, fb, facebook, meta.`
    )
  }
  return out.size > 0 ? Array.from(out) : [...ALL_POLICY_PLATFORMS]
}

function finalizePlatformAudit(
  platform: PolicyPlatform,
  findings: PlatformPolicyFinding[]
): PlatformPolicyAuditResult {
  const errors = findings.filter((f) => f.severity === "error")
  const warnings = findings.filter((f) => f.severity === "warn")
  const info = findings.filter((f) => f.severity === "info")
  return {
    platform,
    ok: errors.length === 0,
    errors,
    warnings,
    info,
    findings,
  }
}

// ----------------------------------------------------------------------------
// 1. TikTok Policy Auditor (Content Posting API v2 & Creator Rewards Program)
// ----------------------------------------------------------------------------

export function auditTikTokPolicy(input: TikTokPolicyInput): PlatformPolicyAuditResult {
  const findings: PlatformPolicyFinding[] = []

  // 1. Mandatory AIGC disclosure for realistic synthetic media
  if (input.containsSyntheticMedia) {
    if (input.isAigcConfigured === true) {
      findings.push({
        platform: "tt",
        code: "TIKTOK_AIGC_ENABLED",
        severity: "info",
        message: "TikTok AIGC flag (post_info.is_aigc=true) is enabled for realistic AI media.",
        remediation: "If using --inbox or --export-kit, also confirm the 'AI-generated content' toggle in the TikTok app before posting.",
      })
    } else {
      findings.push({
        platform: "tt",
        code: "TIKTOK_AIGC_REQUIRED",
        severity: "error",
        message: `Project "${input.projectId}" contains realistic AI-generated media, but TikTok AIGC disclosure is not enabled.`,
        remediation: `Set "tiktok.isAigc": true in social.json or pass --aigc to \`bun run upload:tt ${input.projectId}\` (and enable the AIGC toggle in-app for drafts).`,
      })
    }
  }

  // 2. Creator Rewards Program 60-second monetization threshold
  if (typeof input.durationSec === "number" && input.durationSec > 0 && input.durationSec < 60) {
    const shortBy = (60 - input.durationSec).toFixed(1)
    const easyWin = input.durationSec >= 54
    findings.push({
      platform: "tt",
      code: "TIKTOK_UNDER_60S_PAYOUT",
      severity: "warn",
      message: `Duration is ${input.durationSec.toFixed(1)}s (${shortBy}s short of TikTok Creator Rewards' 60s payout minimum${easyWin ? " — easy padding win!" : ""}).`,
      remediation: easyWin
        ? "Extend the final beat / outro hold by a few seconds in timing.js to cross 61s for Creator Rewards eligibility."
        : "Treat as growth/discovery-only on TikTok, or expand the script past 60s for Creator Rewards payouts.",
    })
  }

  // 3. Watermark / off-platform competitor CTA risk
  const compMentions = detectCompetitorPlatformMentions("tt", input.caption ?? "")
  if (input.hasCompetitorWatermarkOverlay || compMentions.detected) {
    const reasons = [
      ...(input.hasCompetitorWatermarkOverlay ? ["multi-platform CTA grid with competitor logos on 9:16"] : []),
      ...compMentions.matches,
    ]
    findings.push({
      platform: "tt",
      code: "TIKTOK_COMPETITOR_WATERMARK",
      severity: "warn",
      message: `Detected off-platform/competitor branding (${reasons.join(", ")}). TikTok's API forbids third-party overlays and suppresses off-platform CTAs.`,
      remediation: "Use clean watermark-safe CTA mode on 9:16 renders (default) and keep TikTok captions native to your TikTok account.",
    })
  }

  // 4. Engagement bait check
  const bait = detectEngagementBait(`${input.caption ?? ""} ${input.scriptText ?? ""}`)
  if (input.hasEngagementPrompts || bait.detected) {
    findings.push({
      platform: "tt",
      code: "TIKTOK_ENGAGEMENT_BAIT",
      severity: "warn",
      message: `Detected explicit engagement-bait triggers (${[...(input.hasEngagementPrompts ? ["on-screen poll/CTA card"] : []), ...bait.matches].join(", ")}).`,
      remediation: "Swap rigid 'Comment A or B' / 'Double tap' prompts for an open-ended discussion question to avoid TikTok engagement-bait throttling.",
    })
  }

  // 5. Commercial / brand disclosure toggle
  if (input.isCommercial && !input.brandOrganicToggle && !input.brandContentToggle) {
    findings.push({
      platform: "tt",
      code: "TIKTOK_COMMERCIAL_DISCLOSURE",
      severity: "warn",
      message: `Promotional/product content detected without TikTok commercial disclosure toggle.`,
      remediation:
        "Pass --brand-organic (promoting your own product/tool) or --brand-content (paid client/sponsor promo), or set brandOrganicToggle/brandContentToggle in social.json.",
    })
  }
  if (input.brandContentToggle && input.privacyLevel === "SELF_ONLY") {
    findings.push({
      platform: "tt",
      code: "TIKTOK_BRAND_CONTENT_PRIVACY_CONFLICT",
      severity: "error",
      message: `TikTok Content Posting API rejects branded content (brand_content_toggle=true) with privacy_level="SELF_ONLY".`,
      remediation:
        "Publish with --publish (PUBLIC_TO_EVERYONE / MUTUAL_FOLLOW_FRIENDS) or use --inbox / --export-kit instead of SELF_ONLY direct post.",
    })
  }

  // 6. Trademark spec-ad warning
  if (input.isTrademarkSpecAd) {
    findings.push({
      platform: "tt",
      code: "TRADEMARK_SPEC_AD",
      severity: "warn",
      message: `Unofficial third-party brand spec ad detected ("${input.projectId}"). Risk of trademark takedown or misleading commercial disclosure on TikTok.`,
      remediation: "Label explicitly as an unofficial concept study (not affiliated) and do not enable paid-partnership toggles.",
    })
  }

  // 7. Standalone AI music originality check
  if (input.isStandaloneAiMusic) {
    findings.push({
      platform: "tt",
      code: "TIKTOK_LOW_ORIGINALITY_MUSIC",
      severity: "warn",
      message: "Standalone AI music/lyric video without human narration frequently fails TikTok Creator Rewards originality filters.",
      remediation: "Post for organic discovery only, or add human commentary/storytelling to qualify for Creator Rewards.",
    })
  }

  // 8. Legacy untracked Edge TTS
  if (input.hasLegacyUntrackedVoice) {
    findings.push({
      platform: "tt",
      code: "LEGACY_UNTRACKED_VOICE",
      severity: "warn",
      message: "Legacy pre-baked voice MP3 without narration.json (likely stock Edge TTS) increases TikTok 'unoriginal content' risk.",
      remediation: "Re-voice with a distinctive creator/local/ElevenLabs voice before pushing to Creator Rewards.",
    })
  }

  // 9. Missing vertical path mapping
  if (input.hasVerticalVideoPath === false) {
    findings.push({
      platform: "tt",
      code: "TIKTOK_VERTICAL_PATH_MISSING",
      severity: "warn",
      message: `No 9:16 vertical MP4 mapped at out/${input.projectId}-vertical.mp4 or social.json files.verticalVideo.`,
      remediation: `Render \`bun run render ${input.projectId}-vertical\` or set "files.verticalVideo" in social.json if the 9:16 cut uses a custom filename.`,
    })
  }

  return finalizePlatformAudit("tt", findings)
}

// ----------------------------------------------------------------------------
// 2. Meta Reels Policy Auditor (Instagram & Facebook Reels)
// ----------------------------------------------------------------------------

export function auditMetaPolicy(input: MetaPolicyInput): PlatformPolicyAuditResult {
  const findings: PlatformPolicyFinding[] = []
  const platformName = input.platform === "ig" ? "Instagram" : "Facebook"

  // 1. Realistic AI "AI Info" label requirement (Meta Graph API cannot set it automatically)
  if (input.containsSyntheticMedia) {
    findings.push({
      platform: input.platform,
      code: "META_AI_INFO_REQUIRED",
      severity: "error",
      message: `Project "${input.projectId}" contains realistic AI-generated media. Meta Graph API cannot auto-set the "AI Info" label — unlabeled realistic AI is blocked from ${platformName} Reels/Explore recommendations.`,
      remediation: `Publish via draft/Meta Business Suite or immediately add the "AI Info" label in the ${platformName} app after upload (or embed C2PA metadata).`,
    })
  }

  // 2. Competitor logo / watermark demotion (especially TikTok / YouTube)
  const compMentions = detectCompetitorPlatformMentions(input.platform, input.caption ?? "")
  if (input.hasCompetitorWatermarkOverlay || compMentions.detected) {
    const reasons = [
      ...(input.hasCompetitorWatermarkOverlay ? ["multi-platform CTA grid with TikTok/YouTube icons on 9:16"] : []),
      ...compMentions.matches,
    ]
    findings.push({
      platform: input.platform,
      code: "META_COMPETITOR_LOGO_DEMOTION",
      severity: "warn",
      message: `Detected competitor platform branding (${reasons.join(", ")}). Meta aggressively demotes ${platformName} Reels showing TikTok or competitor logos/handles.`,
      remediation: "Render with clean watermark-safe CTA mode on 9:16 (default) and keep captions native to your Meta handle.",
    })
  }

  // 3. Engagement bait demotion
  const bait = detectEngagementBait(`${input.caption ?? ""} ${input.scriptText ?? ""}`)
  if (input.hasEngagementPrompts || bait.detected) {
    findings.push({
      platform: input.platform,
      code: "META_ENGAGEMENT_BAIT",
      severity: "warn",
      message: `Detected engagement-bait copy/prompts (${[...(input.hasEngagementPrompts ? ["on-screen poll/CTA card"] : []), ...bait.matches].join(", ")}). Meta suppresses vote-baiting & comment-baiting Reels.`,
      remediation: "Replace 'Comment A or B' / 'Double tap' prompts with an authentic open-ended question to protect Reels distribution.",
    })
  }

  // 4. Reels duration limits (IG/FB API >180s fails or drops out of Reels; >90s loses non-follower reach sweet spot)
  if (typeof input.durationSec === "number" && input.durationSec > 180) {
    findings.push({
      platform: input.platform,
      code: "META_REELS_TOO_LONG",
      severity: "error",
      message: `Duration is ${input.durationSec.toFixed(1)}s (>180s / 3 min). Exceeds standard ${platformName} Reels short-form API ceiling.`,
      remediation: "Cut a 45–90s vertical teaser/clip for Reels rather than uploading the full long-form video.",
    })
  } else if (typeof input.durationSec === "number" && input.durationSec > 90) {
    findings.push({
      platform: input.platform,
      code: "META_REELS_OVER_90S",
      severity: "warn",
      message: `Duration is ${input.durationSec.toFixed(1)}s (>90s). ${platformName} accepts it, but 45–90s Reels consistently get stronger non-follower Explore reach.`,
      remediation: "Consider trimming to ≤90s if targeting non-follower Reels discovery.",
    })
  }

  // 5. Template/unoriginal content scrutiny
  if (input.isTemplateRiskSeries) {
    findings.push({
      platform: input.platform,
      code: "META_UNORIGINAL_TEMPLATE_RISK",
      severity: "warn",
      message: `High-template-scrutiny series format ("${input.projectId}"). Meta's originality update penalizes repetitive templated Reels.`,
      remediation: "Vary visual layouts, hooks, and pacing across episodes so each Reel clearly stands on its own.",
    })
  }

  // 6. Commercial / Paid Partnership & Trademark Spec-Ad
  if (input.isTrademarkSpecAd) {
    findings.push({
      platform: input.platform,
      code: "TRADEMARK_SPEC_AD",
      severity: "warn",
      message: `Unofficial third-party brand spec ad detected ("${input.projectId}"). Risk of Meta trademark/IP takedown.`,
      remediation: "Label explicitly as an unofficial concept demo and do not monetize or boost as an ad.",
    })
  } else if (input.isCommercial) {
    findings.push({
      platform: input.platform,
      code: "META_COMMERCIAL_DISCLOSURE",
      severity: "warn",
      message: `Promotional/commercial content detected — ensure ${platformName} Paid Partnership / Branded Content tag is applied if sponsored.`,
      remediation: "Tag Paid Partnership in Meta Business Suite / app for sponsored client promos (not required for unpaid self-owned tools).",
    })
  }

  // 7. Legacy untracked Edge TTS
  if (input.hasLegacyUntrackedVoice) {
    findings.push({
      platform: input.platform,
      code: "LEGACY_UNTRACKED_VOICE",
      severity: "warn",
      message: "Legacy pre-baked voice MP3 without narration.json may look low-effort/unoriginal under Meta's content monetization checks.",
      remediation: "Upgrade to local/Paxa/ElevenLabs voiceover before monetizing on Facebook Content Monetization.",
    })
  }

  // 8. Missing vertical path mapping
  if (input.hasVerticalVideoPath === false) {
    findings.push({
      platform: input.platform,
      code: "META_VERTICAL_PATH_MISSING",
      severity: "warn",
      message: `No 9:16 vertical MP4 mapped at out/${input.projectId}-vertical.mp4 or social.json files.verticalVideo.`,
      remediation: `Render \`bun run render ${input.projectId}-vertical\` or set "files.verticalVideo" in social.json.`,
    })
  }

  return finalizePlatformAudit(input.platform, findings)
}

// ----------------------------------------------------------------------------
// 3. Combined 4-Platform Orchestrator & Formatter
// ----------------------------------------------------------------------------

function wrapYouTubeResult(yt: PolicyAuditResult): PlatformPolicyAuditResult {
  const mapped: PlatformPolicyFinding[] = yt.findings.map((f: PolicyFinding) => ({
    platform: "yt",
    ...f,
  }))
  return finalizePlatformAudit("yt", mapped)
}

export function auditAllPlatformsPolicy(opts: {
  platforms: PolicyPlatform[]
  youtubeInput?: PolicyAuditInput
  tiktokInput?: TikTokPolicyInput
  instagramInput?: Omit<MetaPolicyInput, "platform">
  facebookInput?: Omit<MetaPolicyInput, "platform">
}): MultiPlatformAuditResult {
  const projectId =
    opts.youtubeInput?.projectId ??
    opts.tiktokInput?.projectId ??
    opts.instagramInput?.projectId ??
    opts.facebookInput?.projectId ??
    "unknown"

  const results: Partial<Record<PolicyPlatform, PlatformPolicyAuditResult>> = {}

  if (opts.platforms.includes("yt") && opts.youtubeInput) {
    results.yt = wrapYouTubeResult(auditYouTubePolicy(opts.youtubeInput))
  }
  if (opts.platforms.includes("tt") && opts.tiktokInput) {
    results.tt = auditTikTokPolicy(opts.tiktokInput)
  }
  if (opts.platforms.includes("ig") && opts.instagramInput) {
    results.ig = auditMetaPolicy({ ...opts.instagramInput, platform: "ig" })
  }
  if (opts.platforms.includes("fb") && opts.facebookInput) {
    results.fb = auditMetaPolicy({ ...opts.facebookInput, platform: "fb" })
  }

  const allFindings = Object.values(results).flatMap((r) => r?.findings ?? [])
  const allErrors = allFindings.filter((f) => f.severity === "error")
  const allWarnings = allFindings.filter((f) => f.severity === "warn")
  const allInfo = allFindings.filter((f) => f.severity === "info")

  return {
    projectId,
    ok: allErrors.length === 0,
    platforms: results,
    allErrors,
    allWarnings,
    allInfo,
  }
}

const PLATFORM_LABELS: Record<PolicyPlatform, string> = {
  yt: "YouTube",
  tt: "TikTok",
  ig: "Instagram Reels",
  fb: "Facebook Reels",
}

export function formatPlatformAuditReport(result: PlatformPolicyAuditResult, projectId: string): string {
  const label = PLATFORM_LABELS[result.platform]
  const lines: string[] = [`🛡️ ${label} Policy Guardrails (${projectId}):`]
  if (result.findings.length === 0) {
    lines.push(`   ✅ Passed all checks (no policy warnings or blockers).`)
    return lines.join("\n")
  }
  for (const f of result.findings) {
    const icon = f.severity === "error" ? "❌" : f.severity === "warn" ? "⚠️" : "ℹ️"
    lines.push(`   ${icon} [${f.code}] ${f.message}`)
    lines.push(`      ↳ Fix: ${f.remediation}`)
  }
  return lines.join("\n")
}

export function formatMultiPlatformAuditReport(result: MultiPlatformAuditResult): string {
  const sections: string[] = []
  for (const p of ALL_POLICY_PLATFORMS) {
    const sub = result.platforms[p]
    if (!sub) continue
    sections.push(formatPlatformAuditReport(sub, result.projectId))
  }
  return sections.join("\n\n")
}
