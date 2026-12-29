import { existsSync } from "node:fs"
import type {
  GrowthAction,
  GrowthReport,
  IdeaSuggestion,
  OptimalWindowInfo,
  PlatformCode,
  PlatformPerformanceSummary,
  ProjectRecord,
  StudioDataFile,
  StylePerformanceRow,
  WorkflowStatus,
} from "./types"
import { ALL_PLATFORMS, PLATFORM_META } from "./types"
import { buildCostSummary } from "./cost"
import { getStyleName } from "./scanner"
import { loadWorkspaceEnv, resolveYouTubeTokenPath } from "./metrics"
import {
  callOpenAiCompatibleChat,
  getAiPassQuotaStatus,
  type LlmProvider,
  resolveActiveLlmProvider,
} from "./llm"
import {
  extractAnthropicUsage,
  extractGeminiUsage,
} from "./tokens"

const OPTIMAL_SPEC: Record<
  "global" | "th",
  Record<PlatformCode, { utcHour: number; utcMinute: number; days: number[]; reason: string }>
> = {
  global: {
    yt: { utcHour: 16, utcMinute: 0, days: [2, 3, 4, 5, 6], reason: "Global US/EU evening ramp (indexed 1-2h early)" },
    tt: { utcHour: 15, utcMinute: 30, days: [1, 2, 3, 4, 5], reason: "Global weekday scroll peak" },
    ig: { utcHour: 15, utcMinute: 0, days: [1, 2, 3, 4, 5], reason: "US lunch + EU afternoon + SEA late evening" },
    fb: { utcHour: 15, utcMinute: 0, days: [2, 3, 4, 5, 6], reason: "Global midday/evening Reels velocity" },
    x: { utcHour: 14, utcMinute: 0, days: [1, 2, 3, 4, 5], reason: "US East 9 AM tech rush + EU afternoon" },
    li: { utcHour: 14, utcMinute: 0, days: [2, 3, 4, 5], reason: "US morning + EU office hours (weekdays)" },
  },
  th: {
    yt: { utcHour: 11, utcMinute: 30, days: [0, 2, 3, 4, 5, 6], reason: "18:30 ICT — before 19:00-22:00 Thai peak" },
    tt: { utcHour: 12, utcMinute: 30, days: [0, 1, 2, 3, 4, 5], reason: "19:30 ICT — peak Thai TikTok watch velocity" },
    ig: { utcHour: 12, utcMinute: 0, days: [0, 2, 3, 4, 5], reason: "19:00 ICT — Thai dinner/evening Reels peak" },
    fb: { utcHour: 12, utcMinute: 0, days: [0, 3, 4, 5, 6], reason: "19:00 ICT — peak Thai Facebook mobile scroll" },
    x: { utcHour: 12, utcMinute: 30, days: [1, 2, 3, 4, 5], reason: "19:30 ICT — Thai evening trending window" },
    li: { utcHour: 2, utcMinute: 30, days: [2, 3, 4, 5], reason: "09:30 ICT — Thai/APAC office hours" },
  },
}

function computeNextOptimalWindows(now = new Date()): OptimalWindowInfo[] {
  const out: OptimalWindowInfo[] = []
  const platforms: PlatformCode[] = ["yt", "tt", "ig", "fb"]
  for (const audience of ["global", "th"] as const) {
    for (const platform of platforms) {
      const spec = OPTIMAL_SPEC[audience][platform]
      const cand = new Date(now.getTime())
      cand.setUTCSeconds(0, 0)
      cand.setUTCHours(spec.utcHour, spec.utcMinute, 0, 0)
      if (cand.getTime() <= now.getTime() + 15 * 60_000) {
        cand.setUTCDate(cand.getUTCDate() + 1)
      }
      for (let guard = 0; guard < 7; guard++) {
        if (spec.days.includes(cand.getUTCDay())) break
        cand.setUTCDate(cand.getUTCDate() + 1)
      }
      const utcLabel = `${cand.toISOString().slice(0, 10)} ${String(cand.getUTCHours()).padStart(2, "0")}:${String(cand.getUTCMinutes()).padStart(2, "0")} UTC`
      const ict = new Date(cand.getTime() + 7 * 3600_000)
      const bangkokLabel = `${ict.toISOString().slice(0, 10)} ${String(ict.getUTCHours()).padStart(2, "0")}:${String(ict.getUTCMinutes()).padStart(2, "0")} ICT`
      out.push({
        platform,
        audience,
        iso: cand.toISOString(),
        utcLabel,
        bangkokLabel,
        reason: spec.reason,
      })
    }
  }
  return out
}

