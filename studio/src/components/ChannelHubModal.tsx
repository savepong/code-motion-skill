import React, { useEffect, useMemo, useRef, useState } from "react"
import type {
  DetectedChannelPost,
  ProjectRecord,
  SocialChannelPlatform,
  SocialChannelSyncState,
  YouTubeChannelSummary,
} from "../../lib/types"
import { PLATFORM_META, SOCIAL_CHANNEL_PLATFORMS } from "../../lib/types"
import { api, formatNumber } from "../api"
import { MetaConnectCard } from "./MetaConnectCard"
import { safeHref as parseSafeHref } from "../utils/format"
import { totalFollowersAcrossPlatforms } from "../../lib/youtube-channel-totals"
import { useYouTubeChannelPosts, type YouTubeChannelPostsView } from "../hooks/useYouTubeChannelPosts"
import { YouTubeChannelPicker } from "./YouTubeChannelPicker"
import { YouTubeChannelsPanel } from "./YouTubeChannelsPanel"

interface Props {
  channels: Record<SocialChannelPlatform, SocialChannelSyncState>
  /** Every YouTube channel profile; the YouTube tab shows them side by side. */
  youtubeChannels: YouTubeChannelSummary[]
  onSyncYouTubeProfile: (profileId: string) => Promise<void>
  initialPlatform: SocialChannelPlatform
  projects: ProjectRecord[]
  syncing: boolean
  embedded?: boolean
  onClose: () => void
  onSyncChannel: (platform: SocialChannelPlatform, handleOrUrl?: string) => Promise<void>
  onSyncAll: () => Promise<void>
  onUpdateProfile: (
    platform: SocialChannelPlatform,
    patch: { handleOrUrl?: string; followerCount?: number }
  ) => Promise<void>
  onAddPost: (
    platform: SocialChannelPlatform,
    payload: {
      url: string
      title?: string
      views?: number
      likes?: number
      comments?: number
      shares?: number
      saves?: number
      followersGained?: number
      projectId?: string
    }
  ) => Promise<void>
  onLinkPost: (
    platform: SocialChannelPlatform,
    externalId: string,
    projectId: string | null
  ) => Promise<void>
  onImportPost: (platform: SocialChannelPlatform, externalId: string) => Promise<void>
  onSelectProject: (projectId: string) => void
  onRefreshState?: () => Promise<void>
}

/** Posts the list shows: the YouTube channel view's videos once loaded, else the platform posts. */
function postsOf(ytView: YouTubeChannelPostsView | undefined, platformPosts: DetectedChannelPost[]): DetectedChannelPost[] {
  if (!ytView) return platformPosts
  return ytView.kind === "loaded" ? ytView.posts : []
}

function safeHref(url: string | undefined): string {
  return parseSafeHref(url) ?? "#"
}

