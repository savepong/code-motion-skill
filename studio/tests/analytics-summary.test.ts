import { describe, expect, test } from "bun:test"
import { resolve } from "node:path"
import { buildGrowthReport } from "../lib/advisor"
import {
  buildOverallAnalyticsSummary,
  formatAnalyticsSummaryMarkdown,
} from "../lib/analytics-summary"
import { scanAllProjects } from "../lib/scanner"
import { buildServiceBudgetSummary } from "../lib/services-budget"
import { getAllChannelSyncStates } from "../lib/social-sync"
import { DEFAULT_STUDIO_DATA } from "../lib/store"
import type { StudioDataFile } from "../lib/types"

const REPO_ROOT = resolve(import.meta.dir, "..", "..")

describe("Overall Performance Analytics Summary", () => {
  test("computes pipeline funnel, language breakdown, winners, economics, and markdown export", () => {
    const data: StudioDataFile = structuredClone(DEFAULT_STUDIO_DATA)
    data.overrides["tutorial"] = {
      id: "tutorial",
      status: "published",
      performance: {
        yt: {
          platform: "yt",
          views: 1500,
          likes: 45,
          comments: 5,
          shares: 0,
          saves: 0,
          followersGained: 12,
        },
      },
    }
    data.overrides["launch"] = {
      id: "launch",
      status: "draft",
      performance: {
        yt: {
          platform: "yt",
          views: 400,
          likes: 10,
          comments: 0,
          shares: 0,
          saves: 0,
          followersGained: 0,
        },
      },
    }

    const projects = scanAllProjects(REPO_ROOT, data)
    const growth = buildGrowthReport(REPO_ROOT, projects, data)
    const channels = getAllChannelSyncStates(REPO_ROOT, data)
    const serviceBudget = buildServiceBudgetSummary(
      REPO_ROOT,
      projects,
      growth.costSummary,
      data.costRates,
      data.serviceBudget
    )

    const summary = buildOverallAnalyticsSummary({
      projects,
      growth,
      serviceBudget,
      channels,
      goals: data.channelGoals,
    })

    expect(summary.pipeline.totalProjects).toBe(projects.length)
    expect(summary.pipeline.statusDriftIds).toContain("launch")
    expect(summary.reach.totalViews).toBeGreaterThanOrEqual(1900)
    expect(summary.reach.top2SharePct).toBeGreaterThan(0)
    expect(summary.byLanguage.length).toBeGreaterThan(0)
    expect(summary.topVideos.length).toBeGreaterThanOrEqual(2)
    expect(summary.insights.some((i) => i.id === "status-drift")).toBe(true)

    const md = formatAnalyticsSummaryMarkdown(summary, data.costRates)
    expect(md).toContain("# Code Motion Studio — Overall Performance Summary")
    expect(md).toContain("## Executive KPIs")
    expect(md).toContain("## Language Breakdown")
    expect(md).toContain("## Top Performing Videos")
    expect(md).toContain("`tutorial`")
  })
})
