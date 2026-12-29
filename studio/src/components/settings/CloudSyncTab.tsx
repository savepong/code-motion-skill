import React from "react"
import type {
  CloudStorageProvider,
  CloudSyncConfig,
  CloudSyncStatusPayload,
} from "../../../lib/types"
import { formatBytes } from "../../utils/format"

const PROVIDER_META: Record<
  CloudStorageProvider,
  {
    label: string
    endpointPlaceholder: string
    regionPlaceholder: string
    hint: string
  }
> = {
  gdrive: {
    label: "Google Drive (OAuth 2.0 · Direct Folder Sync)",
    endpointPlaceholder: "",
    regionPlaceholder: "",
    hint: "Syncs Studio state, source code, and rendered MP4s straight to a browsable folder in your Google Drive using OAuth 2.0 (drive.file scope).",
  },
  r2: {
    label: "Cloudflare R2 (S3 API · Zero Egress)",
    endpointPlaceholder: "https://<account-id>.r2.cloudflarestorage.com",
    regionPlaceholder: "auto",
    hint: "Recommended for video & media backups. Create an R2 API Token with Object Read & Write permissions.",
  },
  s3: {
    label: "Amazon S3",
    endpointPlaceholder: "https://s3.us-east-1.amazonaws.com (optional)",
    regionPlaceholder: "us-east-1",
    hint: "Standard AWS S3 bucket. Endpoint is optional when using standard AWS regions.",
  },
  gcs: {
    label: "Google Cloud Storage (S3 Interop)",
    endpointPlaceholder: "https://storage.googleapis.com",
    regionPlaceholder: "auto",
    hint: "Create an HMAC key under Cloud Storage → Settings → Interoperability.",
  },
  "s3-custom": {
    label: "S3-Compatible (Backblaze B2 / MinIO / Spaces)",
    endpointPlaceholder: "https://s3.us-west-004.backblazeb2.com",
    regionPlaceholder: "us-west-004",
    hint: "Works with any S3-compatible provider including MinIO, Backblaze B2, DigitalOcean Spaces, and Wasabi.",
  },
  "local-mirror": {
    label: "Local Folder / Drive Mirror (iCloud / Dropbox / NAS)",
    endpointPlaceholder: "",
    regionPlaceholder: "",
    hint: "Mirrors workspace state & videos to a local synced folder (e.g. ~/Dropbox/code-motion-backup or iCloud Drive).",
  },
}

interface CloudSyncTabProps {
  cloud: CloudSyncConfig
  setCloud: React.Dispatch<React.SetStateAction<CloudSyncConfig>>
  cloudSync: CloudSyncStatusPayload
  accessKeyInput: string
  setAccessKeyInput: React.Dispatch<React.SetStateAction<string>>
  secretKeyInput: string
  setSecretKeyInput: React.Dispatch<React.SetStateAction<string>>
  gdriveClientIdInput: string
  setGdriveClientIdInput: React.Dispatch<React.SetStateAction<string>>
  gdriveClientSecretInput: string
  setGdriveClientSecretInput: React.Dispatch<React.SetStateAction<string>>
  gdriveBusy: boolean
  copiedRedirect: boolean
  saving: boolean
  testingCloud: boolean
  syncingAction: "push" | "pull" | "dry-run" | null
  testResult: { ok: boolean; message: string; latencyMs?: number } | null
  syncFeedback: { ok: boolean; text: string } | null
  onProviderChange: (nextProvider: CloudStorageProvider) => void
  onConnectGoogleDrive: () => Promise<void>
  onDisconnectGoogleDrive: () => Promise<void>
  onCopyRedirectUri: () => Promise<void>
  onClearCredentials: () => Promise<void>
  onClearGoogleDriveCredentials: () => Promise<void>
  onTestConnection: () => Promise<void>
  onCloudPush: (dryRun: boolean) => Promise<void>
  onCloudPull: () => Promise<void>
}

