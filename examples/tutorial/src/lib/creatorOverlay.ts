// Pure, deterministic Creator Growth Overlays:
//  1. Audio-reactive Creator Avatar / PiP frame layout (for VideoCanvas foreground presenter)
//  2. Series Episode Badge ("EP. 01 / 05") & Final Cliffhanger ("Follow for EP. 02 ->") card
//  3. Timed Engagement Prompt Cards (Comment / Poll / Save / Like)
//  4. Retention Progress Bar with optional beat markers
//  5. Deterministic speech activity helper (drives both avatar pulse & BGM auto-ducking)

export interface CaptionTiming {
  word: string
  start: number
  end: number
}

export interface PresenterConfig {
  videoSrc?: string
  image?: string
  mode?: "video" | "avatar"
  start?: number
  end?: number
  trimStart?: number
  position?: "bottom-left" | "bottom-right" | "top-left" | "top-right"
  shape?: "circle" | "rounded"
  size?: number
  accentColor?: string
  label?: string
  volume?: number
}

export interface SeriesConfig {
  name?: string
  episode: number
  total?: number
  nextTitle?: string
  cliffhangerSec?: number
  showBadge?: boolean
}

export interface EngagementPrompt {
  type: "comment" | "save" | "poll" | "like" | "follow"
  start: number
  duration: number
  text: string
  options?: [string, string]
  position?: "top" | "bottom"
  accentColor?: string
}

export interface ProgressBarConfig {
  enabled?: boolean
  position?: "top" | "bottom"
  color?: string
  trackColor?: string
  height?: number
  markers?: number[]
}

export interface CreatorOverlayInput {
  t: number
  duration: number
  width: number
  height: number
  lang?: "en" | "th"
  handle?: string
  presenter?: PresenterConfig
  presenterImage?: HTMLImageElement | null
  series?: SeriesConfig
  prompts?: EngagementPrompt[]
  progressBar?: boolean | ProgressBarConfig
  speechLevel?: number
  /** Hide the top-left series badge while a top-center Brand CTA occupies the same region on portrait */
  hideSeriesBadge?: boolean
}

export interface PresenterRect {
  active: boolean
  x: number
  y: number
  w: number
  h: number
  borderRadius: number
  enter: number
}

const THAI_RE = /[\u0E00-\u0E7F]/

function clamp(v: number, lo = 0, hi = 1): number {
  return Math.max(lo, Math.min(hi, v))
}

function easeOutCubic(x: number): number {
  const c = clamp(x)
  return 1 - Math.pow(1 - c, 3)
}

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + rad, y)
  ctx.lineTo(x + w - rad, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad)
  ctx.lineTo(x + w, y + h - rad)
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h)
  ctx.lineTo(x + rad, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad)
  ctx.lineTo(x, y + rad)
  ctx.quadraticCurveTo(x, y, x + rad, y)
  ctx.closePath()
}

/**
 * Deterministic speech activity level (0..1) at timestamp `t`, derived from caption word timings.
 * Smooth 80ms attack and 220ms release so both avatar rings and BGM auto-ducking feel natural.
 */
export function computeSpeechActivity(words: CaptionTiming[] | undefined | null, t: number): number {
  if (!words || words.length === 0) return 0
  const attack = 0.08
  const release = 0.22
  let peak = 0

  for (let i = 0; i < words.length; i++) {
    const w = words[i]!
    if (t < w.start - attack) break
    if (t >= w.start && t <= w.end) {
      return 1
    }
    if (t >= w.start - attack && t < w.start) {
      peak = Math.max(peak, (t - (w.start - attack)) / attack)
    } else if (t > w.end && t <= w.end + release) {
      peak = Math.max(peak, 1 - (t - w.end) / release)
    }
  }
  return clamp(peak)
}

/**
 * Computes ducked BGM volume at timestamp `t` using deterministic speech activity.
 */
export function computeDuckedVolume(
  words: CaptionTiming[] | undefined | null,
  t: number,
  opts?: { baseVolume?: number; duckVolume?: number; hasVoice?: boolean }
): number {
  const base = opts?.baseVolume ?? 0.45
  const duck = opts?.duckVolume ?? 0.14
  if (!opts?.hasVoice) return base
  if (!words || words.length === 0) {
    // Voice exists without word timings: hold steady ducked bed
    return duck
  }
  const speech = computeSpeechActivity(words, t)
  return Number((base + (duck - base) * speech).toFixed(4))
}

/**
 * Resolves the safe-zone rectangle for a foreground presenter PiP video or avatar bubble.
 */
