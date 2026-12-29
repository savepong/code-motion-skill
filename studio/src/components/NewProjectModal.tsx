import React, { useState } from "react"
import { combineLocalDateAndTime } from "../../lib/calendar"
import type { PlatformCode, WorkflowStatus } from "../../lib/types"
import { ALL_PLATFORMS, PLATFORM_META } from "../../lib/types"
import type { StyleMeta } from "../../lib/scanner"

interface Props {
  styles: StyleMeta[]
  initialDate?: string
  initialStyle?: string
  initialTitle?: string
  initialHook?: string
  initialNotes?: string
  onClose: () => void
  onSubmit: (payload: {
    id?: string
    title: string
    topic: string
    style: string
    lang: "en" | "th" | "bilingual"
    series?: string
    episode?: number
    hookText?: string
    notes?: string
    priority: "high" | "medium" | "low"
    targetDate?: string
    scheduledAt?: string
    targetPlatforms: PlatformCode[]
    status: WorkflowStatus
    scaffold: boolean
  }) => Promise<void>
}

export function NewProjectModal({
  styles,
  initialDate,
  initialStyle,
  initialTitle,
  initialHook,
  initialNotes,
  onClose,
  onSubmit,
}: Props) {
  const [title, setTitle] = useState(initialTitle ?? "")
  const [id, setId] = useState("")
  const [style, setStyle] = useState(initialStyle || "wireframe")
  const [lang, setLang] = useState<"en" | "th" | "bilingual">("en")
  const [series, setSeries] = useState("")
  const [episode, setEpisode] = useState("")
  const [hookText, setHookText] = useState(initialHook ?? "")
  const [notes, setNotes] = useState(initialNotes ?? "")
  const [priority, setPriority] = useState<"high" | "medium" | "low">("high")
  const [status, setStatus] = useState<WorkflowStatus>(initialDate ? "scheduled" : "draft")
  const [targetDate, setTargetDate] = useState(initialDate ?? "")
  const [scheduleTime, setScheduleTime] = useState("19:00")
  const [platforms, setPlatforms] = useState<PlatformCode[]>(["yt", "tt", "ig"])
  const [scaffold, setScaffold] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const togglePlatform = (code: PlatformCode) => {
    setPlatforms((prev) =>
      prev.includes(code) ? prev.filter((p) => p !== code) : [...prev, code]
    )
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) {
      setError("Enter a working title or video topic.")
      return
    }
    setBusy(true)
    setError(null)
    try {
      const cleanDate = targetDate.trim() || undefined
      await onSubmit({
        id: id.trim() || undefined,
        title: title.trim(),
        topic: title.trim(),
        style,
        lang,
        series: series.trim() || undefined,
        episode: episode ? Number(episode) : undefined,
        hookText: hookText.trim() || undefined,
        notes: notes.trim() || undefined,
        priority,
        targetDate: cleanDate,
        scheduledAt:
          cleanDate && status === "scheduled"
            ? combineLocalDateAndTime(cleanDate, scheduleTime || "19:00")
            : undefined,
        targetPlatforms: platforms.length ? platforms : ["yt", "tt"],
        status,
        scaffold,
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
            <div style={{ fontSize: 10, color: "var(--accent-signal)", letterSpacing: "0.12em" }}>
              NEW PRODUCTION BRIEF
            </div>
            <div style={{ fontFamily: "var(--font-display)", fontSize: 18, letterSpacing: "0.06em" }}>
              CREATE DRAFT / QUEUE PROJECT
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

          <div className="form-grid">
            <div className="field full">
              <label>Video Title / Topic *</label>
              <input
                className="input"
                placeholder="e.g. The $125M Mars Orbiter Bug: Metric vs Imperial"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                autoFocus
              />
            </div>

            <div className="field">
              <label>Slug ID (optional)</label>
              <input
                className="input"
                placeholder="auto-generated from title"
                value={id}
                onChange={(e) => setId(e.target.value)}
              />
            </div>

            <div className="field">
              <label>Visual Style Engine</label>
              <select className="select" value={style} onChange={(e) => setStyle(e.target.value)}>
                {styles.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.id})
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label>Language</label>
              <select
                className="select"
                value={lang}
                onChange={(e) => setLang(e.target.value as "en" | "th" | "bilingual")}
              >
                <option value="en">English (EN)</option>
                <option value="th">Thai (TH)</option>
                <option value="bilingual">Bilingual (EN + TH)</option>
              </select>
            </div>

            <div className="field">
              <label>Initial Stage</label>
              <select
                className="select"
                value={status}
                onChange={(e) => setStatus(e.target.value as WorkflowStatus)}
              >
                <option value="draft">01 · Draft</option>
                <option value="in-progress">02 · In Progress</option>
                <option value="ready-to-review">03 · Ready to Review</option>
                <option value="scheduled">04 · Scheduled</option>
              </select>
            </div>

            <div className="field">
              <label>{status === "scheduled" ? "Scheduled Release Date" : "Target Date (optional)"}</label>
              <input
                type="date"
                className="input"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
              />
            </div>

            <div className="field">
              <label>Release Time (Local)</label>
              <input
                type="time"
                className="input"
                value={scheduleTime}
                onChange={(e) => setScheduleTime(e.target.value)}
                disabled={!targetDate}
              />
            </div>

            <div className="field">
              <label>Series Name</label>
              <input
                className="input"
                placeholder="My Series / Season 1"
                value={series}
                onChange={(e) => setSeries(e.target.value)}
              />
            </div>

            <div className="field">
              <label>Episode # &amp; Priority</label>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  className="input"
                  type="number"
                  min={1}
                  placeholder="EP #"
                  style={{ width: 84 }}
                  value={episode}
                  onChange={(e) => setEpisode(e.target.value)}
                />
                <select
                  className="select"
                  style={{ flex: 1 }}
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as "high" | "medium" | "low")}
                >
                  <option value="high">High Priority</option>
                  <option value="medium">Medium Priority</option>
                  <option value="low">Low Priority</option>
                </select>
              </div>
            </div>

            <div className="field full">
              <label>0–3s Spoken / Visual Hook</label>
              <input
                className="input"
                placeholder="State the stakes in one sharp sentence..."
                value={hookText}
                onChange={(e) => setHookText(e.target.value)}
              />
            </div>

            <div className="field full">
              <label>Target Platforms</label>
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

            <div className="field full">
              <label>Production Notes / CTA / Poll Angle</label>
              <textarea
                className="textarea"
                rows={3}
                placeholder="Key facts, A/B poll question, cliffhanger for next episode..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            <div className="field full">
              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  cursor: "pointer",
                  color: "var(--ink-primary)",
                }}
              >
                <input
                  type="checkbox"
                  checked={scaffold}
                  onChange={(e) => setScaffold(e.target.checked)}
                />
                <span>
                  Also run <code>bun run generate</code> right away to scaffold{" "}
                  <code>projects/&lt;id&gt;/</code>
                </span>
              </label>
            </div>
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? "Saving..." : scaffold ? "Create & Scaffold" : "Add to Pipeline"}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
