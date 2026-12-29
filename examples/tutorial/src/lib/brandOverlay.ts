import type { BrandConfig, CtaMode, CtaPosition, SocialAccount } from "../config"
import { BRAND } from "../config"
import {
  type AiPlatformInfo,
  type AiPlatformOverride,
  detectAiPlatform,
  drawAiPlatformLogo,
} from "./aiPlatform"

const THAI_RE = /[\u0E00-\u0E7F]/
const THAI_ID_RE = /(?:^|-)th(?:$|-)|^isan-/i

export type CtaStyle = "subscribe" | "commercial"
export type SafeZoneMode = "organic" | "ad"

export interface VideoBrandOverride {
  enabled?: boolean
  lang?: "en" | "th"
  copyrightOwner?: string
  copyrightYear?: string
  copyrightText?: string
  socialHandle?: string
  platforms?: string[]
  socialAccounts?: SocialAccount[]
  ctaStyle?: CtaStyle
  ctaDurationSec?: number
  ctaHeadline?: string
  ctaSubtext?: string
  ctaButtonLabel?: string
  ctaUrl?: string
  ctaAccent?: string
  ctaPosition?: CtaPosition
  ctaMode?: CtaMode
  showCopyright?: boolean
  showCta?: boolean
  /** Optional map/imagery attribution line (e.g. from mapcast satellite renders) */
  attribution?: string
  /** Optional AI platform badge override ("gemini", "claude", "codex", "cursor", ..., "auto", or false/"none" to hide) */
  aiPlatform?: AiPlatformOverride
  /** Show or hide the AI platform logo + #buildwith<platform> badge */
  showAiPlatform?: boolean
}

export interface BrandOverlayInput {
  id: string
  duration: number
  t: number
  width: number
  height: number
  lang?: "en" | "th"
  brand?: false | VideoBrandOverride
  config?: Partial<BrandConfig>
  /** Optional per-video brand logo image (drawn inside commercial CTA card) */
  logoImage?: HTMLImageElement | null
  /** Layout safe-zone mode ("ad" keeps bottom-center CTA clear of TikTok/Reels Shop Now bars) */
  safeMode?: SafeZoneMode
  /** Runtime-detected or CLI-forwarded AI platform override */
  aiPlatform?: AiPlatformOverride
}

export interface ResolvedBrandOverlay {
  enabled: boolean
  lang: "en" | "th"
  handle: string
  ctaStyle: CtaStyle
  showCopyright: boolean
  showCta: boolean
  copyrightText: string
  attributionText: string
  showAttribution: boolean
  aiPlatform: AiPlatformInfo | null
  showAiPlatform: boolean
  ctaHeadline: string
  ctaSubtext: string
  ctaButtonLabel: string
  ctaAccent: string
  socialAccounts: SocialAccount[]
  ctaStart: number
  ctaActive: boolean
  ctaEnter: number
  ctaLocalT: number
  ctaPosition: Exclude<CtaPosition, "auto">
  ctaMode: Exclude<CtaMode, "auto">
}

function clamp(v: number, lo = 0, hi = 1): number {
  return Math.max(lo, Math.min(hi, v))
}

function easeOutCubic(x: number): number {
  const c = clamp(x)
  return 1 - Math.pow(1 - c, 3)
}

export function detectBrandLang(
  id: string,
  videoLang?: "en" | "th",
  override?: VideoBrandOverride,
  defaultLang: BrandConfig["defaultLang"] = "auto"
): "en" | "th" {
  if (override?.lang === "th" || override?.lang === "en") return override.lang
  if (videoLang === "th" || videoLang === "en") return videoLang
  if (defaultLang === "th" || defaultLang === "en") return defaultLang

  const samples = [id, override?.copyrightText, override?.copyrightOwner, override?.ctaHeadline, override?.ctaSubtext]
  if (samples.some((s) => typeof s === "string" && THAI_RE.test(s))) {
    return "th"
  }
  if (THAI_ID_RE.test(id)) {
    return "th"
  }
  return "en"
}

