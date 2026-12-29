import React from "react"
import type {
  LocalTtsServerStatus,
  RemotionStudioStatus,
  StudioSettings,
} from "../../../lib/types"

interface RemotionLocalTtsTabProps {
  remotion: StudioSettings["remotion"]
  setRemotion: React.Dispatch<React.SetStateAction<StudioSettings["remotion"]>>
  localTtsCfg: StudioSettings["localTts"]
  setLocalTtsCfg: React.Dispatch<React.SetStateAction<StudioSettings["localTts"]>>
  localTtsPortInput: string
  setLocalTtsPortInput: React.Dispatch<React.SetStateAction<string>>
  savedLocalTtsPort: number
  resolveValidLocalTtsPort: (raw: string, fallback: number) => number
  remotionStudio: RemotionStudioStatus
  remotionStudioBusy: boolean
  localTts: LocalTtsServerStatus
  localTtsBusy: boolean
  onStartRemotionStudio: () => Promise<void>
  onStopRemotionStudio: () => Promise<void>
  onStartLocalTts: (port?: number) => Promise<void>
  onStopLocalTts: () => Promise<void>
  onOpenVoicesTab: () => void
}

export function RemotionLocalTtsTab({
  remotion,
  setRemotion,
  localTtsCfg,
  setLocalTtsCfg,
  localTtsPortInput,
  setLocalTtsPortInput,
  savedLocalTtsPort,
  resolveValidLocalTtsPort,
  remotionStudio,
  remotionStudioBusy,
  localTts,
  localTtsBusy,
  onStartRemotionStudio,
  onStopRemotionStudio,
  onStartLocalTts,
  onStopLocalTts,
  onOpenVoicesTab,
}: RemotionLocalTtsTabProps) {
  return (
    <>
      <div className="section-card" style={{ padding: 14 }}>
        <div className="section-heading">
          <span>Remotion Live Preview &amp; Studio Server</span>
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <span
              className={`pill ${
                remotionStudio.status === "running"
                  ? "lime"
                  : remotionStudio.status === "starting"
                    ? "wave-d"
                    : ""
              }`}
            >
              {remotionStudio.status.toUpperCase()} :{remotionStudio.port}
            </span>
            {remotionStudio.status === "running" ? (
              !remotionStudio.external && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={remotionStudioBusy}
                  onClick={() => void onStopRemotionStudio()}
                >
                  Stop
                </button>
              )
            ) : (
              <button
                type="button"
                className="btn btn-lime btn-sm"
                disabled={remotionStudioBusy || remotionStudio.status === "starting"}
                onClick={() => void onStartRemotionStudio()}
              >
                Launch
              </button>
            )}
          </div>
        </div>
        <div className="form-grid">
          <div className="field">
            <label>Remotion Studio Port</label>
            <input
              className="input"
              type="number"
              min="1024"
              max="65535"
              value={remotion.studioPort}
              onChange={(e) =>
                setRemotion((p) => ({
                  ...p,
                  studioPort: Math.max(1024, Math.min(65535, Number(e.target.value) || 3003)),
                }))
              }
            />
          </div>
          <div className="field">
            <label>Default Broadcast Monitor Mode</label>
            <select
              className="select"
              value={remotion.defaultMonitorMode}
              onChange={(e) =>
                setRemotion((p) => ({
                  ...p,
                  defaultMonitorMode: e.target.value as "live" | "mp4" | "studio",
                }))
              }
            >
              <option value="live">Live Player (@remotion/player)</option>
              <option value="mp4">Rendered MP4 (falls back to Live Player)</option>
              <option value="studio">Remotion Studio Embed</option>
            </select>
          </div>
          <div className="field full">
            <label className="settings-checkbox-row">
              <input
                type="checkbox"
                checked={remotion.loopLivePreview}
                onChange={(e) =>
                  setRemotion((p) => ({ ...p, loopLivePreview: e.target.checked }))
                }
              />
              <span>Loop live `@remotion/player` preview playback by default</span>
            </label>
          </div>
        </div>
      </div>

      <div className="section-card" style={{ padding: 14 }}>
        <div className="section-heading">
          <span>Render Audio Mastering Defaults</span>
          <span style={{ fontSize: 10, color: "var(--ink-muted)" }}>
            Passed to `scripts/render.ts`
          </span>
        </div>
        <div className="form-grid">
          <div className="field">
            <label className="settings-checkbox-row">
              <input
                type="checkbox"
                checked={remotion.normalizeAudio}
                onChange={(e) =>
                  setRemotion((p) => ({ ...p, normalizeAudio: e.target.checked }))
                }
              />
              <span>Enable loudness normalization (+faststart)</span>
            </label>
          </div>
          <div className="field">
            <label>Target Loudness (LUFS)</label>
            <input
              className="input"
              type="number"
              step="0.5"
              min="-30"
              max="-5"
              disabled={!remotion.normalizeAudio}
              value={remotion.targetLufs}
              onChange={(e) =>
                setRemotion((p) => ({ ...p, targetLufs: Number(e.target.value) || -14 }))
              }
            />
          </div>
        </div>
      </div>

      <div className="section-card" style={{ padding: 14 }}>
        <div className="section-heading">
          <span>Self-Hosted Local TTS Server ($0 Unlimited)</span>
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <span
              className={`pill ${
                localTts.status === "running"
                  ? "lime"
                  : localTts.status === "starting"
                    ? "wave-d"
                    : localTts.status === "error"
                      ? "signal"
                      : ""
              }`}
            >
              {localTts.status.toUpperCase()} :{localTts.port}
              {localTts.external ? " (EXT)" : ""}
            </span>
            {localTts.status === "running" ? (
              !localTts.external && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={localTtsBusy}
                  onClick={() => void onStopLocalTts()}
                >
                  Stop
                </button>
              )
            ) : (
              <button
                type="button"
                className="btn btn-lime btn-sm"
                disabled={localTtsBusy || localTts.status === "starting"}
                onClick={() => {
                  const validPort = resolveValidLocalTtsPort(
                    localTtsPortInput,
                    savedLocalTtsPort || 8880
                  )
                  setLocalTtsCfg((p) => ({ ...p, port: validPort }))
                  setLocalTtsPortInput(String(validPort))
                  void onStartLocalTts(validPort)
                }}
              >
                Launch
              </button>
            )}
          </div>
        </div>
        <div className="form-grid">
          <div className="field">
            <label className="settings-checkbox-row">
              <input
                type="checkbox"
                checked={localTtsCfg.autoStartWithStudio}
                onChange={(e) =>
                  setLocalTtsCfg((p) => ({ ...p, autoStartWithStudio: e.target.checked }))
                }
              />
              <span>Auto-start Local TTS when Studio starts (and stop on Studio exit)</span>
            </label>
          </div>
          <div className="field">
            <label>Local TTS Port</label>
            <input
              className="input"
              type="text"
              inputMode="numeric"
              placeholder="8880"
              value={localTtsPortInput}
              onChange={(e) => {
                const nextRaw = e.target.value
                setLocalTtsPortInput(nextRaw)
                const parsed = Number(nextRaw.trim())
                if (Number.isInteger(parsed) && parsed >= 1024 && parsed <= 65535) {
                  setLocalTtsCfg((p) => ({ ...p, port: parsed }))
                }
              }}
              onBlur={() => {
                const validPort = resolveValidLocalTtsPort(
                  localTtsPortInput,
                  savedLocalTtsPort || 8880
                )
                setLocalTtsCfg((p) => ({ ...p, port: validPort }))
                setLocalTtsPortInput(String(validPort))
              }}
            />
          </div>
        </div>
        <div style={{ fontSize: 11, color: "var(--ink-muted)", marginTop: 8 }}>
          {localTts.installed ? (
            <>
              Endpoint: <code>{localTts.url}</code>
              {localTts.backends && (
                <>
                  {" · "}Backends:{" "}
                  {[
                    localTts.backends.f5_thai ? "F5-TTS-TH" : null,
                    localTts.backends.mlx_audio ? "MLX Kokoro/Qwen3" : null,
                  ]
                    .filter(Boolean)
                    .join(" + ") || "none"}
                </>
              )}
              {localTts.voices && localTts.voices.length > 0 && (
                <> · Voices: {localTts.voices.join(", ")}</>
              )}
            </>
          ) : (
            <>
              Not installed yet — run{" "}
              <code>cd examples/tutorial &amp;&amp; bash scripts/setup-local-tts.sh</code>
            </>
          )}
        </div>
        <div style={{ marginTop: 10, display: "flex", gap: 8 }}>
          <button type="button" className="btn btn-lime btn-sm" onClick={onOpenVoicesTab}>
            ● Record / Clone Your Voice →
          </button>
        </div>
        {localTts.error && (
          <div className="pill signal" style={{ marginTop: 8, padding: "6px 10px" }}>
            {localTts.error}
          </div>
        )}
        {localTts.logs.length > 0 && localTts.status !== "running" && (
          <div className="terminal-box" style={{ marginTop: 8 }}>
            {localTts.logs.slice(-10).join("\n")}
          </div>
        )}
      </div>
    </>
  )
}