export function ChannelHubModal({
  channels,
  youtubeChannels,
  onSyncYouTubeProfile,
  initialPlatform,
  projects,
  syncing,
  embedded = false,
  onClose,
  onSyncChannel,
  onSyncAll,
  onUpdateProfile,
  onAddPost,
  onLinkPost,
  onImportPost,
  onSelectProject,
  onRefreshState,
}: Props) {
  const [platform, setPlatform] = useState<SocialChannelPlatform>(initialPlatform)
  useEffect(() => {
    setPlatform(initialPlatform)
  }, [initialPlatform])
  const current = channels[platform]
  const meta = PLATFORM_META[platform]
  // The YouTube tab lists any channel's videos through its profile routes; other tabs use the
  // platform posts.
  const ytChannel = useYouTubeChannelPosts(youtubeChannels, {
    enabled: platform === "yt",
    refreshKey: channels.yt,
    onLinked: onRefreshState,
  })
  const ytView = platform === "yt" ? ytChannel.view : undefined
  const posts = postsOf(ytView, current.posts)
  const linkPost = (externalId: string, projectId: string | null) =>
    ytView ? ytChannel.linkPost(externalId, projectId) : onLinkPost(platform, externalId, projectId)
  // Importing creates a project from the active channel's posts only.
  const canImport = platform !== "yt" || ytChannel.isActiveChannel

  const [handleInput, setHandleInput] = useState(current.handle)
  const handleInputRef = useRef(handleInput)
  handleInputRef.current = handleInput
  const onRefreshStateRef = useRef(onRefreshState)
  onRefreshStateRef.current = onRefreshState
  const onSyncChannelRef = useRef(onSyncChannel)
  onSyncChannelRef.current = onSyncChannel
  const [followerInput, setFollowerInput] = useState(
    current.followerCount !== undefined ? String(current.followerCount) : ""
  )
  const [tab, setTab] = useState<"matched" | "unmatched" | "all">("matched")
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [savingProfile, setSavingProfile] = useState(false)
  const [ttAuth, setTtAuth] = useState<{
    connected: boolean
    source: "oauth-file" | "env" | "none"
    hasClientCredentials: boolean
    openId?: string
    scopes: string[]
    expiresAt?: string
    redirectUri: string
  } | null>(null)
  const [disconnectingTt, setDisconnectingTt] = useState(false)

  useEffect(() => {
    if (platform !== "tt") return
    let active = true
    const refresh = () => {
      api
        .getTikTokAuthStatus()
        .then((res) => {
          if (active) setTtAuth(res)
        })
        .catch(() => {})
    }
    refresh()
    const onMsg = (ev: MessageEvent) => {
      if (ev.origin !== window.location.origin) return
      if (ev.data && typeof ev.data === "object" && ev.data.type === "tiktok-oauth-connected") {
        refresh()
        void (async () => {
          await onRefreshStateRef.current?.()
          await onSyncChannelRef.current("tt", handleInputRef.current).catch(() => {})
        })()
      }
    }
    window.addEventListener("message", onMsg)
    return () => {
      active = false
      window.removeEventListener("message", onMsg)
    }
  }, [platform])

  async function handleDisconnectTikTok() {
    setDisconnectingTt(true)
    setError(null)
    try {
      const res = await api.disconnectTikTok()
      setTtAuth(res.status)
      await onRefreshState?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setDisconnectingTt(false)
    }
  }

  // Quick-add post form state (for TT / IG / FB)
  const [postUrl, setPostUrl] = useState("")
  const [postTitle, setPostTitle] = useState("")
  const [postViews, setPostViews] = useState("")
  const [postLikes, setPostLikes] = useState("")
  const [postFollowers, setPostFollowers] = useState("")
  const [postProjectId, setPostProjectId] = useState("")
  const [addingPost, setAddingPost] = useState(false)

  useEffect(() => {
    setHandleInput(current.handle)
    setFollowerInput(current.followerCount !== undefined ? String(current.followerCount) : "")
    setError(null)
    setPostUrl("")
    setPostTitle("")
    setPostViews("")
    setPostLikes("")
    setPostFollowers("")
    setPostProjectId("")
    setTab(posts.some((p) => p.matchedProjectId) ? "matched" : "all")
  }, [platform, current.handle, current.followerCount])

  const matched = useMemo(() => posts.filter((p) => Boolean(p.matchedProjectId)), [posts])
  const unmatched = useMemo(() => posts.filter((p) => !p.matchedProjectId), [posts])
  const visibleByTab = { matched, unmatched, all: posts }
  const visible = visibleByTab[tab]

  const sortedProjects = useMemo(
    () => [...projects].sort((a, b) => a.id.localeCompare(b.id)),
    [projects]
  )

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    setSavingProfile(true)
    setError(null)
    try {
      await onUpdateProfile(platform, {
        handleOrUrl: handleInput.trim() || undefined,
        followerCount:
          followerInput.trim() !== "" && Number.isFinite(Number(followerInput))
            ? Number(followerInput)
            : undefined,
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSavingProfile(false)
    }
  }

  const handleSyncOne = async () => {
    setError(null)
    try {
      await onSyncChannel(platform, handleInput.trim() || undefined)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleAddPost = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!postUrl.trim()) {
      setError(`Paste a ${meta.name} video/reel URL first.`)
      return
    }
    setAddingPost(true)
    setError(null)
    try {
      await onAddPost(platform, {
        url: postUrl.trim(),
        title: postTitle.trim() || undefined,
        views: postViews ? Number(postViews) : 0,
        likes: postLikes ? Number(postLikes) : 0,
        followersGained: postFollowers ? Number(postFollowers) : 0,
        projectId: postProjectId || undefined,
      })
      setPostUrl("")
      setPostTitle("")
      setPostViews("")
      setPostLikes("")
      setPostFollowers("")
      setPostProjectId("")
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setAddingPost(false)
    }
  }

  const audienceTotal = totalFollowersAcrossPlatforms(
    SOCIAL_CHANNEL_PLATFORMS.map((p) => channels[p]),
    youtubeChannels
  )

  const hubInner = (
    <>
      {embedded ? (
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 10,
            flexWrap: "wrap",
            padding: "8px 12px",
            background: "var(--bg-inset)",
            border: "1px solid var(--border-hairline)",
            borderRadius: 4,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <span style={{ fontSize: 10, color: "var(--accent-signal)", letterSpacing: "0.14em", fontWeight: 600 }}>
              MULTI-CHANNEL HUB
            </span>
            <span style={{ fontFamily: "var(--font-display)", fontSize: 15, letterSpacing: "0.04em" }}>
              YOUTUBE · TIKTOK · INSTAGRAM · FACEBOOK
            </span>
            <span className="pill lime">{formatNumber(audienceTotal)} TOTAL AUDIENCE</span>
          </div>
          <button
            type="button"
            className="btn btn-lime btn-sm"
            disabled={syncing}
            onClick={() => void onSyncAll()}
          >
            {syncing ? "Syncing..." : "Sync All Ready"}
          </button>
        </div>
      ) : (
        <div className="modal-header">
          <div>
            <div style={{ fontSize: 10, color: "var(--accent-signal)", letterSpacing: "0.14em" }}>
              MULTI-CHANNEL AUTO-DETECT &amp; AUDIENCE HUB
            </div>
            <div style={{ fontFamily: "var(--font-display)", fontSize: 20, letterSpacing: "0.05em" }}>
              YOUTUBE · TIKTOK · INSTAGRAM · FACEBOOK{" "}
              <span style={{ color: "var(--accent-lime)", marginLeft: 8, fontSize: 15 }}>
                · {formatNumber(audienceTotal)} TOTAL AUDIENCE
              </span>
            </div>
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              type="button"
              className="btn btn-lime btn-sm"
              disabled={syncing}
              onClick={() => void onSyncAll()}
            >
              {syncing ? "Syncing..." : "Sync All Ready"}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
              ESC
            </button>
          </div>
        </div>
      )}

      {/* 4 Platform Selector Strip */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
          border: embedded ? "1px solid var(--border-hairline)" : undefined,
          borderRadius: embedded ? 4 : undefined,
          borderBottom: "1px solid var(--border-hairline)",
          background: "var(--bg-inset)",
          overflow: "hidden",
        }}
      >
          {SOCIAL_CHANNEL_PLATFORMS.map((code) => {
            const ch = channels[code]
            const pm = PLATFORM_META[code]
            const active = platform === code
            return (
              <button
                key={code}
                type="button"
                onClick={() => setPlatform(code)}
                style={{
                  border: "none",
                  borderRight: "1px solid var(--border-hairline)",
                  borderBottom: active ? `2px solid ${pm.color}` : "2px solid transparent",
                  background: active ? "rgba(255,255,255,0.04)" : "transparent",
                  padding: "10px 12px",
                  textAlign: "left",
                  display: "flex",
                  flexDirection: "column",
                  gap: 2,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: 12, color: active ? "var(--ink-primary)" : "var(--ink-secondary)" }}>
                    <span style={{ width: 7, height: 7, borderRadius: 1, background: pm.color, display: "inline-block" }} />
                    {pm.name}
                  </span>
                  <span
                    className={`pill ${ch.apiConfigured ? "lime" : ""}`}
                    style={{ fontSize: 9 }}
                  >
                    {ch.apiConfigured ? "API" : "MANUAL"}
                  </span>
                </div>
                <div style={{ fontSize: 10, color: "var(--ink-muted)", display: "flex", justifyContent: "space-between" }}>
                  <span>{ch.handle || "Not set"}</span>
                  <strong style={{ color: ch.followerCount !== undefined ? "var(--accent-lime)" : "var(--ink-muted)" }}>
                    {ch.followerCount !== undefined ? formatNumber(ch.followerCount) : "—"}
                  </strong>
                </div>
              </button>
            )
          })}
        </div>

        <div className="modal-body">
          {error && (
            <div className="pill signal" style={{ padding: "8px 10px", whiteSpace: "normal" }}>
              {error}
            </div>
          )}

          {platform === "yt" && (
            <YouTubeChannelsPanel
              channels={youtubeChannels}
              syncing={syncing}
              onSyncProfile={onSyncYouTubeProfile}
            />
          )}

          {/* Profile Handle + Follower Count + API Sync Controls */}
          <form
            onSubmit={handleSaveProfile}
            style={{
              display: "grid",
              gridTemplateColumns: "1.4fr 0.7fr auto auto auto",
              gap: 8,
              alignItems: "end",
            }}
          >
            <div className="field">
              <label>{meta.name} Handle / Profile URL</label>
              <input
                className="input"
                value={handleInput}
                onChange={(e) => setHandleInput(e.target.value)}
                placeholder={meta.handleHint}
              />
            </div>

            <div className="field">
              <label>{platform === "yt" ? "Subscribers" : "Followers"}</label>
              <input
                className="input"
                type="number"
                min={0}
                value={followerInput}
                onChange={(e) => setFollowerInput(e.target.value)}
                placeholder="e.g. 1200"
              />
            </div>

            <button type="submit" className="btn btn-ghost" disabled={savingProfile}>
              {savingProfile ? "Saving..." : "Save Profile"}
            </button>

            <button
              type="button"
              className="btn btn-primary"
              disabled={
                syncing ||
                (platform === "yt"
                  ? !handleInput.trim() && !current.handle
                  : !(current.apiConfigured || (platform === "tt" && ttAuth?.connected)))
              }
              onClick={() => void handleSyncOne()}
              title={
                platform === "yt" && !handleInput.trim() && !current.handle
                  ? "Enter your YouTube @handle or channel URL first"
                  : platform !== "yt" && !(current.apiConfigured || (platform === "tt" && ttAuth?.connected))
                    ? `Add ${current.missingEnvKeys.join(" & ")} to examples/tutorial/.env`
                    : `Sync ${meta.name} now`
              }
            >
              {syncing ? "Syncing..." : `Sync ${meta.short} API`}
            </button>

            {current.profileUrl ? (
              <a
                className="btn btn-ghost"
                href={safeHref(current.profileUrl)}
                target="_blank"
                rel="noreferrer"
              >
                Profile ↗
              </a>
            ) : (
              <span className="btn btn-ghost" style={{ opacity: 0.45, pointerEvents: "none" }}>
                Profile ↗
              </span>
            )}
          </form>

          {/* TikTok Login Kit for Desktop (PKCE) Connection Controls */}
          {platform === "tt" && ttAuth && (
            <div
              style={{
                padding: "10px 12px",
                background: "var(--bg-inset)",
                border: ttAuth.connected
                  ? "1px solid rgba(163, 230, 53, 0.35)"
                  : "1px solid rgba(34, 211, 238, 0.35)",
                borderRadius: 2,
                fontSize: 11,
                color: "var(--ink-secondary)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 10,
              }}
            >
              <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                <strong style={{ color: ttAuth.connected ? "var(--accent-lime)" : "var(--ink-primary)" }}>
                  {ttAuth.connected
                    ? `TikTok Login Kit Connected${ttAuth.openId ? ` (${ttAuth.openId.slice(0, 12)}…)` : ""}`
                    : "TikTok Login Kit for Desktop (PKCE)"}
                </strong>
                <span>
                  {ttAuth.connected
                    ? `Scopes: ${ttAuth.scopes.join(", ")}`
                    : `Redirect URI: ${ttAuth.redirectUri}`}
                </span>
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={!ttAuth.hasClientCredentials}
                  title={
                    ttAuth.hasClientCredentials
                      ? "Authorize TikTok via Login Kit for Desktop (PKCE)"
                      : "Set TIKTOK_CLIENT_KEY and TIKTOK_CLIENT_SECRET in .env first"
                  }
                  onClick={() => {
                    window.open("/api/tiktok/auth/start", "tiktok-oauth", "width=540,height=740")
                  }}
                >
                  {ttAuth.connected ? "Reconnect TikTok" : "Connect TikTok"}
                </button>
                {ttAuth.connected && ttAuth.source === "oauth-file" && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={disconnectingTt}
                    onClick={() => void handleDisconnectTikTok()}
                  >
                    {disconnectingTt ? "Disconnecting..." : "Disconnect"}
                  </button>
                )}
              </div>
            </div>
          )}

          {(platform === "ig" || platform === "fb") && (
            <MetaConnectCard
              platform={platform}
              onConnected={async () => {
                await onRefreshStateRef.current?.()
                await onSyncChannelRef.current(platform, handleInputRef.current).catch(() => {})
              }}
              onDisconnected={() => onRefreshStateRef.current?.()}
              onError={setError}
            />
          )}

          {/* Setup Guidance Banner when API token not configured yet */}
          {!current.apiConfigured && !(platform === "tt" && ttAuth?.connected) && (
            <div
              style={{
                padding: "10px 12px",
                background: "var(--bg-inset)",
                border: "1px solid rgba(255, 176, 32, 0.38)",
                borderRadius: 2,
                fontSize: 11,
                color: "var(--ink-secondary)",
                display: "flex",
                flexDirection: "column",
                gap: 4,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <strong style={{ color: "var(--accent-amber)" }}>
                  {meta.name} Auto-API Token Not Configured Yet
                </strong>
                <span className="pill amber">
                  Needs: {current.missingEnvKeys.join(" + ")}
                </span>
              </div>
              <div>{current.setupHint}</div>
            </div>
          )}

          {current.warning && (
            <output
              style={{
                padding: "10px 12px",
                background: "var(--bg-inset)",
                border: "1px solid rgba(255, 176, 32, 0.38)",
                borderRadius: 2,
                fontSize: 11,
                color: "var(--ink-secondary)",
                display: "flex",
                flexDirection: "column",
                gap: 4,
              }}
            >
              <strong style={{ color: "var(--accent-amber)" }}>Limited {meta.name} sync</strong>
              <div>{current.warning}</div>
            </output>
          )}

          {/* Quick-Add Post / Reel URL (especially handy for TikTok oEmbed, IG Reels, FB Reels) */}
          {platform !== "yt" && (
            <form
              onSubmit={handleAddPost}
              className="section-card"
              style={{ padding: "12px 14px", gap: 10 }}
            >
              <div className="section-heading" style={{ fontSize: 12 }}>
                <span>
                  Quick-Add {meta.name} {platform === "tt" ? "Video (Auto-oEmbed Title & Cover)" : "Reel / Video"}
                </span>
                <span style={{ fontSize: 10, color: "var(--ink-muted)" }}>
                  Auto-matches to local projects/
                </span>
              </div>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1.6fr 1fr 0.6fr 0.6fr 0.6fr",
                  gap: 8,
                }}
              >
                <input
                  className="input"
                  placeholder={
                    platform === "tt"
                      ? "https://www.tiktok.com/@yourhandle/video/..."
                      : platform === "ig"
                        ? "https://www.instagram.com/reel/..."
                        : "https://www.facebook.com/reel/..."
                  }
                  value={postUrl}
                  onChange={(e) => setPostUrl(e.target.value)}
                />
                <input
                  className="input"
                  placeholder={platform === "tt" ? "Title (auto via oEmbed)" : "Reel / Video Title"}
                  value={postTitle}
                  onChange={(e) => setPostTitle(e.target.value)}
                />
                <input
                  className="input"
                  type="number"
                  min={0}
                  placeholder="Views"
                  value={postViews}
                  onChange={(e) => setPostViews(e.target.value)}
                />
                <input
                  className="input"
                  type="number"
                  min={0}
                  placeholder="Likes"
                  value={postLikes}
                  onChange={(e) => setPostLikes(e.target.value)}
                />
                <input
                  className="input"
                  type="number"
                  min={0}
                  placeholder="+Flw"
                  value={postFollowers}
                  onChange={(e) => setPostFollowers(e.target.value)}
                />
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <select
                  className="select"
                  style={{ minWidth: 220 }}
                  value={postProjectId}
                  onChange={(e) => setPostProjectId(e.target.value)}
                >
                  <option value="">Auto-match local project (recommended)</option>
                  {sortedProjects.map((p) => (
                    <option key={p.id} value={p.id}>
                      Link directly → {p.id}
                    </option>
                  ))}
                </select>
                <button type="submit" className="btn btn-lime btn-sm" disabled={addingPost}>
                  {addingPost ? "Adding..." : `+ Add & Match ${meta.short} Post`}
                </button>
              </div>
            </form>
          )}

          {/* Sync Telemetry Strip */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
              gap: 10,
              padding: "9px 12px",
              background: "var(--bg-inset)",
              border: "1px solid var(--border-hairline)",
              borderRadius: 2,
            }}
          >
            <div className="proof-metric-item">
              <span>Detected Posts</span>
              <span style={{ fontSize: 16 }}>{posts.length}</span>
            </div>
            <div className="proof-metric-item lime">
              <span>Matched to Projects</span>
              <span style={{ fontSize: 16 }}>{matched.length}</span>
            </div>
            <div className="proof-metric-item">
              <span>Unmatched</span>
              <span style={{ fontSize: 16 }}>{unmatched.length}</span>
            </div>
            <div className="proof-metric-item">
              <span>Sync Mode</span>
              <span style={{ fontSize: 12 }}>
                {current.syncMode === "api"
                  ? `${meta.short} Official API`
                  : current.syncMode === "public-feed"
                    ? "Public Feed"
                    : "Manual / oEmbed"}
              </span>
            </div>
          </div>

          {ytView && (
            <YouTubeChannelPicker
              channels={youtubeChannels}
              selectedProfileId={ytView.profileId}
              onSelect={ytChannel.selectProfile}
            />
          )}
          {ytView?.kind === "loading" && (
            <div style={{ fontSize: 11, color: "var(--ink-muted)" }}>Loading {ytView.profileId} videos…</div>
          )}
          {ytView?.kind === "error" && (
            <div className="pill signal" style={{ padding: "8px 10px", whiteSpace: "normal" }}>
              {ytView.message}
            </div>
          )}

          {/* Filter Tabs */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <div style={{ display: "flex", gap: 6 }}>
              <button
                type="button"
                className={`btn btn-sm ${tab === "matched" ? "btn-lime" : "btn-ghost"}`}
                onClick={() => setTab("matched")}
              >
                Matched ({matched.length})
              </button>
              <button
                type="button"
                className={`btn btn-sm ${tab === "unmatched" ? "btn-primary" : "btn-ghost"}`}
                onClick={() => setTab("unmatched")}
              >
                Unmatched ({unmatched.length})
              </button>
              <button
                type="button"
                className={`btn btn-sm ${tab === "all" ? "btn-primary" : "btn-ghost"}`}
                onClick={() => setTab("all")}
              >
                All ({posts.length})
              </button>
            </div>
            {current.lastSyncedAt && (
              <span style={{ fontSize: 10, color: "var(--ink-muted)" }}>
                Last updated: {new Date(current.lastSyncedAt).toLocaleString()}
              </span>
            )}
          </div>

          {/* Posts List */}
          <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 340, overflowY: "auto" }}>
            {visible.length === 0 ? (
              <div className="col-empty">
                {posts.length === 0
                  ? platform === "yt"
                    ? 'Click "Sync YT API" to scan your YouTube channel.'
                    : `No ${meta.name} posts tracked yet. Add a token in examples/tutorial/.env for automatic sync, or paste a ${meta.name} URL above.`
                  : "No posts in this filter."}
              </div>
            ) : (
              visible.map((post) => (
                <div
                  key={`${post.platform}-${post.externalId}`}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "96px 1fr auto",
                    gap: 12,
                    alignItems: "center",
                    padding: "9px 12px",
                    background: "var(--bg-panel)",
                    border: post.matchedProjectId
                      ? "1px solid rgba(184, 255, 59, 0.35)"
                      : "1px solid var(--border-hairline)",
                    borderRadius: 2,
                  }}
                >
                  <a href={safeHref(post.url)} target="_blank" rel="noreferrer" style={{ display: "block" }}>
                    {post.thumbnailUrl ? (
                      <img
                        src={post.thumbnailUrl}
                        alt={post.title}
                        style={{
                          width: 96,
                          height: 58,
                          objectFit: "cover",
                          borderRadius: 2,
                          border: "1px solid var(--border-hairline)",
                          display: "block",
                        }}
                      />
                    ) : (
                      <div
                        style={{
                          width: 96,
                          height: 58,
                          borderRadius: 2,
                          border: "1px solid var(--border-hairline)",
                          background: "var(--bg-inset)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: 11,
                          fontWeight: 700,
                          color: meta.color,
                        }}
                      >
                        {meta.short}
                      </div>
                    )}
                  </a>

                  <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 4 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <span className="pill" style={{ color: meta.color, borderColor: meta.color }}>
                        {post.isShort ? (platform === "yt" ? "SHORT" : "REEL") : "VIDEO"}
                      </span>
                      <span style={{ fontSize: 11, fontWeight: 600 }}>
                        {formatNumber(post.views)} views
                      </span>
                      {post.likes > 0 && (
                        <span style={{ fontSize: 11, color: "var(--ink-secondary)" }}>
                          · {formatNumber(post.likes)} likes
                        </span>
                      )}
                      {post.comments > 0 && (
                        <span style={{ fontSize: 11, color: "var(--ink-secondary)" }}>
                          · {formatNumber(post.comments)} cmts
                        </span>
                      )}
                      {post.publishedAt && (
                        <span style={{ fontSize: 10, color: "var(--ink-muted)" }}>
                          · {post.publishedAt.slice(0, 10)}
                        </span>
                      )}
                    </div>

                    <a
                      href={safeHref(post.url)}
                      target="_blank"
                      rel="noreferrer"
                      style={{
                        fontFamily: "var(--font-body)",
                        fontSize: 13.5,
                        fontWeight: 700,
                        color: "var(--ink-primary)",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {post.title}
                    </a>

                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      {post.matchedProjectId ? (
                        <>
                          <span className="pill lime">
                            MATCHED → {post.matchedProjectId} ({Math.round(post.matchConfidence * 100)}%)
                          </span>
                          {post.matchReason && (
                            <span style={{ fontSize: 10, color: "var(--ink-muted)" }}>
                              {post.matchReason}
                            </span>
                          )}
                        </>
                      ) : (
                        <span style={{ fontSize: 10, color: "var(--ink-muted)" }}>
                          Not linked to a local project
                        </span>
                      )}
                    </div>
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 185 }}>
                    <select
                      className="select"
                      style={{ fontSize: 11, padding: "4px 6px" }}
                      disabled={busyId === post.externalId}
                      value={post.matchedProjectId ?? ""}
                      onChange={async (e) => {
                        setBusyId(post.externalId)
                        try {
                          await linkPost(post.externalId, e.target.value || null)
                        } catch (err) {
                          setError(err instanceof Error ? err.message : String(err))
                        } finally {
                          setBusyId(null)
                        }
                      }}
                    >
                      <option value="">— Link to project —</option>
                      {sortedProjects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.id}
                        </option>
                      ))}
                    </select>

                    <div style={{ display: "flex", gap: 5, justifyContent: "flex-end" }}>
                      {post.matchedProjectId && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => {
                            onSelectProject(post.matchedProjectId!)
                            onClose()
                          }}
                        >
                          Inspect Project →
                        </button>
                      )}
                      {!post.matchedProjectId && canImport && (
                        <button
                          type="button"
                          className="btn btn-lime btn-sm"
                          disabled={busyId === post.externalId}
                          onClick={async () => {
                            setBusyId(post.externalId)
                            try {
                              await onImportPost(platform, post.externalId)
                            } finally {
                              setBusyId(null)
                            }
                          }}
                        >
                          + Track as Published
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </>
    )

  if (embedded) {
    return <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>{hubInner}</div>
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        style={{ width: "min(960px, 100%)" }}
        onClick={(e) => e.stopPropagation()}
      >
        {hubInner}
      </div>
    </div>
  )
}