export function resolveBrandOverlay(input: BrandOverlayInput): ResolvedBrandOverlay {
  const base: BrandConfig = {
    ...BRAND,
    ...input.config,
  }

  const disabledByVideo = input.brand === false
  const override: VideoBrandOverride = input.brand && typeof input.brand === "object" ? input.brand : {}
  const enabled = !disabledByVideo && (override.enabled ?? base.enabled)

  const lang = detectBrandLang(input.id, input.lang, override, base.defaultLang)
  const owner = (override.copyrightOwner ?? base.copyrightOwner).trim()
  const year = (override.copyrightYear ?? base.copyrightYear).trim()
  const handle = (override.socialHandle ?? base.socialHandle).trim()
  const platforms = (override.platforms ?? base.platforms).map((p) => p.trim()).filter(Boolean)
  const socialAccounts = (override.socialAccounts ?? base.socialAccounts ?? []).filter(
    (a) => a.handle.trim().length > 0
  )

  const isPortrait = input.height > input.width * 1.1
  const isSquare = !isPortrait && input.width <= input.height * 1.1
  const requestedCtaMode: CtaMode = override.ctaMode ?? base.ctaMode ?? "auto"
  const ctaMode: Exclude<CtaMode, "auto"> =
    requestedCtaMode === "auto" ? (isPortrait ? "clean" : "multi-platform") : requestedCtaMode

  const ctaStyle: CtaStyle = override.ctaStyle ?? "subscribe"
  const isCommercial = ctaStyle === "commercial"
  const isCleanMode = !isCommercial && ctaMode === "clean"
  const ctaAccent = override.ctaAccent?.trim() || "#FF4D6D"
  const ctaButtonLabel =
    override.ctaButtonLabel?.trim() || (lang === "th" ? "ดูรายละเอียด" : "Shop Now")

  const copyrightText =
    override.copyrightText?.trim() ||
    (owner
      ? lang === "th"
        ? `© ${year} ${owner} · สงวนลิขสิทธิ์`
        : `© ${year} ${owner} · All Rights Reserved`
      : "")

  const ctaHeadline =
    override.ctaHeadline?.trim() ||
    (isCommercial
      ? lang === "th"
        ? "ข้อเสนอพิเศษเฉพาะวันนี้"
        : "Limited-Time Offer"
      : isCleanMode
        ? lang === "th"
          ? "กดติดตามเพื่อไม่พลาดตอนใหม่"
          : "Follow for More"
        : lang === "th"
          ? "กดติดตาม (Subscribe) เพื่อไม่พลาดตอนใหม่"
          : "Subscribe & Follow for More")

  // In watermark-safe clean mode (default for 9:16 portrait), never render competitor platform grids or names
  const envSocialHandle =
    typeof process !== "undefined" && process.env?.REMOTION_SOCIAL_HANDLE?.trim()
      ? process.env.REMOTION_SOCIAL_HANDLE.trim()
      : undefined
  const configSocialHandle = input.config?.socialHandle?.trim()
  const customBaseSocialHandle =
    configSocialHandle ||
    (base.socialHandle.trim() && base.socialHandle.trim() !== BRAND.socialHandle.trim()
      ? base.socialHandle.trim()
      : envSocialHandle)
  const cleanHandle =
    override.socialHandle?.trim() ||
    customBaseSocialHandle ||
    socialAccounts.find((a) => a.short.toUpperCase() === "TT")?.handle ||
    handle
  let defaultSubtext = ""
  const usePlatformGrid =
    !isCommercial &&
    !isCleanMode &&
    !override.ctaSubtext &&
    (Boolean(override.socialAccounts) || (!override.socialHandle && socialAccounts.length > 0))
  if (isCommercial) {
    defaultSubtext = override.ctaUrl?.trim() || override.socialHandle?.trim() || ""
  } else if (isCleanMode) {
    defaultSubtext = cleanHandle
  } else if (usePlatformGrid) {
    defaultSubtext = socialAccounts.map((a) => `${a.short} ${a.handle}`).join("  •  ")
  } else {
    const parts: string[] = []
    if (handle) parts.push(handle)
    if (platforms.length > 0) parts.push(platforms.join(" · "))
    defaultSubtext = parts.join("  •  ")
  }
  const ctaSubtext = override.ctaSubtext?.trim() || defaultSubtext

  const showCopyright = enabled && (override.showCopyright ?? true) && copyrightText.length > 0
  const attributionText = override.attribution?.trim() || ""
  const showAttribution = enabled && attributionText.length > 0
  const effectiveAiOverride =
    override.aiPlatform !== undefined
      ? override.aiPlatform
      : input.aiPlatform !== undefined
        ? input.aiPlatform
        : base.aiPlatform
  const aiPlatform = enabled ? detectAiPlatform({ override: effectiveAiOverride }) : null
  const showAiPlatform = enabled && (override.showAiPlatform ?? base.showAiPlatform) && aiPlatform !== null
  const showCta = enabled && (override.showCta ?? true) && (ctaHeadline.length > 0 || ctaSubtext.length > 0)

  const requestedCtaDur = Math.max(0.5, override.ctaDurationSec ?? base.ctaDurationSec)
  const safeDuration = Math.max(0, input.duration)
  // Keep frame 0 clean even on very short clips by capping CTA window at the latter half
  const effectiveCtaDur = safeDuration > 0 ? Math.min(requestedCtaDur, safeDuration * 0.5) : 0
  const ctaStart = Math.max(0, safeDuration - effectiveCtaDur)
  const ctaLocalT = input.t - ctaStart
  const ctaActive = showCta && safeDuration > 0 && input.t >= ctaStart && input.t <= safeDuration + 0.05
  const ctaEnter = ctaActive ? easeOutCubic(ctaLocalT / 0.45) : 0

  const requestedPos = override.ctaPosition ?? base.ctaPosition
  const ctaPosition: Exclude<CtaPosition, "auto"> =
    requestedPos === "auto" ? (isPortrait || isSquare ? "top-center" : "top-right") : requestedPos

  return {
    enabled,
    lang,
    handle: isCleanMode ? cleanHandle : handle,
    ctaStyle,
    showCopyright,
    showCta,
    copyrightText,
    attributionText,
    showAttribution,
    aiPlatform,
    showAiPlatform,
    ctaHeadline,
    ctaSubtext,
    ctaButtonLabel,
    ctaAccent,
    socialAccounts: usePlatformGrid ? socialAccounts : [],
    ctaStart,
    ctaActive,
    ctaEnter,
    ctaLocalT,
    ctaPosition,
    ctaMode,
  }
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number
): void {
  const r = Math.min(radius, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r)
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

function fitFontSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  baseSize: number,
  minSize: number,
  buildFont: (size: number) => string,
  maxWidth: number
): number {
  let size = baseSize
  while (size > minSize) {
    ctx.font = buildFont(size)
    if (ctx.measureText(text).width <= maxWidth) return size
    size -= 1
  }
  return minSize
}

function drawCleanFollowBadge(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, pulse: number): void {
  const r = size * 0.52
  ctx.save()
  ctx.translate(cx, cy)
  const sc = 1 + pulse * 0.05
  ctx.scale(sc, sc)
  const grad = ctx.createLinearGradient(-r, -r, r, r)
  grad.addColorStop(0, "#00F0FF")
  grad.addColorStop(1, "#6366F1")
  ctx.fillStyle = grad
  ctx.beginPath()
  ctx.arc(0, 0, r, 0, Math.PI * 2)
  ctx.fill()

  // Platform-neutral "+" follow glyph (zero competitor logo risk on TikTok/IG/FB)
  ctx.strokeStyle = "#FFFFFF"
  ctx.lineWidth = Math.max(2.2, size * 0.11)
  ctx.lineCap = "round"
  const arm = r * 0.44
  ctx.beginPath()
  ctx.moveTo(-arm, 0)
  ctx.lineTo(arm, 0)
  ctx.moveTo(0, -arm)
  ctx.lineTo(0, arm)
  ctx.stroke()
  ctx.restore()
}

