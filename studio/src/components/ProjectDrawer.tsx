import React from "react"
import { formatShortSlotLabel, getProjectCalendarSlot } from "../../lib/calendar"
import { getQualityGateStatus, isScheduledBlockedByQualityGate } from "../../lib/quality-gate"
import { buildStudioPath, type ProjectDetailTab } from "../../lib/router"
import type {
  CloudSyncStatusPayload,
  CostRates,
  EngineActionId,
  EngineJob,
  PlatformCode,
  ProjectCostOverride,
  ProjectRecord,
  RemotionStudioStatus,
  StudioSettings,
  TokenUsageEvent,
} from "../../lib/types"
import { WORKFLOW_COLUMNS } from "../../lib/types"
import { formatCost, formatNumber } from "../api"
import { isPlainLeftClick } from "../hooks/useStudioRoute"
import type { SettingsTabId } from "./SettingsModal"
import { CostTab } from "./drawer/CostTab"
import { PerformanceTab } from "./drawer/PerformanceTab"
import { ReviewTab } from "./drawer/ReviewTab"
import { CHECKLIST_LABELS, WorkflowTab } from "./drawer/WorkflowTab"

export interface ProjectPageProps {
  project: ProjectRecord
  activeTab: ProjectDetailTab
  returnViewLabel: string
  returnHref: string
  jobs: EngineJob[]
  costRates: CostRates
  settings: StudioSettings
  cloudSync: CloudSyncStatusPayload
  remotionStudio: RemotionStudioStatus
  remotionStudioBusy: boolean
  onStartRemotionStudio: () => Promise<void>
  onStopRemotionStudio: () => Promise<void>
  onOpenSettings: (tab?: SettingsTabId) => void
  onPushCloudSync: (projectId: string) => Promise<{
    uploaded: number
    skipped: number
    failed: number
    bytesTransferred: number
    dryRun: boolean
  }>
  onChangeTab: (next: ProjectDetailTab) => void
  onClose: () => void
  onCopyLink?: () => void
  onUpdate: (id: string, patch: Record<string, unknown>) => Promise<void>
  onUpdateCost: (
    id: string,
    patch: Partial<ProjectCostOverride> & { reset?: boolean }
  ) => Promise<void>
  onLogTokens: (id: string, payload: Partial<TokenUsageEvent>) => Promise<void>
  onDeleteTokenEvent: (id: string, eventId: string) => Promise<void>
  onOpenCostRates: () => void
  onDeleteDraft: (id: string) => Promise<void>
  onRunAction: (
    id: string,
    action: EngineActionId,
    extra?: { topic?: string; style?: string; lang?: string; series?: string; episode?: number }
  ) => Promise<void>
  onOpenMetricModal: (project: ProjectRecord, platform?: PlatformCode) => void
  onOpenScheduleModal: (project: ProjectRecord) => void
  onSyncYouTube: (id: string, urlOrId?: string) => Promise<void>
}

