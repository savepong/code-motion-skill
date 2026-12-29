import React, { useEffect, useRef, useState } from "react"
import type { StyleMeta } from "../../lib/scanner"
import type {
  CloudStorageProvider,
  CloudSyncConfig,
  CloudSyncStatusPayload,
  IntegrationCheckItem,
  LocalTtsServerStatus,
  ProjectRecord,
  RemotionStudioStatus,
  SocialChannelPlatform,
  SocialChannelSyncState,
  StudioDataFile,
  StudioSettings,
  YouTubeChannelSummary,
} from "../../lib/types"
import { api } from "../api"
import { formatBytes } from "../utils/format"
import { ChannelHubModal } from "./ChannelHubModal"
import { VoiceCloneLab } from "./VoiceCloneLab"
import { CloudSyncTab } from "./settings/CloudSyncTab"
import { GeneralSettingsTab } from "./settings/GeneralSettingsTab"
import { IntegrationsTab } from "./settings/IntegrationsTab"
import { RemotionLocalTtsTab } from "./settings/RemotionLocalTtsTab"

export type SettingsTabId =
  | "general"
  | "channels"
  | "remotion"
  | "voices"
  | "cloud"
  | "integrations"

interface Props {
  initialTab?: SettingsTabId
  initialChannelPlatform?: SocialChannelPlatform
  settings: StudioSettings
  goals: StudioDataFile["channelGoals"]
  styles: StyleMeta[]
  projects: ProjectRecord[]
  channels: Record<SocialChannelPlatform, SocialChannelSyncState>
  youtubeChannels: YouTubeChannelSummary[]
  syncingChannels: boolean
  cloudSync: CloudSyncStatusPayload
  integrations: IntegrationCheckItem[]
  remotionStudio: RemotionStudioStatus
  remotionStudioBusy: boolean
  localTts: LocalTtsServerStatus
  localTtsBusy: boolean
  onClose: () => void
  onSaveSettings: (payload: {
    general?: Partial<StudioSettings["general"]>
    remotion?: Partial<StudioSettings["remotion"]>
    localTts?: Partial<StudioSettings["localTts"]>
    cloudSync?: Partial<CloudSyncConfig>
    goals?: Partial<StudioDataFile["channelGoals"]>
    cloudCredentials?: { accessKeyId?: string; secretAccessKey?: string; clear?: boolean }
    googleDriveCredentials?: { clientId?: string; clientSecret?: string; clear?: boolean }
    reset?: boolean
  }) => Promise<void>
  onPushCloudSync: (opts?: { projectId?: string; dryRun?: boolean }) => Promise<{
    uploaded: number
    skipped: number
    failed: number
    bytesTransferred: number
    dryRun: boolean
  }>
  onPullCloudSync: (opts?: { projectId?: string; dryRun?: boolean }) => Promise<{
    downloaded: number
    skipped: number
    failed: number
    bytesTransferred: number
    dryRun: boolean
  }>
  onStartRemotionStudio: () => Promise<void>
  onStopRemotionStudio: () => Promise<void>
  onStartLocalTts: (port?: number) => Promise<void>
  onStopLocalTts: () => Promise<void>
  onOpenCostRates: () => void
  onSyncChannel: (platform: SocialChannelPlatform, handleOrUrl?: string) => Promise<void>
  onSyncAllChannels: () => Promise<void>
  onSyncYouTubeProfile: (profileId: string) => Promise<void>
  onUpdateChannelProfile: (
    platform: SocialChannelPlatform,
    patch: { handleOrUrl?: string; followerCount?: number }
  ) => Promise<void>
  onAddChannelPost: (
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
  onLinkChannelPost: (
    platform: SocialChannelPlatform,
    externalId: string,
    projectId: string | null
  ) => Promise<void>
  onImportChannelPost: (platform: SocialChannelPlatform, externalId: string) => Promise<void>
  onSelectProject: (projectId: string) => void
  onRefreshState: () => Promise<void>
}

export function SettingsModal({
  initialTab = "general",
  initialChannelPlatform = "yt",
  settings,
  goals,
  styles,
  projects,
  channels,
  youtubeChannels,
  syncingChannels,
  cloudSync,
  integrations,
  remotionStudio,
  remotionStudioBusy,
  localTts,
  localTtsBusy,
  onClose,
  onSaveSettings,
  onPushCloudSync,
  onPullCloudSync,
  onStartRemotionStudio,
  onStopRemotionStudio,
  onStartLocalTts,
  onStopLocalTts,
  onOpenCostRates,
  onSyncChannel,
  onSyncAllChannels,
  onSyncYouTubeProfile,
  onUpdateChannelProfile,
  onAddChannelPost,
  onLinkChannelPost,
  onImportChannelPost,
  onSelectProject,
  onRefreshState,
}: Props) {
  const [tab, setTab] = useState<SettingsTabId>(initialTab)
  const [general, setGeneral] = useState({ ...settings.general })
  const [remotion, setRemotion] = useState({ ...settings.remotion })
  const [localTtsCfg, setLocalTtsCfg] = useState({ ...settings.localTts })
  const [localTtsPortInput, setLocalTtsPortInput] = useState(String(settings.localTts.port))
  const [cloud, setCloud] = useState<CloudSyncConfig>({ ...settings.cloudSync })
  const [goalForm, setGoalForm] = useState({ ...goals })
  const pendingResetSyncRef = useRef(false)
  const [accessKeyInput, setAccessKeyInput] = useState("")
  const [secretKeyInput, setSecretKeyInput] = useState("")
  const [gdriveClientIdInput, setGdriveClientIdInput] = useState("")
  const [gdriveClientSecretInput, setGdriveClientSecretInput] = useState("")
  const [gdriveBusy, setGdriveBusy] = useState(false)
  const [copiedRedirect, setCopiedRedirect] = useState(false)

  const [saving, setSaving] = useState(false)
  const [testingCloud, setTestingCloud] = useState(false)
  const [syncingAction, setSyncingAction] = useState<"push" | "pull" | "dry-run" | null>(null)
  const [testResult, setTestResult] = useState<{
    ok: boolean
    message: string
    latencyMs?: number
  } | null>(null)
  const [syncFeedback, setSyncFeedback] = useState<{ ok: boolean; text: string } | null>(null)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      if (ev.origin !== window.location.origin) return
      if (
        ev.data &&
        typeof ev.data === "object" &&
        (ev.data as { type?: string }).type === "gdrive-oauth-connected"
      ) {
        void onRefreshState()
        setSyncFeedback({
          ok: true,
          text: "Google Drive connected — ready to test or push workspace.",
        })
      }
    }
    window.addEventListener("message", onMessage)
    return () => window.removeEventListener("message", onMessage)
  }, [onRefreshState])

  useEffect(() => {
    if (!pendingResetSyncRef.current) return
    pendingResetSyncRef.current = false
    setGeneral({ ...settings.general })
    setRemotion({ ...settings.remotion })
    setLocalTtsCfg({ ...settings.localTts })
    setLocalTtsPortInput(String(settings.localTts.port))
    setCloud({ ...settings.cloudSync })
    setGoalForm({ ...goals })
  }, [settings, goals])

  const resolveValidLocalTtsPort = (raw: string, fallback: number): number => {
    const trimmed = raw.trim()
    if (!trimmed) return fallback
    const parsed = Number(trimmed)
    if (!Number.isFinite(parsed)) return fallback
    return Math.max(1024, Math.min(65535, Math.round(parsed)))
  }

  const persistCurrentSettings = async (extra?: {
    clearCredentials?: boolean
    clearGoogleDriveCredentials?: boolean
    reset?: boolean
  }) => {
    setSaving(true)
    setErr(null)
    try {
      if (extra?.reset) {
        pendingResetSyncRef.current = true
        await onSaveSettings({ reset: true })
        setAccessKeyInput("")
        setSecretKeyInput("")
        setGdriveClientIdInput("")
        setGdriveClientSecretInput("")
        return true
      }

      const validLocalTtsPort = resolveValidLocalTtsPort(
        localTtsPortInput,
        settings.localTts.port || 8880
      )
      const nextLocalTtsCfg = { ...localTtsCfg, port: validLocalTtsPort }
      setLocalTtsCfg(nextLocalTtsCfg)
      setLocalTtsPortInput(String(validLocalTtsPort))

      const hasNewCreds = Boolean(accessKeyInput.trim() || secretKeyInput.trim())
      const hasNewGdriveCreds = Boolean(
        gdriveClientIdInput.trim() || gdriveClientSecretInput.trim()
      )
      await onSaveSettings({
        general,
        remotion,
        localTts: nextLocalTtsCfg,
        cloudSync: cloud,
        goals: goalForm,
        ...(extra?.clearCredentials
          ? { cloudCredentials: { clear: true } }
          : hasNewCreds
            ? {
                cloudCredentials: {
                  accessKeyId: accessKeyInput.trim() || undefined,
                  secretAccessKey: secretKeyInput.trim() || undefined,
                },
              }
            : {}),
        ...(extra?.clearGoogleDriveCredentials
          ? { googleDriveCredentials: { clear: true } }
          : hasNewGdriveCreds
            ? {
                googleDriveCredentials: {
                  clientId: gdriveClientIdInput.trim() || undefined,
                  clientSecret: gdriveClientSecretInput.trim() || undefined,
                },
              }
            : {}),
      })
      setAccessKeyInput("")
      setSecretKeyInput("")
      setGdriveClientIdInput("")
      setGdriveClientSecretInput("")
      return true
    } catch (e) {
      pendingResetSyncRef.current = false
      setErr(e instanceof Error ? e.message : String(e))
      return false
    } finally {
      setSaving(false)
    }
  }

  const handleConnectGoogleDrive = async () => {
    setErr(null)
    if (gdriveClientIdInput.trim() || gdriveClientSecretInput.trim()) {
      const ok = await persistCurrentSettings()
      if (!ok) return
    }
    const popup = window.open(
      "/api/gdrive/auth/start",
      "studio-gdrive-oauth",
      "width=560,height=720,menubar=no,toolbar=no"
    )
    if (!popup) {
      window.location.href = "/api/gdrive/auth/start"
    }
  }

  const handleDisconnectGoogleDrive = async () => {
    setGdriveBusy(true)
    setErr(null)
    try {
      await api.disconnectGoogleDrive()
      await onRefreshState()
      setSyncFeedback({ ok: true, text: "Disconnected Google Drive OAuth token." })
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setGdriveBusy(false)
    }
  }

  const handleCopyRedirectUri = async () => {
    try {
      await navigator.clipboard.writeText(cloudSync.googleDrive.redirectUri)
      setCopiedRedirect(true)
      window.setTimeout(() => setCopiedRedirect(false), 1800)
    } catch {
      // ignore clipboard errors
    }
  }

  const handleTestConnection = async () => {
    setTestingCloud(true)
    setTestResult(null)
    setErr(null)
    try {
      if (accessKeyInput.trim() || secretKeyInput.trim()) {
        const ok = await persistCurrentSettings()
        if (!ok) return
      }
      const { result } = await api.testCloudSync(cloud)
      setTestResult({
        ok: result.ok,
        message: result.message,
        latencyMs: result.latencyMs,
      })
    } catch (e) {
      setTestResult({
        ok: false,
        message: e instanceof Error ? e.message : String(e),
      })
    } finally {
      setTestingCloud(false)
    }
  }

  const handleCloudPush = async (dryRun = false) => {
    setSyncingAction(dryRun ? "dry-run" : "push")
    setSyncFeedback(null)
    setErr(null)
    try {
      const saved = await persistCurrentSettings()
      if (!saved) return
      const res = await onPushCloudSync({ dryRun })
      setSyncFeedback({
        ok: res.failed === 0,
        text: dryRun
          ? `Dry run: ${res.uploaded} file(s) would upload (${formatBytes(res.bytesTransferred)}), ${res.skipped} already up-to-date.`
          : `Pushed ${res.uploaded} file(s) (${formatBytes(res.bytesTransferred)}), skipped ${res.skipped}${res.failed > 0 ? `, ${res.failed} failed` : ""}.`,
      })
    } catch (e) {
      setSyncFeedback({
        ok: false,
        text: e instanceof Error ? e.message : String(e),
      })
    } finally {
      setSyncingAction(null)
    }
  }

  const handleCloudPull = async () => {
    setSyncingAction("pull")
    setSyncFeedback(null)
    setErr(null)
    try {
      const saved = await persistCurrentSettings()
      if (!saved) return
      const res = await onPullCloudSync()
      setSyncFeedback({
        ok: res.failed === 0,
        text: `Pulled ${res.downloaded} file(s) (${formatBytes(res.bytesTransferred)}), skipped ${res.skipped}${res.failed > 0 ? `, ${res.failed} failed` : ""}.`,
      })
    } catch (e) {
      setSyncFeedback({
        ok: false,
        text: e instanceof Error ? e.message : String(e),
      })
    } finally {
      setSyncingAction(null)
    }
  }

  const handleProviderChange = (nextProvider: CloudStorageProvider) => {
    setCloud((prev) => ({
      ...prev,
      provider: nextProvider,
      region:
        nextProvider === "r2" || nextProvider === "gcs"
          ? "auto"
          : prev.region === "auto"
            ? "us-east-1"
            : prev.region,
      endpoint:
        nextProvider === "gcs" && !prev.endpoint
          ? "https://storage.googleapis.com"
          : nextProvider === "local-mirror" || nextProvider === "gdrive"
            ? ""
            : prev.endpoint,
    }))
    setTestResult(null)
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card settings-modal-card"
        style={{ width: "min(960px, 100%)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <div style={{ fontSize: 10, letterSpacing: "0.14em", color: "var(--accent-cyan)" }}>
              WORKSPACE CONTROL · CHANNELS, CONFIGURATION &amp; CLOUD BACKUP
            </div>
            <div
              style={{
                fontFamily: "var(--font-display)",
                fontSize: 21,
                letterSpacing: "0.04em",
              }}
            >
              STUDIO SETTINGS
            </div>
          </div>
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <span className={`pill ${cloudSync.configured ? "lime" : ""}`}>
              CLOUD {cloudSync.configured ? cloudSync.provider.toUpperCase() : "OFF"}
            </span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
              CLOSE
            </button>
          </div>
        </div>

        {/* Settings Panel Tabs */}
        <div className="settings-tabs">
          <button
            type="button"
            className={`drawer-tab ${tab === "general" ? "active" : ""}`}
            onClick={() => setTab("general")}
          >
            01 General &amp; Goals
          </button>
          <button
            type="button"
            className={`drawer-tab ${tab === "channels" ? "active" : ""}`}
            onClick={() => setTab("channels")}
          >
            02 Channels (YT·TT·IG·FB)
          </button>
          <button
            type="button"
            className={`drawer-tab ${tab === "remotion" ? "active" : ""}`}
            onClick={() => setTab("remotion")}
          >
            03 Remotion &amp; Render
          </button>
          <button
            type="button"
            className={`drawer-tab ${tab === "voices" ? "active" : ""}`}
            onClick={() => setTab("voices")}
          >
            04 Voice Clone ({localTts.voices?.length ?? 0})
          </button>
          <button
            type="button"
            className={`drawer-tab ${tab === "cloud" ? "active" : ""}`}
            onClick={() => setTab("cloud")}
          >
            05 Cloud Storage Sync
          </button>
          <button
            type="button"
            className={`drawer-tab ${tab === "integrations" ? "active" : ""}`}
            onClick={() => setTab("integrations")}
          >
            06 Integrations ({integrations.filter((i) => i.configured).length}/{integrations.length})
          </button>
        </div>

        <div className="modal-body" style={{ maxHeight: "76vh", overflowY: "auto" }}>
          {err && (
            <div className="pill signal" style={{ padding: "8px 10px" }}>
              {err}
            </div>
          )}

          {tab === "general" && (
            <GeneralSettingsTab
              general={general}
              setGeneral={setGeneral}
              goalForm={goalForm}
              setGoalForm={setGoalForm}
              styles={styles}
            />
          )}

          {tab === "channels" && (
            <ChannelHubModal
              embedded
              channels={channels}
              youtubeChannels={youtubeChannels}
              onSyncYouTubeProfile={onSyncYouTubeProfile}
              initialPlatform={initialChannelPlatform}
              projects={projects}
              syncing={syncingChannels}
              onClose={onClose}
              onSyncChannel={onSyncChannel}
              onSyncAll={onSyncAllChannels}
              onUpdateProfile={onUpdateChannelProfile}
              onAddPost={onAddChannelPost}
              onLinkPost={onLinkChannelPost}
              onImportPost={onImportChannelPost}
              onSelectProject={onSelectProject}
              onRefreshState={onRefreshState}
            />
          )}

          {tab === "remotion" && (
            <RemotionLocalTtsTab
              remotion={remotion}
              setRemotion={setRemotion}
              localTtsCfg={localTtsCfg}
              setLocalTtsCfg={setLocalTtsCfg}
              localTtsPortInput={localTtsPortInput}
              setLocalTtsPortInput={setLocalTtsPortInput}
              savedLocalTtsPort={settings.localTts.port}
              resolveValidLocalTtsPort={resolveValidLocalTtsPort}
              remotionStudio={remotionStudio}
              remotionStudioBusy={remotionStudioBusy}
              localTts={localTts}
              localTtsBusy={localTtsBusy}
              onStartRemotionStudio={onStartRemotionStudio}
              onStopRemotionStudio={onStopRemotionStudio}
              onStartLocalTts={onStartLocalTts}
              onStopLocalTts={onStopLocalTts}
              onOpenVoicesTab={() => setTab("voices")}
            />
          )}

          {tab === "voices" && (
            <VoiceCloneLab
              localTts={localTts}
              localTtsBusy={localTtsBusy}
              onStartLocalTts={onStartLocalTts}
              onStopLocalTts={onStopLocalTts}
              onRefreshState={onRefreshState}
            />
          )}

          {tab === "cloud" && (
            <CloudSyncTab
              cloud={cloud}
              setCloud={setCloud}
              cloudSync={cloudSync}
              accessKeyInput={accessKeyInput}
              setAccessKeyInput={setAccessKeyInput}
              secretKeyInput={secretKeyInput}
              setSecretKeyInput={setSecretKeyInput}
              gdriveClientIdInput={gdriveClientIdInput}
              setGdriveClientIdInput={setGdriveClientIdInput}
              gdriveClientSecretInput={gdriveClientSecretInput}
              setGdriveClientSecretInput={setGdriveClientSecretInput}
              gdriveBusy={gdriveBusy}
              copiedRedirect={copiedRedirect}
              saving={saving}
              testingCloud={testingCloud}
              syncingAction={syncingAction}
              testResult={testResult}
              syncFeedback={syncFeedback}
              onProviderChange={handleProviderChange}
              onConnectGoogleDrive={handleConnectGoogleDrive}
              onDisconnectGoogleDrive={handleDisconnectGoogleDrive}
              onCopyRedirectUri={handleCopyRedirectUri}
              onClearCredentials={async () => {
                await persistCurrentSettings({ clearCredentials: true })
              }}
              onClearGoogleDriveCredentials={async () => {
                await persistCurrentSettings({ clearGoogleDriveCredentials: true })
              }}
              onTestConnection={handleTestConnection}
              onCloudPush={handleCloudPush}
              onCloudPull={handleCloudPull}
            />
          )}

          {tab === "integrations" && (
            <IntegrationsTab
              integrations={integrations}
              onOpenCostRates={onOpenCostRates}
              onOpenChannelsTab={() => setTab("channels")}
              onClose={onClose}
            />
          )}

          {tab !== "channels" && tab !== "voices" && (
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
                paddingTop: 10,
                borderTop: "1px solid var(--border-hairline)",
              }}
            >
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={saving}
                onClick={() => void persistCurrentSettings({ reset: true })}
              >
                Reset Defaults
              </button>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" className="btn btn-ghost" onClick={onClose}>
                  Close
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={saving}
                  onClick={() => void persistCurrentSettings()}
                >
                  {saving ? "Saving..." : "Save Settings"}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
