import React, { useMemo, useState } from "react"
import {
  combineLocalDateAndTime,
  formatLocalDateKey,
  splitIsoToLocalDateTime,
} from "../../lib/calendar"
import { getQualityGateStatus, isScheduledBlockedByQualityGate } from "../../lib/quality-gate"
import type {
  OptimalWindowInfo,
  PlatformCode,
  ProjectRecord,
  WorkflowStatus,
} from "../../lib/types"
import { ALL_PLATFORMS, PLATFORM_META } from "../../lib/types"

interface Props {
  projects: ProjectRecord[]
  initialProject?: ProjectRecord | null
  initialDate?: string
  initialTime?: string
  optimalWindows: OptimalWindowInfo[]
  onClose: () => void
  onSave: (
    projectId: string,
    patch: {
      status?: WorkflowStatus
      scheduledAt: string | null
      targetDate: string | null
      scheduledPlatforms?: PlatformCode[] | null
      scheduleNotes?: string | null
    }
  ) => Promise<void>
  onCreateNewForDate?: (dateKey: string) => void
}

const STAGE_ORDER: Record<WorkflowStatus, number> = {
  "ready-to-review": 0,
  scheduled: 1,
  "in-progress": 2,
  draft: 3,
  published: 4,
}

const QUICK_TIMES = ["09:30", "12:00", "18:30", "19:00", "19:30", "21:00"]

