import React, { useMemo, useState } from "react"
import {
  buildOverallAnalyticsSummary,
  formatAnalyticsSummaryMarkdown,
} from "../../lib/analytics-summary"
import type {
  CostRates,
  GrowthReport,
  ProjectRecord,
  ServiceBudgetSummary,
  SocialChannelPlatform,
  SocialChannelSyncState,
  StudioDataFile,
  YouTubeChannelSummary,
} from "../../lib/types"
import { formatCost, formatNumber } from "../api"

interface OverallSummaryPanelProps {
  projects: ProjectRecord[]
  growth: GrowthReport
  costRates: CostRates
  serviceBudget: ServiceBudgetSummary
  channels?: Record<SocialChannelPlatform, SocialChannelSyncState>
  youtubeChannels?: YouTubeChannelSummary[]
  goals?: StudioDataFile["channelGoals"]
  onSelectProject: (id: string) => void
}

function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function OverallSummaryPanel({
  projects,
  growth,
  costRates,
  serviceBudget,
  channels,
  youtubeChannels,
  goals,
  onSelectProject,
}: OverallSummaryPanelProps) {
  const [copied, setCopied] = useState(false)

  const summary = useMemo(
    () =>
      buildOverallAnalyticsSummary({
        projects,
        growth,
        serviceBudget,
        channels,
        youtubeChannels,
        goals,
      }),
    [projects, growth, serviceBudget, channels, youtubeChannels, goals]
  )

  const dateStamp = summary.generatedAt.slice(0, 10)

  const handleCopyMarkdown = async () => {
    const md = formatAnalyticsSummaryMarkdown(summary, costRates)
    try {
      await navigator.clipboard.writeText(md)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      downloadTextFile(`analytics-summary-${dateStamp}.md`, md, "text/markdown;charset=utf-8")
    }
  }

  const handleExportMarkdown = () => {
    const md = formatAnalyticsSummaryMarkdown(summary, costRates)
    downloadTextFile(`analytics-summary-${dateStamp}.md`, md, "text/markdown;charset=utf-8")
  }

  const handleExportJson = () => {
    downloadTextFile(
      `analytics-summary-${dateStamp}.json`,
      JSON.stringify(summary, null, 2),
      "application/json;charset=utf-8"
    )
  }

  const funnelDenom = Math.max(1, summary.pipeline.totalProjects)
  const funnelStages = [
    { key: "draft", label: "Draft", count: summary.pipeline.draft, color: "var(--accent-draft)" },
    {
      key: "in-progress",
      label: "In Progress",
      count: summary.pipeline.inProgress,
      color: "var(--accent-cyan)",
    },
    {
      key: "ready",
      label: "Ready",
      count: summary.pipeline.readyToReview,
      color: "var(--accent-amber)",
    },
    {
      key: "scheduled",
      label: "Scheduled",
      count: summary.pipeline.scheduled,
      color: "var(--accent-violet)",
    },
    {
      key: "published",
      label: "Published",
      count: summary.pipeline.published,
      color: "var(--accent-lime)",
    },
  ]

  return (
    <div className="section-card exec-summary-card">
      <div className="section-heading">
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span>Overall Performance Executive Summary</span>
          <span className="pill lime">{summary.pipeline.totalProjects} projects</span>
          {summary.winners.topStyleByViews && (
            <span className="pill wave-d">
              Top Reach: {summary.winners.topStyleByViews.name} (
              {formatNumber(summary.winners.topStyleByViews.views)})
            </span>
          )}
          {summary.winners.mostCostEfficientStyle && (
            <span className="pill">
              Best ROI: {summary.winners.mostCostEfficientStyle.name} (
              {formatCost(summary.winners.mostCostEfficientStyle.costPer1kUsd, costRates)}/1K)
            </span>
          )}
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void handleCopyMarkdown()}>
            {copied ? "Copied MD ✓" : "Copy Markdown"}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={handleExportMarkdown}>
            Export .md
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={handleExportJson}>
            Export .json
          </button>
        </div>
      </div>

      {/* Top Executive KPI Strip */}
      <div className="exec-kpi-strip">
        <div className="proof-metric-item">
          <span>Total Views</span>
          <span style={{ fontSize: 18, color: "var(--ink-primary)" }}>
            {formatNumber(summary.reach.totalViews)}
          </span>
        </div>
        <div className="proof-metric-item">
          <span>Engagement Rate</span>
          <span style={{ fontSize: 18, color: "var(--accent-lime)" }}>
            {summary.reach.overallEngagementRate}%
          </span>
        </div>
        <div className="proof-metric-item">
          <span>Top-2 Reach Share</span>
          <span style={{ fontSize: 18, color: "var(--accent-cyan)" }}>
            {summary.reach.top2SharePct}%
          </span>
        </div>
        <div className="proof-metric-item">
          <span>Published / Scheduled</span>
          <span style={{ fontSize: 18 }}>
            {summary.pipeline.published}{" "}
            <span style={{ fontSize: 12, color: "var(--accent-violet)" }}>
              / {summary.pipeline.scheduled}
            </span>
          </span>
        </div>
        <div className="proof-metric-item">
          <span>Ready-to-Ship Queue</span>
          <span
            style={{
              fontSize: 18,
              color: summary.pipeline.readyToReview > 0 ? "var(--accent-amber)" : "var(--accent-lime)",
            }}
          >
            {summary.pipeline.readyToReview}
          </span>
        </div>
        <div className="proof-metric-item">
          <span>Credit Runway</span>
          <span style={{ fontSize: 18, color: "var(--accent-lime)" }}>
            {summary.economics.estCreditRunwayVideos
              ? `~${formatNumber(summary.economics.estCreditRunwayVideos)} vids`
              : "—"}
          </span>
        </div>
      </div>

      {/* 3-Column Breakdown: Funnel, Language, Key Insights */}
      <div className="exec-summary-grid">
        {/* Column 1: Pipeline Funnel */}
        <div className="exec-subpanel">
          <div className="exec-subpanel-title">Pipeline Funnel</div>
          <div className="exec-funnel-bar" role="img" aria-label="Pipeline stage distribution">
            {funnelStages.map((st) =>
              st.count > 0 ? (
                <div
                  key={st.key}
                  style={{
                    width: `${(st.count / funnelDenom) * 100}%`,
                    background: st.color,
                  }}
                  title={`${st.label}: ${st.count} (${Math.round((st.count / funnelDenom) * 100)}%)`}
                />
              ) : null
            )}
          </div>
          <div className="exec-funnel-legend">
            {funnelStages.map((st) => (
              <div key={st.key} className="exec-funnel-row">
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <span
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: 2,
                      background: st.color,
                      display: "inline-block",
                    }}
                  />
                  {st.label}
                </span>
                <span style={{ color: "var(--ink-primary)", fontWeight: 600 }}>
                  {st.count}{" "}
                  <span style={{ color: "var(--ink-muted)", fontWeight: 400 }}>
                    ({Math.round((st.count / funnelDenom) * 100)}%)
                  </span>
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Column 2: Language Performance */}
        <div className="exec-subpanel">
          <div className="exec-subpanel-title">Language Breakdown</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {summary.byLanguage.map((row) => (
              <div key={row.lang} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "baseline",
                    fontSize: 11,
                  }}
                >
                  <strong style={{ color: "var(--ink-primary)" }}>{row.label}</strong>
                  <span style={{ color: "var(--ink-secondary)" }}>
                    {formatNumber(row.views)} views ({row.viewSharePct}%) · {row.engagementRate}% eng
                  </span>
                </div>
                <div className="exec-lang-track">
                  <div
                    className="exec-lang-fill"
                    style={{
                      width: `${Math.max(row.viewSharePct, row.views > 0 ? 4 : 0)}%`,
                      background:
                        row.lang === "th"
                          ? "var(--accent-signal)"
                          : row.lang === "en"
                            ? "var(--accent-cyan)"
                            : "var(--accent-violet)",
                    }}
                  />
                </div>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: 10,
                    color: "var(--ink-muted)",
                  }}
                >
                  <span>
                    {row.projects} projects ({row.published} live)
                  </span>
                  <span>
                    {row.costPer1kViewsUsd !== null
                      ? `${formatCost(row.costPer1kViewsUsd, costRates)} / 1K`
                      : "no views yet"}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Column 3: Executive Insights & Alerts */}
        <div className="exec-subpanel">
          <div className="exec-subpanel-title">Executive Takeaways &amp; Gaps</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {summary.insights.slice(0, 4).map((ins) => (
              <div key={ins.id} className={`exec-insight-row ${ins.tone}`}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <strong style={{ fontSize: 11, color: "var(--ink-primary)" }}>{ins.headline}</strong>
                  {ins.projectId && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ padding: "1px 6px", fontSize: 10 }}
                      onClick={() => onSelectProject(ins.projectId!)}
                    >
                      Open →
                    </button>
                  )}
                </div>
                <div style={{ fontSize: 11, color: "var(--ink-secondary)", lineHeight: 1.4 }}>
                  {ins.detail}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
