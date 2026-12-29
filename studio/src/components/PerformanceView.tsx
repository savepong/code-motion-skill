import React, { useMemo, useState } from "react"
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
} from "../../lib/types"
import { PLATFORM_META } from "../../lib/types"
import { formatCost, formatNumber, formatTokens } from "../api"
import { OverallSummaryPanel } from "./OverallSummaryPanel"
import { PlatformBarChart, StylePerformanceChart } from "./SparkCharts"

interface Props {
  projects: ProjectRecord[]
  growth: GrowthReport
  costRates: CostRates
  serviceBudget: ServiceBudgetSummary
  channels?: Record<SocialChannelPlatform, SocialChannelSyncState>
  youtubeChannels?: YouTubeChannelSummary[]
  goals?: StudioDataFile["channelGoals"]
  onSelectProject: (id: string) => void
  onOpenMetricModal: (project: ProjectRecord, platform?: PlatformCode) => void
  onOpenCostRates: () => void
  onJumpToBudget: () => void
  onImportLocalTokens: () => Promise<void>
  onImportMetrics: (content: string) => Promise<void>
}

type SortKey =
  | "views"
  | "followers"
  | "conv"
  | "engagement"
  | "watch"
  | "cost-desc"
  | "cost-asc"
  | "tokens-desc"
  | "updated"

const SAMPLE_CSV = `projectId,platform,views,likes,comments,shares,saves,followersGained,avgWatchPercent,ctrPercent
my-channel-intro,tt,18400,1420,118,245,390,264,84.5,
tech-explainer-ep02,yt,12600,890,94,160,210,185,79.2,7.4
tech-explainer-ep02,tt,24800,2150,182,410,620,390,88.1,`