export function detectAiProvider(repoRoot: string): {
  available: boolean
  provider: LlmProvider | null
  youtubeApiConfigured: boolean
  youtubeTokenPresent: boolean
  aipassQuota?: {
    configured: boolean
    cycleKey: string
    resetAtIso: string
    usedTokens: number
    dailyTokenLimit: number
    remainingTokens: number | null
    requests: number
    exceeded: boolean
    daysSinceLastUse: number | null
    model: string
  }
} {
  loadWorkspaceEnv(repoRoot)
  const provider = resolveActiveLlmProvider(process.env, { repoRoot })
  const quota = getAiPassQuotaStatus(repoRoot, process.env)

  const tokenPath = resolveYouTubeTokenPath(repoRoot)
  const youtubeTokenPresent = existsSync(tokenPath)
  const youtubeApiConfigured = Boolean(
    process.env.YOUTUBE_API_KEY || (process.env.YOUTUBE_CLIENT_ID && process.env.YOUTUBE_CLIENT_SECRET)
  )

  return {
    available: provider !== null,
    provider,
    youtubeApiConfigured,
    youtubeTokenPresent,
    ...(quota.configured
      ? {
          aipassQuota: {
            configured: quota.configured,
            cycleKey: quota.cycleKey,
            resetAtIso: quota.resetAtIso,
            usedTokens: quota.usedTokens,
            dailyTokenLimit: quota.dailyTokenLimit,
            remainingTokens: quota.remainingTokens,
            requests: quota.requests,
            exceeded: quota.exceeded,
            daysSinceLastUse: quota.daysSinceLastUse,
            model: quota.model,
          },
        }
      : {}),
  }
}

