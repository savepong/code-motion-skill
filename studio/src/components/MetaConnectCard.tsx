import { useEffect, useRef, useState } from "react"
import type { MetaAuthStatus, MetaPlatform, MetaPlatformStatus } from "../../lib/meta-auth"
import { META_OAUTH_CONNECTED_MESSAGE } from "../../lib/oauth-messages"
import { api } from "../api"

interface Props {
  platform: MetaPlatform
  /** Called after a successful connect (popup closed) so the parent can refresh state and sync. */
  onConnected: () => Promise<void> | void
  /** Called after disconnect so the parent can refresh state. */
  onDisconnected?: () => Promise<void> | void
  onError: (message: string) => void
}

/**
 * Facebook Login ("Connect Meta") controls for the IG and FB tabs.
 * Shows only the Page name and Instagram username — never tokens.
 */
export function MetaConnectCard({ platform, onConnected, onDisconnected, onError }: Readonly<Props>) {
  const [status, setStatus] = useState<MetaAuthStatus | null>(null)
  const [disconnecting, setDisconnecting] = useState(false)
  const onConnectedRef = useRef(onConnected)
  onConnectedRef.current = onConnected

  useEffect(() => {
    let active = true
    const refresh = () => {
      api
        .getMetaAuthStatus()
        .then((res) => {
          if (active) setStatus(res)
        })
        .catch(() => {})
    }
    refresh()
    const onMsg = (ev: MessageEvent) => {
      if (ev.origin !== window.location.origin) return
      if (ev.data && typeof ev.data === "object" && ev.data.type === META_OAUTH_CONNECTED_MESSAGE) {
        refresh()
        void onConnectedRef.current()
      }
    }
    window.addEventListener("message", onMsg)
    return () => {
      active = false
      window.removeEventListener("message", onMsg)
    }
  }, [])

  async function handleDisconnect() {
    setDisconnecting(true)
    try {
      const res = await api.disconnectMeta()
      setStatus(res.status)
      await onDisconnected?.()
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err))
    } finally {
      setDisconnecting(false)
    }
  }

  if (!status) return null

  const current = status.platforms[platform]
  const igMissing = platform === "ig" && status.hasTokenFile && !current.connected

  return (
    <div
      style={{
        padding: "10px 12px",
        background: "var(--bg-inset)",
        border: current.connected ? "1px solid rgba(163, 230, 53, 0.35)" : "1px solid rgba(34, 211, 238, 0.35)",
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
        <strong style={{ color: current.connected ? "var(--accent-lime)" : "var(--ink-primary)" }}>
          {describeHeadline(status, current)}
        </strong>
        <span>{describeDetail(status, current, igMissing)}</span>
      </div>
      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={!status.hasAppCredentials}
          title={
            status.hasAppCredentials
              ? "Sign in with Facebook to connect your Page and linked Instagram account"
              : "Set META_APP_ID and META_APP_SECRET in examples/tutorial/.env first"
          }
          onClick={() => {
            window.open("/api/meta/auth/start", "meta-oauth", "width=600,height=760")
          }}
        >
          {status.hasTokenFile ? "Reconnect Meta" : "Connect Meta"}
        </button>
        {status.hasTokenFile && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={disconnecting}
            onClick={() => void handleDisconnect()}
          >
            {disconnecting ? "Disconnecting..." : "Disconnect"}
          </button>
        )}
      </div>
    </div>
  )
}

function describeHeadline(status: MetaAuthStatus, current: MetaPlatformStatus): string {
  const connectedLabel = status.pageName ? "Meta Connected · " + status.pageName : "Meta Connected"
  if (current.source === "oauth-file") return connectedLabel
  if (current.source === "env") return "Meta credentials set in .env"
  if (status.hasTokenFile) return connectedLabel
  return "Connect Meta (Facebook Login)"
}

function describeDetail(status: MetaAuthStatus, current: MetaPlatformStatus, igMissing: boolean): string {
  if (igMissing) return "No Instagram Business/Creator account is linked to this Page."
  if (current.source === "env") {
    return status.hasTokenFile
      ? "Sync is using the .env keys, which take priority over the Connect Meta login."
      : "Using INSTAGRAM_* / FACEBOOK_* values from .env."
  }
  if (current.source === "oauth-file") {
    return status.instagramUsername ? `Instagram @${status.instagramUsername}` : "Facebook Page only"
  }
  return status.hasAppCredentials
    ? `Redirect URI: ${status.redirectUri}`
    : "Add META_APP_ID & META_APP_SECRET to examples/tutorial/.env, then restart Studio."
}