export function PerformanceView({
  projects,
  growth,
  costRates,
  serviceBudget,
  channels,
  youtubeChannels,
  goals,
  onSelectProject,
  onOpenMetricModal,
  onOpenCostRates,
  onJumpToBudget,
  onImportLocalTokens,
  onImportMetrics,
}: Props) {
  const [sortBy, setSortBy] = useState<SortKey>("views")
  const [onlyTracked, setOnlyTracked] = useState(false)
  const [showImport, setShowImport] = useState(false)
  const [importText, setImportText] = useState("")
  const [importing, setImporting] = useState(false)
  const [importingTokens, setImportingTokens] = useState(false)
  const [importErr, setImportErr] = useState<string | null>(null)

  const rows = useMemo(() => {
    const base = onlyTracked
      ? projects.filter((p) => p.totals.views > 0 || p.totals.platformsPublished.length > 0)
      : projects
    return [...base].sort((a, b) => {
      switch (sortBy) {
        case "views":
          return b.totals.views - a.totals.views || b.totals.followersGained - a.totals.followersGained
        case "followers":
          return b.totals.followersGained - a.totals.followersGained
        case "conv":
          return b.totals.followersPer1k - a.totals.followersPer1k
        case "engagement":
          return b.totals.engagementRate - a.totals.engagementRate
        case "watch":
          return (b.totals.avgWatchPercent ?? -1) - (a.totals.avgWatchPercent ?? -1)
        case "cost-desc":
          return b.cost.totalUsd - a.cost.totalUsd || b.totals.views - a.totals.views
        case "cost-asc":
          return a.cost.totalUsd - b.cost.totalUsd || b.totals.views - a.totals.views
        case "tokens-desc":
          return b.cost.totalTokens - a.cost.totalTokens || b.cost.totalUsd - a.cost.totalUsd
        case "updated":
          return Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
      }
    })
  }, [projects, sortBy, onlyTracked])

  const handleImport = async () => {
    if (!importText.trim()) {
      setImportErr("Paste CSV or JSON rows first.")
      return
    }
    setImporting(true)
    setImportErr(null)
    try {
      await onImportMetrics(importText)
      setImportText("")
      setShowImport(false)
    } catch (err) {
      setImportErr(err instanceof Error ? err.message : String(err))
    } finally {
      setImporting(false)
    }
  }

  return (
    <div className="page-container">
      {/* Header Row */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 12, flexWrap: "wrap" }}>
        <div>
          <div style={{ fontSize: 10, letterSpacing: "0.14em", color: "var(--accent-lime)" }}>
            03 / PERFORMANCE LEDGER
          </div>
          <h1 style={{ fontFamily: "var(--font-display)", fontSize: 28, letterSpacing: "0.04em", margin: "2px 0 0" }}>
            VIDEO PERFORMANCE &amp; FOLLOWER CONVERSION
          </h1>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={onOpenCostRates}
          >
            Cost Rates ({costRates.currency} · {costRates.mode === "api-only" ? "API Only" : "Full"})
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setShowImport((v) => !v)}
          >
            {showImport ? "Hide Bulk Import" : "Import CSV / JSON"}
          </button>
        </div>
      </div>

      {/* Bulk CSV/JSON Import Panel */}
      {showImport && (
        <div className="section-card" style={{ borderColor: "var(--accent-cyan)" }}>
          <div className="section-heading">
            <span>Bulk Import Performance (CSV or JSON)</span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setImportText(SAMPLE_CSV)}
            >
              Load Sample CSV
            </button>
          </div>
          <div style={{ fontSize: 11, color: "var(--ink-secondary)" }}>
            Columns supported: <code>projectId, platform (yt|tt|ig|fb|x|li), views, likes, comments, shares, saves, followersGained, avgWatchPercent, ctrPercent, url, publishedAt</code>
          </div>
          {importErr && (
            <div className="pill signal" style={{ padding: "6px 10px" }}>
              {importErr}
            </div>
          )}
          <textarea
            className="textarea"
            rows={5}
            placeholder={SAMPLE_CSV}
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
          />
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setShowImport(false)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-lime btn-sm"
              disabled={importing}
              onClick={() => void handleImport()}
            >
              {importing ? "Importing..." : "Import Rows"}
            </button>
          </div>
        </div>
      )}

      {/* Executive Overall Performance Summary & Export */}
      <OverallSummaryPanel
        projects={projects}
        growth={growth}
        costRates={costRates}
        serviceBudget={serviceBudget}
        channels={channels}
        youtubeChannels={youtubeChannels}
        goals={goals}
        onSelectProject={onSelectProject}
      />

      {/* Production Cost & Unit Economics Summary */}
      {(() => {
        const cs = growth.costSummary
        const segments = [
          { key: "voice", label: "Voiceover / TTS", usd: cs.totalVoiceoverUsd, color: "var(--accent-signal)" },
          { key: "music", label: "Music", usd: cs.totalMusicUsd, color: "var(--accent-cyan)" },
          { key: "ai", label: "AI Script & Code", usd: cs.totalAiUsd, color: "var(--accent-amber)" },
          { key: "render", label: "Render Compute", usd: cs.totalRenderUsd, color: "var(--ink-secondary)" },
          { key: "custom", label: "Custom & Boosts", usd: cs.totalCustomUsd, color: "var(--accent-lime)" },
        ]
        const denom = Math.max(0.0001, cs.totalCostUsd)
        return (
          <div className="section-card">
            <div className="section-heading">
              <span>Production Cost &amp; Unit Economics ({costRates.mode === "api-only" ? "Direct API Only" : "Full Production"})</span>
              <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                <span className="pill amber">
                  {cs.paidVideosCount} paid · {cs.freeVideosCount} free
                </span>
                <span className="pill wave-d">
                  {formatTokens(cs.totalTokens)} tok ({cs.trackedTokenVideos} exact / {cs.estimatedTokenVideos} est)
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={importingTokens}
                  onClick={async () => {
                    setImportingTokens(true)
                    try {
                      await onImportLocalTokens()
                    } finally {
                      setImportingTokens(false)
                    }
                  }}
                  title="Scan local Claude Code & Codex session JSONL logs for this repo"
                >
                  {importingTokens ? "Importing..." : "Import Agent Tokens"}
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={onOpenCostRates}>
                  Edit Rates
                </button>
                <button type="button" className="btn btn-lime btn-sm" onClick={onJumpToBudget}>
                  Services &amp; Credits (
                  {serviceBudget.remainingBudgetUsd < 0
                    ? `-${formatCost(Math.abs(serviceBudget.remainingBudgetUsd), costRates, { compact: true })}`
                    : `${formatCost(serviceBudget.remainingBudgetUsd, costRates, { compact: true })} left`}
                  ) →
                </button>
              </div>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                gap: 10,
              }}
            >
              <div className="proof-metric-item">
                <span>Total Catalog Spend</span>
                <span style={{ fontSize: 18, color: "var(--accent-amber)" }}>
                  {formatCost(cs.totalCostUsd, costRates)}
                </span>
              </div>
              <div className="proof-metric-item">
                <span>Direct API Spend</span>
                <span style={{ fontSize: 18, color: "var(--accent-lime)" }}>
                  {formatCost(cs.totalApiOnlyUsd, costRates)}
                </span>
              </div>
              <div className="proof-metric-item">
                <span>Avg Cost / Video</span>
                <span style={{ fontSize: 18 }}>
                  {formatCost(cs.avgCostPerVideoUsd, costRates)}
                </span>
              </div>
              <div className="proof-metric-item">
                <span>Avg Cost / Min</span>
                <span style={{ fontSize: 18 }}>
                  {formatCost(cs.avgCostPerMinuteUsd, costRates)}
                </span>
              </div>
              <div className="proof-metric-item">
                <span>Blended Cost / 1K Views</span>
                <span style={{ fontSize: 18 }}>
                  {formatCost(cs.blendedCostPer1kViewsUsd, costRates)}
                </span>
              </div>
              <div className="proof-metric-item">
                <span>Blended Cost / Follower</span>
                <span style={{ fontSize: 18 }}>
                  {formatCost(cs.blendedCostPerFollowerUsd, costRates)}
                </span>
              </div>
              <div className="proof-metric-item">
                <span>Total AI Tokens</span>
                <span style={{ fontSize: 18, color: "var(--accent-cyan)" }}>
                  {formatTokens(cs.totalTokens)}
                </span>
              </div>
              <div
                className="proof-metric-item"
                style={{ cursor: "pointer" }}
                onClick={onJumpToBudget}
                title={`Active USD credit pools: ${formatCost(serviceBudget.creditsSummary.usedCreditPoolUsd, costRates)} used of ${formatCost(serviceBudget.creditsSummary.totalCreditPoolUsd, costRates)}`}
              >
                <span>Credits Remaining</span>
                <span
                  style={{
                    fontSize: 18,
                    color:
                      serviceBudget.creditsSummary.creditPoolUsedPct >= 95
                        ? "var(--accent-signal)"
                        : serviceBudget.creditsSummary.creditPoolUsedPct >=
                            serviceBudget.config.alertThresholdPct
                          ? "var(--accent-amber)"
                          : "var(--accent-lime)",
                  }}
                >
                  {formatCost(serviceBudget.creditsSummary.remainingCreditPoolUsd, costRates)}
                </span>
              </div>
            </div>

            {cs.totalCostUsd > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <div
                  style={{
                    display: "flex",
                    height: 8,
                    borderRadius: 2,
                    overflow: "hidden",
                    background: "var(--bg-inset)",
                    border: "1px solid var(--border-hairline)",
                  }}
                >
                  {segments
                    .filter((seg) => seg.usd > 0)
                    .map((seg) => (
                      <div
                        key={seg.key}
                        style={{
                          width: `${Math.max(1.5, (seg.usd / denom) * 100)}%`,
                          background: seg.color,
                        }}
                        title={`${seg.label}: ${formatCost(seg.usd, costRates)} (${Math.round((seg.usd / denom) * 100)}%)`}
                      />
                    ))}
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 14, fontSize: 11 }}>
                  {segments.map((seg) => (
                    <span
                      key={seg.key}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        color: seg.usd > 0 ? "var(--ink-secondary)" : "var(--ink-muted)",
                      }}
                    >
                      <span
                        style={{
                          width: 7,
                          height: 7,
                          borderRadius: 1,
                          background: seg.color,
                          display: "inline-block",
                        }}
                      />
                      <span>{seg.label}:</span>
                      <strong style={{ color: "var(--ink-primary)" }}>
                        {formatCost(seg.usd, costRates)}
                      </strong>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )
      })()}

      {/* Asymmetric Chart Deck */}
      <div className="grid-asymmetric">
        <div className="section-card">
          <div className="section-heading">
            <span>Reach &amp; Follower Conversion by Platform</span>
            <span className="pill">
              {growth.summary.trackedPerformanceVideos} tracked videos
            </span>
          </div>
          <PlatformBarChart rows={growth.byPlatform} />
        </div>

        <div className="section-card">
          <div className="section-heading">
            <span>Performance by Visual Style Engine</span>
            <span className="pill">{growth.byStyle.length} styles used</span>
          </div>
          <StylePerformanceChart rows={growth.byStyle} />
        </div>
      </div>

      {/* Video Ledger Table */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontFamily: "var(--font-display)", fontSize: 16, letterSpacing: "0.06em" }}>
            ALL VIDEOS LEDGER ({rows.length})
          </span>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11, color: "var(--ink-secondary)", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={onlyTracked}
              onChange={(e) => setOnlyTracked(e.target.checked)}
            />
            Tracked metrics only
          </label>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 11, color: "var(--ink-muted)" }}>Sort by:</span>
          <select
            className="select"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
          >
            <option value="views">Total Views</option>
            <option value="followers">Followers Gained</option>
            <option value="conv">Followers / 1K Views</option>
            <option value="engagement">Engagement Rate %</option>
            <option value="watch">Avg Watch Retention %</option>
            <option value="cost-desc">Highest Cost</option>
            <option value="cost-asc">Lowest Cost</option>
            <option value="tokens-desc">Highest Tokens</option>
            <option value="updated">Recently Updated</option>
          </select>
        </div>
      </div>

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Project / Title</th>
              <th>Stage</th>
              <th>Style &amp; Wave</th>
              <th>Platforms</th>
              <th className="num">Views</th>
              <th className="num">Followers +</th>
              <th className="num">Flw / 1K</th>
              <th className="num">Eng %</th>
              <th className="num">Watch %</th>
              <th className="num">CTR %</th>
              <th className="num">Tokens</th>
              <th className="num">Cost</th>
              <th className="num">Cost / 1K</th>
              <th className="num">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id}>
                <td>
                  <div
                    style={{
                      fontFamily: "var(--font-body)",
                      fontWeight: 700,
                      cursor: "pointer",
                      color: "var(--ink-primary)",
                    }}
                    onClick={() => onSelectProject(p.id)}
                  >
                    {p.title}
                  </div>
                  <div style={{ fontSize: 10, color: "var(--ink-muted)" }}>
                    {p.id}
                    {p.durationSec ? ` · ${p.durationSec}s` : ""}
                    {p.series ? ` · ${p.series}` : ""}
                  </div>
                </td>
                <td>
                  <span
                    className={`pill ${
                      p.status === "published"
                        ? "lime"
                        : p.status === "scheduled"
                          ? "violet"
                          : p.status === "ready-to-review"
                            ? "amber"
                            : p.status === "in-progress"
                              ? "wave-d"
                              : ""
                    }`}
                  >
                    {p.status}
                  </span>
                </td>
                <td>
                  <div>{p.styleName}</div>
                  <div style={{ fontSize: 10, color: "var(--ink-muted)" }}>{p.wave}</div>
                </td>
                <td>
                  <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                    {p.totals.platformsPublished.length > 0 ? (
                      p.totals.platformsPublished.map((c) => (
                        <span
                          key={c}
                          className="pill"
                          style={{ color: PLATFORM_META[c].color, borderColor: PLATFORM_META[c].color }}
                        >
                          {PLATFORM_META[c].short}
                        </span>
                      ))
                    ) : (
                      <span style={{ color: "var(--ink-muted)", fontSize: 11 }}>—</span>
                    )}
                  </div>
                </td>
                <td className="num">
                  <strong>{formatNumber(p.totals.views)}</strong>
                </td>
                <td className="num" style={{ color: p.totals.followersGained > 0 ? "var(--accent-lime)" : "var(--ink-muted)" }}>
                  {p.totals.followersGained > 0 ? `+${formatNumber(p.totals.followersGained)}` : "0"}
                </td>
                <td className="num">
                  <span
                    style={{
                      color:
                        p.totals.followersPer1k >= 8
                          ? "var(--accent-lime)"
                          : p.totals.followersPer1k > 0 && p.totals.followersPer1k < 4
                            ? "var(--accent-signal)"
                            : "var(--ink-secondary)",
                    }}
                  >
                    {p.totals.views > 0 ? p.totals.followersPer1k : "—"}
                  </span>
                </td>
                <td className="num">{p.totals.views > 0 ? `${p.totals.engagementRate}%` : "—"}</td>
                <td className="num">
                  {p.totals.avgWatchPercent !== null ? `${p.totals.avgWatchPercent}%` : "—"}
                </td>
                <td className="num">
                  {p.totals.avgCtrPercent !== null ? `${p.totals.avgCtrPercent}%` : "—"}
                </td>
                <td className="num">
                  <div
                    style={{
                      fontWeight: 600,
                      color:
                        p.cost.tokenSource === "tracked"
                          ? "var(--accent-lime)"
                          : p.cost.totalTokens > 0
                            ? "var(--accent-cyan)"
                            : "var(--ink-muted)",
                    }}
                    title={`In: ${p.cost.inputTokens.toLocaleString()} · Out: ${p.cost.outputTokens.toLocaleString()}${p.cost.cachedInputTokens ? ` · Cached: ${p.cost.cachedInputTokens.toLocaleString()}` : ""} (${p.cost.tokenSource})`}
                  >
                    {p.cost.totalTokens > 0 ? formatTokens(p.cost.totalTokens) : "—"}
                  </div>
                  <div style={{ fontSize: 10, color: "var(--ink-muted)" }}>
                    {p.cost.tokenSource === "tracked"
                      ? `exact (${p.cost.tokenEvents.length})`
                      : p.cost.tokenSource === "estimated"
                        ? "est"
                        : "—"}
                  </div>
                </td>
                <td className="num">
                  <div
                    style={{
                      fontWeight: 600,
                      color: p.cost.totalUsd > 0 ? "var(--accent-amber)" : "var(--accent-lime)",
                    }}
                  >
                    {formatCost(p.cost.totalUsd, costRates, { zeroLabel: "FREE", compact: true })}
                  </div>
                  <div style={{ fontSize: 10, color: "var(--ink-muted)" }}>
                    {p.cost.voiceEngine !== "none" ? p.cost.voiceEngine : p.cost.musicProvider}
                  </div>
                </td>
                <td className="num">
                  {formatCost(p.cost.costPer1kViewsUsd, costRates)}
                </td>
                <td className="num">
                  <div style={{ display: "inline-flex", gap: 5 }}>
                    <button
                      type="button"
                      className="btn btn-lime btn-sm"
                      onClick={() => onOpenMetricModal(p)}
                    >
                      Log
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => onSelectProject(p.id)}
                    >
                      Inspect
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