export function ProjectPage({
  project,
  activeTab,
  returnViewLabel,
  returnHref,
  jobs,
  costRates,
  settings,
  cloudSync,
  remotionStudio,
  remotionStudioBusy,
  onStartRemotionStudio,
  onStopRemotionStudio,
  onOpenSettings,
  onPushCloudSync,
  onChangeTab,
  onClose,
  onCopyLink,
  onUpdate,
  onUpdateCost,
  onLogTokens,
  onDeleteTokenEvent,
  onOpenCostRates,
  onDeleteDraft,
  onRunAction,
  onOpenMetricModal,
  onOpenScheduleModal,
  onSyncYouTube,
}: ProjectPageProps) {
  const projectJobs = jobs.filter((j) => j.projectId === project.id)
  const runningProjectJobs = projectJobs.filter((j) => j.status === "running")
  const bakingAudio = runningProjectJobs.some((j) => j.action === "render-audio")
  const calSlot = getProjectCalendarSlot(project)
  const qualityGate = getQualityGateStatus(project.checklist)
  const scheduleGateBlocked = isScheduledBlockedByQualityGate(project.status, project.checklist)

  const handleBackClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainLeftClick(e)) return
    e.preventDefault()
    onClose()
  }

  const handleTabClick =
    (nextTab: ProjectDetailTab) => (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (!isPlainLeftClick(e)) return
      e.preventDefault()
      onChangeTab(nextTab)
    }

  const tabHref = (tab: ProjectDetailTab) =>
    buildStudioPath({ kind: "project", projectId: project.id, tab })

  return (
    <main className="project-page">
      <div className="project-page-shell">
        <div className="project-page-header">
          <div className="project-page-header-main">
            <div className="project-page-breadcrumb">
              <a
                href={returnHref}
                className="btn btn-ghost btn-sm project-back-btn"
                onClick={handleBackClick}
              >
                ← {returnViewLabel}
              </a>
              <span className="project-crumb-sep" aria-hidden="true">
                /
              </span>
              <span className="project-id-badge">{project.id}</span>
              <span className={`pill ${project.wave === "Wave E" ? "wave-e" : ""}`}>
                {project.wave}
              </span>
              <span className="pill">{project.styleName}</span>
              <span className="pill">{project.lang.toUpperCase()}</span>
              {project.durationSec && <span className="pill">{project.durationSec}s</span>}
              <span className={`pill ${project.cost.totalUsd > 0 ? "amber" : "lime"}`}>
                {formatCost(project.cost.totalUsd, costRates, { zeroLabel: "FREE", compact: true })}
              </span>
              {calSlot && (
                <span
                  className={`pill ${
                    calSlot.isOverdue
                      ? "signal"
                      : project.status === "scheduled"
                        ? "violet"
                        : project.status === "published"
                          ? "lime"
                          : ""
                  }`}
                >
                  {calSlot.isOverdue
                    ? "OVERDUE · "
                    : project.status === "scheduled"
                      ? "SCHED · "
                      : ""}
                  {formatShortSlotLabel(calSlot.iso)}
                </span>
              )}
            </div>
            <h1 className="project-page-title">{project.title}</h1>
          </div>

          <div className="project-page-actions">
            {onCopyLink && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={onCopyLink}
                title="Copy direct link to this project view"
              >
                Copy Link
              </button>
            )}
            <button
              type="button"
              className="btn btn-violet btn-sm"
              onClick={() => onOpenScheduleModal(project)}
            >
              {project.scheduledAt ? "Reschedule" : "Schedule"}
            </button>
            <button
              type="button"
              className="btn btn-lime btn-sm"
              onClick={() => onOpenMetricModal(project)}
            >
              + Log Metrics
            </button>
          </div>
        </div>

        {/* Status switcher strip */}
        <div
          className="project-stage-stepper"
          style={{
            gridTemplateColumns: `repeat(${WORKFLOW_COLUMNS.length}, minmax(0, 1fr))`,
          }}
        >
          {WORKFLOW_COLUMNS.map((col) => {
            const active = project.status === col.id
            const blockedByGate = col.id === "scheduled" && scheduleGateBlocked
            return (
              <button
                key={col.id}
                type="button"
                disabled={blockedByGate}
                title={
                  blockedByGate
                    ? `Requires ${qualityGate.total}/${qualityGate.total} on Pre-Publish Quality Gate to move from Ready to Review to Scheduled (currently ${qualityGate.passed}/${qualityGate.total}; missing: ${qualityGate.missingLabels.join(", ")})`
                    : undefined
                }
                onClick={() => void onUpdate(project.id, { status: col.id })}
                className={`project-stage-btn ${active ? "active" : ""}`}
                style={{
                  borderBottomColor: active ? col.accent : "transparent",
                  color: active ? col.accent : undefined,
                }}
              >
                {blockedByGate
                  ? `${col.label} (${qualityGate.passed}/${qualityGate.total})`
                  : col.label}
              </button>
            )
          })}
        </div>

        <nav className="project-page-tabs" aria-label="Project sections">
          <a
            href={tabHref("review")}
            className={`drawer-tab ${activeTab === "review" ? "active" : ""}`}
            aria-current={activeTab === "review" ? "page" : undefined}
            onClick={handleTabClick("review")}
          >
            01 Review &amp; Media ({project.media.mp4s.length})
          </a>
          <a
            href={tabHref("workflow")}
            className={`drawer-tab ${activeTab === "workflow" ? "active" : ""}`}
            aria-current={activeTab === "workflow" ? "page" : undefined}
            onClick={handleTabClick("workflow")}
          >
            02 Engine &amp; QA ({Object.values(project.checklist).filter(Boolean).length}/
            {CHECKLIST_LABELS.length})
          </a>
          <a
            href={tabHref("performance")}
            className={`drawer-tab ${activeTab === "performance" ? "active" : ""}`}
            aria-current={activeTab === "performance" ? "page" : undefined}
            onClick={handleTabClick("performance")}
          >
            03 Performance ({formatNumber(project.totals.views)} views)
          </a>
          <a
            href={tabHref("cost")}
            className={`drawer-tab ${activeTab === "cost" ? "active" : ""}`}
            aria-current={activeTab === "cost" ? "page" : undefined}
            onClick={handleTabClick("cost")}
          >
            04 Cost &amp; Tokens (
            {formatCost(project.cost.totalUsd, costRates, { zeroLabel: "FREE", compact: true })})
          </a>
        </nav>

        <div className="project-page-content">
          {runningProjectJobs.length > 0 && (
            <div className="job-progress-banner">
              {runningProjectJobs.map((job) => {
                const pct = job.progress?.pct ?? 0
                return (
                  <div key={job.id} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 8,
                        fontSize: 11,
                      }}
                    >
                      <span style={{ color: "var(--accent-cyan)", fontWeight: 600 }}>
                        ● {job.progress?.label ?? `Running ${job.action}...`}
                      </span>
                      <span
                        style={{
                          fontFamily: "var(--font-mono)",
                          fontVariantNumeric: "tabular-nums",
                          color: "var(--ink-primary)",
                          fontWeight: 600,
                        }}
                      >
                        {job.progress ? `${pct}%` : "WORKING"}
                      </span>
                    </div>
                    <div className="job-progress-track">
                      <div
                        className={`job-progress-fill ${job.progress ? "" : "indeterminate"}`}
                        style={{ width: job.progress ? `${pct}%` : "35%" }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {activeTab === "review" && (
            <ReviewTab
              project={project}
              settings={settings}
              remotionStudio={remotionStudio}
              remotionStudioBusy={remotionStudioBusy}
              bakingAudio={bakingAudio}
              onStartRemotionStudio={onStartRemotionStudio}
              onStopRemotionStudio={onStopRemotionStudio}
              onRunAction={onRunAction}
            />
          )}

          {activeTab === "workflow" && (
            <div className="project-tab-flow">
              <WorkflowTab
                project={project}
                projectJobs={projectJobs}
                cloudSync={cloudSync}
                onOpenSettings={onOpenSettings}
                onPushCloudSync={onPushCloudSync}
                onUpdate={onUpdate}
                onDeleteDraft={onDeleteDraft}
                onRunAction={onRunAction}
                onOpenScheduleModal={onOpenScheduleModal}
              />
            </div>
          )}

          {activeTab === "performance" && (
            <div className="project-tab-flow">
              <PerformanceTab
                project={project}
                onOpenMetricModal={onOpenMetricModal}
                onSyncYouTube={onSyncYouTube}
              />
            </div>
          )}

          {activeTab === "cost" && (
            <div className="project-tab-flow">
              <CostTab
                project={project}
                costRates={costRates}
                onUpdateCost={onUpdateCost}
                onLogTokens={onLogTokens}
                onDeleteTokenEvent={onDeleteTokenEvent}
                onOpenCostRates={onOpenCostRates}
              />
            </div>
          )}
        </div>
      </div>
    </main>
  )
}

export { ProjectPage as ProjectDrawer }
