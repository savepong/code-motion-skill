import React from "react"
import { buildStudioPath, type StudioListView } from "../../lib/router"
import { formatCost, formatNumber, type StudioStateResponse } from "../api"
import { isPlainLeftClick } from "../hooks/useStudioRoute"
import {
  IconBarChart,
  IconCalendar,
  IconClapper,
  IconKanban,
  IconMic,
  IconPalette,
  IconPlus,
  IconRescan,
  IconSettings,
  IconSliders,
  IconSparkles,
  IconStop,
  IconSync,
  IconWallet,
} from "./NavIcons"
import type { SettingsTabId } from "./SettingsModal"

export type ActiveView = StudioListView

interface TopControlRailProps {
  state: StudioStateResponse
  view: ActiveView | null
  setView: (next: ActiveView) => void
  liveConnected?: boolean
  overdueScheduledCount: number
  syncingChannels: boolean
  remotionStudioBusy: boolean
  localTtsBusy: boolean
  onStartRemotionStudio: () => Promise<void>
  onStopRemotionStudio: () => Promise<void>
  onStartLocalTts: (port?: number) => Promise<void>
  onSyncAllChannels: () => Promise<void>
  onRefresh: () => Promise<void>
  onOpenCostRates: () => void
  onOpenSettings: (tab: SettingsTabId) => void
  onOpenNewProject: () => void
}

