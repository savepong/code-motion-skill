import { useEffect, useRef, useState } from "react"
import { AbsoluteFill, continueRender, delayRender, staticFile, useVideoConfig } from "remotion"
import { FONT_SAMPLE, FONT_SPECS, LOGO } from "./config"
import { drawThumbnailOverlay, inferThumbnailTheme, type ThumbnailThemeName } from "./lib/thumbnailOverlay"
import { VIDEOS, type Variant } from "./videos"

const FONT_CSS = staticFile("fonts/fonts.css")

export type ThumbnailCanvasProps = {
  videoId: string
  atSec: number
  title: string
  subtitle?: string
  badge?: string
  handle?: string
  theme?: ThumbnailThemeName
  logoPath?: string
  showSafeGrid?: boolean
  aiPlatform?: string
  variant?: Variant
  width?: number
  height?: number
}

export const ThumbnailCanvas = ({
  videoId,
  atSec,
  title,
  subtitle,
  badge,
  handle,
  theme,
  logoPath,
  showSafeGrid,
  aiPlatform,
  variant = {},
}: ThumbnailCanvasProps) => {
  const { width, height } = useVideoConfig()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [handleToken] = useState(() => delayRender("Loading fonts and assets for thumbnail"))
  const [ready, setReady] = useState(false)
  const logoRef = useRef<HTMLImageElement | null>(null)

  useEffect(() => {
    const load = async () => {
      if (!document.querySelector(`link[href="${FONT_CSS}"]`)) {
        const link = document.createElement("link")
        link.rel = "stylesheet"
        link.href = FONT_CSS
        document.head.appendChild(link)
        await new Promise((resolve) => link.addEventListener("load", resolve, { once: true }))
      }
      await Promise.all(FONT_SPECS.map((spec) => document.fonts.load(spec, FONT_SAMPLE)))

      const video = VIDEOS[videoId]
      if (video?.images && Array.isArray(video.images)) {
        const loaded = (window.LOADED_IMAGES = window.LOADED_IMAGES || {})
        await Promise.all(
          video.images.map(async (src) => {
            if (!loaded[src]) {
              const img = new Image()
              img.src = staticFile(src)
              await img.decode().catch(() => null)
              loaded[src] = img
            }
          })
        )
      }

      const effectiveLogo = logoPath ?? LOGO
      if (effectiveLogo) {
        const img = new Image()
        img.src = staticFile(effectiveLogo)
        await img.decode().catch(() => null)
        if (img.naturalWidth > 0) {
          logoRef.current = img
          window.LOGO = img
        }
      }
      setReady(true)
      continueRender(handleToken)
    }
    load()
  }, [videoId, logoPath, handleToken])

  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d")
    if (!ready || !ctx) return
    const video = VIDEOS[videoId]
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, width, height)

    if (video) {
      const clampedT = Math.max(0, Math.min(video.duration, atSec))
      ctx.save()
      ctx.filter = "blur(5px) saturate(1.15)"
      video.draw(ctx, width, height, clampedT, variant)
      ctx.restore()
    } else {
      ctx.fillStyle = "#090B14"
      ctx.fillRect(0, 0, width, height)
    }

    drawThumbnailOverlay(ctx, {
      width,
      height,
      title,
      subtitle,
      badge,
      handle,
      theme: theme ?? inferThumbnailTheme(videoId),
      logo: logoRef.current,
      showSafeGrid,
      aiPlatform,
    })
  }, [ready, videoId, atSec, title, subtitle, badge, handle, theme, showSafeGrid, aiPlatform, variant, width, height])

  return (
    <AbsoluteFill>
      <canvas ref={canvasRef} width={width} height={height} style={{ width: "100%", height: "100%" }} />
    </AbsoluteFill>
  )
}
