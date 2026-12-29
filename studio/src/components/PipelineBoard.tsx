import React, { useMemo, useState } from "react"
import { formatShortSlotLabel, getProjectCalendarSlot } from "../../lib/calendar"
import { getQualityGateStatus, isScheduledBlockedByQualityGate } from "../../lib/quality-gate"
import type { CostRates, ProjectRecord, WorkflowStatus } from "../../lib/types"
import { PLATFORM_META, WORKFLOW_COLUMNS } from "../../lib/types"
import type { StyleMeta } from "../../lib/scanner"
import { formatCost, formatNumber, formatTokens, mediaUrl } from "../api"

interface Props {
  projects: ProjectRecord[]
  styles: StyleMeta[]
  costRates: CostRates
  selectedId: string | null
  onSelect: (id: string) => void
  onMoveStatus: (id: string, nextStatus: WorkflowStatus) => Promise<void>
  onOpenScheduleModal: (project: ProjectRecord) => void
  onOpenMetricModal: (project: ProjectRecord) => void
  onOpenNewModal: () => void
}

const NEXT_STAGE: Record<WorkflowStatus, { status: WorkflowStatus; label: string } | null> = {
  draft: { status: "in-progress", label: "Start Build →" },
  "in-progress": { status: "ready-to-review", label: "To Review →" },
  "ready-to-review": { status: "scheduled", label: "Schedule →" },
  scheduled: { status: "published", label: "Mark Live →" },
  published: null,
}

function getPreviewPath(p: ProjectRecord): string | undefined {
  return p.media.thumbnail || p.media.coverVertical || p.media.stills[0]?.relPath || p.media.lintSheet
}

