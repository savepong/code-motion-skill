import React, { useMemo, useState } from "react"
import {
  buildMonthGrid,
  buildWeekGrid,
  combineLocalDateAndTime,
  computeWeeklyCadence,
  formatLocalDateKey,
  formatShortSlotLabel,
  getProjectCalendarSlot,
  parseDateKeyToLocalNoon,
  splitIsoToLocalDateTime,
  type CalendarSlotInfo,
} from "../../lib/calendar"
import type { StyleMeta } from "../../lib/scanner"
import type {
  CostRates,
  OptimalWindowInfo,
  PlatformCode,
  ProjectRecord,
  StudioDataFile,
  WorkflowStatus,
} from "../../lib/types"
import {
  ALL_PLATFORMS,
  PLATFORM_META,
  REVIEW_CHECKLIST_COUNT,
  WORKFLOW_COLUMNS,
} from "../../lib/types"
import { formatCost, formatNumber, mediaUrl } from "../api"

interface Props {
  projects: ProjectRecord[]
  styles: StyleMeta[]
  optimalWindows: OptimalWindowInfo[]
  goals: StudioDataFile["channelGoals"]
  costRates: CostRates
  selectedId: string | null
  onSelectProject: (id: string) => void
  onRescheduleProject: (id: string, patch: Record<string, unknown>) => Promise<void>
  onOpenScheduleModal: (opts: {
    project?: ProjectRecord
    dateKey?: string
    timeHHmm?: string
  }) => void
  onOpenNewModalForDate: (dateKey: string) => void
  onMoveStatus: (id: string, nextStatus: WorkflowStatus) => Promise<void>
}

type CalendarMode = "month" | "week" | "agenda"

interface ScheduledEntry {
  project: ProjectRecord
  slot: CalendarSlotInfo
}

const WEEKDAY_HEADERS = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"]

function getStatusAccent(status: WorkflowStatus): string {
  return WORKFLOW_COLUMNS.find((c) => c.id === status)?.accent ?? "#9AA4B2"
}

function getPreviewPath(p: ProjectRecord): string | undefined {
  return p.media.thumbnail || p.media.coverVertical || p.media.stills[0]?.relPath || p.media.lintSheet
}