export function resolvePresenterRect(
  presenter: PresenterConfig | undefined,
  width: number,
  height: number,
  t: number,
  duration: number
): PresenterRect {
  if (!presenter) {
    return { active: false, x: 0, y: 0, w: 0, h: 0, borderRadius: 0, enter: 0 }
  }
  const start = presenter.start ?? 0
  const end = presenter.end ?? duration
  if (t < start || t > end) {
    return { active: false, x: 0, y: 0, w: 0, h: 0, borderRadius: 0, enter: 0 }
  }

  const isPortrait = height > width * 1.1
  const isSquare = !isPortrait && width <= height * 1.1
  const shortSide = Math.min(width, height)
  const frac = clamp(presenter.size ?? (isPortrait ? 0.2 : 0.19), 0.1, 0.36)
  const size = Math.round(shortSide * frac)
  const shape = presenter.shape ?? "circle"
  const w = size
  const h = shape === "circle" ? size : Math.round(size * 1.15)
  const borderRadius = shape === "circle" ? Math.round(size / 2) : Math.round(size * 0.16)

  // Keep clear of TikTok/Reels right action column and bottom handle/description zone
  const marginLeft = Math.round(width * (isPortrait ? 0.055 : 0.038))
  const marginRight = Math.round(width * (isPortrait ? 0.15 : 0.038))
  const marginTop = Math.round(height * (isPortrait ? 0.12 : isSquare ? 0.07 : 0.08))
  const marginBottom = Math.round(height * (isPortrait ? 0.28 : isSquare ? 0.13 : 0.1))

  const pos = presenter.position ?? "bottom-left"
  const x = pos.endsWith("right") ? width - marginRight - w : marginLeft
  const y = pos.startsWith("top") ? marginTop : height - marginBottom - h

  const enterIn = easeOutCubic((t - start) / 0.35)
  const enterOut = easeOutCubic((end - t) / 0.3)
  const enter = Math.min(enterIn, enterOut)

  return { active: true, x, y, w, h, borderRadius, enter }
}

const PROMPT_BADGES: Record<EngagementPrompt["type"], { icon: string; color: string; en: string; th: string }> = {
  comment: { icon: "💬", color: "#00F0FF", en: "COMMENT BELOW", th: "คอมเมนต์บอกหน่อย" },
  poll: { icon: "⚡", color: "#FFE600", en: "PICK YOUR SIDE", th: "เลือกฝั่งของคุณ" },
  save: { icon: "🔖", color: "#F59E0B", en: "SAVE FOR LATER", th: "เซฟไว้ดูทีหลัง" },
  like: { icon: "❤️", color: "#FF2E63", en: "DOUBLE TAP", th: "กดหัวใจถ้าชอบ" },
  follow: { icon: "➕", color: "#22C55E", en: "FOLLOW FOR MORE", th: "กดติดตามไว้เลย" },
}

export function formatEpisodeBadge(series: SeriesConfig, lang: "en" | "th"): string {
  const ep = String(series.episode).padStart(2, "0")
  const total = series.total ? ` / ${String(series.total).padStart(2, "0")}` : ""
  if (lang === "th") {
    return series.name ? `${series.name} · ตอนที่ ${series.episode}${series.total ? `/${series.total}` : ""}` : `EP.${ep}${total}`
  }
  return series.name ? `${series.name} · EP.${ep}${total}` : `EP.${ep}${total}`
}