export function CloudSyncTab({
  cloud,
  setCloud,
  cloudSync,
  accessKeyInput,
  setAccessKeyInput,
  secretKeyInput,
  setSecretKeyInput,
  gdriveClientIdInput,
  setGdriveClientIdInput,
  gdriveClientSecretInput,
  setGdriveClientSecretInput,
  gdriveBusy,
  copiedRedirect,
  saving,
  testingCloud,
  syncingAction,
  testResult,
  syncFeedback,
  onProviderChange,
  onConnectGoogleDrive,
  onDisconnectGoogleDrive,
  onCopyRedirectUri,
  onClearCredentials,
  onClearGoogleDriveCredentials,
  onTestConnection,
  onCloudPush,
  onCloudPull,
}: CloudSyncTabProps) {
  const providerMeta = PROVIDER_META[cloud.provider]

  return (
    <>
      <div className="section-card" style={{ padding: 14 }}>
        <div className="section-heading">
          <span>Cloud Storage Provider &amp; Bucket</span>
          <label className="settings-checkbox-row" style={{ margin: 0 }}>
            <input
              type="checkbox"
              checked={cloud.enabled}
              onChange={(e) => setCloud((p) => ({ ...p, enabled: e.target.checked }))}
            />
            <span style={{ color: cloud.enabled ? "var(--accent-lime)" : "var(--ink-muted)" }}>
              {cloud.enabled ? "SYNC ENABLED" : "SYNC DISABLED"}
            </span>
          </label>
        </div>

        <div className="form-grid">
          <div className="field full">
            <label>Storage Backend</label>
            <select
              className="select"
              value={cloud.provider}
              onChange={(e) => onProviderChange(e.target.value as CloudStorageProvider)}
            >
              {(Object.keys(PROVIDER_META) as CloudStorageProvider[]).map((id) => (
                <option key={id} value={id}>
                  {PROVIDER_META[id].label}
                </option>
              ))}
            </select>
            <div style={{ fontSize: 10, color: "var(--ink-muted)", marginTop: 4 }}>
              {providerMeta.hint}
            </div>
          </div>

          {cloud.provider === "gdrive" ? (
            <>
              <div className="field">
                <label>Google Drive Folder Name / Prefix</label>
                <input
                  className="input"
                  value={cloud.prefix}
                  onChange={(e) => setCloud((p) => ({ ...p, prefix: e.target.value }))}
                  placeholder="code-motion-studio"
                />
              </div>
              <div className="field">
                <label>Max File Size (MB)</label>
                <input
                  className="input"
                  type="number"
                  min="1"
                  max="4096"
                  value={cloud.maxFileSizeMB}
                  onChange={(e) =>
                    setCloud((p) => ({
                      ...p,
                      maxFileSizeMB: Math.max(1, Number(e.target.value) || 250),
                    }))
                  }
                />
              </div>
              <div className="field full">
                <label>Target Drive Folder ID or URL (optional)</label>
                <input
                  className="input"
                  value={cloud.googleDriveFolderId ?? ""}
                  onChange={(e) =>
                    setCloud((p) => ({ ...p, googleDriveFolderId: e.target.value }))
                  }
                  placeholder="Leave blank to auto-create My Drive/<prefix>, or paste a Drive folder URL/ID"
                />
              </div>
            </>
          ) : cloud.provider === "local-mirror" ? (
            <>
              <div className="field full">
                <label>Local Synced Folder Path</label>
                <input
                  className="input"
                  value={cloud.localMirrorDir}
                  onChange={(e) => setCloud((p) => ({ ...p, localMirrorDir: e.target.value }))}
                  placeholder="~/Dropbox/code-motion-backup or ~/Library/Mobile Documents/com~apple~CloudDocs/code-motion"
                />
              </div>
              <div className="field">
                <label>Folder Prefix</label>
                <input
                  className="input"
                  value={cloud.prefix}
                  onChange={(e) => setCloud((p) => ({ ...p, prefix: e.target.value }))}
                  placeholder="code-motion-studio"
                />
              </div>
              <div className="field">
                <label>Max File Size (MB)</label>
                <input
                  className="input"
                  type="number"
                  min="1"
                  max="4096"
                  value={cloud.maxFileSizeMB}
                  onChange={(e) =>
                    setCloud((p) => ({
                      ...p,
                      maxFileSizeMB: Math.max(1, Number(e.target.value) || 250),
                    }))
                  }
                />
              </div>
            </>
          ) : (
            <>
              <div className="field">
                <label>Bucket Name</label>
                <input
                  className="input"
                  value={cloud.bucket}
                  onChange={(e) => setCloud((p) => ({ ...p, bucket: e.target.value }))}
                  placeholder="my-code-motion-media"
                />
              </div>
              <div className="field">
                <label>Region</label>
                <input
                  className="input"
                  value={cloud.region}
                  onChange={(e) => setCloud((p) => ({ ...p, region: e.target.value }))}
                  placeholder={providerMeta.regionPlaceholder}
                />
              </div>
              <div className="field full">
                <label>
                  S3 Endpoint URL {cloud.provider === "s3" ? "(optional for AWS)" : "(required)"}
                </label>
                <input
                  className="input"
                  value={cloud.endpoint}
                  onChange={(e) => setCloud((p) => ({ ...p, endpoint: e.target.value }))}
                  placeholder={providerMeta.endpointPlaceholder}
                />
              </div>
              <div className="field">
                <label>Object Key Prefix</label>
                <input
                  className="input"
                  value={cloud.prefix}
                  onChange={(e) => setCloud((p) => ({ ...p, prefix: e.target.value }))}
                  placeholder="code-motion-studio"
                />
              </div>
              <div className="field">
                <label>Public CDN Base URL (optional)</label>
                <input
                  className="input"
                  value={cloud.publicBaseUrl}
                  onChange={(e) => setCloud((p) => ({ ...p, publicBaseUrl: e.target.value }))}
                  placeholder="https://cdn.example.com"
                />
              </div>
              <div className="field">
                <label>Max File Size (MB)</label>
                <input
                  className="input"
                  type="number"
                  min="1"
                  max="4096"
                  value={cloud.maxFileSizeMB}
                  onChange={(e) =>
                    setCloud((p) => ({
                      ...p,
                      maxFileSizeMB: Math.max(1, Number(e.target.value) || 250),
                    }))
                  }
                />
              </div>
            </>
          )}
        </div>

        {cloud.provider === "gdrive" && (
          <div
            style={{
              marginTop: 12,
              paddingTop: 12,
              borderTop: "1px solid var(--border-hairline)",
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
                flexWrap: "wrap",
              }}
            >
              <div>
                <div style={{ fontSize: 11, fontWeight: 600 }}>
                  Google Drive OAuth 2.0 Connection (<code>projects/.gdrive-token.json</code>)
                </div>
                <div style={{ fontSize: 10, color: "var(--ink-muted)", marginTop: 2 }}>
                  OAuth client: <strong>{cloudSync.googleDrive.clientSource.toUpperCase()}</strong>
                  {cloudSync.googleDrive.clientIdPreview
                    ? ` (${cloudSync.googleDrive.clientIdPreview})`
                    : " — add Client ID & Secret below or in client_secrets.json"}
                </div>
              </div>
              <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                <span className={`pill ${cloudSync.googleDrive.connected ? "lime" : "amber"}`}>
                  {cloudSync.googleDrive.connected
                    ? `CONNECTED${cloudSync.googleDrive.email ? ` · ${cloudSync.googleDrive.email}` : ""}`
                    : "NOT CONNECTED"}
                </span>
                <button
                  type="button"
                  className="btn btn-lime btn-sm"
                  disabled={gdriveBusy || saving}
                  onClick={() => void onConnectGoogleDrive()}
                >
                  {cloudSync.googleDrive.connected
                    ? "Reconnect Google Drive"
                    : "Connect Google Drive"}
                </button>
                {cloudSync.googleDrive.connected && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={gdriveBusy}
                    onClick={() => void onDisconnectGoogleDrive()}
                  >
                    {gdriveBusy ? "Disconnecting..." : "Disconnect"}
                  </button>
                )}
              </div>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                flexWrap: "wrap",
                padding: "7px 10px",
                background: "var(--bg-inset)",
                border: "1px solid var(--border-hairline)",
                borderRadius: 4,
                fontSize: 11,
              }}
            >
              <span style={{ color: "var(--ink-secondary)" }}>
                Authorized Redirect URI:{" "}
                <code style={{ color: "var(--accent-cyan)" }}>
                  {cloudSync.googleDrive.redirectUri}
                </code>
              </span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => void onCopyRedirectUri()}
              >
                {copiedRedirect ? "Copied!" : "Copy URI"}
              </button>
            </div>

            <div className="form-grid">
              <div className="field">
                <label>Google OAuth Client ID (optional override)</label>
                <input
                  className="input"
                  type="text"
                  autoComplete="off"
                  value={gdriveClientIdInput}
                  onChange={(e) => setGdriveClientIdInput(e.target.value)}
                  placeholder={
                    cloudSync.googleDrive.clientIdPreview
                      ? `Using ${cloudSync.googleDrive.clientSource} (${cloudSync.googleDrive.clientIdPreview})`
                      : "xxxx.apps.googleusercontent.com"
                  }
                />
              </div>
              <div className="field">
                <label>Google OAuth Client Secret (optional override)</label>
                <div style={{ display: "flex", gap: 6 }}>
                  <input
                    className="input"
                    style={{ flex: 1 }}
                    type="password"
                    autoComplete="new-password"
                    value={gdriveClientSecretInput}
                    onChange={(e) => setGdriveClientSecretInput(e.target.value)}
                    placeholder={
                      cloudSync.googleDrive.hasClientCredentials
                        ? "•••••••••••• — leave blank to keep"
                        : "GOCSPX-..."
                    }
                  />
                  {cloudSync.googleDrive.clientSource === "secrets-file" && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={saving}
                      onClick={() => void onClearGoogleDriveCredentials()}
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {cloud.provider !== "local-mirror" && cloud.provider !== "gdrive" && (
          <div
            style={{
              marginTop: 12,
              paddingTop: 12,
              borderTop: "1px solid var(--border-hairline)",
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
                flexWrap: "wrap",
              }}
            >
              <span style={{ fontSize: 11, fontWeight: 600 }}>
                Credentials (stored locally in <code>projects/.studio-secrets.json</code> · 0600,
                never synced)
              </span>
              <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <span
                  className={`pill ${
                    cloudSync.credentials.hasAccessKey && cloudSync.credentials.hasSecretKey
                      ? "lime"
                      : "amber"
                  }`}
                >
                  {cloudSync.credentials.hasAccessKey && cloudSync.credentials.hasSecretKey
                    ? `${cloudSync.credentials.source.toUpperCase()}: ${cloudSync.credentials.accessKeyPreview}`
                    : "NO CREDENTIALS"}
                </span>
                {cloudSync.credentials.source === "secrets-file" && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={saving}
                    onClick={() => void onClearCredentials()}
                  >
                    Clear Keys
                  </button>
                )}
              </div>
            </div>

            <div className="form-grid">
              <div className="field">
                <label>Access Key ID</label>
                <input
                  className="input"
                  type="text"
                  autoComplete="off"
                  value={accessKeyInput}
                  onChange={(e) => setAccessKeyInput(e.target.value)}
                  placeholder={
                    cloudSync.credentials.accessKeyPreview
                      ? `Saved (${cloudSync.credentials.accessKeyPreview}) — leave blank to keep`
                      : "Paste Access Key ID (or set STUDIO_S3_ACCESS_KEY_ID)"
                  }
                />
              </div>
              <div className="field">
                <label>Secret Access Key</label>
                <input
                  className="input"
                  type="password"
                  autoComplete="new-password"
                  value={secretKeyInput}
                  onChange={(e) => setSecretKeyInput(e.target.value)}
                  placeholder={
                    cloudSync.credentials.hasSecretKey
                      ? "•••••••••••• — leave blank to keep"
                      : "Paste Secret Access Key (or set STUDIO_S3_SECRET_ACCESS_KEY)"
                  }
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Sync Scope & Automation */}
      <div className="section-card" style={{ padding: 14 }}>
        <div className="section-heading">
          <span>Sync Scope &amp; Automation</span>
          <span style={{ fontSize: 10, color: "var(--ink-muted)" }}>
            Incremental SHA-256 diffing · secrets always excluded
          </span>
        </div>
        <div className="form-grid">
          <label className="settings-checkbox-row">
            <input
              type="checkbox"
              checked={cloud.syncStudioState}
              onChange={(e) => setCloud((p) => ({ ...p, syncStudioState: e.target.checked }))}
            />
            <span>Sync Studio state (`.studio-data.json` pipeline, notes, metrics, costs)</span>
          </label>
          <label className="settings-checkbox-row">
            <input
              type="checkbox"
              checked={cloud.syncSourceCode}
              onChange={(e) => setCloud((p) => ({ ...p, syncSourceCode: e.target.checked }))}
            />
            <span>Sync project source (`visuals.js`, `score.js`, `timing.js`, `narration.json`)</span>
          </label>
          <label className="settings-checkbox-row">
            <input
              type="checkbox"
              checked={cloud.syncRenderedMedia}
              onChange={(e) => setCloud((p) => ({ ...p, syncRenderedMedia: e.target.checked }))}
            />
            <span>Sync rendered media (`out/*.mp4`, thumbnails, stills, audio, captions)</span>
          </label>
          <label className="settings-checkbox-row">
            <input
              type="checkbox"
              checked={cloud.autoSyncAfterRender}
              onChange={(e) => setCloud((p) => ({ ...p, autoSyncAfterRender: e.target.checked }))}
            />
            <span>Auto-push project artifacts after Render finishes</span>
          </label>
          <div className="field" style={{ maxWidth: 320, marginTop: 4 }}>
            <label htmlFor="settings-cloud-auto-pull-interval">Background Auto-Pull Interval</label>
            <select
              id="settings-cloud-auto-pull-interval"
              name="autoPullIntervalMin"
              className="select"
              value={String(cloud.autoPullIntervalMin ?? 15)}
              onChange={(e) =>
                setCloud((p) => ({ ...p, autoPullIntervalMin: Number(e.target.value) || 0 }))
              }
            >
              <option value="0">Manual pull only (Off)</option>
              <option value="5">Every 5 minutes</option>
              <option value="15">Every 15 minutes (Recommended)</option>
              <option value="30">Every 30 minutes</option>
              <option value="60">Every 60 minutes</option>
            </select>
          </div>
        </div>

        {/* Live Cloud Sync Actions */}
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 8,
            marginTop: 12,
            paddingTop: 12,
            borderTop: "1px solid var(--border-hairline)",
          }}
        >
          <button
            type="button"
            className="btn btn-sm"
            disabled={testingCloud || syncingAction !== null}
            onClick={() => void onTestConnection()}
          >
            {testingCloud ? "Testing..." : "Test Connection"}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={syncingAction !== null}
            onClick={() => void onCloudPush(true)}
          >
            {syncingAction === "dry-run" ? "Scanning..." : "Dry Run Diff"}
          </button>
          <button
            type="button"
            className="btn btn-lime btn-sm"
            disabled={syncingAction !== null}
            onClick={() => void onCloudPush(false)}
          >
            {syncingAction === "push" ? "Pushing..." : "Push Workspace ↑"}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={syncingAction !== null}
            onClick={() => void onCloudPull()}
          >
            {syncingAction === "pull" ? "Pulling..." : "Pull from Cloud ↓"}
          </button>
        </div>

        {testResult && (
          <div
            className={`settings-status-banner ${testResult.ok ? "ok" : "err"}`}
            style={{ marginTop: 10 }}
          >
            <span>
              {testResult.ok ? "✓" : "✕"} {testResult.message}
            </span>
            {testResult.latencyMs !== undefined && (
              <span style={{ opacity: 0.75 }}>{testResult.latencyMs}ms</span>
            )}
          </div>
        )}

        {syncFeedback && (
          <div
            className={`settings-status-banner ${syncFeedback.ok ? "ok" : "err"}`}
            style={{ marginTop: 8 }}
          >
            <span>
              {syncFeedback.ok ? "✓" : "✕"} {syncFeedback.text}
            </span>
          </div>
        )}
      </div>

      {/* Sync History */}
      {cloudSync.history.length > 0 && (
        <div className="section-card" style={{ padding: 14 }}>
          <div className="section-heading">
            <span>Recent Cloud Sync Activity</span>
            <span style={{ fontSize: 10, color: "var(--ink-muted)" }}>
              {Object.keys(cloudSync.syncedProjects).length} project(s) indexed
            </span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {cloudSync.history.slice(0, 6).map((h) => (
              <div key={h.id} className="sync-history-row">
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span className={`pill ${h.ok ? "lime" : "signal"}`}>
                    {h.direction.toUpperCase()}
                  </span>
                  <span style={{ fontWeight: 600 }}>{h.scope}</span>
                  <span style={{ color: "var(--ink-muted)" }}>{h.provider.toUpperCase()}</span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 11 }}>
                  <span>
                    {h.direction === "push"
                      ? `↑ ${h.uploaded} · skip ${h.skipped}`
                      : `↓ ${h.downloaded} · skip ${h.skipped}`}
                  </span>
                  <span style={{ color: "var(--accent-cyan)" }}>
                    {formatBytes(h.bytesTransferred)}
                  </span>
                  <span style={{ color: "var(--ink-muted)" }}>
                    {new Date(h.at).toLocaleTimeString()}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  )
}
