import React, { useEffect, useState } from "react"
import type {
  EngineActionId,
  ProjectRecord,
  RemotionStudioStatus,
  StudioSettings,
} from "../../../lib/types"
import { mediaUrl } from "../../api"
import { RemotionPreview } from "../RemotionPreview"

interface ReviewTabProps {
  project: ProjectRecord
  settings: StudioSettings
  remotionStudio: RemotionStudioStatus
  remotionStudioBusy: boolean
  bakingAudio: boolean
  onStartRemotionStudio: () => Promise<void>
  onStopRemotionStudio: () => Promise<void>
  onRunAction: (
    id: string,
    action: EngineActionId,
    extra?: { topic?: string; style?: string; lang?: string; series?: string; episode?: number }
  ) => Promise<void>
}

export function ReviewTab({
  project,
  settings,
  remotionStudio,
  remotionStudioBusy,
  bakingAudio,
  onStartRemotionStudio,
  onStopRemotionStudio,
  onRunAction,
}: ReviewTabProps) {
  const resolveInitialMonitorMode = (): "live" | "mp4" | "studio" => {
    const pref = settings.remotion.defaultMonitorMode
    if (pref === "mp4" && project.media.mp4s.length === 0) return "live"
    return pref
  }

  const [monitorMode, setMonitorMode] = useState<"live" | "mp4" | "studio">(resolveInitialMonitorMode)
  const [studioEmbedComp, setStudioEmbedComp] = useState<"base" | "vertical">("vertical")
  const [activeMp4Index, setActiveMp4Index] = useState(0)

  useEffect(() => {
    setActiveMp4Index(0)
    setMonitorMode(resolveInitialMonitorMode())
  }, [project.id])

  const activeMp4 = project.media.mp4s[activeMp4Index] ?? project.media.mp4s[0]
  const remotionCompId =
    studioEmbedComp === "vertical" && window.VIDEOS?.[`${project.id}-vertical`]
      ? `${project.id}-vertical`
      : project.id
  const remotionStudioDeepLink = `${remotionStudio.url}/${encodeURIComponent(remotionCompId)}`

  return (
    <div className={`project-review-grid ${monitorMode === "studio" ? "studio-full" : ""}`}>
      {/* Broadcast Video Monitor */}
      <div className="monitor-stage project-review-monitor">
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 8,
            flexWrap: "wrap",
            paddingBottom: 8,
            borderBottom: "1px solid var(--border-hairline)",
          }}
        >
          <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
            <button
              type="button"
              className={`btn btn-sm ${monitorMode === "live" ? "btn-lime" : "btn-ghost"}`}
              onClick={() => setMonitorMode("live")}
              title="Live @remotion/player canvas preview without rendering MP4"
            >
              Live Player
            </button>
            <button
              type="button"
              className={`btn btn-sm ${monitorMode === "mp4" ? "btn-primary" : "btn-ghost"}`}
              onClick={() => setMonitorMode("mp4")}
            >
              Rendered MP4 ({project.media.mp4s.length})
            </button>
            <button
              type="button"
              className={`btn btn-sm ${monitorMode === "studio" ? "btn-primary" : "btn-ghost"}`}
              onClick={() => setMonitorMode("studio")}
              title="Full Remotion Studio timeline & props inspector"
            >
              Remotion Studio
              {remotionStudio.status === "running" ? ` :${remotionStudio.port}` : ""}
            </button>
          </div>

          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {project.media.storyboard && (
              <a
                className="btn btn-ghost btn-sm"
                href={mediaUrl(project.media.storyboard)}
                target="_blank"
                rel="noreferrer"
              >
                Storyboard ↗
              </a>
            )}
            {project.media.explainer && (
              <a
                className="btn btn-ghost btn-sm"
                href={mediaUrl(project.media.explainer)}
                target="_blank"
                rel="noreferrer"
              >
                Explainer ↗
              </a>
            )}
            {remotionStudio.status === "running" && (
              <a
                className="btn btn-ghost btn-sm"
                href={remotionStudioDeepLink}
                target="_blank"
                rel="noreferrer"
              >
                Studio Tab ↗
              </a>
            )}
          </div>
        </div>

        {monitorMode === "live" && (
          <RemotionPreview
            projectId={project.id}
            defaultLoop={settings.remotion.loopLivePreview}
            bakingAudio={bakingAudio}
            onBakeAudio={() => void onRunAction(project.id, "render-audio")}
          />
        )}

        {monitorMode === "mp4" && (
          <>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
              {project.media.mp4s.length > 0 ? (
                project.media.mp4s.map((m, idx) => (
                  <button
                    key={m.relPath}
                    type="button"
                    className={`btn btn-sm ${idx === activeMp4Index ? "btn-primary" : "btn-ghost"}`}
                    onClick={() => setActiveMp4Index(idx)}
                  >
                    {m.aspect} · {m.sizeMB} MB
                  </button>
                ))
              ) : (
                <span style={{ fontSize: 11, color: "var(--ink-muted)" }}>
                  No rendered MP4 yet — switch to Live Player or run Render in Engine tab
                </span>
              )}
            </div>

            {activeMp4 ? (
              <div className="monitor-video-wrap">
                <video
                  key={activeMp4.relPath}
                  src={mediaUrl(activeMp4.relPath)}
                  controls
                  preload="metadata"
                />
              </div>
            ) : (
              <div
                style={{
                  padding: "36px 20px",
                  textAlign: "center",
                  color: "var(--ink-muted)",
                  border: "1px dashed var(--border-hairline)",
                }}
              >
                No local `.mp4` found in `{project.dirPath ?? `projects/${project.id}`}/out/`.
              </div>
            )}
          </>
        )}

        {monitorMode === "studio" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
                flexWrap: "wrap",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <span
                  className={`pill ${
                    remotionStudio.status === "running"
                      ? "lime"
                      : remotionStudio.status === "starting"
                        ? "wave-d"
                        : remotionStudio.status === "error"
                          ? "signal"
                          : ""
                  }`}
                >
                  {remotionStudio.status.toUpperCase()}
                  {remotionStudio.external ? " (EXTERNAL)" : ""}
                </span>
                <button
                  type="button"
                  className={`btn btn-sm ${studioEmbedComp === "vertical" ? "btn-primary" : "btn-ghost"}`}
                  onClick={() => setStudioEmbedComp("vertical")}
                >
                  9:16 Comp
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${studioEmbedComp === "base" ? "btn-primary" : "btn-ghost"}`}
                  onClick={() => setStudioEmbedComp("base")}
                >
                  Base Comp
                </button>
              </div>

              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {remotionStudio.status === "running" ? (
                  <>
                    <a
                      className="btn btn-lime btn-sm"
                      href={remotionStudioDeepLink}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open Full Studio ↗
                    </a>
                    {!remotionStudio.external && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={remotionStudioBusy}
                        onClick={() => void onStopRemotionStudio()}
                      >
                        Stop Server
                      </button>
                    )}
                  </>
                ) : (
                  <button
                    type="button"
                    className="btn btn-lime btn-sm"
                    disabled={remotionStudioBusy || remotionStudio.status === "starting"}
                    onClick={() => void onStartRemotionStudio()}
                  >
                    {remotionStudio.status === "starting" || remotionStudioBusy
                      ? "Starting Remotion Studio..."
                      : `Launch Remotion Studio (:${remotionStudio.port})`}
                  </button>
                )}
              </div>
            </div>

            {remotionStudio.status === "running" ? (
              <div className="remotion-embed-wrap">
                <iframe
                  key={remotionStudioDeepLink}
                  src={remotionStudioDeepLink}
                  title={`Remotion Studio — ${remotionCompId}`}
                  className="remotion-embed-frame"
                />
              </div>
            ) : (
              <div
                style={{
                  padding: "26px 18px",
                  textAlign: "center",
                  color: "var(--ink-muted)",
                  border: "1px dashed var(--border-hairline)",
                  borderRadius: 4,
                  fontSize: 12,
                }}
              >
                <div style={{ color: "var(--ink-secondary)", fontWeight: 600, marginBottom: 6 }}>
                  {remotionStudio.status === "starting"
                    ? `Booting Remotion Studio on port ${remotionStudio.port}...`
                    : "Remotion Studio is not running"}
                </div>
                <div>
                  Click <strong>Launch Remotion Studio</strong> to start{" "}
                  <code>remotion studio src/index.ts --port {remotionStudio.port}</code> with full
                  timeline scrubbing, live props editing, and hot reload.
                </div>
                {remotionStudio.error && (
                  <div style={{ color: "var(--accent-signal)", marginTop: 8 }}>
                    {remotionStudio.error}
                  </div>
                )}
              </div>
            )}

            {remotionStudio.logs.length > 0 && remotionStudio.status !== "running" && (
              <div className="terminal-box">{remotionStudio.logs.slice(-15).join("\n")}</div>
            )}
          </div>
        )}
      </div>

      {/* Right Rail: Thumbnails, Proof Stills & Narration Script */}
      <div className="project-review-aside">
        {/* Thumbnails & Proof Stills */}
        {(project.media.thumbnail || project.media.coverVertical || project.media.stills.length > 0) && (
        <div className="section-card">
          <div className="section-heading">
            <span>Thumbnails &amp; Proof Stills</span>
            {project.media.lintSheet && (
              <a
                href={mediaUrl(project.media.lintSheet)}
                target="_blank"
                rel="noreferrer"
                className="btn btn-ghost btn-sm"
              >
                Lint Contact Sheet ↗
              </a>
            )}
          </div>
          <div className="stills-strip">
            {project.media.thumbnail && (
              <a
                className="still-thumb"
                href={mediaUrl(project.media.thumbnail)}
                target="_blank"
                rel="noreferrer"
              >
                <img src={mediaUrl(project.media.thumbnail)} alt="16:9 thumbnail" />
                <span>16:9 Thumbnail</span>
              </a>
            )}
            {project.media.coverVertical && (
              <a
                className="still-thumb"
                href={mediaUrl(project.media.coverVertical)}
                target="_blank"
                rel="noreferrer"
              >
                <img src={mediaUrl(project.media.coverVertical)} alt="9:16 cover" />
                <span>9:16 Vertical Cover</span>
              </a>
            )}
            {project.media.stills.slice(0, 10).map((s) => (
              <a
                key={s.relPath}
                className="still-thumb"
                href={mediaUrl(s.relPath)}
                target="_blank"
                rel="noreferrer"
              >
                <img src={mediaUrl(s.relPath)} alt={s.name} loading="lazy" />
                <span>{s.name}</span>
              </a>
            ))}
          </div>
        </div>
      )}

      {/* Narration & Hook Beats */}
      <div className="section-card">
        <div className="section-heading">
          <span>Hook &amp; Narration Script ({project.beats.length} beats)</span>
          <span style={{ fontSize: 10, color: "var(--ink-muted)" }}>
            {project.dirPath ?? "draft-only"}
          </span>
        </div>
        {project.hookText && (
          <div className="idea-hook">
            <strong style={{ fontStyle: "normal", color: "var(--accent-cyan)" }}>
              0–3s HOOK:{" "}
            </strong>
            {project.hookText}
          </div>
        )}
        {project.beats.length > 0 ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {project.beats.map((b, i) => (
              <div
                key={i}
                style={{
                  display: "grid",
                  gridTemplateColumns: "62px 1fr",
                  gap: 10,
                  padding: "7px 10px",
                  background: "var(--bg-inset)",
                  border: "1px solid var(--border-hairline)",
                  borderRadius: 2,
                }}
              >
                <span style={{ color: "var(--accent-amber)", fontSize: 11 }}>
                  {typeof b.start === "number" ? `${b.start.toFixed(1)}s` : `B${i + 1}`}
                </span>
                <div>
                  {b.chapter && (
                    <div style={{ fontSize: 10, color: "var(--ink-muted)", textTransform: "uppercase" }}>
                      {b.chapter}
                    </div>
                  )}
                  <div style={{ fontSize: 12, color: "var(--ink-primary)" }}>{b.text}</div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div style={{ fontSize: 12, color: "var(--ink-muted)" }}>
            No narration.json beats detected yet. Add a hook &amp; notes in the Workflow tab or scaffold with <code>bun run generate</code>.
          </div>
        )}
      </div>
      </div>
    </div>
  )
}