const CURATED_IDEA_SEEDS: Array<Omit<IdeaSuggestion, "id" | "styleName" | "source">> = [
  {
    title: "The $125M Mars Orbiter Bug: Metric vs Imperial in 38 Seconds",
    hook: "One team wrote meters. The other wrote feet. Thirty seconds later, $125 million vanished into Mars.",
    pillar: "Tech & Million-Dollar Bugs",
    style: "wireframe",
    lang: "en",
    targetDurationSec: 38,
    series: "Tech Disasters",
    pollPrompt: "Who failed harder: A = The Engineer, or B = The Unit Tests?",
    rationale: "High-stakes engineering failure format with clean 3D trajectory visuals.",
    followerAngle: "Ends with EP.04 cliffhanger (Ariane 5 $370M integer overflow) to drive binge-follows.",
    viralScore: 95,
    followerScore: 92,
    platforms: ["yt", "tt", "ig", "x"],
  },
  {
    title: "Ariane 5 Flight 501: The 64-Bit Number That Blew Up a $370M Rocket",
    hook: "Thirty-seven seconds after liftoff, a single integer overflow turned a $370M rocket into fireworks.",
    pillar: "Tech & Million-Dollar Bugs",
    style: "tech-glow",
    lang: "en",
    targetDurationSec: 36,
    series: "Tech Disasters",
    pollPrompt: "Would you reuse old rocket code? A = Never, B = If tested",
    rationale: "Short, visual, explosive hook with instant visual countdown + telemetry HUD built for Tech Glow.",
    followerAngle: "Part of the 'Billion-Dollar Bugs' numbered series — numbered episodes lift profile clicks by 2-3x.",
    viralScore: 93,
    followerScore: 90,
    platforms: ["yt", "tt", "ig", "li"],
  },
  {
    title: "Why GPS Would Drift 10 Kilometers a Day Without Einstein",
    hook: "Without a 1915 physics equation, Google Maps would miss your street by 10 kilometers every single day.",
    pillar: "Visual Science & Engineering",
    style: "editorial-map",
    lang: "en",
    targetDurationSec: 42,
    series: "Visual Science",
    pollPrompt: "Which effect bends GPS time more? A = Speed, B = Gravity",
    rationale: "Leverages your unique offline vector cartography (`DOC_MAP`) + relatable everyday hook.",
    followerAngle: "High save-rate educational explainer — saves trigger secondary algorithmic distribution on IG & TikTok.",
    viralScore: 90,
    followerScore: 86,
    platforms: ["yt", "tt", "ig", "fb"],
  },
  {
    title: "How I Animate 60 FPS Videos Using ZERO Video Editors (Live Code Breakdown)",
    hook: "Every frame you are watching right now is a pure JavaScript function of time — watch me change one line.",
    pillar: "Code-Motion Behind the Scenes",
    style: "retro-crt",
    lang: "bilingual",
    targetDurationSec: 34,
    series: "Code-Motion Lab",
    pollPrompt: "Want the open-source skill? Comment 'CODE' for the GitHub link!",
    rationale: "Meta behind-the-scenes clips turn passive viewers into superfans & GitHub stars because the medium IS the message.",
    followerAngle: "Comment-trigger CTA ('Comment CODE') spikes comment velocity in the first 30 minutes.",
    viralScore: 91,
    followerScore: 95,
    platforms: ["yt", "tt", "ig", "x", "li"],
  },
  {
    title: "Midnight Folklore EP.01 — The 3 AM Knock",
    hook: "The village had only one rule... if you hear your name at 3 AM, never answer.",
    pillar: "Serialized Noir Storytelling",
    style: "film-noir",
    lang: "bilingual",
    targetDurationSec: 65,
    series: "Noir Tales S1",
    pollPrompt: "Which ending next episode? A = Escape with lost memory / B = Open the door",
    rationale: "Reuses a shared Film Noir cast & theme for fast turnaround with strong episodic retention.",
    followerAngle: "Interactive A/B branching finales encourage viewers to follow so they don't miss their voted ending.",
    viralScore: 89,
    followerScore: 94,
    platforms: ["tt", "yt", "fb", "ig"],
  },
  {
    title: "The 1999 Y2K Panic: Was It Fake — Or Did 300,000 Coders Save the World?",
    hook: "Everyone thinks Y2K was a hoax. Nobody saw the 300,000 engineers silently rewriting banking code before midnight.",
    pillar: "Hidden History & Tech",
    style: "vintage-lithograph",
    lang: "en",
    targetDurationSec: 44,
    series: "Hidden History",
    pollPrompt: "Next apocalypse bug: A = Year 2038 (32-bit), B = Quantum RSA Crack",
    rationale: "Contrarian reframing ('Was it fake?') triggers debate comments — debate comments are the #1 Short-form booster.",
    followerAngle: "Directly sets up a Post-Quantum Cryptography or Year 2038 follow-up episode!",
    viralScore: 88,
    followerScore: 88,
    platforms: ["yt", "tt", "ig", "fb"],
  },
  {
    title: "The Strait of Malacca: The 2.8-Kilometer Bottleneck Powering Asia",
    hook: "One-third of global trade squeezes through a gap narrower than Manhattan.",
    pillar: "Hidden History & Maps",
    style: "editorial-map",
    lang: "bilingual",
    targetDurationSec: 38,
    series: "Chokepoints",
    pollPrompt: "Which chokepoint next? A = Panama Canal, B = Strait of Hormuz",
    rationale: "Follows up `suez-story` and `asia-gdp-map` with high SEA/Thai + Global dual appeal.",
    followerAngle: "Creates a repeatable 'World Chokepoints' mini-series using your existing mapcast + vector map engine.",
    viralScore: 87,
    followerScore: 85,
    platforms: ["yt", "tt", "ig", "fb"],
  },
]

