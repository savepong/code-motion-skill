import React, { useState } from "react"
import type { YouTubeChannelSummary } from "../../lib/types"
import { combineYouTubeChannelTotals } from "../../lib/youtube-channel-totals"
import { formatNumber } from "../api"
import { safeHref } from "../utils/format"

interface Props {
  channels: YouTubeChannelSummary[]
  syncing: boolean
  onSyncProfile: (profileId: string) => Promise<void>
}

function lastSyncedLabel(iso: string | undefined): string {
  if (!iso) return "Never synced"
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? "Never synced" : `Synced ${d.toLocaleString()}`
}

function Stat({ label, value }: Readonly<{ label: string; value: string }>) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
      <span style={{ fontSize: 9, color: "var(--ink-muted)", letterSpacing: "0.12em" }}>{label}</span>
      <strong style={{ fontSize: 14, color: "var(--ink-primary)" }}>{value}</strong>
    </div>
  )
}

function ChannelCard({
  channel,
  syncing,
  onSync,
}: Readonly<{
  channel: YouTubeChannelSummary
  syncing: boolean
  onSync: () => void
}>) {
  return (
    <div
      style={{
        border: `1px solid ${channel.active ? "var(--accent-lime)" : "var(--border-hairline)"}`,
        borderRadius: 4,
        padding: "10px 12px",
        display: "flex",
        flexDirection: "column",
        gap: 8,
        background: "var(--bg-inset)",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "start" }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {channel.channelTitle || channel.handle || channel.profileId}
          </div>
          <div style={{ fontSize: 10, color: "var(--ink-muted)" }}>
            {channel.handle || "No handle"} · profile <code>{channel.profileId}</code>
          </div>
        </div>
        <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
          {channel.active && <span className="pill lime" style={{ fontSize: 9 }}>UPLOADS</span>}
          <span className={`pill ${channel.signedIn ? "lime" : "signal"}`} style={{ fontSize: 9 }}>
            {channel.signedIn ? "SIGNED IN" : "NO LOGIN"}
          </span>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 6 }}>
        <Stat label="SUBSCRIBERS" value={channel.subscriberCount !== undefined ? formatNumber(channel.subscriberCount) : "—"} />
        <Stat label="VIDEOS" value={formatNumber(channel.videoCount)} />
        <Stat label="VIEWS" value={formatNumber(channel.totalViews)} />
      </div>

      {!channel.signedIn && (
        <div style={{ fontSize: 10, color: "var(--ink-muted)" }}>
          Public stats only. Sign in for analytics: <code>{channel.signInCommand}</code>
        </div>
      )}
      {channel.error && (
        <div style={{ fontSize: 10, color: "var(--accent-signal)", whiteSpace: "normal" }}>
          Sync failed: {channel.error}
        </div>
      )}
      {channel.warning && (
        <div style={{ fontSize: 10, color: "var(--accent-amber, var(--ink-muted))", whiteSpace: "normal" }}>
          {channel.warning}
        </div>
      )}

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
        <span style={{ fontSize: 10, color: "var(--ink-muted)" }}>{lastSyncedLabel(channel.lastSyncedAt)}</span>
        <div style={{ display: "flex", gap: 6 }}>
          {channel.channelUrl && (
            <a className="btn btn-ghost btn-sm" href={safeHref(channel.channelUrl) ?? "#"} target="_blank" rel="noreferrer">
              Channel ↗
            </a>
          )}
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={syncing || !channel.handle}
            onClick={onSync}
          >
            {syncing ? "Syncing..." : "Sync"}
          </button>
        </div>
      </div>
    </div>
  )
}

/** Every YouTube channel profile side by side, with combined totals. */
export function YouTubeChannelsPanel({ channels, syncing, onSyncProfile }: Readonly<Props>) {
  const [busyProfile, setBusyProfile] = useState<string | null>(null)
  if (channels.length === 0) return null
  const totals = combineYouTubeChannelTotals(channels)

  const syncOne = async (profileId: string) => {
    setBusyProfile(profileId)
    try {
      await onSyncProfile(profileId)
    } finally {
      setBusyProfile(null)
    }
  }

  return (
    <section style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <span style={{ fontSize: 10, color: "var(--accent-signal)", letterSpacing: "0.14em", fontWeight: 600 }}>
          YOUTUBE CHANNELS · {totals.count}
        </span>
        <span className="pill lime">
          {formatNumber(totals.subscribers)} SUBSCRIBERS · {formatNumber(totals.videos)} VIDEOS ·{" "}
          {formatNumber(totals.views)} VIEWS COMBINED
        </span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 8 }}>
        {channels.map((c) => (
          <ChannelCard
            key={c.profileId}
            channel={c}
            syncing={syncing || busyProfile !== null}
            onSync={() => void syncOne(c.profileId)}
          />
        ))}
      </div>
    </section>
  )
}