function drawPlayBadge(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, pulse: number): void {
  const bw = size * 1.32
  const bh = size * 0.94
  ctx.save()
  ctx.translate(cx, cy)
  const sc = 1 + pulse * 0.05
  ctx.scale(sc, sc)
  ctx.fillStyle = "#e62117"
  roundedRectPath(ctx, -bw / 2, -bh / 2, bw, bh, bh * 0.28)
  ctx.fill()

  // Crisp white play triangle
  const tw = size * 0.34
  const th = size * 0.38
  ctx.fillStyle = "#ffffff"
  ctx.beginPath()
  ctx.moveTo(-tw * 0.42, -th / 2)
  ctx.lineTo(tw * 0.72, 0)
  ctx.lineTo(-tw * 0.42, th / 2)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

function drawBellIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, localT: number): void {
  const ring = Math.sin(localT * 13) * Math.exp(-Math.max(0, localT - 0.15) * 1.4) * 0.24
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate(ring)

  const r = size * 0.42
  ctx.fillStyle = "#fbbf24"
  ctx.strokeStyle = "#fbbf24"
  ctx.lineWidth = Math.max(1.8, size * 0.08)
  ctx.lineCap = "round"

  // Bell dome
  ctx.beginPath()
  ctx.arc(0, -r * 0.15, r * 0.72, Math.PI, 0)
  ctx.lineTo(r * 0.92, r * 0.62)
  ctx.lineTo(-r * 0.92, r * 0.62)
  ctx.closePath()
  ctx.fill()

  // Bell rim & clapper
  ctx.beginPath()
  ctx.moveTo(-r * 1.05, r * 0.64)
  ctx.lineTo(r * 1.05, r * 0.64)
  ctx.stroke()

  ctx.beginPath()
  ctx.arc(0, r * 0.88, r * 0.22, 0, Math.PI * 2)
  ctx.fill()

  // Subtle sound arcs while ringing
  const arcAlpha = clamp(Math.abs(ring) * 4.5, 0, 0.85)
  if (arcAlpha > 0.05) {
    ctx.strokeStyle = `rgba(251, 191, 36, ${arcAlpha.toFixed(2)})`
    ctx.lineWidth = Math.max(1.5, size * 0.065)
    ctx.beginPath()
    ctx.arc(0, -r * 0.15, r * 1.15, -Math.PI * 0.82, -Math.PI * 0.58)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(0, -r * 0.15, r * 1.15, -Math.PI * 0.42, -Math.PI * 0.18)
    ctx.stroke()
  }
  ctx.restore()
}

function getPlatformStyle(short: string): { accent: string; bg: string; actionEn: string; actionTh: string } {
  const key = short.trim().toUpperCase()
  if (key === "YT" || key === "YOUTUBE") {
    return { accent: "#FF2A2A", bg: "rgba(255, 0, 0, 0.16)", actionEn: "SUBSCRIBE", actionTh: "ติดตาม" }
  }
  if (key === "TT" || key === "TIKTOK") {
    return { accent: "#00F0FF", bg: "rgba(0, 240, 255, 0.14)", actionEn: "FOLLOW", actionTh: "ติดตาม" }
  }
  if (key === "IG" || key === "INSTAGRAM") {
    return { accent: "#E1306C", bg: "rgba(225, 48, 108, 0.16)", actionEn: "FOLLOW", actionTh: "ติดตาม" }
  }
  if (key === "FB" || key === "FACEBOOK") {
    return { accent: "#3B82F6", bg: "rgba(24, 119, 242, 0.18)", actionEn: "FOLLOW", actionTh: "ติดตาม" }
  }
  return { accent: "#38BDF8", bg: "rgba(56, 189, 248, 0.14)", actionEn: "FOLLOW", actionTh: "ติดตาม" }
}

