import React, { useEffect, useState } from "react"
import { combineLocalDateAndTime, splitIsoToLocalDateTime } from "../../../lib/calendar"
import {
  getQualityGateStatus,
  isScheduledBlockedByQualityGate,
  REVIEW_CHECKLIST_ITEMS,
} from "../../../lib/quality-gate"
import type {
  CloudSyncStatusPayload,
  EngineActionId,
  EngineJob,
  PlatformCode,
  ProjectRecord,
  ReviewChecklist,
} from "../../../lib/types"
import { ALL_PLATFORMS, PLATFORM_META } from "../../../lib/types"
import { safeHref } from "../../utils/format"
import type { SettingsTabId } from "../SettingsModal"

export const CHECKLIST_LABELS = REVIEW_CHECKLIST_ITEMS

interface WorkflowTabProps {
  project: ProjectRecord
  projectJobs: EngineJob[]
  cloudSync: CloudSyncStatusPayload
  onOpenSettings: (tab?: SettingsTabId) => void
  onPushCloudSync: (projectId: string) => Promise<{
    uploaded: number
    skipped: number
    failed: number
    bytesTransferred: number
    dryRun: boolean
  }>
  onUpdate: (id: string, patch: Record<string, unknown>) => Promise<void>
  onDeleteDraft: (id: string) => Promise<void>
  onRunAction: (
    id: string,
    action: EngineActionId,
    extra?: { topic?: string; style?: string; lang?: string; series?: string; episode?: number }
  ) => Promise<void>
  onOpenScheduleModal: (project: ProjectRecord) => void
}