export function CalendarView({
  projects,
  styles,
  optimalWindows,
  goals,
  costRates,
  selectedId,
  onSelectProject,
  onRescheduleProject,
  onOpenScheduleModal,
  onOpenNewModalForDate,
  onMoveStatus,
}: Props) {
  const [mode, setMode] = useState<CalendarMode>("month")
  const [anchorDate, setAnchorDate] = useState<Date>(() => new Date())
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState<"all" | WorkflowStatus>("all")
  const [platformFilter, setPlatformFilter] = useState<"all" | PlatformCode>("all")
  const [styleFilter, setStyleFilter] = useState("all")
  const [seriesFilter, setSeriesFilter] = useState("all")
  const [queueFilter, setQueueFilter] = useState<"ready" | "all">("ready")
  const [windowAudience, setWindowAudience] = useState<"th" | "global">("th")
  const [draggedId, setDraggedId] = useState<string | null>(null)
  const [dragOverDateKey, setDragOverDateKey] = useState<string | null>(null)

  const now = useMemo(() => new Date(), [])

  const seriesOptions = useMemo(() => {
    const set = new Set<string>()
    for (const p of projects) {
      if (p.series) set.add(p.series)
    }
    return Array.from(set).sort()
  }, [projects])

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase()
    return projects.filter((p) => {
      if (statusFilter !== "all" && p.status !== statusFilter) return false
      if (styleFilter !== "all" && p.style !== styleFilter) return false
      if (seriesFilter !== "all" && p.series !== seriesFilter) return false
      if (platformFilter !== "all") {
        const plats = new Set([
          ...(p.scheduledPlatforms ?? []),
          ...p.targetPlatforms,
          ...p.totals.platformsPublished,
        ])
        if (!plats.has(platformFilter)) return false
      }
      if (q) {
        const hay = `${p.id} ${p.title} ${p.styleName} ${p.series ?? ""} ${p.tags.join(" ")} ${p.scheduleNotes ?? ""}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [projects, search, statusFilter, styleFilter, seriesFilter, platformFilter])

  const { entriesByDate, datedEntries, unscheduledProjects } = useMemo(() => {
    const byDate = new Map<string, ScheduledEntry[]>()
    const dated: ScheduledEntry[] = []
    const unscheduled: ProjectRecord[] = []

    for (const p of filteredProjects) {
      const slot = getProjectCalendarSlot(p, now)
      if (!slot) {
        unscheduled.push(p)
        continue
      }
      const entry: ScheduledEntry = { project: p, slot }
      dated.push(entry)
      const list = byDate.get(slot.dateKey) ?? []
      list.push(entry)
      byDate.set(slot.dateKey, list)
    }

    for (const list of byDate.values()) {
      list.sort((a, b) => (a.slot.timeLabel ?? "99:99").localeCompare(b.slot.timeLabel ?? "99:99"))
    }
    dated.sort((a, b) => a.slot.dateKey.localeCompare(b.slot.dateKey) || (a.slot.timeLabel ?? "").localeCompare(b.slot.timeLabel ?? ""))

    const queueOrder: Record<WorkflowStatus, number> = {
      "ready-to-review": 0,
      scheduled: 1,
      "in-progress": 2,
      draft: 3,
      published: 4,
    }
    unscheduled.sort(
      (a, b) =>
        queueOrder[a.status] - queueOrder[b.status] ||
        Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
    )

    return { entriesByDate: byDate, datedEntries: dated, unscheduledProjects: unscheduled }
  }, [filteredProjects, now])

  const queueItems = useMemo(() => {
    if (queueFilter === "ready") {
      return unscheduledProjects.filter(
        (p) => p.status === "ready-to-review" || p.status === "scheduled"
      )
    }
    return unscheduledProjects.filter((p) => p.status !== "published")
  }, [unscheduledProjects, queueFilter])

  const cadence = useMemo(
    () => computeWeeklyCadence(projects, goals.weeklyUploadsTarget, now),
    [projects, goals.weeklyUploadsTarget, now]
  )

  const monthCells = useMemo(
    () => buildMonthGrid(anchorDate.getFullYear(), anchorDate.getMonth(), now, 1),
    [anchorDate, now]
  )

  const weekCells = useMemo(() => buildWeekGrid(anchorDate, now, 1), [anchorDate, now])

  const periodLabel = useMemo(() => {
    if (mode === "week") {
      const first = weekCells[0].date
      const last = weekCells[6].date
      const fStr = first.toLocaleString("en-US", { month: "short", day: "numeric" }).toUpperCase()
      const lStr = last
        .toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric" })
        .toUpperCase()
      return `${fStr} – ${lStr}`
    }
    return anchorDate
      .toLocaleString("en-US", { month: "long", year: "numeric" })
      .toUpperCase()
  }, [mode, anchorDate, weekCells])

  const navigate = (delta: number) => {
    setAnchorDate((prev) => {
      if (mode === "week") {
        return new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() + delta * 7, 12, 0, 0, 0)
      }
      return new Date(prev.getFullYear(), prev.getMonth() + delta, 1, 12, 0, 0, 0)
    })
  }

  const jumpToToday = () => setAnchorDate(new Date())

  const handleDropOnDate = async (dateKey: string) => {
    setDragOverDateKey(null)
    if (!draggedId) return
    const id = draggedId
    setDraggedId(null)
    const proj = projects.find((p) => p.id === id)
    if (!proj) return

    const prevSplit = splitIsoToLocalDateTime(proj.scheduledAt ?? proj.targetDate)
    const timeToKeep = prevSplit?.timeHHmm ?? "19:00"
    const nextIso = combineLocalDateAndTime(dateKey, timeToKeep)
    const shouldPromoteToScheduled =
      proj.status === "ready-to-review" || proj.status === "scheduled" || !proj.scheduledAt

    await onRescheduleProject(proj.id, {
      ...(shouldPromoteToScheduled && proj.status !== "published" ? { status: "scheduled" } : {}),
      scheduledAt: nextIso,
      targetDate: dateKey,
    })
  }

  const agendaBuckets = useMemo(() => {
    const overdue: ScheduledEntry[] = []
    const upcomingScheduled: ScheduledEntry[] = []
    const plannedTargets: ScheduledEntry[] = []
    const published: ScheduledEntry[] = []

    for (const entry of datedEntries) {
      if (entry.project.status === "published") {
        published.push(entry)
      } else if (entry.project.status === "scheduled" && entry.slot.isOverdue) {
        overdue.push(entry)
      } else if (entry.project.status === "scheduled") {
        upcomingScheduled.push(entry)
      } else {
        plannedTargets.push(entry)
      }
    }
    published.sort((a, b) => b.slot.dateKey.localeCompare(a.slot.dateKey))
    return { overdue, upcomingScheduled, plannedTargets, published }
  }, [datedEntries])

  const visibleWindows = useMemo(
    () => optimalWindows.filter((w) => w.audience === windowAudience),
    [optimalWindows, windowAudience]
  )

  const scheduledTotal = projects.filter((p) => p.status === "scheduled").length
  const overdueTotal = projects.filter((p) => {
    const slot = getProjectCalendarSlot(p, now)
    return p.status === "scheduled" && Boolean(slot?.isOverdue)
  }).length

  const hasActiveFilters =
    Boolean(search) ||
    statusFilter !== "all" ||
    platformFilter !== "all" ||
    styleFilter !== "all" ||
    seriesFilter !== "all"

  return (
    <div className="page-container calendar-page">
      {/* Header Row */}
      <div className="calendar-header-row">
        <div>
          <div style={{ fontSize: 10, letterSpacing: "0.14em", color: "var(--accent-violet)" }}>
            02 / CONTENT SCHEDULE &amp; EDITORIAL CALENDAR
          </div>
          <h1
            style={{
              fontFamily: "var(--font-display)",
              fontSize: 28,
              letterSpacing: "0.04em",
              margin: "2px 0 0",
            }}
          >
            {mode === "agenda" ? "BROADCAST RELEASE SCHEDULE" : periodLabel}
          </h1>
        </div>

        <div className="calendar-header-controls">
          {/* Weekly Cadence Tracker */}
          <div className="cadence-card" title={`Week ${cadence.weekStartKey} → ${cadence.weekEndKey}`}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 12,
                fontSize: 10,
                color: "var(--ink-muted)",
              }}
            >
              <span>WEEKLY CADENCE</span>
              <span style={{ color: cadence.pct >= 100 ? "var(--accent-lime)" : "var(--accent-violet)" }}>
                {cadence.totalPlannedOrLive} / {cadence.target} ({cadence.pct}%)
              </span>
            </div>
            <div className="score-track">
              <div
                className="score-fill"
                style={{
                  width: `${Math.max(4, cadence.pct)}%`,
                  background: cadence.pct >= 100 ? "var(--accent-lime)" : "var(--accent-violet)",
                }}
              />
            </div>
            <div style={{ fontSize: 10, color: "var(--ink-muted)" }}>
              {cadence.scheduledCount} queued · {cadence.publishedCount} live this week
              {overdueTotal > 0 && (
                <span style={{ color: "var(--accent-signal)", marginLeft: 6 }}>
                  · {overdueTotal} overdue
                </span>
              )}
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            {/* Mode Switcher */}
            <div className="segmented-control" role="tablist" aria-label="Calendar view mode">
              {(["month", "week", "agenda"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={mode === m}
                  className={`seg-btn ${mode === m ? "active" : ""}`}
                  onClick={() => setMode(m)}
                >
                  {m === "month" ? "Month" : m === "week" ? "Week" : `Agenda (${datedEntries.length})`}
                </button>
              ))}
            </div>

            {mode !== "agenda" && (
              <div style={{ display: "inline-flex", gap: 4 }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => navigate(-1)}
                  title={mode === "week" ? "Previous week" : "Previous month"}
                >
                  ← Prev
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={jumpToToday}>
                  Today
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => navigate(1)}
                  title={mode === "week" ? "Next week" : "Next month"}
                >
                  Next →
                </button>
              </div>
            )}

            <button
              type="button"
              className="btn btn-violet btn-sm"
              onClick={() => onOpenScheduleModal({ dateKey: formatLocalDateKey(now) })}
            >
              + Schedule Video
            </button>
          </div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="toolbar calendar-toolbar">
        <div className="toolbar-group">
          <input
            className="input input-search"
            placeholder="Filter calendar by title, slug, series, notes..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            className="select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as "all" | WorkflowStatus)}
            aria-label="Filter by workflow status"
          >
            <option value="all">All Stages</option>
            {WORKFLOW_COLUMNS.map((col) => (
              <option key={col.id} value={col.id}>
                {col.label}
              </option>
            ))}
          </select>
          <select
            className="select"
            value={platformFilter}
            onChange={(e) => setPlatformFilter(e.target.value as "all" | PlatformCode)}
            aria-label="Filter by platform"
          >
            <option value="all">All Channels</option>
            {ALL_PLATFORMS.map((code) => (
              <option key={code} value={code}>
                {PLATFORM_META[code].short} · {PLATFORM_META[code].name}
              </option>
            ))}
          </select>
          <select
            className="select"
            value={styleFilter}
            onChange={(e) => setStyleFilter(e.target.value)}
            aria-label="Filter by visual style"
          >
            <option value="all">All Styles</option>
            {styles.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          {seriesOptions.length > 0 && (
            <select
              className="select"
              value={seriesFilter}
              onChange={(e) => setSeriesFilter(e.target.value)}
              aria-label="Filter by series"
            >
              <option value="all">All Series</option>
              {seriesOptions.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="toolbar-group">
          <span style={{ fontSize: 11, color: "var(--ink-muted)" }}>
            <strong style={{ color: "var(--accent-violet)" }}>{scheduledTotal}</strong> scheduled ·{" "}
            <strong>{datedEntries.length}</strong> on calendar · drag cards onto any day to reschedule
          </span>
          {hasActiveFilters && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setSearch("")
                setStatusFilter("all")
                setPlatformFilter("all")
                setStyleFilter("all")
                setSeriesFilter("all")
              }}
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Main Content Area: Calendar Grid/Agenda + Right Unscheduled Rail */}
      <div className="calendar-layout">
        <div className="calendar-main">
          {/* MONTH VIEW */}
          {mode === "month" && (
            <div className="cal-grid-wrap">
              <div className="cal-weekdays">
                {WEEKDAY_HEADERS.map((d) => (
                  <div key={d} className="cal-weekday-head">
                    {d}
                  </div>
                ))}
              </div>
              <div className="cal-month-grid">
                {monthCells.map((cell) => {
                  const items = entriesByDate.get(cell.dateKey) ?? []
                  const isDropTarget = dragOverDateKey === cell.dateKey
                  return (
                    <div
                      key={cell.dateKey}
                      className={`cal-day-cell ${cell.inCurrentMonth ? "" : "outside"} ${
                        cell.isToday ? "today" : ""
                      } ${isDropTarget ? "drag-over" : ""}`}
                      onDragOver={(e) => {
                        e.preventDefault()
                        if (dragOverDateKey !== cell.dateKey) setDragOverDateKey(cell.dateKey)
                      }}
                      onDragLeave={() => {
                        if (dragOverDateKey === cell.dateKey) setDragOverDateKey(null)
                      }}
                      onDrop={(e) => {
                        e.preventDefault()
                        void handleDropOnDate(cell.dateKey)
                      }}
                    >
                      <div className="cal-day-top">
                        <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                          <span className="cal-day-num">{cell.dayOfMonth}</span>
                          {cell.isToday && <span className="cal-today-tag">TODAY</span>}
                        </div>
                        <button
                          type="button"
                          className="cal-add-btn"
                          title={`Schedule a video on ${cell.dateKey}`}
                          onClick={() => onOpenScheduleModal({ dateKey: cell.dateKey })}
                        >
                          +
                        </button>
                      </div>

                      <div className="cal-day-events">
                        {items.map(({ project: p, slot }) => {
                          const accent = slot.isOverdue
                            ? "var(--accent-signal)"
                            : getStatusAccent(p.status)
                          return (
                            <div
                              key={p.id}
                              draggable
                              onDragStart={() => setDraggedId(p.id)}
                              onDragEnd={() => {
                                setDraggedId(null)
                                setDragOverDateKey(null)
                              }}
                              className={`cal-event-chip ${selectedId === p.id ? "selected" : ""} ${
                                slot.isOverdue ? "overdue" : ""
                              }`}
                              style={{ ["--ev-accent" as string]: accent }}
                              onClick={() => onSelectProject(p.id)}
                              title={`${p.title} (${p.status})${slot.timeLabel ? ` · ${slot.timeLabel}` : ""}${
                                p.scheduleNotes ? `\n${p.scheduleNotes}` : ""
                              }`}
                            >
                              <div className="cal-event-row1">
                                <span className="cal-event-time">
                                  {slot.isOverdue
                                    ? "OVERDUE"
                                    : slot.timeLabel ?? (p.status === "published" ? "LIVE" : "TARGET")}
                                </span>
                                <div className="cal-event-plats">
                                  {slot.platforms.slice(0, 3).map((code) => (
                                    <span
                                      key={code}
                                      className="cal-plat-dot"
                                      style={{ background: PLATFORM_META[code].color }}
                                      title={PLATFORM_META[code].name}
                                    />
                                  ))}
                                  <button
                                    type="button"
                                    className="cal-chip-edit"
                                    title="Edit release slot"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      onOpenScheduleModal({ project: p })
                                    }}
                                  >
                                    ⏱
                                  </button>
                                </div>
                              </div>
                              <div className="cal-event-title">{p.title}</div>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* WEEK VIEW */}
          {mode === "week" && (
            <div className="cal-week-grid">
              {weekCells.map((cell) => {
                const items = entriesByDate.get(cell.dateKey) ?? []
                const isDropTarget = dragOverDateKey === cell.dateKey
                const dayName = cell.date
                  .toLocaleString("en-US", { weekday: "short" })
                  .toUpperCase()
                const monthShort = cell.date
                  .toLocaleString("en-US", { month: "short" })
                  .toUpperCase()
                return (
                  <section
                    key={cell.dateKey}
                    className={`cal-week-col ${cell.isToday ? "today" : ""} ${
                      isDropTarget ? "drag-over" : ""
                    }`}
                    onDragOver={(e) => {
                      e.preventDefault()
                      if (dragOverDateKey !== cell.dateKey) setDragOverDateKey(cell.dateKey)
                    }}
                    onDragLeave={() => {
                      if (dragOverDateKey === cell.dateKey) setDragOverDateKey(null)
                    }}
                    onDrop={(e) => {
                      e.preventDefault()
                      void handleDropOnDate(cell.dateKey)
                    }}
                  >
                    <div className="cal-week-head">
                      <div>
                        <div className="cal-week-dow">
                          {dayName} {cell.isToday ? "· TODAY" : ""}
                        </div>
                        <div className="cal-week-date">
                          {monthShort} {String(cell.dayOfMonth).padStart(2, "0")}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="cal-add-btn"
                        title={`Schedule video on ${cell.dateKey}`}
                        onClick={() => onOpenScheduleModal({ dateKey: cell.dateKey })}
                      >
                        +
                      </button>
                    </div>

                    <div className="cal-week-body">
                      {items.length === 0 ? (
                        <div className="cal-week-empty">Drop video here</div>
                      ) : (
                        items.map(({ project: p, slot }) => {
                          const preview = mediaUrl(getPreviewPath(p))
                          const accent = slot.isOverdue
                            ? "var(--accent-signal)"
                            : getStatusAccent(p.status)
                          const qaValues = Object.values(p.checklist)
                          const qaDone = qaValues.filter(Boolean).length
                          const qaTotal = qaValues.length || REVIEW_CHECKLIST_COUNT
                          return (
                            <article
                              key={p.id}
                              draggable
                              onDragStart={() => setDraggedId(p.id)}
                              onDragEnd={() => {
                                setDraggedId(null)
                                setDragOverDateKey(null)
                              }}
                              className={`cal-week-card ${selectedId === p.id ? "selected" : ""}`}
                              style={{ ["--ev-accent" as string]: accent }}
                              onClick={() => onSelectProject(p.id)}
                            >
                              {preview && (
                                <div className="cal-week-thumb">
                                  <img src={preview} alt={p.title} loading="lazy" />
                                  <span className="cal-week-time-badge">
                                    {slot.timeLabel ?? p.status.toUpperCase()}
                                  </span>
                                </div>
                              )}
                              <div className="cal-week-card-body">
                                <div
                                  style={{
                                    display: "flex",
                                    justifyContent: "space-between",
                                    alignItems: "center",
                                    gap: 4,
                                  }}
                                >
                                  <span
                                    className={`pill ${
                                      slot.isOverdue
                                        ? "signal"
                                        : p.status === "scheduled"
                                          ? "violet"
                                          : p.status === "published"
                                            ? "lime"
                                            : "amber"
                                    }`}
                                  >
                                    {slot.isOverdue ? "OVERDUE" : p.status}
                                  </span>
                                  {!preview && slot.timeLabel && (
                                    <span style={{ fontSize: 10, color: "var(--ink-muted)" }}>
                                      {slot.timeLabel}
                                    </span>
                                  )}
                                </div>
                                <div className="cal-week-title">{p.title}</div>
                                <div style={{ display: "flex", gap: 3, flexWrap: "wrap" }}>
                                  {slot.platforms.map((code) => (
                                    <span
                                      key={code}
                                      className="pill"
                                      style={{
                                        color: PLATFORM_META[code].color,
                                        borderColor: PLATFORM_META[code].color,
                                        fontSize: 9,
                                      }}
                                    >
                                      {PLATFORM_META[code].short}
                                    </span>
                                  ))}
                                </div>
                                {p.scheduleNotes && (
                                  <div className="cal-week-notes">{p.scheduleNotes}</div>
                                )}
                                <div className="cal-week-actions">
                                  <span style={{ fontSize: 9, color: "var(--ink-muted)" }}>
                                    QA {qaDone}/{qaTotal}
                                  </span>
                                  <div style={{ display: "flex", gap: 4 }}>
                                    <button
                                      type="button"
                                      className="stage-move-btn"
                                      onClick={(e) => {
                                        e.stopPropagation()
                                        onOpenScheduleModal({ project: p })
                                      }}
                                    >
                                      Slot
                                    </button>
                                    {p.status === "scheduled" && (
                                      <button
                                        type="button"
                                        className="stage-move-btn"
                                        onClick={(e) => {
                                          e.stopPropagation()
                                          void onMoveStatus(p.id, "published")
                                        }}
                                      >
                                        Live →
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </article>
                          )
                        })
                      )}
                    </div>
                  </section>
                )
              })}
            </div>
          )}

          {/* AGENDA VIEW */}
          {mode === "agenda" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {agendaBuckets.overdue.length > 0 && (
                <div className="section-card" style={{ borderColor: "rgba(255,77,46,0.45)" }}>
                  <div className="section-heading">
                    <span style={{ color: "var(--accent-signal)" }}>
                      Overdue Scheduled Slots ({agendaBuckets.overdue.length})
                    </span>
                    <span className="pill signal">Needs Publish or Reschedule</span>
                  </div>
                  <div className="agenda-list">
                    {agendaBuckets.overdue.map(({ project: p, slot }) => (
                      <AgendaRow
                        key={p.id}
                        project={p}
                        slot={slot}
                        costRates={costRates}
                        onSelect={onSelectProject}
                        onEditSlot={() => onOpenScheduleModal({ project: p })}
                        onMarkLive={() => void onMoveStatus(p.id, "published")}
                      />
                    ))}
                  </div>
                </div>
              )}

              <div className="section-card" style={{ borderColor: "rgba(167,139,250,0.4)" }}>
                <div className="section-heading">
                  <span style={{ color: "var(--accent-violet)" }}>
                    Upcoming Scheduled Queue ({agendaBuckets.upcomingScheduled.length})
                  </span>
                  <button
                    type="button"
                    className="btn btn-violet btn-sm"
                    onClick={() => onOpenScheduleModal({ dateKey: formatLocalDateKey(now) })}
                  >
                    + Schedule Video
                  </button>
                </div>
                {agendaBuckets.upcomingScheduled.length === 0 ? (
                  <div className="col-empty">
                    No upcoming videos locked in Scheduled yet. Click "+ Schedule Video" or drag any
                    project from the queue onto a calendar date.
                  </div>
                ) : (
                  <div className="agenda-list">
                    {agendaBuckets.upcomingScheduled.map(({ project: p, slot }) => (
                      <AgendaRow
                        key={p.id}
                        project={p}
                        slot={slot}
                        costRates={costRates}
                        onSelect={onSelectProject}
                        onEditSlot={() => onOpenScheduleModal({ project: p })}
                        onMarkLive={() => void onMoveStatus(p.id, "published")}
                      />
                    ))}
                  </div>
                )}
              </div>

              {agendaBuckets.plannedTargets.length > 0 && (
                <div className="section-card">
                  <div className="section-heading">
                    <span>In-Production Target Dates ({agendaBuckets.plannedTargets.length})</span>
                    <span className="pill amber">Not Locked Yet</span>
                  </div>
                  <div className="agenda-list">
                    {agendaBuckets.plannedTargets.map(({ project: p, slot }) => (
                      <AgendaRow
                        key={p.id}
                        project={p}
                        slot={slot}
                        costRates={costRates}
                        onSelect={onSelectProject}
                        onEditSlot={() => onOpenScheduleModal({ project: p })}
                      />
                    ))}
                  </div>
                </div>
              )}

              {agendaBuckets.published.length > 0 && (
                <div className="section-card">
                  <div className="section-heading">
                    <span>Published Timeline ({agendaBuckets.published.length})</span>
                    <span className="pill lime">Live</span>
                  </div>
                  <div className="agenda-list">
                    {agendaBuckets.published.slice(0, 20).map(({ project: p, slot }) => (
                      <AgendaRow
                        key={p.id}
                        project={p}
                        slot={slot}
                        costRates={costRates}
                        onSelect={onSelectProject}
                        onEditSlot={() => onOpenScheduleModal({ project: p })}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Sidebar: Unscheduled Queue + Optimal Posting Windows */}
        <aside className="calendar-rail">
          <div className="section-card">
            <div className="section-heading">
              <span>Unscheduled Queue ({queueItems.length})</span>
              <div style={{ display: "flex", gap: 4 }}>
                <button
                  type="button"
                  className={`btn btn-sm ${queueFilter === "ready" ? "btn-primary" : "btn-ghost"}`}
                  onClick={() => setQueueFilter("ready")}
                >
                  Ready
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${queueFilter === "all" ? "btn-primary" : "btn-ghost"}`}
                  onClick={() => setQueueFilter("all")}
                >
                  All
                </button>
              </div>
            </div>
            <div style={{ fontSize: 10, color: "var(--ink-muted)" }}>
              Drag any item onto a calendar day to lock its release slot, or click Schedule.
            </div>

            {queueItems.length === 0 ? (
              <div className="col-empty">
                {queueFilter === "ready"
                  ? "All Ready-to-Review videos are scheduled! Switch to All to plan drafts."
                  : "Every active project has a date on the calendar."}
              </div>
            ) : (
              <div className="cal-queue-list">
                {queueItems.slice(0, 24).map((p) => {
                  const qaValues = Object.values(p.checklist)
                  const qaDone = qaValues.filter(Boolean).length
                  const qaTotal = qaValues.length || REVIEW_CHECKLIST_COUNT
                  return (
                    <div
                      key={p.id}
                      draggable
                      onDragStart={() => setDraggedId(p.id)}
                      onDragEnd={() => {
                        setDraggedId(null)
                        setDragOverDateKey(null)
                      }}
                      className={`cal-queue-item ${selectedId === p.id ? "selected" : ""}`}
                      onClick={() => onSelectProject(p.id)}
                    >
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 5, marginBottom: 2 }}>
                          <span
                            className={`pill ${
                              p.status === "ready-to-review"
                                ? "amber"
                                : p.status === "scheduled"
                                  ? "violet"
                                  : p.status === "in-progress"
                                    ? "wave-d"
                                    : ""
                            }`}
                            style={{ fontSize: 9 }}
                          >
                            {p.status}
                          </span>
                          <span
                            style={{
                              fontSize: 9,
                              color:
                                qaDone === qaTotal
                                  ? "var(--accent-lime)"
                                  : p.status === "ready-to-review"
                                    ? "var(--accent-amber)"
                                    : "var(--ink-muted)",
                            }}
                          >
                            QA {qaDone}/{qaTotal}
                          </span>
                        </div>
                        <div className="cal-queue-title">{p.title}</div>
                        <div style={{ fontSize: 10, color: "var(--ink-muted)" }}>
                          {p.styleName} · {p.lang.toUpperCase()}
                          {p.media.mp4s.length > 0 ? ` · ${p.media.mp4s.length} MP4` : ""}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={(e) => {
                          e.stopPropagation()
                          onOpenScheduleModal({ project: p })
                        }}
                      >
                        Schedule
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {/* Optimal Posting Windows Quick Slots */}
          <div className="section-card">
            <div className="section-heading">
              <span>Optimal Slots</span>
              <div style={{ display: "flex", gap: 4 }}>
                <button
                  type="button"
                  className={`btn btn-sm ${windowAudience === "th" ? "btn-primary" : "btn-ghost"}`}
                  onClick={() => setWindowAudience("th")}
                >
                  ICT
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
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {visibleWindows.map((w) => {
                const meta = PLATFORM_META[w.platform]
                const split = splitIsoToLocalDateTime(w.iso)
                return (
                  <div key={`${w.audience}-${w.platform}`} className="cal-window-row">
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <span
                          style={{
                            width: 7,
                            height: 7,
                            borderRadius: 1,
                            background: meta.color,
                            display: "inline-block",
                          }}
                        />
                        <strong style={{ fontSize: 11 }}>{meta.name}</strong>
                      </div>
                      <div style={{ fontSize: 10, color: "var(--accent-lime)" }}>
                        {windowAudience === "th" ? w.bangkokLabel : w.utcLabel}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() =>
                        onOpenScheduleModal({
                          dateKey: split?.dateKey ?? formatLocalDateKey(now),
                          timeHHmm: split?.timeHHmm ?? "19:00",
                        })
                      }
                    >
                      Use
                    </button>
                  </div>
                )
              })}
            </div>
          </div>

          {/* Legend + Quick Create */}
          <div className="section-card" style={{ gap: 8 }}>
            <div className="section-heading">
              <span>Stage Legend</span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => onOpenNewModalForDate(formatLocalDateKey(now))}
              >
                + New Idea
              </button>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {WORKFLOW_COLUMNS.map((col) => (
                <span
                  key={col.id}
                  className="pill"
                  style={{ borderColor: col.accent, color: col.accent }}
                >
                  {col.label}
                </span>
              ))}
              <span className="pill signal">Overdue</span>
            </div>
          </div>
        </aside>
      </div>
    </div>
  )
}

function AgendaRow({
  project: p,
  slot,
  costRates,
  onSelect,
  onEditSlot,
  onMarkLive,
}: {
  project: ProjectRecord
  slot: CalendarSlotInfo
  costRates: CostRates
  onSelect: (id: string) => void
  onEditSlot: () => void
  onMarkLive?: () => void
}) {
  const preview = mediaUrl(getPreviewPath(p))
  const dayDate = parseDateKeyToLocalNoon(slot.dateKey)
  const weekday = dayDate.toLocaleString("en-US", { weekday: "short" }).toUpperCase()
  const qaValues = Object.values(p.checklist)
  const qaDone = qaValues.filter(Boolean).length
  const qaTotal = qaValues.length || REVIEW_CHECKLIST_COUNT

  return (
    <div className="agenda-row" onClick={() => onSelect(p.id)}>
      <div className="agenda-date-col">
        <div
          style={{
            fontFamily: "var(--font-display)",
            fontSize: 15,
            letterSpacing: "0.04em",
            color: slot.isOverdue
              ? "var(--accent-signal)"
              : p.status === "scheduled"
                ? "var(--accent-violet)"
                : p.status === "published"
                  ? "var(--accent-lime)"
                  : "var(--ink-primary)",
          }}
        >
          {formatShortSlotLabel(slot.iso)}
        </div>
        <div style={{ fontSize: 10, color: "var(--ink-muted)" }}>
          {weekday} · {slot.dateKey}
        </div>
      </div>

      {preview ? (
        <img className="agenda-thumb" src={preview} alt={p.title} loading="lazy" />
      ) : (
        <div className="agenda-thumb placeholder">{p.style.slice(0, 6).toUpperCase()}</div>
      )}

      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <span style={{ fontFamily: "var(--font-body)", fontWeight: 700, fontSize: 14 }}>
            {p.title}
          </span>
          <span
            className={`pill ${
              slot.isOverdue
                ? "signal"
                : p.status === "scheduled"
                  ? "violet"
                  : p.status === "published"
                    ? "lime"
                    : p.status === "ready-to-review"
                      ? "amber"
                      : "wave-d"
            }`}
          >
            {slot.isOverdue ? "OVERDUE" : p.status}
          </span>
          <span className="pill">{p.styleName}</span>
          <span className={`pill ${qaDone === qaTotal ? "lime" : p.status === "ready-to-review" ? "amber" : ""}`}>
            QA {qaDone}/{qaTotal}
          </span>
          <span className={`pill ${p.cost.totalUsd > 0 ? "amber" : "lime"}`}>
            {formatCost(p.cost.totalUsd, costRates, { zeroLabel: "FREE", compact: true })}
          </span>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            flexWrap: "wrap",
            marginTop: 5,
            fontSize: 11,
            color: "var(--ink-muted)",
          }}
        >
          <div style={{ display: "flex", gap: 4 }}>
            {slot.platforms.map((code) => (
              <span
                key={code}
                className="pill"
                style={{ color: PLATFORM_META[code].color, borderColor: PLATFORM_META[code].color }}
              >
                {PLATFORM_META[code].short}
              </span>
            ))}
          </div>
          {p.status === "published" && p.totals.views > 0 && (
            <span style={{ color: "var(--accent-lime)" }}>
              {formatNumber(p.totals.views)} views · +{formatNumber(p.totals.followersGained)} followers
            </span>
          )}
          {p.scheduleNotes && (
            <span style={{ color: "var(--ink-secondary)" }}>Note: {p.scheduleNotes}</span>
          )}
        </div>
      </div>

      <div
        style={{ display: "flex", gap: 6, flexShrink: 0 }}
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className="btn btn-ghost btn-sm" onClick={onEditSlot}>
          Reschedule
        </button>
        {onMarkLive && p.status === "scheduled" && (
          <button type="button" className="btn btn-lime btn-sm" onClick={onMarkLive}>
            Mark Live →
          </button>
        )}
      </div>
    </div>
  )
}
