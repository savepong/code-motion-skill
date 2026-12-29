import React, { useEffect, useState } from "react"
import type { PlatformCode, ProjectRecord } from "../../../lib/types"
import { ALL_PLATFORMS, PLATFORM_META } from "../../../lib/types"
import { formatNumber } from "../../api"
import { SnapshotSparkline } from "../SparkCharts"

interface PerformanceTabProps {
  project: ProjectRecord
  onOpenMetricModal: (project: ProjectRecord, platform?: PlatformCode) => void
  onSyncYouTube: (id: string, urlOrId?: string) => Promise<void>
}

export function PerformanceTab({
  project,
  onOpenMetricModal,
  onSyncYouTube,
}: PerformanceTabProps) {
  const [ytSyncUrl, setYtSyncUrl] = useState(project.performance.yt?.url ?? "")
  const [syncingYt, setSyncingYt] = useState(false)

  useEffect(() => {
    setYtSyncUrl(project.performance.yt?.url ?? "")
  }, [project.id, project.performance.yt?.url])

  const handleYtSync = async () => {
    setSyncingYt(true)
    try {
      await onSyncYouTube(project.id, ytSyncUrl.trim() || undefined)
    } finally {
      setSyncingYt(false)
    }
  }

  return (
    <>
      <div className="section-card">
        <div className="section-heading">
          <span>Aggregated Performance</span>
          <SnapshotSparkline snapshots={project.snapshots} />
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(4, 1fr)",
            gap: 10,
          }}
        >
          <div className="proof-metric-item">
            <span>Total Views</span>
            <span style={{ fontSize: 18 }}>{formatNumber(project.totals.views)}</span>
          </div>
          <div className="proof-metric-item lime">
            <span>Followers Gained</span>
            <span style={{ fontSize: 18 }}>+{formatNumber(project.totals.followersGained)}</span>
          </div>
          <div className="proof-metric-item">
            <span>Followers / 1K</span>
            <span style={{ fontSize: 18 }}>{project.totals.followersPer1k}</span>
          </div>
          <div className="proof-metric-item">
            <span>Avg Watch %</span>
            <span style={{ fontSize: 18 }}>
              {project.totals.avgWatchPercent !== null ? `${project.totals.avgWatchPercent}%` : "—"}
            </span>
          </div>
        </div>
      </div>

      {/* Quick YouTube Live Sync */}
      <div className="section-card">
        <div className="section-heading">
          <span>YouTube Data API v3 Live Sync</span>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <input
            className="input"
            style={{ flex: 1 }}
            placeholder="Paste YouTube Shorts/Video URL or 11-char ID..."
            value={ytSyncUrl}
            onChange={(e) => setYtSyncUrl(e.target.value)}
          />
          <button
            type="button"
            className="btn btn-lime btn-sm"
            disabled={syncingYt}
            onClick={() => void handleYtSync()}
          >
            {syncingYt ? "Syncing..." : "Pull YT Stats"}
          </button>
        </div>
      </div>

      {/* Per-Platform Ledger */}
      <div className="section-card">
        <div className="section-heading">
          <span>Platform Breakdown</span>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => onOpenMetricModal(project)}
          >
            + Log / Edit Platform
          </button>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {ALL_PLATFORMS.map((code) => {
            const m = project.performance[code]
            const meta = PLATFORM_META[code]
            return (
              <div
                key={code}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  padding: "10px 12px",
                  background: "var(--bg-inset)",
                  border: "1px solid var(--border-hairline)",
                  borderRadius: 2,
                }}
              >
                <div>
                  <div style={{ fontWeight: 600, fontSize: 12, display: "flex", alignItems: "center", gap: 7 }}>
                    <span
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: 1,
                        background: meta.color,
                        display: "inline-block",
                      }}
                    />
                    <span>{meta.name}</span>
                    {m?.source && <span className="pill">{m.source}</span>}
                  </div>
                  {m ? (
                    <div style={{ fontSize: 11, color: "var(--ink-secondary)", marginTop: 2 }}>
                      <strong>{formatNumber(m.views)}</strong> views ·{" "}
                      {formatNumber(m.likes)} likes · {formatNumber(m.comments)} cmts ·{" "}
                      <span style={{ color: "var(--accent-lime)" }}>
                        +{formatNumber(m.followersGained)} flw
                      </span>
                      {m.avgWatchPercent !== undefined && ` · ${m.avgWatchPercent}% watch`}
                      {m.ctrPercent !== undefined && ` · ${m.ctrPercent}% CTR`}
                    </div>
                  ) : (
                    <div style={{ fontSize: 11, color: "var(--ink-muted)" }}>Not logged yet</div>
                  )}
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => onOpenMetricModal(project, code)}
                >
                  {m ? "Edit" : "Log"}
                </button>
              </div>
            )
          })}
        </div>
      </div>
    </>
  )
}