export function PipelineBoard({
  projects,
  styles,
  costRates,
  selectedId,
  onSelect,
  onMoveStatus,
  onOpenScheduleModal,
  onOpenMetricModal,
  onOpenNewModal,
}: Props) {
  const [search, setSearch] = useState("")
  const [styleFilter, setStyleFilter] = useState("all")
  const [langFilter, setLangFilter] = useState("all")
  const [seriesFilter, setSeriesFilter] = useState("all")
  const [sourceFilter, setSourceFilter] = useState("all")
  const [draggedId, setDraggedId] = useState<string | null>(null)
  const [dragOverCol, setDragOverCol] = useState<WorkflowStatus | null>(null)

  const seriesOptions = useMemo(() => {
    const set = new Set<string>()
    for (const p of projects) {
      if (p.series) set.add(p.series)
    }
    return Array.from(set).sort()
  }, [projects])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return projects.filter((p) => {
      if (styleFilter !== "all" && p.style !== styleFilter) return false
      if (langFilter !== "all" && p.lang !== langFilter) return false
      if (seriesFilter !== "all" && p.series !== seriesFilter) return false
      if (sourceFilter !== "all" && p.source !== sourceFilter) return false
      if (q) {
        const hay = `${p.id} ${p.title} ${p.styleName} ${p.series ?? ""} ${p.tags.join(" ")}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [projects, search, styleFilter, langFilter, seriesFilter, sourceFilter])

  const byCol = useMemo(() => {
    const map: Record<WorkflowStatus, ProjectRecord[]> = {
      draft: [],
      "in-progress": [],
      "ready-to-review": [],
      scheduled: [],
      published: [],
    }
    for (const p of filtered) {
      map[p.status].push(p)
    }
    // Sort Scheduled column chronologically (soonest/overdue release slots at the top)
    map.scheduled.sort((a, b) => {
      const sa = a.scheduledAt ?? a.targetDate ?? "9999-12-31"
      const sb = b.scheduledAt ?? b.targetDate ?? "9999-12-31"
      return sa.localeCompare(sb) || a.title.localeCompare(b.title)
    })
    return map
  }, [filtered])

  const handleDrop = async (status: WorkflowStatus) => {
    setDragOverCol(null)
    if (!draggedId) return
    const id = draggedId
    setDraggedId(null)
    const proj = projects.find((p) => p.id === id)
    if (proj && proj.status !== status) {
      await onMoveStatus(id, status)
    }
  }

  return (
    <>
      <div className="toolbar">
        <div className="toolbar-group">
          <input
            className="input input-search"
            placeholder="Filter by title, slug, tag, series..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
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
          <select
            className="select"
            value={langFilter}
            onChange={(e) => setLangFilter(e.target.value)}
            aria-label="Filter by language"
          >
            <option value="all">All Languages</option>
            <option value="en">EN</option>
            <option value="th">TH</option>
            <option value="bilingual">EN + TH</option>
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
          <select
            className="select"
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            aria-label="Filter by project source"
          >
            <option value="all">All Sources</option>
            <option value="local">Local projects/</option>
            <option value="canonical">Canonical Examples</option>
            <option value="draft-only">Draft Ideas</option>
          </select>
        </div>

        <div className="toolbar-group">
          <span style={{ fontSize: 11, color: "var(--ink-muted)" }}>
            Showing <strong>{filtered.length}</strong> / {projects.length} projects · drag cards to change stage
          </span>
          {(search || styleFilter !== "all" || langFilter !== "all" || seriesFilter !== "all" || sourceFilter !== "all") && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setSearch("")
                setStyleFilter("all")
                setLangFilter("all")
                setSeriesFilter("all")
                setSourceFilter("all")
              }}
            >
              Reset
            </button>
          )}
        </div>
      </div>

      <div className="board-wrap">
        <div className="board-grid">
          {WORKFLOW_COLUMNS.map((col) => {
            const items = byCol[col.id]
            return (
              <section
                key={col.id}
                className={`board-col ${dragOverCol === col.id ? "drag-over" : ""}`}
                style={{ ["--col-accent" as string]: col.accent }}
                onDragOver={(e) => {
                  e.preventDefault()
                  if (dragOverCol !== col.id) setDragOverCol(col.id)
                }}
                onDragLeave={() => {
                  if (dragOverCol === col.id) setDragOverCol(null)
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  void handleDrop(col.id)
                }}
              >
                <div className="col-header">
                  <div>
                    <div className="col-code">{col.code}</div>
                    <div className="col-title">{col.label}</div>
                    <div className="col-desc">{col.description}</div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div className="col-count">{items.length}</div>
                    <div
                      style={{
                        fontSize: 10,
                        color: "var(--accent-amber)",
                        fontVariantNumeric: "tabular-nums",
                        marginTop: 2,
                      }}
                      title={`Total ${costRates.mode} cost for ${items.length} videos in ${col.label}`}
                    >
                      {formatCost(
                        items.reduce((sum, p) => sum + p.cost.totalUsd, 0),
                        costRates,
                        { zeroLabel: "$0", compact: true }
                      )}
                    </div>
                  </div>
                </div>

                <div className="col-body">
                  {items.length === 0 ? (
                    <div className="col-empty">
                      <div>No projects in {col.label}.</div>
                      {col.id === "draft" && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ marginTop: 10 }}
                          onClick={onOpenNewModal}
                        >
                          + Add Draft Idea
                        </button>
                      )}
                    </div>
                  ) : (
                    items.map((p) => {
                      const preview = mediaUrl(getPreviewPath(p))
                      const qaValues = Object.values(p.checklist)
                      const qualityGate = getQualityGateStatus(p.checklist)
                      const qaDone = qualityGate.passed
                      const qaTotal = qualityGate.total
                      const scheduleGateBlocked = isScheduledBlockedByQualityGate(p.status, p.checklist)
                      const nextStage = NEXT_STAGE[p.status]
                      const aspects = Array.from(new Set(p.media.mp4s.map((m) => m.aspect)))
                      const calSlot = getProjectCalendarSlot(p)

                      return (
                        <article
                          key={p.id}
                          draggable
                          onDragStart={() => setDraggedId(p.id)}
                          onDragEnd={() => {
                            setDraggedId(null)
                            setDragOverCol(null)
                          }}
                          className={`proof-card ${selectedId === p.id ? "selected" : ""}`}
                          onClick={() => onSelect(p.id)}
                        >
                          <div className="proof-frame">
                            {preview ? (
                              <img src={preview} alt={p.title} loading="lazy" />
                            ) : (
                              <div className="proof-frame-placeholder">
                                <span className="placeholder-style">{p.styleName}</span>
                                <span style={{ fontSize: 10 }}>
                                  {p.media.mp4s.length > 0
                                    ? `${p.media.mp4s.length} MP4 rendered · click to play`
                                    : p.capabilities.hasStoryboard
                                      ? "Storyboard ready · no MP4 yet"
                                      : "Concept brief"}
                                </span>
                              </div>
                            )}

                            <div className="proof-badge-tl">
                              <span
                                className={`pill ${
                                  p.wave === "Wave E"
                                    ? "wave-e"
                                    : p.wave === "Wave D"
                                      ? "wave-d"
                                      : ""
                                }`}
                              >
                                {p.wave}
                              </span>
                              {aspects.map((a) => (
                                <span key={a} className="pill">
                                  {a}
                                </span>
                              ))}
                            </div>

                            {(p.durationSec || p.fps) && (
                              <div className="proof-badge-br">
                                {p.fps ? `${p.fps}FPS` : ""}
                                {p.fps && p.durationSec ? " · " : ""}
                                {p.durationSec ? `${p.durationSec}s` : ""}
                              </div>
                            )}
                          </div>

                          <div className="proof-body">
                            <div className="proof-id-row">
                              <span>{p.id}</span>
                              <span style={{ textTransform: "uppercase" }}>
                                {p.series
                                  ? `${p.series}${p.episode ? ` EP.${String(p.episode).padStart(2, "0")}` : ""}`
                                  : p.lang}
                              </span>
                            </div>

                            <div className="proof-title">{p.title}</div>

                            <div className="proof-meta">
                              <span className="pill">{p.styleName}</span>
                              <span className="pill">{p.lang.toUpperCase()}</span>
                              <span
                                className={`pill ${p.cost.totalUsd > 0 ? "amber" : "lime"}`}
                                title={[
                                  `Total (${costRates.mode}): ${formatCost(p.cost.totalUsd, costRates)}`,
                                  `Voice (${p.cost.voiceEngine}): ${formatCost(p.cost.voiceoverUsd, costRates)}`,
                                  `Music (${p.cost.musicProvider}): ${formatCost(p.cost.musicUsd, costRates)}`,
                                  `AI (${p.cost.aiProvider}): ${formatCost(p.cost.aiUsd, costRates)} (${formatTokens(p.cost.totalTokens)} ${p.cost.tokenSource === "tracked" ? "exact" : "est"} tok)`,
                                  `Render: ${formatCost(p.cost.renderUsd, costRates)}`,
                                  p.cost.customUsd > 0 ? `Custom: ${formatCost(p.cost.customUsd, costRates)}` : "",
                                ]
                                  .filter(Boolean)
                                  .join("\n")}
                              >
                                {formatCost(p.cost.totalUsd, costRates, { zeroLabel: "FREE", compact: true })}
                              </span>
                              {p.cost.totalTokens > 0 && (
                                <span
                                  className={`pill ${p.cost.tokenSource === "tracked" ? "lime" : ""}`}
                                  title={`AI Tokens (${p.cost.tokenSource}): ${p.cost.inputTokens.toLocaleString()} in / ${p.cost.outputTokens.toLocaleString()} out${p.cost.cachedInputTokens ? ` / ${p.cost.cachedInputTokens.toLocaleString()} cached` : ""}`}
                                >
                                  {formatTokens(p.cost.totalTokens)} {p.cost.tokenSource === "tracked" ? "TOK" : "EST"}
                                </span>
                              )}
                              {p.capabilities.lintStatus === "pass" && (
                                <span className="pill lime">LINT OK</span>
                              )}
                              {p.capabilities.lintStatus === "issues" && (
                                <span className="pill signal">
                                  {p.capabilities.lintIssueCount} LINT
                                </span>
                              )}
                              {p.capabilities.hasTiktokKit && (
                                <span className="pill amber">TT KIT</span>
                              )}
                              {p.status !== "published" && calSlot && (
                                <span
                                  className={`pill ${
                                    calSlot.isOverdue
                                      ? "signal"
                                      : p.status === "scheduled"
                                        ? "violet"
                                        : ""
                                  }`}
                                  title={
                                    p.scheduleNotes
                                      ? `${calSlot.iso}\n${p.scheduleNotes}`
                                      : calSlot.iso
                                  }
                                >
                                  {calSlot.isOverdue ? "OVERDUE · " : p.status === "scheduled" ? "SCHED · " : "DUE · "}
                                  {formatShortSlotLabel(calSlot.iso)}
                                </span>
                              )}
                              {p.status === "scheduled" && !calSlot && (
                                <button
                                  type="button"
                                  className="pill violet"
                                  style={{ cursor: "pointer" }}
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    onOpenScheduleModal(p)
                                  }}
                                >
                                  + Set Release Date
                                </button>
                              )}
                            </div>

                            {(p.totals.views > 0 || p.totals.followersGained > 0 || p.status === "published") && (
                              <div className="proof-metrics-bar">
                                <div className="proof-metric-item">
                                  <span>Views</span>
                                  <span>{formatNumber(p.totals.views)}</span>
                                </div>
                                <div className="proof-metric-item lime">
                                  <span>Followers</span>
                                  <span>+{formatNumber(p.totals.followersGained)}</span>
                                </div>
                                <div className="proof-metric-item">
                                  <span>Conv / 1K</span>
                                  <span>{p.totals.followersPer1k}</span>
                                </div>
                              </div>
                            )}

                            {p.totals.platformsPublished.length > 0 && (
                              <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                                {p.totals.platformsPublished.map((code) => (
                                  <span
                                    key={code}
                                    className="pill"
                                    style={{ borderColor: PLATFORM_META[code].color, color: PLATFORM_META[code].color }}
                                  >
                                    {PLATFORM_META[code].short}
                                  </span>
                                ))}
                              </div>
                            )}

                            <div className="proof-footer">
                              <div
                                className="qa-pips"
                                title={
                                  qualityGate.isComplete
                                    ? `Pre-Publish Quality Gate: ${qaDone}/${qaTotal} passed`
                                    : `Pre-Publish Quality Gate: ${qaDone}/${qaTotal} passed · Missing: ${qualityGate.missingLabels.join(", ")}`
                                }
                              >
                                {qaValues.map((ok, i) => (
                                  <span key={i} className={`qa-pip ${ok ? "on" : ""}`} />
                                ))}
                                <span
                                  style={{
                                    fontSize: 10,
                                    color: qualityGate.isComplete
                                      ? "var(--accent-lime)"
                                      : p.status === "ready-to-review"
                                        ? "var(--accent-amber)"
                                        : "var(--ink-muted)",
                                    marginLeft: 4,
                                  }}
                                >
                                  {qaDone}/{qaTotal}
                                </span>
                              </div>

                              <div style={{ display: "flex", gap: 5 }}>
                                {p.status === "published" ? (
                                  <button
                                    type="button"
                                    className="stage-move-btn"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      onOpenMetricModal(p)
                                    }}
                                  >
                                    + Metrics
                                  </button>
                                ) : p.status === "ready-to-review" ? (
                                  <button
                                    type="button"
                                    className="stage-move-btn"
                                    disabled={scheduleGateBlocked}
                                    title={
                                      scheduleGateBlocked
                                        ? `Pre-Publish Quality Gate requires ${qaTotal}/${qaTotal} checks passed to schedule (currently ${qaDone}/${qaTotal}; missing: ${qualityGate.missingLabels.join(", ")})`
                                        : "Schedule release slot"
                                    }
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      onOpenScheduleModal(p)
                                    }}
                                  >
                                    {scheduleGateBlocked ? `QA ${qaDone}/${qaTotal}` : "Schedule →"}
                                  </button>
                                ) : (
                                  <>
                                    {p.status === "scheduled" && (
                                      <button
                                        type="button"
                                        className="stage-move-btn"
                                        title="Edit scheduled date & time"
                                        onClick={(e) => {
                                          e.stopPropagation()
                                          onOpenScheduleModal(p)
                                        }}
                                      >
                                        Slot
                                      </button>
                                    )}
                                    {nextStage && (
                                      <button
                                        type="button"
                                        className="stage-move-btn"
                                        onClick={(e) => {
                                          e.stopPropagation()
                                          void onMoveStatus(p.id, nextStage.status)
                                        }}
                                      >
                                        {nextStage.label}
                                      </button>
                                    )}
                                  </>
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
      </div>
    </>
  )
}
