import React, { useState } from "react"
import type { PlatformCode, ProjectRecord } from "../../lib/types"
import { ALL_PLATFORMS, PLATFORM_META } from "../../lib/types"

interface Props {
  project: ProjectRecord
  initialPlatform?: PlatformCode
  onClose: () => void
  onSave: (payload: {
    platform: PlatformCode
    url?: string
    publishedAt?: string
    views: number
    likes: number
    comments: number
    shares: number
    saves: number
    followersGained: number
    avgWatchPercent?: string
    ctrPercent?: string
    notes?: string
    markPublished: boolean
  }) => Promise<void>
  onSyncYouTube: (urlOrId: string) => Promise<void>
}

export function MetricModal({
  project,
  initialPlatform = "yt",
  onClose,
  onSave,
  onSyncYouTube,
}: Props) {
  const [platform, setPlatform] = useState<PlatformCode>(initialPlatform)
  const existing = project.performance[platform]

  const [url, setUrl] = useState(existing?.url ?? "")
  const [publishedAt, setPublishedAt] = useState(
    existing?.publishedAt?.slice(0, 10) ?? new Date().toISOString().slice(0, 10)
  )
  const [views, setViews] = useState(String(existing?.views ?? 0))
  const [likes, setLikes] = useState(String(existing?.likes ?? 0))
  const [comments, setComments] = useState(String(existing?.comments ?? 0))
  const [shares, setShares] = useState(String(existing?.shares ?? 0))
  const [saves, setSaves] = useState(String(existing?.saves ?? 0))
  const [followersGained, setFollowersGained] = useState(String(existing?.followersGained ?? 0))
  const [avgWatchPercent, setAvgWatchPercent] = useState(
    existing?.avgWatchPercent !== undefined ? String(existing.avgWatchPercent) : ""
  )
  const [ctrPercent, setCtrPercent] = useState(
    existing?.ctrPercent !== undefined ? String(existing.ctrPercent) : ""
  )
  const [notes, setNotes] = useState(existing?.notes ?? "")
  const [markPublished, setMarkPublished] = useState(project.status !== "published")
  const [busy, setBusy] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handlePlatformSwitch = (next: PlatformCode) => {
    setPlatform(next)
    const m = project.performance[next]
    setUrl(m?.url ?? "")
    setPublishedAt(m?.publishedAt?.slice(0, 10) ?? new Date().toISOString().slice(0, 10))
    setViews(String(m?.views ?? 0))
    setLikes(String(m?.likes ?? 0))
    setComments(String(m?.comments ?? 0))
    setShares(String(m?.shares ?? 0))
    setSaves(String(m?.saves ?? 0))
    setFollowersGained(String(m?.followersGained ?? 0))
    setAvgWatchPercent(m?.avgWatchPercent !== undefined ? String(m.avgWatchPercent) : "")
    setCtrPercent(m?.ctrPercent !== undefined ? String(m.ctrPercent) : "")
    setNotes(m?.notes ?? "")
    setError(null)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await onSave({
        platform,
        url: url.trim() || undefined,
        publishedAt: publishedAt || undefined,
        views: Number(views) || 0,
        likes: Number(likes) || 0,
        comments: Number(comments) || 0,
        shares: Number(shares) || 0,
        saves: Number(saves) || 0,
        followersGained: Number(followersGained) || 0,
        avgWatchPercent: avgWatchPercent.trim() || undefined,
        ctrPercent: ctrPercent.trim() || undefined,
        notes: notes.trim() || undefined,
        markPublished,
      })
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const handleYtSync = async () => {
    if (!url.trim()) {
      setError("Paste a YouTube URL or 11-char video ID first.")
      return
    }
    setSyncing(true)
    setError(null)
    try {
      await onSyncYouTube(url.trim())
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSyncing(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <div style={{ fontSize: 10, color: "var(--accent-lime)", letterSpacing: "0.12em" }}>
              PERFORMANCE TELEMETRY · {project.id}
            </div>
            <div style={{ fontFamily: "var(--font-body)", fontSize: 16, fontWeight: 700 }}>
              {project.title}
            </div>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            ESC
          </button>
        </div>

        <form className="modal-body" onSubmit={handleSubmit}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {ALL_PLATFORMS.map((code) => (
              <button
                key={code}
                type="button"
                className={`btn btn-sm ${platform === code ? "btn-primary" : "btn-ghost"}`}
                onClick={() => handlePlatformSwitch(code)}
              >
                {PLATFORM_META[code].short} · {PLATFORM_META[code].name}
              </button>
            ))}
          </div>

          {error && (
            <div className="pill signal" style={{ padding: "8px 10px", fontSize: 11 }}>
              {error}
            </div>
          )}

          <div className="form-grid">
            <div className="field full">
              <label>Published Video URL or ID</label>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  className="input"
                  style={{ flex: 1 }}
                  placeholder={
                    platform === "yt"
                      ? "https://youtube.com/shorts/... or 11-char video ID"
                      : "https://..."
                  }
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                />
                {platform === "yt" && (
                  <button
                    type="button"
                    className="btn btn-lime btn-sm"
                    disabled={syncing}
                    onClick={handleYtSync}
                  >
                    {syncing ? "Syncing..." : "Sync YT API"}
                  </button>
                )}
              </div>
            </div>

            <div className="field">
              <label>Views</label>
              <input
                className="input"
                type="number"
                min={0}
                value={views}
                onChange={(e) => setViews(e.target.value)}
              />
            </div>

            <div className="field">
              <label>Followers Gained (+)</label>
              <input
                className="input"
                type="number"
                min={0}
                value={followersGained}
                onChange={(e) => setFollowersGained(e.target.value)}
              />
            </div>

            <div className="field">
              <label>Likes</label>
              <input
                className="input"
                type="number"
                min={0}
                value={likes}
                onChange={(e) => setLikes(e.target.value)}
              />
            </div>

            <div className="field">
              <label>Comments</label>
              <input
                className="input"
                type="number"
                min={0}
                value={comments}
                onChange={(e) => setComments(e.target.value)}
              />
            </div>

            <div className="field">
              <label>Shares</label>
              <input
                className="input"
                type="number"
                min={0}
                value={shares}
                onChange={(e) => setShares(e.target.value)}
              />
            </div>

            <div className="field">
              <label>Saves / Bookmarks</label>
              <input
                className="input"
                type="number"
                min={0}
                value={saves}
                onChange={(e) => setSaves(e.target.value)}
              />
            </div>

            <div className="field">
              <label>Avg Watch / Retention (%)</label>
              <input
                className="input"
                type="number"
                step="0.1"
                min={0}
                max={200}
                placeholder="e.g. 78.5"
                value={avgWatchPercent}
                onChange={(e) => setAvgWatchPercent(e.target.value)}
              />
            </div>

            <div className="field">
              <label>Thumbnail CTR (%)</label>
              <input
                className="input"
                type="number"
                step="0.1"
                min={0}
                max={100}
                placeholder="e.g. 6.4"
                value={ctrPercent}
                onChange={(e) => setCtrPercent(e.target.value)}
              />
            </div>

            <div className="field">
              <label>Publish Date</label>
              <input
                className="input"
                type="date"
                value={publishedAt}
                onChange={(e) => setPublishedAt(e.target.value)}
              />
            </div>

            <div className="field">
              <label>Post-Publish Notes</label>
              <input
                className="input"
                placeholder="e.g. Drop-off at 0:08, poll got 42 votes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            <div className="field full">
              <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={markPublished}
                  onChange={(e) => setMarkPublished(e.target.checked)}
                />
                <span>Move project status to Published</span>
              </label>
            </div>
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-lime" disabled={busy}>
              {busy ? "Saving..." : "Save Metrics Snapshot"}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
