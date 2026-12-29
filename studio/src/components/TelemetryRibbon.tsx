import React from "react"
import { formatCost, formatNumber, type StudioStateResponse } from "../api"
import type { ActiveView } from "./TopControlRail"

interface TelemetryRibbonProps {
  state: StudioStateResponse
  overdueScheduledCount: number
  totalCrossPlatformAudience: number
  audienceBreakdown: string
  onSelectView: (view: ActiveView) => void
  onOpenChannels: () => void
}

export function TelemetryRibbon({
  state,
  overdueScheduledCount,
  totalCrossPlatformAudience,
  audienceBreakdown,
  onSelectView,
  onOpenChannels,
}: TelemetryRibbonProps) {
  const s = state.growth.summary
  const sb = state.serviceBudget

  return (
    <section className="telemetry-ribbon" aria-label="Channel telemetry summary">
      <div className="telemetry-cell">
        <span className="telemetry-label">Draft / In Progress</span>
        <span className="telemetry-value cyan">
          {s.countsByStatus.draft} / {s.countsByStatus["in-progress"]}
        </span>
        <span className="telemetry-sub">Queued ideas &amp; active builds</span>
      </div>

      <div className="telemetry-cell">
        <span className="telemetry-label">Ready to Review</span>
        <span className="telemetry-value amber">{s.countsByStatus["ready-to-review"]}</span>
        <span className="telemetry-sub">Rendered MP4s awaiting QA</span>
      </div>

      <div
        className="telemetry-cell"
        style={{ cursor: "pointer" }}
        onClick={() => onSelectView("calendar")}
        title="Click to open Content Calendar & Release Schedule"
      >
        <span className="telemetry-label">Scheduled</span>
        <span className={`telemetry-value ${overdueScheduledCount > 0 ? "signal" : "violet"}`}>
          {s.countsByStatus.scheduled}
        </span>
        <span className="telemetry-sub">
          {overdueScheduledCount > 0
            ? `${overdueScheduledCount} overdue · open calendar`
            : "Locked slots · open calendar"}
        </span>
      </div>

      <div className="telemetry-cell">
        <span className="telemetry-label">Published Videos</span>
        <span className="telemetry-value lime">{s.countsByStatus.published}</span>
        <span className="telemetry-sub">{s.trackedPerformanceVideos} with logged stats</span>
      </div>

      <div className="telemetry-cell">
        <span className="telemetry-label">Total Views</span>
        <span className="telemetry-value">{formatNumber(s.totalViews)}</span>
        <span className="telemetry-sub">
          {s.avgWatchPercent !== null ? `${s.avgWatchPercent}% avg watch` : "Log watch % to calibrate"}
        </span>
      </div>

      <div
        className="telemetry-cell"
        style={{ cursor: "pointer" }}
        onClick={onOpenChannels}
        title="Click to open Settings → Channels (YT · TT · IG · FB)"
      >
        <span className="telemetry-label">Total Audience (YT·TT·IG·FB)</span>
        <span className="telemetry-value lime">
          {totalCrossPlatformAudience > 0
            ? formatNumber(totalCrossPlatformAudience)
            : `+${formatNumber(s.totalFollowersGained)}`}
        </span>
        <span className="telemetry-sub">{audienceBreakdown}</span>
      </div>

      <div
        className="telemetry-cell"
        style={{ cursor: "pointer" }}
        onClick={() => onSelectView("budget")}
        title="Click to open Services Usage, Total Budget & Remaining Credits"
      >
        <span className="telemetry-label">Budget Left ({sb.budgetUsedPct}% used)</span>
        <span
          className={`telemetry-value ${
            sb.overBudget
              ? "signal"
              : sb.budgetUsedPct >= sb.config.alertThresholdPct
                ? "amber"
                : "lime"
          }`}
        >
          {sb.remainingBudgetUsd < 0
            ? `-${formatCost(Math.abs(sb.remainingBudgetUsd), state.costRates, { compact: true })}`
            : formatCost(sb.remainingBudgetUsd, state.costRates, { compact: true })}
        </span>
        <span className="telemetry-sub">
          {formatCost(sb.totalSpentUsd, state.costRates, { compact: true })} /{" "}
          {formatCost(sb.totalBudgetUsd, state.costRates, { compact: true })} ·{" "}
          {sb.services.filter((svc) => svc.enabled).length} services
        </span>
      </div>

      <div className="telemetry-cell">
        <span className="telemetry-label">Remake Opportunities</span>
        <span className="telemetry-value signal">{s.remakeOpportunityCount}</span>
        <span className="telemetry-sub">Pre-Wave E cuts ready for v2</span>
      </div>
    </section>
  )
}
