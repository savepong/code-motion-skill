import type {
  CostRates,
  GrowthReport,
  PlatformCode,
  ProjectRecord,
  ServiceBudgetSummary,
  SocialChannelPlatform,
  SocialChannelSyncState,
  StudioDataFile,
  YouTubeChannelSummary,
} from "./types"
import { PLATFORM_META } from "./types"
import { viewsAtAge } from "./velocity"
import { totalFollowersAcrossPlatforms } from "./youtube-channel-totals"

export interface LanguagePerformanceRow {
  lang: string
  label: string
  projects: number
  published: number
  views: number
  viewSharePct: number
  engagements: number
  engagementRate: number
  costUsd: number
  costPer1kViewsUsd: number | null
}

export interface ExecutiveInsightItem {
  id: string
  tone: "win" | "warn" | "info"
  headline: string
  detail: string
  projectId?: string
}

export interface OverallAnalyticsSummary {
  generatedAt: string
  pipeline: {
    totalProjects: number
    draft: number
    inProgress: number
    readyToReview: number
    scheduled: number
    published: number
    publishedZeroViews: number
    statusDriftIds: string[]
  }
  reach: {
    trackedVideos: number
    totalViews: number
    totalEngagements: number
    overallEngagementRate: number
    totalFollowersGained: number
    totalAudience: number
    top2SharePct: number
    missingRetentionCount: number
  }
  byLanguage: LanguagePerformanceRow[]
  winners: {
    topStyleByViews?: { name: string; views: number; costPer1kUsd: number | null }
    topStyleByEngagement?: { name: string; engagementRate: number; views: number }
    mostCostEfficientStyle?: { name: string; costPer1kUsd: number; views: number }
    topPlatform?: { platform: PlatformCode; name: string; views: number; engagementRate: number }
  }
  topVideos: Array<{
    id: string
    title: string
    styleName: string
    lang: string
    views: number
    engagements: number
    engagementRate: number
    costUsd: number
    costPer1kViewsUsd: number | null
    platforms: PlatformCode[]
    /** YouTube views 48 h after publish, from sync snapshots; null when not observed. */
    ytViews48h: number | null
  }>
  economics: {
    totalCostUsd: number
    directApiUsd: number
    avgCostPerVideoUsd: number
    blendedCostPer1kViewsUsd: number | null
    totalBudgetUsd: number
    remainingBudgetUsd: number
    budgetUsedPct: number
    totalCreditPoolUsd: number
    remainingCreditPoolUsd: number
    creditPoolUsedPct: number
    estCreditRunwayVideos: number | null
  }
  insights: ExecutiveInsightItem[]
}

const LANG_LABELS: Record<string, string> = {
  th: "Thai (TH)",
  en: "English (EN)",
  bilingual: "Bilingual",
}

function round(n: number, decimals = 2): number {
  const f = 10 ** decimals
  return Math.round(n * f) / f
}