export function drawCreatorOverlays(ctx: CanvasRenderingContext2D, input: CreatorOverlayInput): void {
  const { width: W, height: H, t, duration } = input
  const isPortrait = H > W * 1.1
  const isSquare = !isPortrait && W <= H * 1.1
  const lang = input.lang ?? "en"

  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalCompositeOperation = "source-over"

  // 1. Retention Progress Bar (optional)
  if (input.progressBar) {
    const cfg: ProgressBarConfig = typeof input.progressBar === "object" ? input.progressBar : { enabled: true }
    if (cfg.enabled !== false && duration > 0) {
      const progress = clamp(t / duration)
      const barH = cfg.height ?? (isPortrait ? 8 : 5)
      const pos = cfg.position ?? "top"
      const y = pos === "top" ? 0 : H - barH
      ctx.fillStyle = cfg.trackColor ?? "rgba(255, 255, 255, 0.16)"
      ctx.fillRect(0, y, W, barH)

      const grad = ctx.createLinearGradient(0, 0, W * Math.max(0.01, progress), 0)
      grad.addColorStop(0, cfg.color ?? "#00F0FF")
      grad.addColorStop(1, "#FF2E63")
      ctx.fillStyle = grad
      ctx.fillRect(0, y, W * progress, barH)

      if (cfg.markers && cfg.markers.length > 0) {
        ctx.fillStyle = "rgba(9, 11, 20, 0.85)"
        for (const m of cfg.markers) {
          if (m > 0 && m < duration) {
            ctx.fillRect(Math.round((m / duration) * W) - 1, y, 3, barH)
          }
        }
      }
    }
  }

  // 2. Series Episode Corner Pill (e.g. "EP.01 / 05")
  if (input.series && input.series.showBadge !== false && !input.hideSeriesBadge) {
    const label = formatEpisodeBadge(input.series, lang)
    const hasThai = THAI_RE.test(label)
    const fontSize = isPortrait ? 24 : isSquare ? 20 : 17
    ctx.save()
    ctx.font = hasThai
      ? `800 ${fontSize}px "Kanit", "Inter", sans-serif`
      : `800 ${fontSize}px "IBM Plex Mono", "Inter", monospace`
    const tw = ctx.measureText(label).width
    const padX = Math.round(fontSize * 0.85)
    const pillH = Math.round(fontSize * 1.9)
    const pillW = Math.min(W * 0.56, tw + padX * 2)
    const x = isPortrait ? Math.round(W * 0.045) : Math.round(W * 0.025)
    const y = isPortrait ? Math.round(H * 0.106) : Math.round(H * 0.032)

    ctx.fillStyle = "rgba(9, 11, 20, 0.78)"
    roundedRect(ctx, x, y, pillW, pillH, pillH / 2)
    ctx.fill()
    ctx.strokeStyle = "rgba(0, 240, 255, 0.55)"
    ctx.lineWidth = 1.6
    ctx.stroke()

    ctx.fillStyle = "#FFFFFF"
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"
    ctx.fillText(label, x + pillW / 2, y + pillH / 2 + 0.5, pillW - padX)
    ctx.restore()
  }

  // 3. Audio-Reactive Creator Avatar Bubble (when presenter.mode === "avatar" or image without videoSrc)
  if (input.presenter && (input.presenter.mode === "avatar" || (!input.presenter.videoSrc && input.presenter.image))) {
    const rect = resolvePresenterRect(input.presenter, W, H, t, duration)
    if (rect.active && rect.enter > 0.01) {
      const speech = clamp(input.speechLevel ?? 0)
      const pulse = speech * (0.5 + 0.5 * Math.sin(t * 16))
      const accent = input.presenter.accentColor ?? "#00F0FF"
      const cx = rect.x + rect.w / 2
      const cy = rect.y + rect.h / 2
      const scale = rect.enter * (1 + pulse * 0.045)

      ctx.save()
      ctx.globalAlpha = rect.enter
      ctx.translate(cx, cy)
      ctx.scale(scale, scale)

      // Outer audio-reactive ripple ring when speaking
      if (speech > 0.05) {
        const ringR = rect.w / 2 + 8 + pulse * 14
        ctx.strokeStyle = accent
        ctx.globalAlpha = rect.enter * (0.25 + pulse * 0.45)
        ctx.lineWidth = 3.5
        ctx.beginPath()
        ctx.arc(0, 0, ringR, 0, Math.PI * 2)
        ctx.stroke()
        ctx.globalAlpha = rect.enter
      }

      // Avatar disc / rounded box
      ctx.save()
      ctx.shadowColor = "rgba(0, 0, 0, 0.55)"
      ctx.shadowBlur = 22
      ctx.shadowOffsetY = 6
      roundedRect(ctx, -rect.w / 2, -rect.h / 2, rect.w, rect.h, rect.borderRadius)
      ctx.fillStyle = "#090B14"
      ctx.fill()
      ctx.restore()

      ctx.save()
      roundedRect(ctx, -rect.w / 2, -rect.h / 2, rect.w, rect.h, rect.borderRadius)
      ctx.clip()
      if (input.presenterImage && input.presenterImage.complete && input.presenterImage.naturalWidth > 0) {
        ctx.drawImage(input.presenterImage, -rect.w / 2, -rect.h / 2, rect.w, rect.h)
      } else {
        ctx.fillStyle = "#0F172A"
        ctx.fillRect(-rect.w / 2, -rect.h / 2, rect.w, rect.h)
        ctx.fillStyle = "#FFFFFF"
        ctx.font = `900 ${Math.round(rect.w * 0.36)}px "Archivo Black", "Inter", sans-serif`
        ctx.textAlign = "center"
        ctx.textBaseline = "middle"
        ctx.fillText("K", 0, 2)
      }
      ctx.restore()

      // Rim border
      roundedRect(ctx, -rect.w / 2, -rect.h / 2, rect.w, rect.h, rect.borderRadius)
      ctx.strokeStyle = speech > 0.1 ? accent : "rgba(255, 255, 255, 0.38)"
      ctx.lineWidth = speech > 0.1 ? 4 : 2.5
      ctx.stroke()

      // Optional creator handle pill beneath avatar
      const tag = input.presenter.label?.trim() || input.handle?.trim()
      if (tag) {
        const tagSz = Math.max(12, Math.round(rect.w * 0.125))
        ctx.font = `700 ${tagSz}px "IBM Plex Mono", "Inter", monospace`
        const tw = ctx.measureText(tag).width
        const pillW = tw + 18
        const pillH = Math.round(tagSz * 1.7)
        const py = rect.h / 2 - pillH * 0.35
        ctx.fillStyle = "rgba(9, 11, 20, 0.9)"
        roundedRect(ctx, -pillW / 2, py, pillW, pillH, pillH / 2)
        ctx.fill()
        ctx.strokeStyle = accent
        ctx.lineWidth = 1.5
        ctx.stroke()
        ctx.fillStyle = "#FFFFFF"
        ctx.textAlign = "center"
        ctx.textBaseline = "middle"
        ctx.fillText(tag, 0, py + pillH / 2 + 0.5)
      }

      ctx.restore()
    }
  }

  // 4. Timed Engagement Prompt Cards (Comment / Poll / Save / Like)
  if (input.prompts && input.prompts.length > 0) {
    for (const p of input.prompts) {
      if (t < p.start || t > p.start + p.duration) continue
      const localT = t - p.start
      const remT = p.start + p.duration - t
      const enter = Math.min(easeOutCubic(localT / 0.32), easeOutCubic(remT / 0.25))
      if (enter <= 0.01) continue

      const meta = PROMPT_BADGES[p.type] ?? PROMPT_BADGES.comment
      const accent = p.accentColor ?? meta.color
      const hasThai = THAI_RE.test(`${p.text} ${(p.options ?? []).join(" ")}`)
      const badgeLabel = lang === "th" ? meta.th : meta.en

      const maxCardW = isPortrait ? W * 0.78 : isSquare ? W * 0.74 : Math.min(640, W * 0.54)
      const headSz = isPortrait ? 30 : isSquare ? 25 : 22
      const kickerSz = isPortrait ? 18 : 15
      const padX = isPortrait ? 28 : 22
      const padY = isPortrait ? 20 : 16
      const hasPoll = Boolean(p.options && p.options.length === 2)
      const cardH = padY * 2 + kickerSz * 1.6 + headSz * 1.55 + (hasPoll ? headSz * 1.95 : 0)

      ctx.save()
      ctx.font = hasThai
        ? `800 ${headSz}px "Kanit", "Inter", sans-serif`
        : `800 ${headSz}px "Inter", sans-serif`
      const textW = ctx.measureText(p.text).width
      const cardW = Math.min(maxCardW, Math.max(isPortrait ? 460 : 340, textW + padX * 2 + 24))

      const pos = p.position ?? "top"
      const x = isPortrait ? (W - cardW) / 2 - W * 0.03 : (W - cardW) / 2
      const baseY =
        pos === "top"
          ? isPortrait
            ? Math.round(H * 0.165)
            : Math.round(H * 0.08)
          : isPortrait
            ? Math.round(H * 0.62)
            : Math.round(H * 0.72)
      const y = baseY + (1 - enter) * (pos === "top" ? -18 : 18)

      ctx.globalAlpha = enter
      ctx.shadowColor = "rgba(0, 0, 0, 0.55)"
      ctx.shadowBlur = 24
      ctx.shadowOffsetY = 8
      ctx.fillStyle = "rgba(9, 11, 20, 0.92)"
      roundedRect(ctx, x, y, cardW, cardH, 20)
      ctx.fill()

      ctx.shadowColor = "transparent"
      ctx.strokeStyle = accent
      ctx.lineWidth = 2.4
      ctx.stroke()

      // Top kicker
      ctx.font = hasThai
        ? `700 ${kickerSz}px "Kanit", "Inter", sans-serif`
        : `700 ${kickerSz}px "IBM Plex Mono", "Inter", monospace`
      ctx.fillStyle = accent
      ctx.textAlign = "left"
      ctx.textBaseline = "top"
      ctx.fillText(`${meta.icon}  ${badgeLabel}`, x + padX, y + padY)

      // Main prompt text
      ctx.font = hasThai
        ? `800 ${headSz}px "Kanit", "Inter", sans-serif`
        : `800 ${headSz}px "Inter", sans-serif`
      ctx.fillStyle = "#FFFFFF"
      ctx.fillText(p.text, x + padX, y + padY + kickerSz * 1.55, cardW - padX * 2)

      // Optional side-by-side Poll chips (A vs B)
      if (hasPoll && p.options) {
        const chipGap = 14
        const chipW = (cardW - padX * 2 - chipGap) / 2
        const chipH = Math.round(headSz * 1.45)
        const chipY = y + padY + kickerSz * 1.55 + headSz * 1.5
        const chipColors = ["#00F0FF", "#FF2E63"]

        p.options.forEach((opt, idx) => {
          const cx = x + padX + idx * (chipW + chipGap)
          ctx.fillStyle = "rgba(255, 255, 255, 0.08)"
          roundedRect(ctx, cx, chipY, chipW, chipH, 12)
          ctx.fill()
          ctx.strokeStyle = chipColors[idx]!
          ctx.lineWidth = 1.6
          ctx.stroke()

          ctx.fillStyle = "#FFFFFF"
          ctx.font = hasThai
            ? `700 ${Math.round(headSz * 0.78)}px "Kanit", "Inter", sans-serif`
            : `700 ${Math.round(headSz * 0.78)}px "Inter", sans-serif`
          ctx.textAlign = "center"
          ctx.textBaseline = "middle"
          ctx.fillText(opt, cx + chipW / 2, chipY + chipH / 2 + 1, chipW - 16)
        })
      }

      ctx.restore()
    }
  }

  // 5. Series Cliffhanger / Next Episode Teaser Card (final N seconds)
  if (input.series?.nextTitle) {
    const cliffDur = Math.min(input.series.cliffhangerSec ?? 4.5, duration * 0.4)
    const cliffStart = Math.max(0, duration - cliffDur)
    if (t >= cliffStart && t <= duration + 0.05) {
      const enter = easeOutCubic((t - cliffStart) / 0.42)
      const nextEp = String(input.series.episode + 1).padStart(2, "0")
      const handle = input.handle?.trim() || ""
      const kicker =
        lang === "th"
          ? handle
            ? `ตอนต่อไป EP.${nextEp} · กดติดตาม ${handle}`
            : `ตอนต่อไป EP.${nextEp} · กดติดตาม`
          : handle
            ? `NEXT UP: EP.${nextEp} · FOLLOW ${handle}`
            : `NEXT UP: EP.${nextEp} · FOLLOW FOR MORE`
      const headline = input.series.nextTitle
      const hasThai = THAI_RE.test(`${kicker} ${headline}`)

      const cardW = isPortrait ? W * 0.82 : isSquare ? W * 0.78 : Math.min(680, W * 0.56)
      const padX = isPortrait ? 30 : 24
      const padY = isPortrait ? 20 : 16
      const kickerSz = isPortrait ? 20 : 15
      const headSz = isPortrait ? 32 : 23
      const cardH = padY * 2 + kickerSz * 1.5 + headSz * 1.45

      const x = (W - cardW) / 2
      const y = (isPortrait ? Math.round(H * 0.59) : H - cardH - Math.round(H * 0.13)) + (1 - enter) * 24

      ctx.save()
      ctx.globalAlpha = enter
      ctx.shadowColor = "rgba(0, 0, 0, 0.58)"
      ctx.shadowBlur = 26
      ctx.shadowOffsetY = 8
      ctx.fillStyle = "rgba(9, 11, 20, 0.93)"
      roundedRect(ctx, x, y, cardW, cardH, 18)
      ctx.fill()

      ctx.shadowColor = "transparent"
      const borderGrad = ctx.createLinearGradient(x, y, x + cardW, y)
      borderGrad.addColorStop(0, "#00F0FF")
      borderGrad.addColorStop(1, "#FF2E63")
      ctx.strokeStyle = borderGrad
      ctx.lineWidth = 2.5
      ctx.stroke()

      ctx.textAlign = "left"
      ctx.textBaseline = "top"
      ctx.font = hasThai
        ? `700 ${kickerSz}px "Kanit", "Inter", sans-serif`
        : `700 ${kickerSz}px "IBM Plex Mono", "Inter", monospace`
      ctx.fillStyle = "#00F0FF"
      ctx.fillText(kicker, x + padX, y + padY, cardW - padX * 2)

      ctx.font = hasThai
        ? `800 ${headSz}px "Kanit", "Inter", sans-serif`
        : `800 ${headSz}px "Inter", sans-serif`
      ctx.fillStyle = "#FFFFFF"
      ctx.fillText(`→  ${headline}`, x + padX, y + padY + kickerSz * 1.55, cardW - padX * 2)
      ctx.restore()
    }
  }

  ctx.restore()
}