export function TopControlRail({
  state,
  view,
  setView,
  liveConnected = false,
  overdueScheduledCount,
  syncingChannels,
  remotionStudioBusy,
  localTtsBusy,
  onStartRemotionStudio,
  onStopRemotionStudio,
  onStartLocalTts,
  onSyncAllChannels,
  onRefresh,
  onOpenCostRates,
  onOpenSettings,
  onOpenNewProject,
}: TopControlRailProps) {
  const s = state.growth.summary
  const sb = state.serviceBudget
  const styleEngineCount = state.styles.filter((item) => item.id !== "custom").length
  const runningJobs = state.jobs.filter((j) => j.status === "running")
  const runningCount = runningJobs.length
  const primaryRunningJob = runningJobs.find((j) => j.progress) ?? runningJobs[0]
  const remotionStudio = state.remotionStudio
  const localTts = state.localTts

  const handleNavClick = (target: ActiveView) => (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainLeftClick(e)) return
    e.preventDefault()
    setView(target)
  }

  return (
    <header className="control-rail">
      <a
        href={buildStudioPath({ kind: "view", view: "pipeline" })}
        className="brand-lockup has-tip"
        data-tooltip="Code-Motion Studio · Broadcast Pipeline & Growth Deck"
        data-tip-align="left"
        onClick={handleNavClick("pipeline")}
      >
        <span className="rec-dot" />
        <span className="brand-title">CODE-MOTION</span>
      </a>

      <nav className="nav-tabs" aria-label="Studio views">
        <a
          href={buildStudioPath({ kind: "view", view: "pipeline" })}
          className={`nav-tab has-tip ${view === "pipeline" ? "active" : ""}`}
          aria-label={`Pipeline Board (${s.totalProjects} projects)`}
          aria-current={view === "pipeline" ? "page" : undefined}
          data-tooltip={`Pipeline Board · ${s.totalProjects} videos`}
          onClick={handleNavClick("pipeline")}
        >
          <IconKanban size={16} />
          <span className="nav-tab-label">Pipeline</span>
          <span className="nav-micro-count">{s.totalProjects}</span>
        </a>

        <a
          href={buildStudioPath({ kind: "view", view: "calendar" })}
          className={`nav-tab has-tip ${view === "calendar" ? "active" : ""}`}
          aria-label={`Content Calendar (${s.countsByStatus.scheduled} scheduled)`}
          aria-current={view === "calendar" ? "page" : undefined}
          data-tooltip={
            overdueScheduledCount > 0
              ? `Content Calendar · ${s.countsByStatus.scheduled} scheduled (${overdueScheduledCount} overdue)`
              : `Content Calendar · ${s.countsByStatus.scheduled} scheduled`
          }
          onClick={handleNavClick("calendar")}
        >
          <IconCalendar size={16} />
          <span className="nav-tab-label">Calendar</span>
          {(s.countsByStatus.scheduled > 0 || overdueScheduledCount > 0) && (
            <span
              className={`nav-micro-count ${overdueScheduledCount > 0 ? "alert" : "violet"}`}
            >
              {s.countsByStatus.scheduled}
            </span>
          )}
        </a>

        <a
          href={buildStudioPath({ kind: "view", view: "performance" })}
          className={`nav-tab has-tip ${view === "performance" ? "active" : ""}`}
          aria-label={`Performance (${formatNumber(s.totalViews)} views)`}
          aria-current={view === "performance" ? "page" : undefined}
          data-tooltip={`Performance · ${formatNumber(s.totalViews)} total views`}
          onClick={handleNavClick("performance")}
        >
          <IconBarChart size={16} />
          <span className="nav-tab-label">Performance</span>
        </a>

        <a
          href={buildStudioPath({ kind: "view", view: "growth" })}
          className={`nav-tab has-tip ${view === "growth" ? "active" : ""}`}
          aria-label={`Growth & Ideas (${state.growth.ideas.length} ideas)`}
          aria-current={view === "growth" ? "page" : undefined}
          data-tooltip={`Growth & Ideas · ${state.growth.ideas.length} ideas · ${s.readyToShipCount} ready`}
          onClick={handleNavClick("growth")}
        >
          <IconSparkles size={16} />
          <span className="nav-tab-label">Growth</span>
          {s.readyToShipCount > 0 && <span className="nav-status-dot amber" />}
        </a>

        <a
          href={buildStudioPath({ kind: "view", view: "budget" })}
          className={`nav-tab has-tip ${view === "budget" ? "active" : ""}`}
          aria-label={`Budget & Credits (${formatCost(sb.remainingBudgetUsd, state.costRates)} remaining)`}
          aria-current={view === "budget" ? "page" : undefined}
          data-tooltip={`Budget & Credits · ${
            sb.remainingBudgetUsd < 0
              ? `-${formatCost(Math.abs(sb.remainingBudgetUsd), state.costRates)} over`
              : `${formatCost(sb.remainingBudgetUsd, state.costRates)} budget left`
          } · Credits ${formatCost(sb.creditsSummary.remainingCreditPoolUsd, state.costRates)} / ${formatCost(sb.creditsSummary.totalCreditPoolUsd, state.costRates)}`}
          onClick={handleNavClick("budget")}
        >
          <IconWallet size={16} />
          <span className="nav-tab-label">Budget</span>
          {(sb.overBudget || sb.criticalServicesCount > 0 || sb.warningServicesCount > 0) && (
            <span
              className={`nav-status-dot ${
                sb.overBudget || sb.criticalServicesCount > 0 ? "signal" : "amber"
              }`}
            />
          )}
        </a>

        <a
          href={buildStudioPath({ kind: "view", view: "styles" })}
          className={`nav-tab has-tip ${view === "styles" ? "active" : ""}`}
          aria-label={`Style Gallery (${styleEngineCount} engines)`}
          aria-current={view === "styles" ? "page" : undefined}
          data-tooltip={`Style Gallery · ${styleEngineCount} live canvas engines`}
          onClick={handleNavClick("styles")}
        >
          <IconPalette size={16} />
          <span className="nav-tab-label">Styles</span>
          <span className="nav-micro-count">{styleEngineCount}</span>
        </a>
      </nav>

      <div className="rail-actions">
        {runningCount > 0 && (
          <span
            className="tab-badge live has-tip"
            data-tooltip={
              primaryRunningJob?.progress?.label ?? primaryRunningJob?.command ?? "Engine job running"
            }
            data-tip-align="right"
          >
            ●{" "}
            {primaryRunningJob?.progress ? `${primaryRunningJob.progress.pct}%` : runningCount}
          </span>
        )}

        <div className="rail-icon-group">
          {remotionStudio.status === "running" ? (
            <>
              <a
                className="icon-btn has-tip active-lime"
                href={remotionStudio.url}
                target="_blank"
                rel="noreferrer"
                aria-label={`Open Remotion Studio (${remotionStudio.url})`}
                data-tooltip={`Open Remotion Studio (:${remotionStudio.port}) ↗`}
                data-tip-align="right"
              >
                <IconClapper size={16} />
                <span className="icon-btn-dot lime" />
              </a>
              {!remotionStudio.external && (
                <button
                  type="button"
                  className="icon-btn has-tip"
                  disabled={remotionStudioBusy}
                  onClick={() => void onStopRemotionStudio()}
                  aria-label="Stop managed Remotion Studio server"
                  data-tooltip="Stop Remotion Studio"
                  data-tip-align="right"
                >
                  <IconStop size={14} />
                </button>
              )}
            </>
          ) : (
            <button
              type="button"
              className="icon-btn has-tip"
              disabled={remotionStudioBusy || remotionStudio.status === "starting"}
              onClick={() => void onStartRemotionStudio()}
              aria-label={`Launch Remotion Studio on port ${remotionStudio.port}`}
              data-tooltip={
                remotionStudio.status === "starting" || remotionStudioBusy
                  ? `Starting Remotion Studio (:${remotionStudio.port})...`
                  : `Launch Remotion Studio (:${remotionStudio.port})`
              }
              data-tip-align="right"
            >
              <IconClapper
                size={16}
                className={
                  remotionStudio.status === "starting" || remotionStudioBusy
                    ? "icon-pulse"
                    : undefined
                }
              />
            </button>
          )}

          {localTts.status === "running" ? (
            <button
              type="button"
              className="icon-btn has-tip active-lime"
              disabled={localTtsBusy}
              onClick={() => onOpenSettings("voices")}
              aria-label={`Voice Clone Studio · Local TTS running on port ${localTts.port}`}
              data-tooltip={`Voice Clone Studio · Local TTS Running (:${localTts.port}${localTts.external ? " ext" : ""} · $0)`}
              data-tip-align="right"
            >
              <IconMic size={16} />
              <span className="icon-btn-dot lime" />
            </button>
          ) : (
            <button
              type="button"
              className={`icon-btn has-tip ${localTts.status === "error" ? "active-signal" : ""}`}
              disabled={localTtsBusy || localTts.status === "starting"}
              onClick={() => void onStartLocalTts()}
              aria-label={
                localTts.status === "error"
                  ? `Local TTS error on port ${localTts.port}: ${localTts.error || "Failed to start"}`
                  : `Start Local TTS server on port ${localTts.port}`
              }
              data-tooltip={
                localTts.status === "starting" || localTtsBusy
                  ? `Starting Local TTS (:${localTts.port})...`
                  : localTts.status === "error"
                    ? `Local TTS Error (:${localTts.port}): ${localTts.error || "Failed to start"} — Click to Retry`
                    : localTts.installed
                      ? `Start Self-Hosted Local TTS (:${localTts.port} · $0)`
                      : "Local TTS not installed · Run bash scripts/setup-local-tts.sh"
              }
              data-tip-align="right"
            >
              <IconMic
                size={16}
                className={localTts.status === "starting" || localTtsBusy ? "icon-pulse" : undefined}
              />
              {localTts.status === "error" && <span className="icon-btn-dot signal" />}
            </button>
          )}

          <button
            type="button"
            className="icon-btn has-tip"
            onClick={onOpenCostRates}
            aria-label="Configure cost rate card"
            data-tooltip={`Cost Rate Card · ${formatCost(state.growth.costSummary.totalCostUsd, state.costRates)} (${state.costRates.currency})`}
            data-tip-align="right"
          >
            <IconSliders size={16} />
          </button>

          <button
            type="button"
            className="icon-btn has-tip"
            disabled={syncingChannels}
            onClick={() => void onSyncAllChannels()}
            aria-label="Sync all social channels"
            data-tooltip={
              syncingChannels ? "Syncing social channels..." : "Sync All Channels (YT · TT · IG · FB)"
            }
            data-tip-align="right"
          >
            <IconSync size={16} className={syncingChannels ? "icon-pulse" : undefined} />
          </button>

          <button
            type="button"
            className={`icon-btn has-tip ${liveConnected ? "active-lime" : ""}`}
            onClick={() => void onRefresh()}
            aria-label="Rescan workspace files"
            data-tooltip={
              liveConnected
                ? `Live Auto-Sync Active · Watch ${state.settings.general.autoWatchWorkspace ? "ON" : "OFF"} · Social ${state.settings.general.socialSyncIntervalMin > 0 ? `${state.settings.general.socialSyncIntervalMin}m` : "OFF"} · Credits ${state.settings.general.creditsSyncIntervalMin > 0 ? `${state.settings.general.creditsSyncIntervalMin}m` : "OFF"} (Click to Rescan Now)`
                : "Rescan Workspace"
            }
            data-tip-align="right"
          >
            <IconRescan size={15} />
            {liveConnected && <span className="icon-btn-dot lime" />}
          </button>

          <button
            type="button"
            className="icon-btn has-tip"
            onClick={() => onOpenSettings("general")}
            aria-label="Studio Settings"
            data-tooltip={
              state.cloudSync.configured
                ? `Studio Settings · Cloud Sync: ${state.cloudSync.provider.toUpperCase()}`
                : "Studio Settings · Channels, Remotion & Cloud Sync"
            }
            data-tip-align="right"
          >
            <IconSettings size={16} />
            {state.cloudSync.configured && <span className="icon-btn-dot lime" />}
          </button>
        </div>

        <span className="rail-divider" aria-hidden="true" />

        <button
          type="button"
          className="btn btn-primary btn-sm rail-cta has-tip"
          aria-label="Create new video idea"
          data-tooltip="New Video Idea / Draft"
          data-tip-align="right"
          onClick={onOpenNewProject}
        >
          <IconPlus size={14} />
          <span className="rail-cta-label">New</span>
        </button>
      </div>
    </header>
  )
}