export function WorkflowTab({
  project,
  projectJobs,
  cloudSync,
  onOpenSettings,
  onPushCloudSync,
  onUpdate,
  onDeleteDraft,
  onRunAction,
  onOpenScheduleModal,
}: WorkflowTabProps) {
  const [pushingCloud, setPushingCloud] = useState(false)
  const [notes, setNotes] = useState(project.notes)
  const [hookText, setHookText] = useState(project.hookText ?? "")
  const [series, setSeries] = useState(project.series ?? "")
  const [priority, setPriority] = useState(project.priority)
  const [savingNotes, setSavingNotes] = useState(false)

  const initialSlotSplit = splitIsoToLocalDateTime(project.scheduledAt ?? project.targetDate)
  const [schedDate, setSchedDate] = useState(initialSlotSplit?.dateKey ?? "")
  const [schedTime, setSchedTime] = useState(initialSlotSplit?.timeHHmm ?? "19:00")
  const [schedPlatforms, setSchedPlatforms] = useState<PlatformCode[]>(
    project.scheduledPlatforms?.length ? project.scheduledPlatforms : project.targetPlatforms
  )
  const [schedNotes, setSchedNotes] = useState(project.scheduleNotes ?? "")
  const [savingSchedule, setSavingSchedule] = useState(false)

  useEffect(() => {
    setNotes(project.notes)
    setHookText(project.hookText ?? "")
    setSeries(project.series ?? "")
    setPriority(project.priority)
    const nextSlot = splitIsoToLocalDateTime(project.scheduledAt ?? project.targetDate)
    setSchedDate(nextSlot?.dateKey ?? "")
    setSchedTime(nextSlot?.timeHHmm ?? "19:00")
    setSchedPlatforms(
      project.scheduledPlatforms?.length ? project.scheduledPlatforms : project.targetPlatforms
    )
    setSchedNotes(project.scheduleNotes ?? "")
  }, [project.id, project.scheduledAt, project.targetDate, project.scheduleNotes])

  const projectCloudMeta = cloudSync.syncedProjects[project.id]
  const qualityGate = getQualityGateStatus(project.checklist)
  const scheduleGateBlocked = isScheduledBlockedByQualityGate(project.status, project.checklist)

  const handleProjectCloudPush = async () => {
    if (!cloudSync.configured) {
      onOpenSettings("cloud")
      return
    }
    setPushingCloud(true)
    try {
      await onPushCloudSync(project.id)
    } finally {
      setPushingCloud(false)
    }
  }

  const toggleCheck = async (key: keyof ReviewChecklist) => {
    await onUpdate(project.id, {
      checklist: { [key]: !project.checklist[key] },
    })
  }

  const saveBrief = async () => {
    setSavingNotes(true)
    try {
      await onUpdate(project.id, {
        notes,
        hookText: hookText.trim() || null,
        series: series.trim() || null,
        priority,
      })
    } finally {
      setSavingNotes(false)
    }
  }

  const toggleSchedPlatform = (code: PlatformCode) => {
    setSchedPlatforms((prev) =>
      prev.includes(code) ? prev.filter((p) => p !== code) : [...prev, code]
    )
  }

  const saveScheduleSlot = async (promoteToScheduled = true) => {
    setSavingSchedule(true)
    try {
      if (!schedDate.trim()) {
        await onUpdate(project.id, {
          scheduledAt: null,
          targetDate: null,
          scheduledPlatforms: null,
          scheduleNotes: null,
        })
      } else {
        const iso = combineLocalDateAndTime(schedDate.trim(), schedTime || "19:00")
        await onUpdate(project.id, {
          ...(promoteToScheduled && project.status !== "published" ? { status: "scheduled" } : {}),
          scheduledAt: iso,
          targetDate: schedDate.trim(),
          scheduledPlatforms: schedPlatforms.length > 0 ? schedPlatforms : project.targetPlatforms,
          scheduleNotes: schedNotes.trim() || null,
        })
      }
    } finally {
      setSavingSchedule(false)
    }
  }

  return (
    <>
      {/* 9-Point Pre-Publish & YouTube Policy QA Checklist */}
      <div className="section-card">
        <div className="section-heading">
          <span>Pre-Publish Quality Gate</span>
          <span className={`pill ${qualityGate.isComplete ? "lime" : "amber"}`}>
            {qualityGate.passed} / {qualityGate.total} PASSED
          </span>
        </div>
        {project.status === "ready-to-review" && (
          <div
            style={{
              fontSize: 11,
              padding: "6px 10px",
              borderRadius: 4,
              background: "var(--bg-inset)",
              border: `1px solid ${
                qualityGate.isComplete ? "rgba(184,255,59,0.35)" : "rgba(255,176,32,0.4)"
              }`,
              color: qualityGate.isComplete ? "var(--accent-lime)" : "var(--accent-amber)",
            }}
          >
            {qualityGate.isComplete
              ? `All ${qualityGate.total}/${qualityGate.total} checks passed — unlocked for Ready to Review → Scheduled.`
              : `Requires ${qualityGate.total}/${qualityGate.total} checks passed to move from Ready to Review to Scheduled (${qualityGate.total - qualityGate.passed} remaining).`}
          </div>
        )}
        <div className="checklist-grid">
          {CHECKLIST_LABELS.map((item) => {
            const checked = project.checklist[item.key]
            return (
              <label key={item.key} className={`check-row ${checked ? "checked" : ""}`}>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => void toggleCheck(item.key)}
                />
                <span>{item.label}</span>
              </label>
            )
          })}
        </div>
      </div>

      {/* Core Engine Actions */}
      <div className="section-card">
        <div className="section-heading">
          <span>code-motion-skill Engine Commands</span>
          <span style={{ fontSize: 10, color: "var(--ink-muted)" }}>Runs in examples/tutorial</span>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {project.source === "draft-only" && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() =>
                void onRunAction(project.id, "generate", {
                  topic: project.topic,
                  style: project.style,
                  lang: project.lang,
                  series: project.series,
                  episode: project.episode,
                })
              }
            >
              Scaffold Project (generate)
            </button>
          )}
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void onRunAction(project.id, "render-vertical")}
          >
            Render 9:16 MP4
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void onRunAction(project.id, "render-landscape")}
          >
            Render 16:9 MP4
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void onRunAction(project.id, "render-audio")}
            title="Synthesize procedural score WAV for live preview"
          >
            Bake Score WAV
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void onRunAction(project.id, "lint-stills")}
          >
            Lint Stills
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void onRunAction(project.id, "thumbnail")}
          >
            Thumbnails (--variants)
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void onRunAction(project.id, "voiceover")}
          >
            Voiceover Beats
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void onRunAction(project.id, "captions")}
          >
            Captions (.srt)
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void onRunAction(project.id, "tiktok-kit")}
          >
            Export TikTok Kit
          </button>
          <button
            type="button"
            className="btn btn-sm"
            title="Upload rendered 9:16 MP4 draft to TikTok Creator Inbox via Content Posting API"
            onClick={() => void onRunAction(project.id, "tiktok-inbox")}
          >
            Send to TikTok Inbox
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void onRunAction(project.id, "schedule-dry-run")}
          >
            Schedule Dry-Run
          </button>
          <button
            type="button"
            className={`btn btn-sm ${cloudSync.configured ? "btn-lime" : "btn-ghost"}`}
            disabled={pushingCloud || project.source === "draft-only"}
            onClick={() => void handleProjectCloudPush()}
            title={
              cloudSync.configured
                ? `Upload this project's source & media to ${cloudSync.provider.toUpperCase()}`
                : "Configure Cloud Storage Sync in Settings"
            }
          >
            {pushingCloud
              ? "Syncing..."
              : cloudSync.configured
                ? `Cloud Push (${cloudSync.provider.toUpperCase()}) ↑`
                : "Setup Cloud Sync"}
          </button>
        </div>

        {projectCloudMeta && (
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 8,
              flexWrap: "wrap",
              padding: "8px 10px",
              background: "var(--bg-inset)",
              border: "1px solid var(--border-hairline)",
              borderRadius: 4,
              fontSize: 11,
            }}
          >
            <span>
              <span className="pill lime" style={{ marginRight: 6 }}>
                CLOUD SYNCED
              </span>
              {projectCloudMeta.fileCount} files ·{" "}
              {(projectCloudMeta.bytes / (1024 * 1024)).toFixed(1)} MB ·{" "}
              {new Date(projectCloudMeta.lastSyncedAt).toLocaleString()}
            </span>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {projectCloudMeta.publicUrls.slice(0, 3).map((u) => {
                const href = safeHref(u)
                if (!href) return null
                return (
                  <a
                    key={u}
                    href={href}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-ghost btn-sm"
                  >
                    {u.split("/").pop()} ↗
                  </a>
                )
              })}
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => onOpenSettings("cloud")}
              >
                Cloud Settings
              </button>
            </div>
          </div>
        )}

        {projectJobs.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {projectJobs.slice(0, 3).map((job) => (
              <div key={job.id} style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, gap: 8 }}>
                  <code>{job.command}</code>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    {job.progress && (
                      <span
                        style={{
                          fontFamily: "var(--font-mono)",
                          fontSize: 10,
                          color: "var(--accent-cyan)",
                          fontVariantNumeric: "tabular-nums",
                        }}
                      >
                        {job.progress.pct}%
                        {job.progress.renderedFrames !== undefined && job.progress.totalFrames
                          ? ` · ${job.progress.renderedFrames}/${job.progress.totalFrames}f`
                          : ""}
                      </span>
                    )}
                    <span
                      className={`pill ${
                        job.status === "done"
                          ? "lime"
                          : job.status === "failed"
                            ? "signal"
                            : "wave-d"
                      }`}
                    >
                      {job.status}
                    </span>
                  </div>
                </div>
                {(job.status === "running" || job.progress) && (
                  <div className="job-progress-row">
                    <div className="job-progress-track">
                      <div
                        className={`job-progress-fill ${
                          job.status === "done"
                            ? "done"
                            : job.status === "failed"
                              ? "failed"
                              : job.progress
                                ? ""
                                : "indeterminate"
                        }`}
                        style={{
                          width:
                            job.status === "done"
                              ? "100%"
                              : job.progress
                                ? `${job.progress.pct}%`
                                : "35%",
                        }}
                      />
                    </div>
                    {job.progress?.label && (
                      <div className="job-progress-label">{job.progress.label}</div>
                    )}
                  </div>
                )}
                <div className="terminal-box">{job.logs.slice(-40).join("\n")}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Content Schedule & Release Slot */}
      <div className="section-card" style={{ borderColor: "rgba(167,139,250,0.35)" }}>
        <div className="section-heading">
          <span style={{ color: "var(--accent-violet)" }}>Content Schedule &amp; Release Slot</span>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onOpenScheduleModal(project)}
            >
              Optimal Windows
            </button>
            <button
              type="button"
              className="btn btn-violet btn-sm"
              disabled={savingSchedule || (Boolean(schedDate.trim()) && scheduleGateBlocked)}
              title={
                Boolean(schedDate.trim()) && scheduleGateBlocked
                  ? `Pre-Publish Quality Gate requires ${qualityGate.total}/${qualityGate.total} checks passed to move Ready to Review → Scheduled (currently ${qualityGate.passed}/${qualityGate.total})`
                  : undefined
              }
              onClick={() => void saveScheduleSlot(true)}
            >
              {savingSchedule
                ? "Saving..."
                : schedDate
                  ? scheduleGateBlocked
                    ? `Need ${qualityGate.total}/${qualityGate.total} QA`
                    : "Lock Schedule"
                  : "Clear Slot"}
            </button>
          </div>
        </div>

        {scheduleGateBlocked && (
          <div
            style={{
              fontSize: 11,
              padding: "7px 10px",
              borderRadius: 4,
              background: "var(--bg-inset)",
              border: "1px solid rgba(255,176,32,0.4)",
              color: "var(--accent-amber)",
            }}
          >
            Pre-Publish Quality Gate is at{" "}
            <strong>
              {qualityGate.passed}/{qualityGate.total}
            </strong>
            . Complete all {qualityGate.total}/{qualityGate.total} checks above to lock a Scheduled
            slot from Ready to Review.
          </div>
        )}

        <div className="form-grid">
          <div className="field">
            <label>Release Date</label>
            <input
              type="date"
              className="input"
              value={schedDate}
              onChange={(e) => setSchedDate(e.target.value)}
            />
          </div>
          <div className="field">
            <label>Publish Time (Local)</label>
            <input
              type="time"
              className="input"
              value={schedTime}
              onChange={(e) => setSchedTime(e.target.value)}
            />
          </div>
          <div className="field full">
            <label>Scheduled Channels</label>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {ALL_PLATFORMS.map((code) => {
                const on = schedPlatforms.includes(code)
                return (
                  <button
                    key={code}
                    type="button"
                    className={`btn btn-sm ${on ? "btn-lime" : "btn-ghost"}`}
                    onClick={() => toggleSchedPlatform(code)}
                  >
                    {PLATFORM_META[code].short}
                  </button>
                )
              })}
            </div>
          </div>
          <div className="field full">
            <label>Distribution / Release Notes</label>
            <input
              className="input"
              value={schedNotes}
              onChange={(e) => setSchedNotes(e.target.value)}
              placeholder="e.g. Pin A/B poll comment · Stagger TikTok +2h after YouTube Shorts"
            />
          </div>
        </div>
      </div>

      {/* Brief & Metadata Notes */}
      <div className="section-card">
        <div className="section-heading">
          <span>Production Brief &amp; Notes</span>
          <button
            type="button"
            className="btn btn-lime btn-sm"
            disabled={savingNotes}
            onClick={() => void saveBrief()}
          >
            {savingNotes ? "Saving..." : "Save Brief"}
          </button>
        </div>

        <div className="form-grid">
          <div className="field">
            <label>Series</label>
            <input
              className="input"
              value={series}
              onChange={(e) => setSeries(e.target.value)}
              placeholder="My Series / Season 1"
            />
          </div>
          <div className="field">
            <label>Priority</label>
            <select
              className="select"
              value={priority}
              onChange={(e) => setPriority(e.target.value as "high" | "medium" | "low")}
            >
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>
          <div className="field full">
            <label>0–3s Hook</label>
            <input
              className="input"
              value={hookText}
              onChange={(e) => setHookText(e.target.value)}
              placeholder="Opening line that stops the scroll"
            />
          </div>
          <div className="field full">
            <label>Notes / Retention / CTA Plan</label>
            <textarea
              className="textarea"
              rows={4}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Changes needed before publish, poll votes, follow-up episode ideas..."
            />
          </div>
        </div>

        {project.source === "draft-only" && (
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ color: "var(--accent-signal)", borderColor: "rgba(255,77,46,0.4)" }}
              onClick={() => void onDeleteDraft(project.id)}
            >
              Delete Draft Idea
            </button>
          </div>
        )}
      </div>
    </>
  )
}
