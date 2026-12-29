import React from "react"
import type {
  MetricSnapshot,
  PlatformPerformanceSummary,
  StylePerformanceRow,
} from "../../lib/types"
import { PLATFORM_META } from "../../lib/types"
import { formatNumber } from "../api"

export function PlatformBarChart({ rows }: { rows: PlatformPerformanceSummary[] }) {
  const active = rows.filter((r) => r.views > 0 || r.videos > 0)
  if (active.length === 0) {
    return (
      <div style={{ padding: "24px 0", textAlign: "center", color: "var(--ink-muted)", fontSize: 12 }}>
        Log performance metrics or sync YouTube to visualize per-platform reach &amp; follower conversion.
      </div>
    )
  }

  const maxViews = Math.max(1, ...active.map((r) => r.views))

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {active.map((row) => {
        const meta = PLATFORM_META[row.platform]
        const pct = Math.max(4, Math.round((row.views / maxViews) * 100))
        return (
          <div key={row.platform} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11 }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                <span
                  style={{
                    display: "inline-block",
                    width: 8,
                    height: 8,
                    borderRadius: 1,
                    background: meta.color,
                  }}
                />
                <strong>{meta.name}</strong>
                <span style={{ color: "var(--ink-muted)" }}>({row.videos} vid)</span>
              </span>
              <span style={{ fontVariantNumeric: "tabular-nums" }}>
                <strong>{formatNumber(row.views)}</strong> views ·{" "}
                <span style={{ color: "var(--accent-lime)" }}>
                  +{formatNumber(row.followersGained)} flw
                </span>{" "}
                <span style={{ color: "var(--ink-muted)" }}>({row.followersPer1k}/1K)</span>
              </span>
            </div>
            <div
              style={{
                height: 8,
                background: "var(--bg-inset)",
                border: "1px solid var(--border-hairline)",
                borderRadius: 2,
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  width: `${pct}%`,
                  height: "100%",
                  background: meta.color,
                }}
              />
            </div>
          </div>
        )
      })}
    </div>
  )
}

export function StylePerformanceChart({ rows }: { rows: StylePerformanceRow[] }) {
  const top = rows.slice(0, 8)
  const hasViews = top.some((r) => r.totalViews > 0)
  const maxMetric = Math.max(
    1,
    ...top.map((r) => (hasViews ? r.totalViews : r.projectCount))
  )

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
      {top.map((row) => {
        const value = hasViews ? row.totalViews : row.projectCount
        const pct = Math.max(4, Math.round((value / maxMetric) * 100))
        return (
          <div key={row.style} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, gap: 8 }}>
              <span style={{ color: "var(--ink-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                <strong>{row.styleName}</strong>{" "}
                <span style={{ color: "var(--ink-muted)" }}>· {row.projectCount} proj</span>
              </span>
              <span style={{ fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
                {hasViews ? (
                  <>
                    <strong>{formatNumber(row.totalViews)}</strong> views ·{" "}
                    <span style={{ color: "var(--accent-lime)" }}>{row.followersPer1k}/1K</span>
                  </>
                ) : (
                  <span style={{ color: "var(--ink-secondary)" }}>{row.projectCount} built</span>
                )}
              </span>
            </div>
            <div
              style={{
                height: 7,
                background: "var(--bg-inset)",
                border: "1px solid var(--border-hairline)",
                borderRadius: 2,
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  width: `${pct}%`,
                  height: "100%",
                  background: hasViews ? "var(--accent-lime)" : "var(--accent-cyan)",
                }}
              />
            </div>
          </div>
        )
      })}
    </div>
  )
}

export function SnapshotSparkline({ snapshots }: { snapshots: MetricSnapshot[] }) {
  if (!snapshots || snapshots.length < 2) return null
  const recent = snapshots.slice(-16)
  const w = 180
  const h = 36
  const vals = recent.map((s) => s.views)
  const min = Math.min(...vals)
  const max = Math.max(...vals, min + 1)

  const points = vals
    .map((v, i) => {
      const x = (i / (vals.length - 1)) * (w - 4) + 2
      const y = h - 4 - ((v - min) / (max - min)) * (h - 8)
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(" ")

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-label="Views history sparkline">
      <polyline
        fill="none"
        stroke="var(--accent-lime)"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
        points={points}
      />
    </svg>
  )
}