export function buildOverallAnalyticsSummary(input: {
  projects: ProjectRecord[]
  growth: GrowthReport
  serviceBudget: ServiceBudgetSummary
  channels?: Record<SocialChannelPlatform, SocialChannelSyncState>
  /** Every YouTube channel, so the audience counts all of them, not only the active one. */
  youtubeChannels?: YouTubeChannelSummary[]
  goals?: StudioDataFile["channelGoals"]
}): OverallAnalyticsSummary {
  const { projects, growth, serviceBudget, channels, youtubeChannels = [] } = input
  const s = growth.summary
  const cs = growth.costSummary

  const statusDriftIds = projects
    .filter((p) => p.status === "draft" && p.totals.views > 0)
    .map((p) => p.id)

  const publishedZeroViews = projects.filter(
    (p) => p.status === "published" && p.totals.views === 0
  ).length

  const sortedByViews = [...projects]
    .filter((p) => p.totals.views > 0)
    .sort((a, b) => b.totals.views - a.totals.views)

  const top2Views = sortedByViews.slice(0, 2).reduce((sum, p) => sum + p.totals.views, 0)
  const top2SharePct = s.totalViews > 0 ? round((top2Views / s.totalViews) * 100, 1) : 0

  const missingRetentionCount = projects.filter(
    (p) => p.totals.views > 0 && p.totals.avgWatchPercent === null
  ).length

  const totalAudience = channels
    ? totalFollowersAcrossPlatforms(Object.values(channels), youtubeChannels)
    : 0

  // Language breakdown
  const langMap = new Map<
    string,
    { projects: number; published: number; views: number; engagements: number; costUsd: number }
  >()
  for (const p of projects) {
    const key = p.lang || "en"
    const cur = langMap.get(key) ?? {
      projects: 0,
      published: 0,
      views: 0,
      engagements: 0,
      costUsd: 0,
    }
    cur.projects += 1
    if (p.status === "published" || p.totals.views > 0) cur.published += 1
    cur.views += p.totals.views
    cur.engagements += p.totals.likes + p.totals.comments + p.totals.shares + p.totals.saves
    cur.costUsd += p.cost.totalUsd
    langMap.set(key, cur)
  }

  const byLanguage: LanguagePerformanceRow[] = [...langMap.entries()]
    .map(([lang, row]) => ({
      lang,
      label: LANG_LABELS[lang] ?? lang.toUpperCase(),
      projects: row.projects,
      published: row.published,
      views: row.views,
      viewSharePct: s.totalViews > 0 ? round((row.views / s.totalViews) * 100, 1) : 0,
      engagements: row.engagements,
      engagementRate: row.views > 0 ? round((row.engagements / row.views) * 100, 2) : 0,
      costUsd: round(row.costUsd, 2),
      costPer1kViewsUsd: row.views > 0 ? round((row.costUsd / row.views) * 1000, 2) : null,
    }))
    .sort((a, b) => b.views - a.views || b.projects - a.projects)

  // Winners
  const stylesWithViews = growth.byStyle.filter((st) => st.totalViews > 0)
  const topStyleRaw = stylesWithViews[0]
  const topStyleByEngRaw = [...stylesWithViews].sort(
    (a, b) => b.avgEngagementRate - a.avgEngagementRate || b.totalViews - a.totalViews
  )[0]
  const mostEfficientRaw = [...stylesWithViews]
    .filter((st) => st.totalCostUsd > 0)
    .sort(
      (a, b) =>
        (a.totalCostUsd / a.totalViews) * 1000 - (b.totalCostUsd / b.totalViews) * 1000
    )[0]
  const topPlatformRaw = [...growth.byPlatform]
    .filter((p) => p.views > 0)
    .sort((a, b) => b.views - a.views)[0]

  const topVideos = sortedByViews.slice(0, 5).map((p) => {
    const engagements = p.totals.likes + p.totals.comments + p.totals.shares + p.totals.saves
    return {
      id: p.id,
      title: p.title,
      styleName: p.styleName,
      lang: p.lang,
      views: p.totals.views,
      engagements,
      engagementRate: p.totals.views > 0 ? round((engagements / p.totals.views) * 100, 2) : 0,
      costUsd: round(p.cost.totalUsd, 2),
      costPer1kViewsUsd:
        p.totals.views > 0 ? round((p.cost.totalUsd / p.totals.views) * 1000, 2) : null,
      platforms: p.totals.platformsPublished,
      ytViews48h: viewsAtAge(p.snapshots, "yt", p.performance.yt?.publishedAt, 48),
    }
  })

  // Executive insights
  const insights: ExecutiveInsightItem[] = []

  if (s.countsByStatus["ready-to-review"] >= 5) {
    insights.push({
      id: "backlog-leverage",
      tone: "info",
      headline: `${s.countsByStatus["ready-to-review"]} rendered videos waiting in Ready to Review`,
      detail: `Shipping existing renders lowers blended cost/1K views without adding new LLM spend.`,
    })
  }

  const multiPlatformHit = sortedByViews.find((p) => p.totals.platformsPublished.length >= 2)
  const singlePlatformHits = sortedByViews.filter(
    (p) => p.totals.views >= 250 && p.totals.platformsPublished.length === 1
  )
  if (singlePlatformHits.length > 0) {
    const first = singlePlatformHits[0]!
    insights.push({
      id: "crosspost-upside",
      tone: "win",
      headline: `${singlePlatformHits.length} top video${singlePlatformHits.length === 1 ? "" : "s"} only published on 1 platform`,
      detail: multiPlatformHit
        ? `Cross-posting "${first.id}" (${first.totals.views.toLocaleString()} views) to IG Reels & TikTok unlocks zero-cost reach like "${multiPlatformHit.id}".`
        : `Cross-posting "${first.id}" (${first.totals.views.toLocaleString()} views) to IG Reels & TikTok unlocks immediate zero-cost reach.`,
      projectId: first.id,
    })
  }

  if (statusDriftIds.length > 0) {
    insights.push({
      id: "status-drift",
      tone: "warn",
      headline: `${statusDriftIds.length} live video${statusDriftIds.length === 1 ? "" : "s"} still marked Draft`,
      detail: `Move ${statusDriftIds.slice(0, 3).join(", ")} to Published so funnel and velocity counts stay accurate.`,
      projectId: statusDriftIds[0],
    })
  }

  if (missingRetentionCount > 0 && s.totalViews > 0) {
    insights.push({
      id: "telemetry-gap",
      tone: "warn",
      headline: `Retention & follower attribution missing on ${missingRetentionCount} tracked video${missingRetentionCount === 1 ? "" : "s"}`,
      detail: `Import Watch % and Subscribers Gained from YouTube Studio / IG Insights via CSV or "+ Log Metrics" to unlock hook vs. follow diagnostics.`,
    })
  }

  if (topStyleRaw && mostEfficientRaw) {
    insights.push({
      id: "style-winners",
      tone: "win",
      headline: `Top reach: ${topStyleRaw.styleName} (${topStyleRaw.totalViews.toLocaleString()} views)`,
      detail: `Best ROI style: ${mostEfficientRaw.styleName} at $${round((mostEfficientRaw.totalCostUsd / mostEfficientRaw.totalViews) * 1000, 2)}/1K views.`,
    })
  }

  const budgetUsedPct =
    serviceBudget.totalBudgetUsd > 0
      ? round(
          ((serviceBudget.totalBudgetUsd - serviceBudget.remainingBudgetUsd) /
            serviceBudget.totalBudgetUsd) *
            100,
          1
        )
      : 0

  return {
    generatedAt: new Date().toISOString(),
    pipeline: {
      totalProjects: s.totalProjects,
      draft: s.countsByStatus.draft,
      inProgress: s.countsByStatus["in-progress"],
      readyToReview: s.countsByStatus["ready-to-review"],
      scheduled: s.countsByStatus.scheduled,
      published: s.countsByStatus.published,
      publishedZeroViews,
      statusDriftIds,
    },
    reach: {
      trackedVideos: s.trackedPerformanceVideos,
      totalViews: s.totalViews,
      totalEngagements: s.totalEngagements,
      overallEngagementRate: s.overallEngagementRate,
      totalFollowersGained: s.totalFollowersGained,
      totalAudience,
      top2SharePct,
      missingRetentionCount,
    },
    byLanguage,
    winners: {
      topStyleByViews: topStyleRaw
        ? {
            name: topStyleRaw.styleName,
            views: topStyleRaw.totalViews,
            costPer1kUsd:
              topStyleRaw.totalViews > 0
                ? round((topStyleRaw.totalCostUsd / topStyleRaw.totalViews) * 1000, 2)
                : null,
          }
        : undefined,
      topStyleByEngagement: topStyleByEngRaw
        ? {
            name: topStyleByEngRaw.styleName,
            engagementRate: topStyleByEngRaw.avgEngagementRate,
            views: topStyleByEngRaw.totalViews,
          }
        : undefined,
      mostCostEfficientStyle: mostEfficientRaw
        ? {
            name: mostEfficientRaw.styleName,
            costPer1kUsd: round(
              (mostEfficientRaw.totalCostUsd / mostEfficientRaw.totalViews) * 1000,
              2
            ),
            views: mostEfficientRaw.totalViews,
          }
        : undefined,
      topPlatform: topPlatformRaw
        ? {
            platform: topPlatformRaw.platform,
            name: PLATFORM_META[topPlatformRaw.platform].name,
            views: topPlatformRaw.views,
            engagementRate: topPlatformRaw.engagementRate,
          }
        : undefined,
    },
    topVideos,
    economics: {
      totalCostUsd: round(cs.totalCostUsd, 2),
      directApiUsd: round(cs.totalApiOnlyUsd, 2),
      avgCostPerVideoUsd: round(cs.avgCostPerVideoUsd, 2),
      blendedCostPer1kViewsUsd:
        cs.blendedCostPer1kViewsUsd !== null ? round(cs.blendedCostPer1kViewsUsd, 2) : null,
      totalBudgetUsd: round(serviceBudget.totalBudgetUsd, 2),
      remainingBudgetUsd: round(serviceBudget.remainingBudgetUsd, 2),
      budgetUsedPct,
      totalCreditPoolUsd: round(serviceBudget.creditsSummary.totalCreditPoolUsd, 2),
      remainingCreditPoolUsd: round(serviceBudget.creditsSummary.remainingCreditPoolUsd, 2),
      creditPoolUsedPct: serviceBudget.creditsSummary.creditPoolUsedPct,
      estCreditRunwayVideos: serviceBudget.creditsSummary.estCreditRunwayVideos,
    },
    insights,
  }
}

