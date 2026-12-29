import React, { useEffect, useMemo, useRef, useState } from "react"
import { Player, type PlayerRef } from "@remotion/player"
import "../../../examples/tutorial/src/videos"
import "virtual:local-projects"
import { VideoCanvas } from "../../../examples/tutorial/src/VideoCanvas"
import {
  ASPECT_PRESETS,
  FPS,
  HEIGHT,
  WIDTH,
  type AspectRatio,
} from "../../../examples/tutorial/src/config"
import type { PreviewAssetsInfo } from "../../lib/types"
import { api } from "../api"

interface RemotionPreviewProps {
  projectId: string
  defaultLoop?: boolean
  onBakeAudio?: () => void
  bakingAudio?: boolean
}

class PreviewErrorBoundary extends React.Component<
  { resetKey: string; children: React.ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidUpdate(prevProps: { resetKey: string }) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null })
    }
  }

  render() {
    if (this.state.error) {
      return (
        <div
          style={{
            padding: "24px 16px",
            textAlign: "center",
            color: "var(--accent-signal)",
            border: "1px dashed rgba(255,77,46,0.45)",
            borderRadius: 4,
            fontSize: 12,
          }}
        >
          <div style={{ fontWeight: 600, marginBottom: 6 }}>Live Canvas Preview Error</div>
          <div style={{ color: "var(--ink-secondary)", fontFamily: "var(--font-mono)", fontSize: 11 }}>
            {this.state.error.message}
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

function formatTimecode(frame: number, fps: number): string {
  const sec = Math.max(0, frame / fps)
  const mins = Math.floor(sec / 60)
  const rem = sec - mins * 60
  return `${String(mins).padStart(2, "0")}:${rem.toFixed(2).padStart(5, "0")}`
}

function inferDefaultAspect(projectId: string): AspectRatio {
  const videos = window.VIDEOS ?? {}
  if (videos[`${projectId}-vertical`]) return "9:16"
  const base = videos[projectId]
  if (base?.width && base?.height) {
    if (base.height > base.width) return "9:16"
    if (base.height === base.width) return "1:1"
  }
  return "16:9"
}

export function RemotionPreview({
  projectId,
  defaultLoop = true,
  onBakeAudio,
  bakingAudio,
}: RemotionPreviewProps) {
  const playerRef = useRef<PlayerRef>(null)
  const [aspect, setAspect] = useState<AspectRatio>(() => inferDefaultAspect(projectId))
  const [loop, setLoop] = useState(defaultLoop)
  const [currentFrame, setCurrentFrame] = useState(0)
  const [assetsInfo, setAssetsInfo] = useState<PreviewAssetsInfo | null>(null)
  const [syncingAssets, setSyncingAssets] = useState(false)

  useEffect(() => {
    setAspect(inferDefaultAspect(projectId))
    setCurrentFrame(0)
  }, [projectId])

  const videos = window.VIDEOS ?? {}
  const targetId = useMemo(() => {
    if (aspect === "9:16" && videos[`${projectId}-vertical`]) return `${projectId}-vertical`
    if (aspect === "1:1" && videos[`${projectId}-square`]) return `${projectId}-square`
    if (videos[projectId]) return projectId
    if (videos[`${projectId}-vertical`]) return `${projectId}-vertical`
    if (videos[`${projectId}-square`]) return `${projectId}-square`
    return projectId
  }, [projectId, aspect, videos])

  const video = videos[targetId] ?? videos[projectId]

  useEffect(() => {
    if (!video) return
    let cancelled = false
    const filesToCheck: string[] = [`${targetId}.wav`, `${projectId}.wav`]
    if (video.voice) filesToCheck.push(video.voice)
    if (video.music) filesToCheck.push(video.music)

    setSyncingAssets(true)
    void api
      .getPreviewAssets(projectId, filesToCheck)
      .then((info) => {
        if (!cancelled) setAssetsInfo(info)
      })
      .catch(() => {
        if (!cancelled) setAssetsInfo(null)
      })
      .finally(() => {
        if (!cancelled) setSyncingAssets(false)
      })

    return () => {
      cancelled = true
    }
  }, [projectId, targetId, video?.voice, video?.music, Boolean(video)])

  useEffect(() => {
    const player = playerRef.current
    if (!player) return
    const onFrameUpdate = (e: { detail: { frame: number } }) => {
      setCurrentFrame(e.detail.frame)
    }
    player.addEventListener("frameupdate", onFrameUpdate)
    return () => {
      player.removeEventListener("frameupdate", onFrameUpdate)
    }
  }, [targetId, aspect, Boolean(video)])

  const fps = video?.fps ?? FPS
  const durationInFrames = Math.max(1, Math.round((video?.duration ?? 5) * fps))
  const preset = ASPECT_PRESETS[aspect]
  const compositionWidth =
    aspect === "9:16"
      ? videos[`${projectId}-vertical`]?.width ?? preset.width
      : aspect === "1:1"
        ? videos[`${projectId}-square`]?.width ?? preset.width
        : video?.width ?? preset.width ?? WIDTH
  const compositionHeight =
    aspect === "9:16"
      ? videos[`${projectId}-vertical`]?.height ?? preset.height
      : aspect === "1:1"
        ? videos[`${projectId}-square`]?.height ?? preset.height
        : video?.height ?? preset.height ?? HEIGHT

  const publicFiles = assetsInfo?.publicFiles ?? {}
  const resolvedScoreWav = publicFiles[`${targetId}.wav`]
    ? `${targetId}.wav`
    : publicFiles[`${projectId}.wav`]
      ? `${projectId}.wav`
      : undefined
  const hasVoiceFile = Boolean(video?.voice && publicFiles[video.voice])
  const hasMusicFile = Boolean(video?.music && publicFiles[video.music])
  const needsScoreBake = Boolean(video?.score && !resolvedScoreWav && !syncingAssets)

  const inputProps = useMemo(
    () => ({
      id: targetId,
      withAudio: Boolean(video?.score && resolvedScoreWav),
      scoreAudio: resolvedScoreWav,
      voiceAudio: hasVoiceFile ? video?.voice : undefined,
      musicAudio: hasMusicFile ? video?.music : undefined,
      variant: {},
      width: compositionWidth,
      height: compositionHeight,
    }),
    [
      targetId,
      video?.score,
      resolvedScoreWav,
      hasVoiceFile,
      video?.voice,
      hasMusicFile,
      video?.music,
      compositionWidth,
      compositionHeight,
    ]
  )

  if (!video) {
    return (
      <div
        style={{
          padding: "28px 18px",
          textAlign: "center",
          color: "var(--ink-muted)",
          border: "1px dashed var(--border-hairline)",
          borderRadius: 4,
          fontSize: 12,
        }}
      >
        <div style={{ color: "var(--ink-secondary)", marginBottom: 6, fontWeight: 600 }}>
          Composition "{projectId}" not registered in browser bundle
        </div>
        <div>
          Ensure it is imported in <code>projects/index.ts</code> or{" "}
          <code>examples/tutorial/src/videos/index.ts</code>, then restart Studio (or run with{" "}
          <code>STUDIO_DEV=1</code>).
        </div>
      </div>
    )
  }

  const isPortrait = compositionHeight > compositionWidth
  const isSquare = compositionHeight === compositionWidth

  const seekToSec = (sec: number) => {
    const targetFrame = Math.min(durationInFrames - 1, Math.max(0, Math.round(sec * fps)))
    playerRef.current?.seekTo(targetFrame)
    setCurrentFrame(targetFrame)
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {/* Live Player Toolbar */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 8,
          flexWrap: "wrap",
          fontSize: 11,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
          {(["9:16", "16:9", "1:1"] as AspectRatio[]).map((ratio) => (
            <button
              key={ratio}
              type="button"
              className={`btn btn-sm ${aspect === ratio ? "btn-primary" : "btn-ghost"}`}
              onClick={() => setAspect(ratio)}
            >
              {ratio}
            </button>
          ))}
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => seekToSec(0)}
            title="Seek to 0.0s"
          >
            0s
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => seekToSec(3)}
            title="Seek to 3.0s hook check"
          >
            3s Hook
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => seekToSec(video.duration / 2)}
            title="Seek to midpoint"
          >
            Mid
          </button>
          <button
            type="button"
            className={`btn btn-sm ${loop ? "btn-lime" : "btn-ghost"}`}
            onClick={() => setLoop((v) => !v)}
            title="Toggle loop playback"
          >
            Loop {loop ? "ON" : "OFF"}
          </button>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: 11,
              color: "var(--accent-cyan)",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {formatTimecode(currentFrame, fps)} / {formatTimecode(durationInFrames, fps)} · F
            {currentFrame}
          </span>
          {needsScoreBake && onBakeAudio && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={bakingAudio}
              onClick={onBakeAudio}
              title="Synthesize procedural score WAV so audio plays in live preview"
            >
              {bakingAudio ? "Baking WAV..." : "Bake Score WAV"}
            </button>
          )}
        </div>
      </div>

      {/* Player Canvas Stage */}
      <div
        className="monitor-video-wrap"
        style={{
          padding: 8,
          background: "#020304",
          alignItems: "center",
        }}
      >
        <PreviewErrorBoundary resetKey={`${targetId}:${aspect}`}>
          <Player
            key={`${targetId}:${compositionWidth}x${compositionHeight}`}
            ref={playerRef}
            component={VideoCanvas}
            inputProps={inputProps}
            durationInFrames={durationInFrames}
            fps={fps}
            compositionWidth={compositionWidth}
            compositionHeight={compositionHeight}
            loop={loop}
            controls
            showVolumeControls
            allowFullscreen
            clickToPlay
            acknowledgeRemotionLicense
            style={{
              width: "100%",
              maxWidth: isPortrait ? 330 : isSquare ? 520 : "100%",
              aspectRatio: `${compositionWidth} / ${compositionHeight}`,
              maxHeight: 580,
              borderRadius: 4,
              overflow: "hidden",
            }}
          />
        </PreviewErrorBoundary>
      </div>

      {/* Audio / Composition Telemetry Strip */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 8,
          flexWrap: "wrap",
          fontSize: 10,
          color: "var(--ink-muted)",
        }}
      >
        <span>
          Comp: <code>{targetId}</code> · {compositionWidth}×{compositionHeight} @ {fps}fps (
          {durationInFrames} frames)
        </span>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <span className={`pill ${resolvedScoreWav ? "lime" : ""}`}>
            Score {resolvedScoreWav ? "READY" : video.score ? "NOT BAKED" : "NONE"}
          </span>
          {video.voice && (
            <span className={`pill ${hasVoiceFile ? "lime" : "amber"}`}>
              Voice {hasVoiceFile ? "OK" : "MISSING"}
            </span>
          )}
          {video.music && (
            <span className={`pill ${hasMusicFile ? "lime" : "amber"}`}>
              Music {hasMusicFile ? "OK" : "MISSING"}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}