export function buildGrowthReport(
  repoRoot: string,
  projects: ProjectRecord[],
  studioData: StudioDataFile
): GrowthReport {
  const countsByStatus: Record<WorkflowStatus, number> = {
    draft: 0,
    "in-progress": 0,
    "ready-to-review": 0,
    scheduled: 0,
    published: 0,
  }

  let totalViews = 0
  let totalFollowersGained = 0
  let totalEngagements = 0
  let watchSum = 0
  let watchWeight = 0
  let ctrSum = 0
  let ctrCount = 0
  let trackedPerformanceVideos = 0

  const platformBuckets = new Map<
    PlatformCode,
    {
      videos: number
      views: number
      likes: number
      comments: number
      shares: number
      saves: number
      followersGained: number
      watchSum: number
      watchWeight: number
    }
  >()
  for (const p of ALL_PLATFORMS) {
    platformBuckets.set(p, {
      videos: 0,
      views: 0,
      likes: 0,
      comments: 0,
      shares: 0,
      saves: 0,
      followersGained: 0,
      watchSum: 0,
      watchWeight: 0,
    })
  }

  const styleBuckets = new Map<
    string,
    {
      styleName: string
      projectCount: number
      publishedCount: number
      totalViews: number
      totalFollowers: number
      totalEngagements: number
      watchSum: number
      watchWeight: number
      totalCostUsd: number
    }
  >()

  for (const p of projects) {
    countsByStatus[p.status] += 1

    const sb = styleBuckets.get(p.style) ?? {
      styleName: p.styleName,
      projectCount: 0,
      publishedCount: 0,
      totalViews: 0,
      totalFollowers: 0,
      totalEngagements: 0,
      watchSum: 0,
      watchWeight: 0,
      totalCostUsd: 0,
    }
    sb.projectCount += 1
    if (p.status === "published") sb.publishedCount += 1
    sb.totalViews += p.totals.views
    sb.totalFollowers += p.totals.followersGained
    sb.totalCostUsd += p.cost.totalUsd
    const projEng = p.totals.likes + p.totals.comments + p.totals.shares + p.totals.saves
    sb.totalEngagements += projEng
    if (p.totals.avgWatchPercent !== null) {
      const w = Math.max(1, p.totals.views)
      sb.watchSum += p.totals.avgWatchPercent * w
      sb.watchWeight += w
    }
    styleBuckets.set(p.style, sb)

    if (p.totals.views > 0 || p.totals.followersGained > 0 || p.totals.platformsPublished.length > 0) {
      trackedPerformanceVideos += 1
    }
    totalViews += p.totals.views
    totalFollowersGained += p.totals.followersGained
    totalEngagements += projEng
    if (p.totals.avgWatchPercent !== null) {
      const w = Math.max(1, p.totals.views)
      watchSum += p.totals.avgWatchPercent * w
      watchWeight += w
    }
    if (p.totals.avgCtrPercent !== null) {
      ctrSum += p.totals.avgCtrPercent
      ctrCount += 1
    }

    for (const code of ALL_PLATFORMS) {
      const m = p.performance[code]
      if (!m) continue
      const b = platformBuckets.get(code)!
      b.videos += 1
      b.views += m.views
      b.likes += m.likes
      b.comments += m.comments
      b.shares += m.shares
      b.saves += m.saves
      b.followersGained += m.followersGained
      if (typeof m.avgWatchPercent === "number") {
        const w = Math.max(1, m.views)
        b.watchSum += m.avgWatchPercent * w
        b.watchWeight += w
      }
    }
  }

  const byPlatform: PlatformPerformanceSummary[] = ALL_PLATFORMS.map((platform) => {
    const b = platformBuckets.get(platform)!
    const eng = b.likes + b.comments + b.shares + b.saves
    return {
      platform,
      videos: b.videos,
      views: b.views,
      likes: b.likes,
      comments: b.comments,
      shares: b.shares,
      saves: b.saves,
      followersGained: b.followersGained,
      followersPer1k: b.views > 0 ? Math.round((b.followersGained / b.views) * 1000 * 100) / 100 : 0,
      engagementRate: b.views > 0 ? Math.round((eng / b.views) * 10000) / 100 : 0,
      avgWatchPercent: b.watchWeight > 0 ? Math.round((b.watchSum / b.watchWeight) * 10) / 10 : null,
    }
  })

  const byStyle: StylePerformanceRow[] = Array.from(styleBuckets.entries())
    .map(([style, s]) => ({
      style,
      styleName: s.styleName,
      projectCount: s.projectCount,
      publishedCount: s.publishedCount,
      totalViews: s.totalViews,
      totalFollowers: s.totalFollowers,
      avgViews: s.publishedCount > 0 ? Math.round(s.totalViews / s.publishedCount) : 0,
      followersPer1k:
        s.totalViews > 0 ? Math.round((s.totalFollowers / s.totalViews) * 1000 * 100) / 100 : 0,
      avgWatchPercent: s.watchWeight > 0 ? Math.round((s.watchSum / s.watchWeight) * 10) / 10 : null,
      avgEngagementRate:
        s.totalViews > 0 ? Math.round((s.totalEngagements / s.totalViews) * 10000) / 100 : 0,
      totalCostUsd: Math.round(s.totalCostUsd * 10_000) / 10_000,
      avgCostUsd:
        s.projectCount > 0 ? Math.round((s.totalCostUsd / s.projectCount) * 10_000) / 10_000 : 0,
    }))
    .sort((a, b) => b.totalViews - a.totalViews || b.projectCount - a.projectCount)

  const topPerformers = projects
    .filter((p) => p.totals.views > 0)
    .sort((a, b) => b.totals.views - a.totals.views)
    .slice(0, 8)
    .map((p) => ({
      id: p.id,
      title: p.title,
      styleName: p.styleName,
      views: p.totals.views,
      followersGained: p.totals.followersGained,
      followersPer1k: p.totals.followersPer1k,
      engagementRate: p.totals.engagementRate,
      avgWatchPercent: p.totals.avgWatchPercent,
    }))

  // Identify high-leverage Wave E remake candidates (excluding ones that already have a -v2)
  const existingIds = new Set(projects.map((p) => p.id))
  const remakeCandidates = projects
    .filter((p) => {
      if (p.source === "draft-only") return false
      if (existingIds.has(`${p.id}-v2`)) return false
      if (p.wave === "Wave E" || p.wave === "Draft") return false
      if (p.media.mp4s.length === 0) return false
      return !p.capabilities.hasCreatorOverlay || !p.capabilities.hasCaptions || !p.capabilities.hasThumb
    })
    .slice(0, 6)
    .map((p) => {
      const missingFeatures: string[] = []
      if (!p.capabilities.hasCaptions) missingFeatures.push("KineticCaptions")
      if (!p.capabilities.hasCreatorOverlay) missingFeatures.push("Poll + Series Cliffhanger")
      if (!p.capabilities.hasThumb) missingFeatures.push("High-CTR Thumbnails")
      if (!p.capabilities.hasSfx) missingFeatures.push("k.sfx Micro-SFX")
      if (!p.capabilities.hasTiktokKit) missingFeatures.push("TikTok Publishing Kit")
      return {
        id: p.id,
        title: p.title,
        wave: p.wave,
        styleName: p.styleName,
        missingFeatures,
        reason: `Built on ${p.wave} (${p.styleName}). Upgrading to Wave E adds ${missingFeatures.slice(0, 3).join(", ")} — proven by your knight-capital-bug → v2 playbook.`,
      }
    })

  // Build actionable diagnostics
  const actions: GrowthAction[] = []

  if (countsByStatus["ready-to-review"] > 0) {
    const waveEReady = projects.filter(
      (p) => p.status === "ready-to-review" && (p.wave === "Wave E" || p.wave === "Wave D")
    )
    const spotlight = waveEReady[0] ?? projects.find((p) => p.status === "ready-to-review")
    actions.push({
      id: "ship-ready-queue",
      severity: "high",
      category: "distribution",
      title: `${countsByStatus["ready-to-review"]} rendered videos are waiting in Ready to Review`,
      metricLabel: `${countsByStatus["ready-to-review"]} MP4s ready`,
      detail: spotlight
        ? `You already rendered "${spotlight.title}" (${spotlight.wave}). Staggering 3–4 ready videos across YT Shorts, TikTok, and IG Reels using optimal slots gives immediate follower velocity without new render work.`
        : "Publish your ready-to-review backlog on a staggered 24h schedule to build algorithm consistency.",
      actionLabel: spotlight ? `Inspect ${spotlight.id}` : "Open Ready Queue",
      targetProjectId: spotlight?.id,
    })
  }

  const inProgressStoryboards = projects.filter(
    (p) => p.status === "in-progress" && p.capabilities.hasStoryboard && p.media.mp4s.length === 0
  )
  if (inProgressStoryboards.length > 0) {
    const first = inProgressStoryboards[0]
    actions.push({
      id: "finish-storyboards",
      severity: "medium",
      category: "consistency",
      title: `Finish ${inProgressStoryboards.length} half-built storyboard${inProgressStoryboards.length > 1 ? "s" : ""} (${inProgressStoryboards.map((x) => x.id).join(", ")})`,
      metricLabel: "Storyboard done",
      detail: `"${first.title}" already has storyboard panels designed. Turning it into visuals.js + voiceover + Wave E captions completes the asset while the research is fresh.`,
      actionLabel: `Open ${first.id}`,
      targetProjectId: first.id,
    })
  }

  // Performance-driven diagnostics (if user has logged metrics)
  const overallFollowersPer1k =
    totalViews > 0 ? Math.round((totalFollowersGained / totalViews) * 1000 * 100) / 100 : 0
  const overallEngagementRate =
    totalViews > 0 ? Math.round((totalEngagements / totalViews) * 10000) / 100 : 0
  const avgWatchPercent =
    watchWeight > 0 ? Math.round((watchSum / watchWeight) * 10) / 10 : null
  const avgCtrPercent = ctrCount > 0 ? Math.round((ctrSum / ctrCount) * 10) / 10 : null

  if (trackedPerformanceVideos === 0) {
    actions.push({
      id: "log-first-metrics",
      severity: "high",
      category: "followers",
      title: "Log your first video metrics or sync YouTube to unlock conversion diagnostics",
      metricLabel: "0 videos tracked",
      detail:
        "Add views, retention %, and followers gained for your published videos (or paste a YouTube URL to auto-sync stats). The Growth Lab will pinpoint which styles, hooks, and durations convert viewers into followers.",
      actionLabel: "Log Performance",
    })
  } else {
    // High views + weak follower conversion
    const conversionLeaks = projects.filter(
      (p) => p.totals.views >= 500 && p.totals.followersPer1k < 4
    )
    if (conversionLeaks.length > 0) {
      const leak = conversionLeaks.sort((a, b) => b.totals.views - a.totals.views)[0]
      actions.push({
        id: `conv-leak-${leak.id}`,
        severity: "high",
        category: "followers",
        title: `Follower conversion leak on "${leak.title}" (${leak.totals.followersPer1k} / 1K views)`,
        metricLabel: `${leak.totals.views.toLocaleString()} views`,
        detail:
          "Strong reach, low follow conversion (< 4 followers per 1K views). Add an explicit Episode-N cliffhanger in the final 4 seconds, pin an A/B poll comment, and tease the exact sequel title on screen.",
        actionLabel: `Optimize ${leak.id}`,
        targetProjectId: leak.id,
      })
    }

    // Best style winner
    const winningStyle = byStyle.find((s) => s.totalViews >= 300 && s.followersPer1k > 0)
    if (winningStyle) {
      actions.push({
        id: `double-down-${winningStyle.style}`,
        severity: "win",
        category: "followers",
        title: `Double down on ${winningStyle.styleName} (${winningStyle.followersPer1k} followers / 1K views)`,
        metricLabel: `${winningStyle.totalViews.toLocaleString()} views`,
        detail: `${winningStyle.styleName} is leading your catalog with ${winningStyle.avgEngagementRate}% engagement${winningStyle.avgWatchPercent ? ` and ${winningStyle.avgWatchPercent}% avg watch` : ""}. Turn this format into a 3-part numbered series.`,
        actionLabel: "See Ideas",
      })
    }

    // Retention bottleneck
    const lowRetention = projects.find(
      (p) => p.totals.views >= 300 && p.totals.avgWatchPercent !== null && p.totals.avgWatchPercent < 55
    )
    if (lowRetention) {
      actions.push({
        id: `retention-${lowRetention.id}`,
        severity: "medium",
        category: "retention",
        title: `Tighten 0–3s hook on "${lowRetention.title}" (${lowRetention.totals.avgWatchPercent}% avg watch)`,
        metricLabel: "Target ≥ 70%",
        detail:
          "Short-form retention below 55% usually means Beat 1 takes too long to state the stakes. Open with a single shocking number or visual climax in frame 1 and keep total cut under 42s.",
        actionLabel: `Inspect ${lowRetention.id}`,
        targetProjectId: lowRetention.id,
      })
    }

    // Best platform signal
    const bestPlat = [...byPlatform]
      .filter((p) => p.views > 0)
      .sort((a, b) => b.followersPer1k - a.followersPer1k)[0]
    if (bestPlat) {
      actions.push({
        id: `plat-focus-${bestPlat.platform}`,
        severity: "win",
        category: "distribution",
        title: `${PLATFORM_META[bestPlat.platform].name} converts best (${bestPlat.followersPer1k} followers / 1K)`,
        metricLabel: `${bestPlat.followersGained.toLocaleString()} followers`,
        detail: `Cross-post your vertical 9:16 renders to ${PLATFORM_META[bestPlat.platform].name} first during its peak window, then syndicate to the other platforms 24h later with platform-native captions.`,
        actionLabel: "View Schedule",
      })
    }
  }

  if (remakeCandidates.length > 0) {
    const topRemake = remakeCandidates[0]
    actions.push({
      id: `remake-${topRemake.id}`,
      severity: "medium",
      category: "remake",
      title: `High-ROI Wave E Remake: "${topRemake.title}"`,
      metricLabel: `${topRemake.wave} → Wave E`,
      detail: topRemake.reason,
      actionLabel: `Inspect ${topRemake.id}`,
      targetProjectId: topRemake.id,
    })
  }

  // Merge saved ideas + curated heuristic ideas + remake ideas
  const existingTitlesLower = new Set(projects.map((p) => p.title.toLowerCase()))
  const savedById = new Map(studioData.savedIdeas.map((i) => [i.id, i]))
  const ideas: IdeaSuggestion[] = [...studioData.savedIdeas]

  for (const [idx, seed] of CURATED_IDEA_SEEDS.entries()) {
    const id = `seed-${idx + 1}`
    if (savedById.has(id)) continue
    if (existingTitlesLower.has(seed.title.toLowerCase())) continue
    // Boost score if user's top performing style matches
    const stylePerf = byStyle.find((s) => s.style === seed.style)
    const perfBonus = stylePerf && stylePerf.followersPer1k >= 5 ? 3 : 0
    ideas.push({
      ...seed,
      id,
      styleName: getStyleName(seed.style),
      viralScore: Math.min(99, seed.viralScore + perfBonus),
      followerScore: Math.min(99, seed.followerScore + perfBonus),
      source: "heuristic",
    })
  }

  for (const cand of remakeCandidates.slice(0, 3)) {
    const id = `remake-${cand.id}-v2`
    if (savedById.has(id) || existingIds.has(`${cand.id}-v2`)) continue
    ideas.push({
      id,
      title: `${cand.title} (v2 Wave E Cut)`,
      hook: `Re-cut Beat 1 into a 3-second cold open + neon kinetic captions + A/B poll overlay.`,
      pillar: "Wave E Catalog Upgrade",
      style: projects.find((p) => p.id === cand.id)?.style ?? "tech-glow",
      styleName: cand.styleName,
      lang: projects.find((p) => p.id === cand.id)?.lang ?? "en",
      targetDurationSec: 38,
      series: projects.find((p) => p.id === cand.id)?.series ?? "Series",
      pollPrompt: "Did you know this before today? A = Yes / B = Mind blown",
      rationale: cand.reason,
      followerAngle: "Zero new research cost — upgrades existing script with captions, thumbnails & series cliffhanger.",
      viralScore: 86,
      followerScore: 89,
      source: "remake",
      remakeOf: cand.id,
      platforms: ["yt", "tt", "ig"],
    })
  }

  ideas.sort((a, b) => b.followerScore + b.viralScore - (a.followerScore + a.viralScore))

  const costSummary = buildCostSummary(projects)

  return {
    generatedAt: new Date().toISOString(),
    summary: {
      totalProjects: projects.length,
      countsByStatus,
      trackedPerformanceVideos,
      totalViews,
      totalFollowersGained,
      totalEngagements,
      overallFollowersPer1k,
      overallEngagementRate,
      avgWatchPercent,
      avgCtrPercent,
      readyToShipCount: countsByStatus["ready-to-review"],
      remakeOpportunityCount: remakeCandidates.length,
    },
    costSummary,
    byPlatform,
    byStyle,
    topPerformers,
    actions,
    remakeCandidates,
    ideas,
    optimalWindows: computeNextOptimalWindows(),
    aiStatus: detectAiProvider(repoRoot),
  }
}