export function ScheduleModal({
  projects,
  initialProject,
  initialDate,
  initialTime,
  optimalWindows,
  onClose,
  onSave,
  onCreateNewForDate,
}: Props) {
  const sortedProjects = useMemo(
    () =>
      [...projects].sort(
        (a, b) =>
          STAGE_ORDER[a.status] - STAGE_ORDER[b.status] || a.title.localeCompare(b.title)
      ),
    [projects]
  )

  const defaultProject = initialProject ?? sortedProjects[0] ?? null
  const [selectedProjectId, setSelectedProjectId] = useState<string>(defaultProject?.id ?? "")

  const activeProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) ?? defaultProject,
    [projects, selectedProjectId, defaultProject]
  )

  const existingSlot = splitIsoToLocalDateTime(
    activeProject?.scheduledAt ?? activeProject?.targetDate
  )

  const activeQualityGate = activeProject ? getQualityGateStatus(activeProject.checklist) : null
  const scheduleGateBlocked = activeProject
    ? isScheduledBlockedByQualityGate(activeProject.status, activeProject.checklist)
    : false

  const [dateKey, setDateKey] = useState<string>(
    initialDate ?? existingSlot?.dateKey ?? formatLocalDateKey(new Date())
  )
  const [timeHHmm, setTimeHHmm] = useState<string>(
    initialTime ?? existingSlot?.timeHHmm ?? "19:00"
  )
  const [markScheduled, setMarkScheduled] = useState<boolean>(
    activeProject
      ? activeProject.status !== "published" &&
          !isScheduledBlockedByQualityGate(activeProject.status, activeProject.checklist)
      : true
  )
  const [platforms, setPlatforms] = useState<PlatformCode[]>(
    activeProject?.scheduledPlatforms?.length
      ? activeProject.scheduledPlatforms
      : activeProject?.targetPlatforms?.length
        ? activeProject.targetPlatforms
        : ["yt", "tt", "ig"]
  )
  const [scheduleNotes, setScheduleNotes] = useState<string>(activeProject?.scheduleNotes ?? "")
  const [windowAudience, setWindowAudience] = useState<"th" | "global">("th")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleProjectChange = (nextId: string) => {
    setSelectedProjectId(nextId)
    const proj = projects.find((p) => p.id === nextId)
    if (!proj) return
    const slot = splitIsoToLocalDateTime(proj.scheduledAt ?? proj.targetDate)
    if (!initialDate && slot?.dateKey) setDateKey(slot.dateKey)
    if (!initialTime && slot?.timeHHmm) setTimeHHmm(slot.timeHHmm)
    setPlatforms(
      proj.scheduledPlatforms?.length
        ? proj.scheduledPlatforms
        : proj.targetPlatforms.length
          ? proj.targetPlatforms
          : ["yt", "tt", "ig"]
    )
    setScheduleNotes(proj.scheduleNotes ?? "")
    setMarkScheduled(
      proj.status !== "published" && !isScheduledBlockedByQualityGate(proj.status, proj.checklist)
    )
    setError(null)
  }

  const togglePlatform = (code: PlatformCode) => {
    setPlatforms((prev) =>
      prev.includes(code) ? prev.filter((p) => p !== code) : [...prev, code]
    )
  }

  const applyOptimalWindow = (w: OptimalWindowInfo) => {
    const split = splitIsoToLocalDateTime(w.iso)
    if (!split) return
    setDateKey(split.dateKey)
    if (split.timeHHmm) setTimeHHmm(split.timeHHmm)
    if (!platforms.includes(w.platform)) {
      setPlatforms((prev) => [...prev, w.platform])
    }
  }

  const filteredWindows = useMemo(
    () => optimalWindows.filter((w) => w.audience === windowAudience),
    [optimalWindows, windowAudience]
  )

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeProject) {
      setError("Select a video project to schedule.")
      return
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
      setError("Choose a valid release date.")
      return
    }
    setBusy(true)
    setError(null)
    try {
      const iso = combineLocalDateAndTime(dateKey, timeHHmm || "19:00")
      const shouldPromoteToScheduled =
        markScheduled && !scheduleGateBlocked && activeProject.status !== "published"
      await onSave(activeProject.id, {
        ...(shouldPromoteToScheduled ? { status: "scheduled" as WorkflowStatus } : {}),
        scheduledAt: iso,
        targetDate: dateKey,
        scheduledPlatforms: platforms.length > 0 ? platforms : activeProject.targetPlatforms,
        scheduleNotes: scheduleNotes.trim() || null,
      })
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const handleClear = async () => {
    if (!activeProject) return
    setBusy(true)
    setError(null)
    try {
      const fallbackStatus: WorkflowStatus | undefined =
        activeProject.status === "scheduled"
          ? activeProject.media.mp4s.length > 0
            ? "ready-to-review"
            : activeProject.capabilities.hasVisuals || activeProject.capabilities.hasStoryboard
              ? "in-progress"
              : "draft"
          : undefined
      await onSave(activeProject.id, {
        ...(fallbackStatus ? { status: fallbackStatus } : {}),
        scheduledAt: null,
        targetDate: null,
        scheduledPlatforms: null,
        scheduleNotes: null,
      })
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <div style={{ fontSize: 10, color: "var(--accent-violet)", letterSpacing: "0.12em" }}>
              04 / CONTENT RELEASE SLOT
            </div>
            <div
              style={{
                fontFamily: "var(--font-display)",
                fontSize: 18,
                letterSpacing: "0.06em",
              }}
            >
              {initialProject ? `SCHEDULE · ${initialProject.title}` : "SCHEDULE CONTENT SLOT"}
            </div>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            ESC
          </button>
        </div>

        <form className="modal-body" onSubmit={handleSubmit}>
          {error && (
            <div className="pill signal" style={{ padding: "8px 10px", fontSize: 11 }}>
              {error}
            </div>
          )}

          {!initialProject && (
            <div className="field">
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <label>Select Video Project</label>
                {onCreateNewForDate && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      onClose()
                      onCreateNewForDate(dateKey)
                    }}
                  >
                    + New Idea for {dateKey}
                  </button>
                )}
              </div>
              <select
                className="select"
                value={selectedProjectId}
                onChange={(e) => handleProjectChange(e.target.value)}
              >
                {sortedProjects.map((p) => (
                  <option key={p.id} value={p.id}>
                    [{p.status.toUpperCase()}] {p.title} ({p.id})
                  </option>
                ))}
              </select>
            </div>
          )}

          {activeProject && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                flexWrap: "wrap",
                padding: "8px 10px",
                background: "var(--bg-inset)",
                border: "1px solid var(--border-hairline)",
                borderRadius: 4,
                fontSize: 11,
              }}
            >
              <div>
                <strong style={{ color: "var(--ink-primary)" }}>{activeProject.title}</strong>
                <div style={{ fontSize: 10, color: "var(--ink-muted)" }}>
                  {activeProject.id} · {activeProject.styleName} · {activeProject.lang.toUpperCase()}
                  {activeProject.durationSec ? ` · ${activeProject.durationSec}s` : ""}
                </div>
              </div>
              <div style={{ display: "flex", gap: 4 }}>
                <span className="pill">{activeProject.status}</span>
                {activeQualityGate && (
                  <span className={`pill ${activeQualityGate.isComplete ? "lime" : "amber"}`}>
                    QA {activeQualityGate.passed}/{activeQualityGate.total}
                  </span>
                )}
                <span className={`pill ${activeProject.media.mp4s.length > 0 ? "lime" : "amber"}`}>
                  {activeProject.media.mp4s.length > 0
                    ? `${activeProject.media.mp4s.length} MP4`
                    : "NO MP4 YET"}
                </span>
              </div>
            </div>
          )}

          <div className="form-grid">
            <div className="field">
              <label>Release Date *</label>
              <input
                type="date"
                className="input"
                value={dateKey}
                onChange={(e) => setDateKey(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label>Publish Time (Local)</label>
              <input
                type="time"
                className="input"
                value={timeHHmm}
                onChange={(e) => setTimeHHmm(e.target.value)}
              />
            </div>

            <div className="field full">
              <label>Quick Time Presets</label>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {QUICK_TIMES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    className={`btn btn-sm ${timeHHmm === t ? "btn-violet" : "btn-ghost"}`}
                    onClick={() => setTimeHHmm(t)}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            {optimalWindows.length > 0 && (
              <div className="field full">
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <label>One-Click Optimal Posting Window</label>
                  <div style={{ display: "flex", gap: 4 }}>
                    <button
                      type="button"
                      className={`btn btn-sm ${windowAudience === "th" ? "btn-primary" : "btn-ghost"}`}
                      onClick={() => setWindowAudience("th")}
                    >
                      Thailand (ICT)
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${windowAudience === "global" ? "btn-primary" : "btn-ghost"}`}
                      onClick={() => setWindowAudience("global")}
                    >
                      Global
                    </button>
                  </div>
                </div>
                <div className="optimal-slot-grid">
                  {filteredWindows.map((w) => {
                    const meta = PLATFORM_META[w.platform]
                    return (
                      <button
                        key={`${w.audience}-${w.platform}`}
                        type="button"
                        className="optimal-slot-btn"
                        onClick={() => applyOptimalWindow(w)}
                        title={w.reason}
                      >
                        <span
                          style={{
                            color: meta.color,
                            fontWeight: 700,
                            fontSize: 10,
                            letterSpacing: "0.08em",
                          }}
                        >
                          {meta.short} · {meta.name}
                        </span>
                        <span style={{ fontSize: 11, color: "var(--ink-primary)" }}>
                          {windowAudience === "th" ? w.bangkokLabel : w.utcLabel}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            <div className="field full">
              <label>Scheduled Channels</label>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {ALL_PLATFORMS.map((code) => {
                  const on = platforms.includes(code)
                  return (
                    <button
                      key={code}
                      type="button"
                      className={`btn btn-sm ${on ? "btn-lime" : "btn-ghost"}`}
                      onClick={() => togglePlatform(code)}
                    >
                      {PLATFORM_META[code].short} · {PLATFORM_META[code].name}
                    </button>
                  )
                })}
              </div>
            </div>

            {activeProject && activeProject.status !== "published" && (
              <div className="field full">
                <label className="settings-checkbox-row">
                  <input
                    type="checkbox"
                    checked={markScheduled && !scheduleGateBlocked}
                    disabled={scheduleGateBlocked}
                    onChange={(e) => setMarkScheduled(e.target.checked)}
                  />
                  <span>
                    Move project stage to <strong>Scheduled (04 / QUEUE)</strong> (uncheck to keep{" "}
                    <code>{activeProject.status}</code> with a target date only)
                  </span>
                </label>
                {scheduleGateBlocked && activeQualityGate && (
                  <div
                    style={{
                      marginTop: 6,
                      padding: "8px 10px",
                      borderRadius: 4,
                      background: "var(--bg-inset)",
                      border: "1px solid rgba(255,176,32,0.45)",
                      color: "var(--accent-amber)",
                      fontSize: 11,
                      lineHeight: 1.45,
                    }}
                  >
                    <strong>
                      Pre-Publish Quality Gate ({activeQualityGate.passed}/{activeQualityGate.total})
                    </strong>
                    : All {activeQualityGate.total}/{activeQualityGate.total} checks must pass to
                    move from <code>ready-to-review</code> to <code>scheduled</code>. Missing:{" "}
                    {activeQualityGate.missingLabels.join(", ")}. You can still save a Target Date
                    only below.
                  </div>
                )}
              </div>
            )}

            <div className="field full">
              <label>Release / Distribution Notes (optional)</label>
              <input
                className="input"
                placeholder="e.g. Pin A/B poll comment 5 min after drop · Stagger IG Reels +2h"
                value={scheduleNotes}
                onChange={(e) => setScheduleNotes(e.target.value)}
              />
            </div>
          </div>

          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 8,
              marginTop: 4,
            }}
          >
            <div>
              {activeProject && (activeProject.scheduledAt || activeProject.targetDate) && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ color: "var(--accent-signal)", borderColor: "rgba(255,77,46,0.4)" }}
                  disabled={busy}
                  onClick={() => void handleClear()}
                >
                  Clear Schedule
                </button>
              )}
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="btn btn-violet" disabled={busy || !activeProject}>
                {busy
                  ? "Saving..."
                  : markScheduled && !scheduleGateBlocked
                    ? "Lock Schedule Slot"
                    : "Save Target Date"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}