function drawPlatformIcon(
  ctx: CanvasRenderingContext2D,
  short: string,
  cx: number,
  cy: number,
  size: number
): void {
  const key = short.trim().toUpperCase()
  const r = size / 2
  ctx.save()
  ctx.translate(cx, cy)

  if (key === "YT" || key === "YOUTUBE") {
    const bw = size * 1.15
    const bh = size * 0.82
    ctx.fillStyle = "#FF0000"
    roundedRectPath(ctx, -bw / 2, -bh / 2, bw, bh, bh * 0.28)
    ctx.fill()
    ctx.fillStyle = "#FFFFFF"
    ctx.beginPath()
    ctx.moveTo(-size * 0.14, -size * 0.18)
    ctx.lineTo(size * 0.24, 0)
    ctx.lineTo(-size * 0.14, size * 0.18)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
    return
  }

  if (key === "TT" || key === "TIKTOK") {
    ctx.fillStyle = "#0B0D14"
    ctx.beginPath()
    ctx.arc(0, 0, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = "#00F0FF"
    ctx.lineWidth = Math.max(1.5, size * 0.06)
    ctx.stroke()

    const drawNote = (ox: number, oy: number, color: string) => {
      ctx.save()
      ctx.translate(ox, oy)
      ctx.fillStyle = color
      ctx.strokeStyle = color
      ctx.lineWidth = Math.max(2, size * 0.1)
      ctx.lineCap = "round"
      ctx.beginPath()
      ctx.moveTo(size * 0.05, -size * 0.24)
      ctx.lineTo(size * 0.05, size * 0.16)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(-size * 0.07, size * 0.16, size * 0.13, 0, Math.PI * 2)
      ctx.fill()
      ctx.beginPath()
      ctx.arc(size * 0.2, -size * 0.18, size * 0.14, Math.PI * 0.55, Math.PI * 1.05)
      ctx.stroke()
      ctx.restore()
    }
    drawNote(-size * 0.04, -size * 0.03, "#00F0FF")
    drawNote(size * 0.04, size * 0.03, "#FF2E63")
    drawNote(0, 0, "#FFFFFF")
    ctx.restore()
    return
  }

  if (key === "IG" || key === "INSTAGRAM") {
    const grad = ctx.createLinearGradient(-r, r, r, -r)
    grad.addColorStop(0, "#FCAF45")
    grad.addColorStop(0.5, "#E1306C")
    grad.addColorStop(1, "#833AB4")
    ctx.fillStyle = grad
    roundedRectPath(ctx, -r, -r, size, size, size * 0.28)
    ctx.fill()

    ctx.strokeStyle = "#FFFFFF"
    ctx.lineWidth = Math.max(1.8, size * 0.085)
    roundedRectPath(ctx, -size * 0.3, -size * 0.3, size * 0.6, size * 0.6, size * 0.16)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(0, 0, size * 0.14, 0, Math.PI * 2)
    ctx.stroke()
    ctx.fillStyle = "#FFFFFF"
    ctx.beginPath()
    ctx.arc(size * 0.19, -size * 0.19, size * 0.045, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
    return
  }

  if (key === "FB" || key === "FACEBOOK") {
    ctx.fillStyle = "#1877F2"
    ctx.beginPath()
    ctx.arc(0, 0, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = "#FFFFFF"
    ctx.font = `900 ${Math.round(size * 0.72)}px "Inter", sans-serif`
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"
    ctx.fillText("f", 0, size * 0.04)
    ctx.restore()
    return
  }

  ctx.fillStyle = "#334155"
  ctx.beginPath()
  ctx.arc(0, 0, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = "#FFFFFF"
  ctx.font = `800 ${Math.round(size * 0.38)}px "Inter", sans-serif`
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  ctx.fillText(key.slice(0, 2), 0, 1)
  ctx.restore()
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.trim().replace(/^#/, "")
  if (clean.length === 3) {
    const r = parseInt(clean[0]! + clean[0]!, 16)
    const g = parseInt(clean[1]! + clean[1]!, 16)
    const b = parseInt(clean[2]! + clean[2]!, 16)
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return `rgba(${r}, ${g}, ${b}, ${alpha})`
    }
  } else if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16)
    const g = parseInt(clean.slice(2, 4), 16)
    const b = parseInt(clean.slice(4, 6), 16)
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return `rgba(${r}, ${g}, ${b}, ${alpha})`
    }
  }
  return `rgba(255, 255, 255, ${alpha})`
}

export function drawBrandOverlay(ctx: CanvasRenderingContext2D, input: BrandOverlayInput): ResolvedBrandOverlay {
  const resolved = resolveBrandOverlay(input)
  if (!resolved.enabled) return resolved

  const { width: W, height: H } = input
  const isPortrait = H > W * 1.1
  const isSquare = !isPortrait && W <= H * 1.1
  const marginX = isPortrait ? Math.round(W * 0.038) : isSquare ? Math.round(W * 0.028) : Math.round(W * 0.02)

  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalCompositeOperation = "source-over"
  ctx.filter = "none"

  let copyrightRect: { x: number; y: number; w: number; h: number } | null = null

  // 1. Subtle copyright watermark throughout the video
  if (resolved.showCopyright) {
    const hasThai = THAI_RE.test(resolved.copyrightText)
    const fontSize = isPortrait ? Math.round(W * 0.0155) : isSquare ? Math.round(W * 0.0165) : Math.round(H * 0.0175)
    const clampedFontSize = Math.max(11, Math.min(20, fontSize))
    const fontStr = hasThai
      ? `700 ${clampedFontSize}px "Mali", "Inter", sans-serif`
      : `600 ${clampedFontSize}px "IBM Plex Mono", "Inter", monospace`

    ctx.save()
    ctx.font = fontStr
    const textW = ctx.measureText(resolved.copyrightText).width
    const padX = Math.round(clampedFontSize * 0.85)
    const pillH = Math.round(clampedFontSize * 1.85)
    const pillW = Math.min(W - 48, textW + padX * 2)

    const x = W - marginX - pillW
    const y = isPortrait ? Math.round(H * 0.018) : H - Math.round(H * (isSquare ? 0.02 : 0.017)) - pillH
    copyrightRect = { x, y, w: pillW, h: pillH }

    ctx.fillStyle = "rgba(9, 11, 16, 0.54)"
    roundedRectPath(ctx, x, y, pillW, pillH, pillH / 2)
    ctx.fill()

    ctx.strokeStyle = "rgba(255, 255, 255, 0.16)"
    ctx.lineWidth = 1
    ctx.stroke()

    ctx.fillStyle = "rgba(244, 246, 250, 0.86)"
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"
    ctx.fillText(resolved.copyrightText, x + pillW / 2, y + pillH / 2 + 0.5)
    ctx.restore()
  }

  let attrRect: { x: number; y: number; w: number; h: number } | null = null

  // 1b. Optional map/satellite imagery attribution pill (bottom-left in 16:9 & 1:1, top-left in 9:16)
  if (resolved.showAttribution) {
    const fontSize = isPortrait ? Math.round(W * 0.0135) : isSquare ? Math.round(W * 0.0145) : Math.round(H * 0.0155)
    const clampedFontSize = Math.max(10, Math.min(16, fontSize))
    const fontStr = `600 ${clampedFontSize}px "IBM Plex Mono", "Inter", monospace`

    ctx.save()
    ctx.font = fontStr
    const maxPillW = Math.max(160, Math.round(W * (isPortrait ? 0.52 : isSquare ? 0.5 : 0.48)))
    const padX = Math.round(clampedFontSize * 0.8)
    const fitSz = fitFontSize(
      ctx,
      resolved.attributionText,
      clampedFontSize,
      9,
      (sz) => `600 ${sz}px "IBM Plex Mono", "Inter", monospace`,
      maxPillW - padX * 2
    )
    ctx.font = `600 ${fitSz}px "IBM Plex Mono", "Inter", monospace`
    const textW = ctx.measureText(resolved.attributionText).width
    const pillH = Math.round(fitSz * 1.85)
    const pillW = Math.min(maxPillW, textW + padX * 2)

    const x = marginX
    const y = isPortrait ? Math.round(H * 0.018) : H - Math.round(H * (isSquare ? 0.02 : 0.017)) - pillH
    attrRect = { x, y, w: pillW, h: pillH }

    ctx.fillStyle = "rgba(9, 11, 16, 0.54)"
    roundedRectPath(ctx, x, y, pillW, pillH, pillH / 2)
    ctx.fill()

    ctx.strokeStyle = "rgba(255, 255, 255, 0.16)"
    ctx.lineWidth = 1
    ctx.stroke()

    ctx.fillStyle = "rgba(244, 246, 250, 0.84)"
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"
    ctx.fillText(resolved.attributionText, x + pillW / 2, y + pillH / 2 + 0.5)
    ctx.restore()
  }

  let aiPillBottom = 0

  // 1c. Automatic "Build with AI Platform" logo + hashtag pill (e.g. #buildwithgemini, #buildwithclaude)
  if (resolved.showAiPlatform && resolved.aiPlatform) {
    const ai = resolved.aiPlatform
    const fontSize = isPortrait ? Math.round(W * 0.0148) : isSquare ? Math.round(W * 0.0155) : Math.round(H * 0.0168)
    const clampedFontSize = Math.max(11, Math.min(18, fontSize))
    const fontFn = (sz: number) => `600 ${sz}px "IBM Plex Mono", "Inter", monospace`

    ctx.save()
    const maxPillW = Math.max(150, Math.round(W * (isPortrait ? 0.44 : isSquare ? 0.44 : 0.36)))
    const iconSize = Math.round(clampedFontSize * 1.12)
    const padL = Math.round(clampedFontSize * 0.62)
    const gap = Math.round(clampedFontSize * 0.44)
    const padR = Math.round(clampedFontSize * 0.78)
    const fitSz = fitFontSize(ctx, ai.hashtag, clampedFontSize, 9, fontFn, maxPillW - padL - iconSize - gap - padR)

    ctx.font = fontFn(fitSz)
    const textW = ctx.measureText(ai.hashtag).width
    const pillH = Math.round(clampedFontSize * 1.85)
    const pillW = Math.min(maxPillW, Math.round(padL + iconSize + gap + textW + padR))

    let x = marginX
    let y = isPortrait ? Math.round(H * 0.018) : H - Math.round(H * (isSquare ? 0.02 : 0.017)) - pillH

    if (attrRect) {
      const besideX = attrRect.x + attrRect.w + 10
      const rightLimit = copyrightRect ? copyrightRect.x - 10 : W - marginX
      if (besideX + pillW <= rightLimit) {
        x = besideX
        y = attrRect.y
      } else if (!isPortrait) {
        x = marginX
        y = attrRect.y - pillH - 6
      } else {
        x = marginX
        y = attrRect.y + attrRect.h + 6
      }
    }
    aiPillBottom = y + pillH

    ctx.fillStyle = "rgba(9, 11, 16, 0.62)"
    roundedRectPath(ctx, x, y, pillW, pillH, pillH / 2)
    ctx.fill()

    ctx.strokeStyle = hexToRgba(ai.accent, 0.52)
    ctx.lineWidth = 1.2
    ctx.stroke()

    drawAiPlatformLogo(ctx, ai.id, x + padL + iconSize / 2, y + pillH / 2, iconSize)

    ctx.fillStyle = "rgba(248, 250, 252, 0.92)"
    ctx.textAlign = "left"
    ctx.textBaseline = "middle"
    ctx.fillText(ai.hashtag, x + padL + iconSize + gap, y + pillH / 2 + 0.5)
    ctx.restore()
  }

  // 2. Animated Subscribe / Follow CTA overlay in the final seconds
  if (resolved.ctaActive && resolved.ctaEnter > 0.005) {
    const enter = resolved.ctaEnter
    const localT = Math.max(0, resolved.ctaLocalT)
    const pulse = 0.5 + 0.5 * Math.sin(localT * 4.5)
    const headHasThai = THAI_RE.test(resolved.ctaHeadline)
    const headFontFn = (sz: number) =>
      headHasThai ? `800 ${sz}px "Kanit", "Inter", sans-serif` : `800 ${sz}px "Inter", sans-serif`

    const isAdSafe = input.safeMode === "ad"

    // Commercial ad CTA card (product/brand offer banner with optional client logo + action button)
    if (resolved.ctaStyle === "commercial") {
      const subHasThai = THAI_RE.test(resolved.ctaSubtext)
      const btnHasThai = THAI_RE.test(resolved.ctaButtonLabel)
      const padX = isPortrait ? 24 : isSquare ? 20 : 18
      const padY = isPortrait ? 18 : isSquare ? 14 : 12
      const gap = isPortrait ? 16 : isSquare ? 14 : 12
      const logoSize = isPortrait ? 56 : isSquare ? 46 : 40
      const hasLogo = Boolean(input.logoImage && input.logoImage.naturalWidth > 0)
      const cardH = isPortrait ? 104 : isSquare ? 86 : 74
      const cardW = isPortrait ? W - 64 : isSquare ? W - 80 : Math.min(760, W - 72)

      const btnFontFn = (sz: number) =>
        btnHasThai ? `700 ${sz}px "IBM Plex Sans Thai", "Kanit", sans-serif` : `800 ${sz}px "Inter", sans-serif`
      const btnText = `${resolved.ctaButtonLabel} →`
      const btnSz = isPortrait ? 22 : isSquare ? 18 : 15
      ctx.font = btnFontFn(btnSz)
      const btnPadX = isPortrait ? 24 : isSquare ? 18 : 16
      const btnW = Math.min(cardW * 0.38, ctx.measureText(btnText).width + btnPadX * 2)
      const btnH = isPortrait ? 52 : isSquare ? 44 : 38

      const leftClusterW = (hasLogo ? logoSize + gap : 0)
      const maxTextW = Math.max(120, cardW - padX * 2 - leftClusterW - btnW - gap)
      const subFontFn = (sz: number) =>
        subHasThai
          ? `600 ${sz}px "IBM Plex Sans Thai", "Kanit", sans-serif`
          : `600 ${sz}px "IBM Plex Mono", "Inter", monospace`

      const headSz = fitFontSize(ctx, resolved.ctaHeadline, isPortrait ? 28 : isSquare ? 23 : 19, 13, headFontFn, maxTextW)
      const subSz = fitFontSize(ctx, resolved.ctaSubtext, isPortrait ? 19 : isSquare ? 15 : 13, 10, subFontFn, maxTextW)

      const edgePadX = isPortrait ? 32 : isSquare ? 40 : 28
      let x = W - edgePadX - cardW
      const portraitMinTopY = aiPillBottom > 0 ? aiPillBottom + 8 : 0
      let y = isPortrait ? Math.max(Math.round(H * 0.055), portraitMinTopY) : isSquare ? Math.round(H * 0.032) : 22
      const slideDir = resolved.ctaPosition === "bottom-center" ? 1 : -1

      if (resolved.ctaPosition === "top-center") {
        x = (W - cardW) / 2
      } else if (resolved.ctaPosition === "bottom-center") {
        x = (W - cardW) / 2
        const bottomOffset = isPortrait
          ? Math.round(H * (isAdSafe ? 0.31 : 0.2))
          : isSquare
            ? Math.round(H * (isAdSafe ? 0.17 : 0.12))
            : Math.round(H * (isAdSafe ? 0.14 : 0.08))
        y = H - bottomOffset - cardH
      }
      y += (1 - enter) * 20 * slideDir

      ctx.save()
      ctx.globalAlpha = enter
      ctx.shadowColor = "rgba(0, 0, 0, 0.52)"
      ctx.shadowBlur = isPortrait ? 28 : 20
      ctx.shadowOffsetY = 8

      ctx.fillStyle = "rgba(10, 12, 20, 0.92)"
      roundedRectPath(ctx, x, y, cardW, cardH, isPortrait ? 22 : 16)
      ctx.fill()

      ctx.shadowColor = "transparent"
      ctx.shadowBlur = 0
      ctx.shadowOffsetY = 0
      ctx.strokeStyle = resolved.ctaAccent
      ctx.lineWidth = isPortrait ? 2.2 : 1.8
      ctx.stroke()

      if (hasLogo && input.logoImage) {
        const lx = x + padX
        const ly = y + (cardH - logoSize) / 2
        ctx.save()
        roundedRectPath(ctx, lx, ly, logoSize, logoSize, 12)
        ctx.clip()
        ctx.fillStyle = "rgba(255, 255, 255, 0.08)"
        ctx.fillRect(lx, ly, logoSize, logoSize)
        const scale = Math.min(logoSize / input.logoImage.naturalWidth, logoSize / input.logoImage.naturalHeight)
        const dw = input.logoImage.naturalWidth * scale
        const dh = input.logoImage.naturalHeight * scale
        ctx.drawImage(input.logoImage, lx + (logoSize - dw) / 2, ly + (logoSize - dh) / 2, dw, dh)
        ctx.restore()
      }

      const textX = x + padX + leftClusterW
      ctx.textAlign = "left"
      ctx.textBaseline = "middle"
      if (resolved.ctaSubtext) {
        ctx.font = headFontFn(headSz)
        ctx.fillStyle = "#FFFFFF"
        ctx.fillText(resolved.ctaHeadline, textX, y + cardH * 0.37, maxTextW)
        ctx.font = subFontFn(subSz)
        ctx.fillStyle = "#CBD5E1"
        ctx.fillText(resolved.ctaSubtext, textX, y + cardH * 0.7, maxTextW)
      } else {
        ctx.font = headFontFn(headSz)
        ctx.fillStyle = "#FFFFFF"
        ctx.fillText(resolved.ctaHeadline, textX, y + cardH / 2, maxTextW)
      }

      // Action button with subtle pulse & shine sweep
      const bx = x + cardW - padX - btnW
      const by = y + (cardH - btnH) / 2
      const btnScale = 1 + pulse * 0.03
      ctx.save()
      ctx.translate(bx + btnW / 2, by + btnH / 2)
      ctx.scale(btnScale, btnScale)
      ctx.fillStyle = resolved.ctaAccent
      roundedRectPath(ctx, -btnW / 2, -btnH / 2, btnW, btnH, btnH / 2)
      ctx.fill()

      // Moving specular highlight across CTA button
      ctx.save()
      roundedRectPath(ctx, -btnW / 2, -btnH / 2, btnW, btnH, btnH / 2)
      ctx.clip()
      const sweepPos = ((localT * 0.75) % 1.4) - 0.2
      const sx = -btnW / 2 + sweepPos * btnW
      const shine = ctx.createLinearGradient(sx - 28, -btnH / 2, sx + 28, btnH / 2)
      shine.addColorStop(0, "rgba(255,255,255,0)")
      shine.addColorStop(0.5, "rgba(255,255,255,0.28)")
      shine.addColorStop(1, "rgba(255,255,255,0)")
      ctx.fillStyle = shine
      ctx.fillRect(-btnW / 2, -btnH / 2, btnW, btnH)
      ctx.restore()

      const fittedBtnSz = fitFontSize(ctx, btnText, btnSz, 11, btnFontFn, btnW - 18)
      ctx.font = btnFontFn(fittedBtnSz)
      ctx.fillStyle = "#FFFFFF"
      ctx.textAlign = "center"
      ctx.textBaseline = "middle"
      ctx.fillText(btnText, 0, 1)
      ctx.restore()

      ctx.restore()
    } else if (resolved.socialAccounts.length > 0) {
      const accounts = resolved.socialAccounts
      const cols = accounts.length === 1 ? 1 : 2
      const rows = Math.ceil(accounts.length / cols)
      const padX = isPortrait ? 24 : isSquare ? 20 : 18
      const padY = isPortrait ? 18 : isSquare ? 15 : 13
      const cardGap = isPortrait ? 14 : isSquare ? 12 : 10
      const headerH = isPortrait ? 46 : isSquare ? 38 : 32
      const tileH = isPortrait ? 62 : isSquare ? 52 : 44

      const panelW = isPortrait ? W - 64 : isSquare ? W - 80 : Math.min(820, W - 72)
      const panelH = padY * 2 + headerH + 12 + rows * tileH + (rows - 1) * cardGap
      const tileW = (panelW - padX * 2 - (cols - 1) * cardGap) / cols

      const edgePadX = isPortrait ? 32 : isSquare ? 40 : 28
      let x = W - edgePadX - panelW
      const portraitMinTopY = aiPillBottom > 0 ? aiPillBottom + 8 : 0
      let y = isPortrait ? Math.max(Math.round(H * 0.048), portraitMinTopY) : isSquare ? Math.round(H * 0.028) : 20
      const slideDir = resolved.ctaPosition === "bottom-center" ? 1 : -1

      if (resolved.ctaPosition === "top-center") {
        x = (W - panelW) / 2
        y = isPortrait ? Math.max(Math.round(H * 0.048), portraitMinTopY) : isSquare ? Math.round(H * 0.028) : 20
      } else if (resolved.ctaPosition === "bottom-center") {
        x = (W - panelW) / 2
        y = isPortrait ? H - 290 - panelH : isSquare ? H - 120 - panelH : H - 48 - panelH
      }
      y += (1 - enter) * 20 * slideDir

      ctx.save()
      ctx.globalAlpha = enter
      ctx.shadowColor = "rgba(0, 0, 0, 0.55)"
      ctx.shadowBlur = isPortrait ? 30 : 22
      ctx.shadowOffsetY = 8

      ctx.fillStyle = "rgba(9, 11, 19, 0.92)"
      roundedRectPath(ctx, x, y, panelW, panelH, isPortrait ? 26 : 20)
      ctx.fill()

      ctx.shadowColor = "transparent"
      ctx.shadowBlur = 0
      ctx.shadowOffsetY = 0
      ctx.strokeStyle = "rgba(255, 255, 255, 0.24)"
      ctx.lineWidth = isPortrait ? 2 : 1.5
      ctx.stroke()

      // Top header row: Play badge + big Subscribe/Follow headline + ringing bell
      const iconSize = isPortrait ? 36 : isSquare ? 30 : 24
      const headerCy = y + padY + headerH / 2
      drawPlayBadge(ctx, x + padX + (iconSize * 1.32) / 2, headerCy, iconSize, pulse)
      drawBellIcon(ctx, x + panelW - padX - (iconSize * 0.95) / 2, headerCy, iconSize, localT)

      const maxHeadW = panelW - padX * 2 - iconSize * 2.8 - 24
      const headSz = fitFontSize(ctx, resolved.ctaHeadline, isPortrait ? 30 : isSquare ? 24 : 20, 14, headFontFn, maxHeadW)
      ctx.font = headFontFn(headSz)
      ctx.fillStyle = "#FFFFFF"
      ctx.textAlign = "center"
      ctx.textBaseline = "middle"
      ctx.fillText(resolved.ctaHeadline, x + panelW / 2, headerCy + 1)

      // Per-platform big branded Subscribe/Follow tiles
      const gridY = y + padY + headerH + 12
      const pIconSize = isPortrait ? 36 : isSquare ? 30 : 26
      const handleBaseSz = isPortrait ? 23 : isSquare ? 19 : 16
      const actionSz = isPortrait ? 14 : isSquare ? 12 : 11

      accounts.forEach((acc, idx) => {
        const col = idx % cols
        const row = Math.floor(idx / cols)
        const tx = x + padX + col * (tileW + cardGap)
        const ty = gridY + row * (tileH + cardGap)
        const stagger = easeOutCubic((localT - idx * 0.08) / 0.35)
        if (stagger <= 0.01) return

        ctx.save()
        ctx.globalAlpha = enter * stagger

        // Tile background + platform color border
        const styleMeta = getPlatformStyle(acc.short)
        ctx.fillStyle = styleMeta.bg
        roundedRectPath(ctx, tx, ty, tileW, tileH, 14)
        ctx.fill()
        ctx.strokeStyle = styleMeta.accent
        ctx.lineWidth = isPortrait ? 2 : 1.6
        ctx.stroke()

        // Platform icon on left
        drawPlatformIcon(ctx, acc.short, tx + 14 + pIconSize / 2, ty + tileH / 2, pIconSize)

        // Action button badge on right ("SUBSCRIBE" / "FOLLOW")
        const actionText = resolved.lang === "th" ? styleMeta.actionTh : styleMeta.actionEn
        ctx.font =
          resolved.lang === "th"
            ? `800 ${actionSz + 2}px "Kanit", "Inter", sans-serif`
            : `800 ${actionSz}px "Inter", sans-serif`
        const actW = ctx.measureText(actionText).width + (isPortrait ? 22 : 16)
        const actH = isPortrait ? 30 : isSquare ? 26 : 22
        const actX = tx + tileW - actW - 10
        const actY = ty + (tileH - actH) / 2

        ctx.fillStyle = styleMeta.accent
        roundedRectPath(ctx, actX, actY, actW, actH, actH / 2)
        ctx.fill()
        ctx.fillStyle = acc.short.toUpperCase() === "TT" ? "#070912" : "#FFFFFF"
        ctx.textAlign = "center"
        ctx.textBaseline = "middle"
        ctx.fillText(actionText, actX + actW / 2, actY + actH / 2 + 0.5)

        // Big bold handle in the center-left
        const handleX = tx + 14 + pIconSize + 12
        const maxHandleW = Math.max(60, actX - handleX - 10)
        const handleFontFn = (sz: number) => `800 ${sz}px "Inter", "IBM Plex Mono", sans-serif`
        const hSz = fitFontSize(ctx, acc.handle, handleBaseSz, 12, handleFontFn, maxHandleW)
        ctx.font = handleFontFn(hSz)
        ctx.fillStyle = "#FFFFFF"
        ctx.textAlign = "left"
        ctx.textBaseline = "middle"
        ctx.fillText(acc.handle, handleX, ty + tileH / 2 + 0.5, maxHandleW)

        ctx.restore()
      })

      ctx.restore()
    } else {
      // Legacy compact single-handle pill fallback (for custom single-handle overrides)
      const subHasThai = THAI_RE.test(resolved.ctaSubtext)
      const baseHeadSz = isPortrait ? 27 : isSquare ? 22 : 18
      const baseSubSz = isPortrait ? 19 : isSquare ? 15 : 13
      const iconSize = isPortrait ? 38 : isSquare ? 32 : 26
      const padX = isPortrait ? 26 : isSquare ? 22 : 18
      const gap = isPortrait ? 16 : isSquare ? 14 : 13
      const maxPillW = isPortrait || isSquare ? W - 64 : Math.min(780, W - 72)
      const isCleanBadge = resolved.ctaMode === "clean"
      const leftIconW = isCleanBadge ? iconSize * 1.04 : iconSize * 1.32
      const iconClusterW = leftIconW + iconSize * 0.95 + gap * 2
      const maxTextW = Math.max(120, maxPillW - padX * 2 - iconClusterW)

      const subFontFn = (sz: number) =>
        subHasThai ? `700 ${sz}px "Mali", "Inter", sans-serif` : `600 ${sz}px "IBM Plex Mono", "Inter", monospace`

      ctx.save()
      const headSz = fitFontSize(ctx, resolved.ctaHeadline, baseHeadSz, 13, headFontFn, maxTextW)
      const subSz = fitFontSize(ctx, resolved.ctaSubtext, baseSubSz, 10, subFontFn, maxTextW)

      ctx.font = headFontFn(headSz)
      const headW = ctx.measureText(resolved.ctaHeadline).width
      ctx.font = subFontFn(subSz)
      const subW = resolved.ctaSubtext ? ctx.measureText(resolved.ctaSubtext).width : 0

      const textBlockW = Math.min(maxTextW, Math.max(headW, subW))
      const pillW = padX * 2 + iconClusterW + textBlockW
      const pillH = isPortrait ? 86 : isSquare ? 72 : 60

      const edgePadX = isPortrait ? 48 : isSquare ? 32 : 28
      let x = W - edgePadX - pillW
      const portraitMinTopY = aiPillBottom > 0 ? aiPillBottom + 8 : 0
      let y = isPortrait ? Math.max(Math.round(H * 0.048), portraitMinTopY) : isSquare ? Math.round(H * 0.028) : 24
      const slideDir = resolved.ctaPosition === "bottom-center" ? 1 : -1

      if (resolved.ctaPosition === "top-center") {
        x = (W - pillW) / 2
        y = isPortrait ? Math.max(Math.round(H * 0.048), portraitMinTopY) : isSquare ? Math.round(H * 0.028) : 24
      } else if (resolved.ctaPosition === "bottom-center") {
        x = (W - pillW) / 2
        y = isPortrait ? H - 310 - pillH : isSquare ? H - 140 - pillH : H - 56 - pillH
      }

      const slideOffset = (1 - enter) * 18 * slideDir
      y += slideOffset

      ctx.globalAlpha = enter
      ctx.shadowColor = "rgba(0, 0, 0, 0.45)"
      ctx.shadowBlur = isPortrait ? 24 : isSquare ? 20 : 16
      ctx.shadowOffsetY = 6

      ctx.fillStyle = "rgba(10, 12, 19, 0.88)"
      roundedRectPath(ctx, x, y, pillW, pillH, pillH / 2)
      ctx.fill()

      ctx.shadowColor = "transparent"
      ctx.shadowBlur = 0
      ctx.shadowOffsetY = 0

      ctx.strokeStyle = "rgba(255, 255, 255, 0.24)"
      ctx.lineWidth = isPortrait ? 1.8 : isSquare ? 1.5 : 1.3
      ctx.stroke()

      const badgeCx = x + padX + leftIconW / 2
      const badgeCy = y + pillH / 2
      if (isCleanBadge) {
        drawCleanFollowBadge(ctx, badgeCx, badgeCy, iconSize, pulse)
      } else {
        drawPlayBadge(ctx, badgeCx, badgeCy, iconSize, pulse)
      }

      const textX = x + padX + leftIconW + gap
      ctx.textAlign = "left"
      ctx.textBaseline = "middle"

      if (resolved.ctaSubtext) {
        ctx.font = headFontFn(headSz)
        ctx.fillStyle = "#ffffff"
        ctx.fillText(resolved.ctaHeadline, textX, y + pillH * 0.36, maxTextW)

        ctx.font = subFontFn(subSz)
        ctx.fillStyle = "#e2e8f0"
        ctx.fillText(resolved.ctaSubtext, textX, y + pillH * 0.7, maxTextW)
      } else {
        ctx.font = headFontFn(headSz)
        ctx.fillStyle = "#ffffff"
        ctx.fillText(resolved.ctaHeadline, textX, y + pillH / 2, maxTextW)
      }

      const bellCx = x + pillW - padX - (iconSize * 0.95) / 2
      const bellCy = y + pillH / 2
      drawBellIcon(ctx, bellCx, bellCy, iconSize, localT)

      ctx.restore()
    }
  }

  ctx.restore()
  return resolved
}