export async function runAiGrowthAdvisor(
  repoRoot: string,
  projects: ProjectRecord[],
  report: GrowthReport,
  focusPrompt: string
): Promise<{
  provider: string
  summary: string
  followerTactics: string[]
  ideas: IdeaSuggestion[]
  tokenUsage?: { model: string; inputTokens: number; outputTokens: number; cachedInputTokens: number }
}> {
  const ai = detectAiProvider(repoRoot)
  if (!ai.available || !ai.provider) {
    throw new Error(
      "No AI provider key detected. Add AIPASS_API_KEY, GEMINI_API_KEY, ANTHROPIC_API_KEY, or OPENAI_API_KEY to examples/tutorial/.env to run live LLM growth coaching."
    )
  }

  const catalogDigest = projects.slice(0, 24).map((p) => ({
    id: p.id,
    title: p.title,
    status: p.status,
    style: p.style,
    lang: p.lang,
    series: p.series,
    wave: p.wave,
    durationSec: p.durationSec,
    views: p.totals.views,
    followersGained: p.totals.followersGained,
    followersPer1k: p.totals.followersPer1k,
    engagementRate: p.totals.engagementRate,
    avgWatchPercent: p.totals.avgWatchPercent,
  }))

  const systemInstruction = `You are a top-tier short-form & YouTube growth strategist for a creator who builds 60 FPS code-animated videos with code-motion-skill (styles: wireframe, film-noir, tech-glow, flat-science, editorial-map, manga, blueprint, voxel, vintage-lithograph, retro-crt, watercolor).
Return ONLY valid JSON matching this exact shape (no markdown fences):
{
  "summary": "2-3 sentence sharp strategic diagnosis of what will grow followers fastest next",
  "followerTactics": ["specific concrete tactic 1", "tactic 2", "tactic 3", "tactic 4"],
  "ideas": [
    {
      "title": "Punchy video title",
      "hook": "Exact 0-3s opening line",
      "pillar": "Content pillar",
      "style": "one of: wireframe|tech-glow|film-noir|editorial-map|manga|flat-science|blueprint|voxel|vintage-lithograph|retro-crt",
      "lang": "en|th|bilingual",
      "targetDurationSec": 38,
      "series": "Series name",
      "pollPrompt": "A/B comment poll question",
      "rationale": "Why this will win given their catalog",
      "followerAngle": "How it converts viewers into followers",
      "viralScore": 92,
      "followerScore": 94,
      "platforms": ["yt", "tt", "ig"]
    }
  ]
}
Provide 4 distinct, non-duplicate ideas tailored to the creator's focus.`

  const userPrompt = `Creator focus: ${focusPrompt || "Grow followers fastest across YouTube Shorts, TikTok, and Instagram Reels"}
Overall stats: ${JSON.stringify(report.summary)}
Platform breakdown: ${JSON.stringify(report.byPlatform.filter((p) => p.videos > 0))}
Existing catalog (${projects.length} projects): ${JSON.stringify(catalogDigest)}`

  let rawText = ""
  let tokenUsage:
    | { model: string; inputTokens: number; outputTokens: number; cachedInputTokens: number }
    | undefined

  if (ai.provider === "gemini") {
    const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash"
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": process.env.GEMINI_API_KEY!,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: "user", parts: [{ text: userPrompt }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0.7 },
      }),
      signal: AbortSignal.timeout(60_000),
    })
    if (!res.ok) throw new Error(`Gemini API error (${res.status}): ${(await res.text()).slice(0, 200)}`)
    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
      usageMetadata?: Record<string, unknown>
    }
    rawText = json.candidates?.[0]?.content?.parts?.[0]?.text ?? ""
    const u = extractGeminiUsage(json)
    if (u) tokenUsage = { model, ...u }
  } else if (ai.provider === "anthropic") {
    const model = process.env.ANTHROPIC_MODEL || "claude-sonnet-4-20250514"
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": process.env.ANTHROPIC_API_KEY!,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model,
        max_tokens: 1800,
        system: systemInstruction,
        messages: [{ role: "user", content: userPrompt }],
      }),
      signal: AbortSignal.timeout(60_000),
    })
    if (!res.ok) throw new Error(`Anthropic API error (${res.status}): ${(await res.text()).slice(0, 200)}`)
    const json = (await res.json()) as {
      content?: Array<{ text?: string }>
      usage?: Record<string, unknown>
    }
    rawText = json.content?.[0]?.text ?? ""
    const u = extractAnthropicUsage(json)
    if (u) tokenUsage = { model, inputTokens: u.inputTokens, outputTokens: u.outputTokens, cachedInputTokens: u.cachedInputTokens }
  } else {
    const result = await callOpenAiCompatibleChat({
      provider: ai.provider,
      messages: [
        { role: "system", content: systemInstruction },
        { role: "user", content: userPrompt },
      ],
      jsonMode: true,
      repoRoot,
      stage: "advisor",
    })
    rawText = result.text
    if (result.usage) {
      tokenUsage = { model: result.model, ...result.usage }
    }
  }

  const cleaned = rawText.replace(/^```json\s*/i, "").replace(/```$/i, "").trim()
  const parsed = JSON.parse(cleaned) as {
    summary?: string
    followerTactics?: string[]
    ideas?: Array<Partial<IdeaSuggestion>>
  }

  const ideas: IdeaSuggestion[] = (parsed.ideas ?? []).slice(0, 6).map((item, idx) => {
    const style = item.style || "tech-glow"
    return {
      id: `ai-${Date.now()}-${idx}`,
      title: item.title || `AI Idea #${idx + 1}`,
      hook: item.hook || "",
      pillar: item.pillar || "AI Growth Pick",
      style,
      styleName: getStyleName(style),
      lang: item.lang === "th" || item.lang === "bilingual" ? item.lang : "en",
      targetDurationSec: Number(item.targetDurationSec) || 38,
      series: item.series,
      pollPrompt: item.pollPrompt,
      rationale: item.rationale || "",
      followerAngle: item.followerAngle || "",
      viralScore: Math.max(50, Math.min(99, Number(item.viralScore) || 88)),
      followerScore: Math.max(50, Math.min(99, Number(item.followerScore) || 90)),
      source: "ai",
      platforms:
        Array.isArray(item.platforms) && item.platforms.length > 0
          ? (item.platforms as PlatformCode[])
          : ["yt", "tt", "ig"],
    }
  })

  return {
    provider: ai.provider,
    summary: parsed.summary || "AI strategy generated based on your current catalog.",
    followerTactics: Array.isArray(parsed.followerTactics) ? parsed.followerTactics : [],
    ideas,
    tokenUsage,
  }
}