export function formatAnalyticsSummaryMarkdown(
  summary: OverallAnalyticsSummary,
  costRates?: CostRates
): string {
  const cur = costRates?.currency === "THB" ? "฿" : "$"
  const mul = costRates?.currency === "THB" ? costRates.thbPerUsd : 1
  const fmtMoney = (usd: number | null) => (usd === null ? "—" : `${cur}${(usd * mul).toFixed(2)}`)

  const lines: string[] = [
    `# Code Motion Studio — Overall Performance Summary`,
    ``,
    `Generated: ${summary.generatedAt}`,
    ``,
    `## Executive KPIs`,
    ``,
    `| Metric | Value |`,
    `| --- | ---: |`,
    `| Total Projects | ${summary.pipeline.totalProjects} (${summary.pipeline.published} published · ${summary.pipeline.scheduled} scheduled · ${summary.pipeline.readyToReview} ready) |`,
    `| Total Views | ${summary.reach.totalViews.toLocaleString()} |`,
    `| Total Engagements | ${summary.reach.totalEngagements.toLocaleString()} (${summary.reach.overallEngagementRate}%) |`,
    `| Top-2 Video Reach Share | ${summary.reach.top2SharePct}% |`,
    `| Total Catalog Cost | ${fmtMoney(summary.economics.totalCostUsd)} (Direct API: ${fmtMoney(summary.economics.directApiUsd)}) |`,
    `| Avg Cost / Video | ${fmtMoney(summary.economics.avgCostPerVideoUsd)} |`,
    `| Blended Cost / 1K Views | ${fmtMoney(summary.economics.blendedCostPer1kViewsUsd)} |`,
    `| Budget Remaining | ${fmtMoney(summary.economics.remainingBudgetUsd)} / ${fmtMoney(summary.economics.totalBudgetUsd)} (${summary.economics.budgetUsedPct}% used) |`,
    `| Credits Remaining | ${fmtMoney(summary.economics.remainingCreditPoolUsd)} / ${fmtMoney(summary.economics.totalCreditPoolUsd)} (${summary.economics.creditPoolUsedPct}% used) |`,
    ``,
    `## Language Breakdown`,
    ``,
    `| Language | Projects | Published | Views | Share | Eng. Rate | Cost / 1K |`,
    `| --- | ---: | ---: | ---: | ---: | ---: | ---: |`,
    ...summary.byLanguage.map(
      (r) =>
        `| ${r.label} | ${r.projects} | ${r.published} | ${r.views.toLocaleString()} | ${r.viewSharePct}% | ${r.engagementRate}% | ${fmtMoney(r.costPer1kViewsUsd)} |`
    ),
    ``,
    `## Top Performing Videos`,
    ``,
    `| Project | Style | Lang | Platforms | Views | YT 48h | Eng. Rate | Cost / 1K |`,
    `| --- | --- | :---: | --- | ---: | ---: | ---: | ---: |`,
    ...summary.topVideos.map(
      (v) =>
        `| \`${v.id}\` | ${v.styleName} | ${v.lang.toUpperCase()} | ${v.platforms.map((p) => p.toUpperCase()).join(", ")} | ${v.views.toLocaleString()} | ${v.ytViews48h === null ? "—" : v.ytViews48h.toLocaleString()} | ${v.engagementRate}% | ${fmtMoney(v.costPer1kViewsUsd)} |`
    ),
    ``,
    `## Key Insights`,
    ``,
    ...summary.insights.map((ins) => `- **${ins.headline}** — ${ins.detail}`),
    ``,
  ]
  return lines.join("\n")
}
