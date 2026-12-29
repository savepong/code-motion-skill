import { useEffect, useRef, useState } from "react"
import {
  AbsoluteFill,
  Audio,
  continueRender,
  delayRender,
  OffthreadVideo,
  Sequence,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion"
import { FONT_SAMPLE, FONT_SPECS, LOGO } from "./config"
import { type CaptionTrack, type CaptionWord, inferCaptionTheme, KineticCaptions } from "./KineticCaptions"
import { drawBrandOverlay } from "./lib/brandOverlay"
import { computeClipFrames, resolveClipOpacity } from "./lib/clips"
import {
  computeDuckedVolume,
  computeSpeechActivity,
  drawCreatorOverlays,
  resolvePresenterRect,
} from "./lib/creatorOverlay"
import { VIDEOS, type Variant } from "./videos"

const FONT_CSS = staticFile("fonts/fonts.css")

const loadedImages: Record<string, HTMLImageElement> = {}
if (typeof window !== "undefined") {
  window.LOADED_IMAGES = loadedImages
}

type Box = [number, number, number, number]

type RecordedText = { text: string; box: Box; fontSize?: number }

// For `bun run lint-stills`: records where every fillText/strokeText call lands on the canvas, in
// device pixels after the current transform, skipping text drawn nearly transparent.
const recordText = (ctx: CanvasRenderingContext2D, targetRef: { current: RecordedText[] }) => {
  const wrap =
    (draw: CanvasRenderingContext2D["fillText"]) => (text: string, x: number, y: number, maxWidth?: number) => {
      draw.call(ctx, text, x, y, maxWidth)
      if (!String(text).trim() || ctx.globalAlpha < 0.1) return
      const m = ctx.measureText(text)
      const squeeze = maxWidth !== undefined && m.width > maxWidth ? maxWidth / m.width : 1
      const tr = ctx.getTransform()
      const corners = [
        [x - m.actualBoundingBoxLeft * squeeze, y - m.actualBoundingBoxAscent],
        [x + m.actualBoundingBoxRight * squeeze, y - m.actualBoundingBoxAscent],
        [x - m.actualBoundingBoxLeft * squeeze, y + m.actualBoundingBoxDescent],
        [x + m.actualBoundingBoxRight * squeeze, y + m.actualBoundingBoxDescent],
      ].map(([px, py]) => tr.transformPoint({ x: px, y: py }))
      const xs = corners.map((c) => c.x)
      const ys = corners.map((c) => c.y)
      const box: Box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map(Math.round) as Box
      const scaleY = Math.hypot(tr.c, tr.d)
      const fontBoxH =
        typeof m.fontBoundingBoxAscent === "number" && typeof m.fontBoundingBoxDescent === "number"
          ? (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent) * scaleY
          : 0
      const cssPxMatch = /(\d+(?:\.\d+)?)px\b/i.exec(ctx.font)
      const cssFontH = cssPxMatch ? Number(cssPxMatch[1]) * scaleY : 0
      const fontSize = Math.round(Math.max(cssFontH, fontBoxH)) || undefined
      const bucket = targetRef.current
      // A stroked outline and its fill are one piece of text.
      if (!bucket.some((t) => t.text === text && t.box.every((v, i) => Math.abs(v - box[i]!) <= 2))) {
        bucket.push({ text, box, ...(fontSize ? { fontSize } : {}) })
      }
    }
  ctx.fillText = wrap(CanvasRenderingContext2D.prototype.fillText)
  ctx.strokeText = wrap(CanvasRenderingContext2D.prototype.strokeText)
}

// Loads public/<file> written by voiceover-beats / voiceover --captions / captions; null when absent.
const loadCaptions = async (file: string, fallbackLocale: string): Promise<CaptionTrack | null> => {
  try {
    const res = await fetch(staticFile(file))
    if (!res.ok) return null
    const raw = (await res.json()) as CaptionTrack | CaptionWord[]
    if (Array.isArray(raw)) {
      return { locale: fallbackLocale, words: raw }
    }
    return raw && Array.isArray(raw.words) ? raw : null
  } catch {
    return null
  }
}

const loadAssets = async (id: string) => {
  if (!document.querySelector(`link[href="${FONT_CSS}"]`)) {
    const link = document.createElement("link")
    link.rel = "stylesheet"
    link.href = FONT_CSS
    document.head.appendChild(link)
    await new Promise((resolve) => link.addEventListener("load", resolve, { once: true }))
  }
  await Promise.all(FONT_SPECS.map((spec) => document.fonts.load(spec, FONT_SAMPLE)))
  if (LOGO) {
    const logo = new Image()
    logo.src = staticFile(LOGO)
    await logo.decode().catch(() => null)
    window.LOGO = logo
  }

  // Preload custom images + optional per-video brand logo & presenter avatar image
  const video = VIDEOS[id]
  const imageSources = new Set<string>(Array.isArray(video?.images) ? video.images : [])
  if (video?.logo) {
    imageSources.add(video.logo)
  }
  if (video?.presenter?.image) {
    imageSources.add(video.presenter.image)
  }
  if (imageSources.size > 0) {
    await Promise.all(
      [...imageSources].map(async (src) => {
        if (!loadedImages[src]) {
          const img = new Image()
          img.src = staticFile(src)
          await img.decode().catch((err) => console.warn(`Failed to decode image ${src}:`, err))
          loadedImages[src] = img
        }
      })
    )
  }
  window.VIDEO_LOGO = video?.logo ? loadedImages[video.logo] ?? null : window.LOGO ?? null
}

type Props = {
  id: string
  withAudio: boolean
  voiceAudio?: string
  musicAudio?: string
  variant?: Variant
  // Score WAV in public/; defaults to `${id}.wav`. render.ts sets it for named variants.
  scoreAudio?: string
  // Caption track in public/; defaults to `${id}-captions.json`.
  captionsFile?: string
  // Optional canvas dimension overrides forwarded by Root.tsx calculateMetadata (--aspect / --square).
  width?: number
  height?: number
  // Log text positions for `bun run lint-stills`.
  lint?: boolean
  // Disable burned-in kinetic captions (e.g. --tv global mode using native multi-language YouTube CC .srt).
  disableCaptions?: boolean
  // Runtime-detected or CLI-specified AI platform id ("gemini", "claude", "codex", "cursor", ..., or "none").
  aiPlatform?: string
}

export const VideoCanvas = ({
  id,
  withAudio,
  voiceAudio,
  musicAudio,
  variant = {},
  scoreAudio,
  captionsFile,
  lint,
  disableCaptions,
  aiPlatform,
}: Props) => {
  const frame = useCurrentFrame()
  const { width, height, fps } = useVideoConfig()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [handle] = useState(() => delayRender("Loading fonts, logo, captions, and assets"))
  const [ready, setReady] = useState(false)
  const [captions, setCaptions] = useState<CaptionTrack | null>(null)
  const showCaptions =
    VIDEOS[id]!.captions !== false &&
    !disableCaptions &&
    variant?.hideCaptions !== true

  useEffect(() => {
    const video = VIDEOS[id]!
    const fallbackLocale =
      typeof variant?.lang === "string"
        ? variant.lang === "th"
          ? "th-TH"
          : variant.lang
        : video.lang === "th"
          ? "th-TH"
          : "en-US"
    const shouldLoadCaptions = showCaptions || Boolean(video.music) || Boolean(musicAudio) || Boolean(video.presenter)
    const defaultCapFile = captionsFile ?? `${id}-captions.json`
    const baseCapId = id.replace(/-(vertical|square)$/i, "")
    const track = shouldLoadCaptions
      ? loadCaptions(defaultCapFile, fallbackLocale).then((res) =>
          res ?? (baseCapId !== id && !captionsFile ? loadCaptions(`${baseCapId}-captions.json`, fallbackLocale) : null)
        )
      : Promise.resolve(null)
    Promise.all([loadAssets(id), track]).then(([, loaded]) => {
      setCaptions(loaded)
      setReady(true)
      continueRender(handle)
    })
  }, [id, handle, captionsFile, showCaptions, musicAudio, variant?.lang])

  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d")
    if (!ready || !ctx) return
    const video = VIDEOS[id]!
    const t = frame / fps
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, width, height)
    const texts: RecordedText[] | null = lint ? [] : null
    const overlays: RecordedText[] | null = lint ? [] : null
    const targetRef = texts ? { current: texts } : null
    if (targetRef) recordText(ctx, targetRef)
    try {
      video.draw(ctx, width, height, t, variant)
      if (targetRef && overlays) {
        targetRef.current = overlays
      }
      const langOverride = variant?.lang === "th" || variant?.lang === "en" ? variant.lang : video.lang
      const aiPlatformOverride =
        typeof variant?.aiPlatform === "string" || variant?.aiPlatform === false
          ? variant.aiPlatform
          : aiPlatform
      const brandLogoImg = video.logo ? loadedImages[video.logo] ?? null : null
      const resolvedBrand = drawBrandOverlay(ctx, {
        id,
        duration: video.duration,
        t,
        width,
        height,
        lang: langOverride,
        brand: video.brand,
        logoImage: brandLogoImg,
        safeMode: video.safeMode,
        aiPlatform: aiPlatformOverride,
      })

      const presenterImg = video.presenter?.image
        ? loadedImages[video.presenter.image] ?? null
        : brandLogoImg ?? window.LOGO ?? null
      const speechLevel = computeSpeechActivity(captions?.words, t)
      const creatorHandle =
        resolvedBrand.handle ||
        (video.brand && typeof video.brand === "object" && video.brand.socialHandle) ||
        undefined
      drawCreatorOverlays(ctx, {
        t,
        duration: video.duration,
        width,
        height,
        lang: resolvedBrand.lang,
        handle: creatorHandle,
        presenter: video.presenter,
        presenterImage: presenterImg,
        series: video.series,
        prompts: video.engagementPrompts,
        progressBar: video.progressBar,
        speechLevel,
        hideSeriesBadge: height > width * 1.1 && resolvedBrand.ctaActive && resolvedBrand.ctaPosition === "top-center",
      })
      if (texts && overlays) {
        const r = document.querySelector("[data-captions]")?.getBoundingClientRect()
        const capBox = r ? [r.left, r.top, r.right, r.bottom].map(Math.round) : null
        console.log("LINT " + JSON.stringify({ frame, texts, overlays, captions: capBox }))
      }
    } finally {
      if (targetRef) {
        delete (ctx as Partial<CanvasRenderingContext2D>).fillText
        delete (ctx as Partial<CanvasRenderingContext2D>).strokeText
      }
    }
  }, [id, frame, fps, ready, width, height, variant, lint, captions, aiPlatform])

  const video = VIDEOS[id]!
  const t = frame / fps
  const clips = video.clips ?? []

  // Optional foreground talking-head PiP video clip (rendered above canvas in safe zone)
  const presenter = video.presenter
  const presenterVideo = presenter?.videoSrc && presenter.mode !== "avatar" ? presenter : null
  const presenterRect = presenterVideo
    ? resolvePresenterRect(presenterVideo, width, height, t, video.duration)
    : null
  const presenterFromFrame = presenterVideo ? Math.max(0, Math.round((presenterVideo.start ?? 0) * fps)) : 0
  const presenterDurFrames = presenterVideo
    ? Math.max(1, Math.round(((presenterVideo.end ?? video.duration) - (presenterVideo.start ?? 0)) * fps))
    : 1
  const presenterStartFrom = presenterVideo ? Math.max(0, Math.round((presenterVideo.trimStart ?? 0) * fps)) : 0
  const speechLevel = computeSpeechActivity(captions?.words, t)

  return (
    <AbsoluteFill>
      {clips.map((clip, index) => {
        const { fromFrame, durationInFrames, startFromFrame } = computeClipFrames(clip, fps)
        const opacity = resolveClipOpacity(clip, t)
        const volume = clip.volume ?? 0
        return (
          <Sequence
            key={`${clip.src}-${index}-${fromFrame}`}
            from={fromFrame}
            durationInFrames={durationInFrames}
          >
            <OffthreadVideo
              src={staticFile(clip.src)}
              startFrom={startFromFrame}
              muted={volume <= 0}
              volume={volume}
              style={{
                width: "100%",
                height: "100%",
                objectFit: clip.fit ?? "cover",
                opacity,
              }}
            />
          </Sequence>
        )
      })}
      <canvas
        ref={canvasRef}
        width={width}
        height={height}
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
      />
      {presenterVideo && presenterRect?.active ? (
        <Sequence from={presenterFromFrame} durationInFrames={presenterDurFrames}>
          <div
            style={{
              position: "absolute",
              left: presenterRect.x,
              top: presenterRect.y,
              width: presenterRect.w,
              height: presenterRect.h,
              borderRadius: presenterRect.borderRadius,
              overflow: "hidden",
              border: `4px solid ${speechLevel > 0.1 ? presenterVideo.accentColor ?? "#00F0FF" : "rgba(255,255,255,0.4)"}`,
              boxShadow: "0 12px 32px rgba(0, 0, 0, 0.55)",
              opacity: presenterRect.enter,
              transform: `scale(${0.92 + presenterRect.enter * 0.08 + speechLevel * 0.025})`,
            }}
          >
            <OffthreadVideo
              src={staticFile(presenterVideo.videoSrc!)}
              startFrom={presenterStartFrom}
              muted={(presenterVideo.volume ?? 0) <= 0}
              volume={presenterVideo.volume ?? 0}
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
          </div>
        </Sequence>
      ) : null}
      {ready && showCaptions && captions ? (
        <KineticCaptions
          track={captions}
          bottom={video.captionBottom}
          safeMode={video.safeMode}
          theme={video.captionTheme ?? inferCaptionTheme(id)}
          highlightWords={video.highlightWords}
        />
      ) : null}
      {withAudio ? <Audio src={staticFile(scoreAudio ?? `${id}.wav`)} /> : null}
      {voiceAudio ? <Audio src={staticFile(voiceAudio)} /> : null}
      {musicAudio ? (
        <Audio
          src={staticFile(musicAudio)}
          volume={(f) =>
            computeDuckedVolume(captions?.words, f / fps, {
              hasVoice: Boolean(voiceAudio),
              baseVolume: video.musicVolume,
              duckVolume: video.duckVolume,
            })
          }
        />
      ) : null}
    </AbsoluteFill>
  )
}
