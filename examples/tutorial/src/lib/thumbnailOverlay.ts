// Pure, deterministic Canvas 2D thumbnail & 9:16 cover compositor.
// Keeps 9:16 Reels/TikTok cover headlines inside the center 1:1 / 4:5 profile-grid safe zone
// so titles never get clipped on TikTok or Instagram profile grids.
import { type AiPlatformOverride, detectAiPlatform, drawAiPlatformLogo } from "./aiPlatform"

export type ThumbnailThemeName = "neon-cyan" | "bold-yellow" | "horror-red" | "editorial-gold" | "clean-light"

export interface ThumbnailTheme {
  name: ThumbnailThemeName
  accent: string
  secondary: string
  text: string
  stroke: string
  subtext: string
  badgeBg: string
  badgeText: string
  scrimTop: string
  scrimMid: string
  scrimBottom: string
  borderGlow: string
}

export const THUMBNAIL_THEMES: Record<ThumbnailThemeName, ThumbnailTheme> = {
  "neon-cyan": {
    name: "neon-cyan",
    accent: "#00F0FF",
    secondary: "#FF2E63",
    text: "#FFFFFF",
    stroke: "#070912",
    subtext: "#E2E8F0",
    badgeBg: "#FF2E63",
    badgeText: "#FFFFFF",
    scrimTop: "rgba(7, 9, 18, 0.72)",
    scrimMid: "rgba(7, 9, 18, 0.34)",
    scrimBottom: "rgba(7, 9, 18, 0.86)",
    borderGlow: "rgba(0, 240, 255, 0.55)",
  },
  "bold-yellow": {
    name: "bold-yellow",
    accent: "#FFE600",
    secondary: "#FFFFFF",
    text: "#FFFFFF",
    stroke: "#090B10",
    subtext: "#F8FAFC",
    badgeBg: "#FFE600",
    badgeText: "#090B10",
    scrimTop: "rgba(8, 10, 15, 0.68)",
    scrimMid: "rgba(8, 10, 15, 0.3)",
    scrimBottom: "rgba(8, 10, 15, 0.85)",
    borderGlow: "rgba(255, 230, 0, 0.5)",
  },
  "horror-red": {
    name: "horror-red",
    accent: "#EF4444",
    secondary: "#FCA5A5",
    text: "#FEF2F2",
    stroke: "#050204",
    subtext: "#FECACA",
    badgeBg: "#DC2626",
    badgeText: "#FFFFFF",
    scrimTop: "rgba(10, 2, 4, 0.68)",
    scrimMid: "rgba(12, 3, 6, 0.24)",
    scrimBottom: "rgba(6, 1, 2, 0.84)",
    borderGlow: "rgba(239, 68, 68, 0.7)",
  },
  "editorial-gold": {
    name: "editorial-gold",
    accent: "#F59E0B",
    secondary: "#FDE68A",
    text: "#FFFBEB",
    stroke: "#120D05",
    subtext: "#FDE68A",
    badgeBg: "#F59E0B",
    badgeText: "#120D05",
    scrimTop: "rgba(15, 11, 5, 0.72)",
    scrimMid: "rgba(15, 11, 5, 0.34)",
    scrimBottom: "rgba(12, 8, 3, 0.88)",
    borderGlow: "rgba(245, 158, 11, 0.5)",
  },
  "clean-light": {
    name: "clean-light",
    accent: "#2563EB",
    secondary: "#0F172A",
    text: "#0F172A",
    stroke: "#FFFFFF",
    subtext: "#334155",
    badgeBg: "#0F172A",
    badgeText: "#FFFFFF",
    scrimTop: "rgba(248, 250, 252, 0.78)",
    scrimMid: "rgba(248, 250, 252, 0.52)",
    scrimBottom: "rgba(241, 245, 249, 0.9)",
    borderGlow: "rgba(37, 99, 235, 0.45)",
  },
}

export interface ThumbnailOverlayInput {
  width: number
  height: number
  title: string
  subtitle?: string
  badge?: string
  handle?: string
  theme?: ThumbnailThemeName
  accentWord?: string
  logo?: HTMLImageElement | null
  showSafeGrid?: boolean
  /** Optional AI platform badge ("gemini", "claude", ..., or false / "none" to hide) */
  aiPlatform?: AiPlatformOverride
}

export interface ThumbnailSafeBox {
  x: number
  y: number
  w: number
  h: number
  isPortrait: boolean
  isSquare: boolean
  /** 1:1 profile-grid center square on 9:16 covers (TikTok / Instagram grid preview) */
  profileGridBox: { x: number; y: number; w: number; h: number }
}

const THAI_RE = /[\u0E00-\u0E7F]/

export function resolveThumbnailSafeBox(width: number, height: number): ThumbnailSafeBox {
  const isPortrait = height > width * 1.1
  const isSquare = !isPortrait && width <= height * 1.1

  // On 9:16 vertical covers, TikTok/IG profile grids crop to ~1:1 or 4:5 centered.
  // Keeping headline + badge inside the centered 1:1 square guarantees readability in both feed & grid!
  const gridSide = Math.min(width, height)
  const profileGridBox = {
    x: Math.round((width - gridSide) / 2),
    y: Math.round((height - gridSide) / 2),
    w: gridSide,
    h: gridSide,
  }

  if (isPortrait) {
    const padX = Math.round(width * 0.085)
    const padY = Math.round(gridSide * 0.1)
    return {
      x: profileGridBox.x + padX,
      y: profileGridBox.y + padY,
      w: profileGridBox.w - padX * 2,
      h: profileGridBox.h - padY * 2,
      isPortrait,
      isSquare,
      profileGridBox,
    }
  }

  const padX = Math.round(width * 0.065)
  const padY = Math.round(height * 0.08)
  return {
    x: padX,
    y: padY,
    w: width - padX * 2,
    h: height - padY * 2,
    isPortrait,
    isSquare,
    profileGridBox,
  }
}

export function inferThumbnailTheme(id: string): ThumbnailThemeName {
  const lower = id.toLowerCase()
  if (/ghost|horror|halloween|devil|isan/.test(lower)) return "horror-red"
  if (/horoscope|history|suez|wwii|thailand/.test(lower)) return "editorial-gold"
  if (/flutter|code-motion|pqc|wcag|password|knight|tech/.test(lower)) return "neon-cyan"
  return "bold-yellow"
}

/**
 * Returns true for narrative / entertainment genres where an AI coding hashtag badge
 * (e.g. `#buildwithgemini`) breaks immersion and lowers casual-viewer CTR.
 */
export function isEntertainmentProject(id: string): boolean {
  const lower = id.toLowerCase()
  return /ghost|horror|halloween|devil|isan|horoscope|folklore|saphan|story|drama|mystery|history|wwii|movie|teaser/.test(
    lower
  )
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

function wrapHeadline(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const clean = text.trim()
  if (!clean) return []
  const hasSpaces = /\s/.test(clean)
  const tokens: string[] = hasSpaces
    ? clean.split(/\s+/)
    : typeof Intl !== "undefined" && Intl.Segmenter
      ? [...new Intl.Segmenter("th", { granularity: "word" }).segment(clean)].map((s) => s.segment)
      : [...clean]

  const lines: string[] = []
  let line = ""
  for (const tok of tokens) {
    const candidate = line ? (hasSpaces ? `${line} ${tok}` : `${line}${tok}`) : tok
    if (line && ctx.measureText(candidate).width > maxW) {
      lines.push(line)
      line = tok
    } else {
      line = candidate
    }
  }
  if (line) lines.push(line)
  return lines
}

export function drawThumbnailOverlay(ctx: CanvasRenderingContext2D, input: ThumbnailOverlayInput): ThumbnailSafeBox {
  const { width: W, height: H } = input
  const theme = THUMBNAIL_THEMES[input.theme ?? "neon-cyan"] ?? THUMBNAIL_THEMES["neon-cyan"]
  const box = resolveThumbnailSafeBox(W, H)
  const hasThai = THAI_RE.test(`${input.title} ${input.subtitle ?? ""} ${input.badge ?? ""}`)

  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalCompositeOperation = "source-over"

  // 1. Cinematic readability scrim (preserves artwork peeking through center while making text pop)
  const grad = ctx.createLinearGradient(0, 0, 0, H)
  grad.addColorStop(0, theme.scrimTop)
  grad.addColorStop(0.45, theme.scrimMid)
  grad.addColorStop(1, theme.scrimBottom)
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, W, H)

  // Subtle radial vignette focusing the eye on center
  const radGrad = ctx.createRadialGradient(W * 0.5, H * 0.5, Math.min(W, H) * 0.2, W * 0.5, H * 0.5, Math.max(W, H) * 0.72)
  radGrad.addColorStop(0, "rgba(0,0,0,0)")
  radGrad.addColorStop(1, "rgba(0,0,0,0.45)")
  ctx.fillStyle = radGrad
  ctx.fillRect(0, 0, W, H)

  // Subtle neon accent border frame
  const inset = Math.round(Math.min(W, H) * 0.018)
  ctx.strokeStyle = theme.borderGlow
  ctx.lineWidth = Math.max(3, Math.round(Math.min(W, H) * 0.004))
  roundedRect(ctx, inset, inset, W - inset * 2, H - inset * 2, Math.round(Math.min(W, H) * 0.025))
  ctx.stroke()

  // 2. Top row inside safe box: Episode/Topic Badge (left/center) + Channel Logo (right)
  const badgeText = input.badge?.trim()
  const topY = box.y
  let headlineTopY = topY + Math.round(box.h * 0.14)

  if (badgeText) {
    const badgeFontSize = box.isPortrait ? 34 : box.isSquare ? 30 : 26
    ctx.font = hasThai
      ? `800 ${badgeFontSize}px "Kanit", "Inter", sans-serif`
      : `800 ${badgeFontSize}px "Inter", sans-serif`
    const label = badgeText.toUpperCase()
    const tw = ctx.measureText(label).width
    const padX = Math.round(badgeFontSize * 0.85)
    const pillH = Math.round(badgeFontSize * 1.75)
    const pillW = Math.min(box.w * 0.75, tw + padX * 2)
    const bx = box.isPortrait ? box.x + (box.w - pillW) / 2 : box.x
    const by = topY

    ctx.save()
    ctx.shadowColor = "rgba(0, 0, 0, 0.55)"
    ctx.shadowBlur = 18
    ctx.shadowOffsetY = 5
    ctx.fillStyle = theme.badgeBg
    roundedRect(ctx, bx, by, pillW, pillH, pillH * 0.35)
    ctx.fill()
    ctx.restore()

    ctx.fillStyle = theme.badgeText
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"
    ctx.fillText(label, bx + pillW / 2, by + pillH / 2 + 1)

    headlineTopY = by + pillH + Math.round(box.h * 0.07)
  }

  // Channel logo avatar badge (circular crop) in top-right of landscape/square or top-center above grid on portrait
  if (input.logo && input.logo.complete && input.logo.naturalWidth > 0) {
    const logoSize = box.isPortrait ? 132 : box.isSquare ? 104 : 96
    const lx = box.isPortrait ? (W - logoSize) / 2 : box.x + box.w - logoSize
    const ly = box.isPortrait ? Math.max(inset + 36, box.profileGridBox.y - logoSize - 40) : topY

    ctx.save()
    ctx.shadowColor = "rgba(0, 0, 0, 0.6)"
    ctx.shadowBlur = 22
    ctx.beginPath()
    ctx.arc(lx + logoSize / 2, ly + logoSize / 2, logoSize / 2, 0, Math.PI * 2)
    ctx.closePath()
    ctx.fillStyle = "#090B14"
    ctx.fill()
    ctx.clip()
    ctx.drawImage(input.logo, lx, ly, logoSize, logoSize)
    ctx.restore()

    ctx.save()
    ctx.strokeStyle = theme.accent
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.arc(lx + logoSize / 2, ly + logoSize / 2, logoSize / 2 + 2, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }

  // 3. Giant High-CTR Headline (auto-fitted to 1-3 punchy lines inside safe box)
  const maxLines = box.isPortrait ? 3 : 3
  const maxTitleW = box.w * (box.isPortrait ? 0.96 : 0.88)
  const buildTitleFont = (sz: number) =>
    hasThai
      ? `800 ${sz}px "Kanit", "Inter", sans-serif`
      : `900 ${sz}px "Archivo Black", "Inter", sans-serif`

  let fontSize = box.isPortrait ? 116 : box.isSquare ? 96 : 94
  const minFontSize = box.isPortrait ? 52 : 44
  let lines: string[] = []
  while (fontSize >= minFontSize) {
    ctx.font = buildTitleFont(fontSize)
    lines = wrapHeadline(ctx, input.title, maxTitleW)
    const widest = Math.max(0, ...lines.map((l) => ctx.measureText(l).width))
    if (lines.length <= maxLines && widest <= maxTitleW) break
    fontSize = Math.max(minFontSize, Math.floor(fontSize * 0.92))
    if (fontSize === minFontSize) break
  }

  const lineH = Math.round(fontSize * (hasThai ? 1.24 : 1.12))
  const totalTitleH = lines.length * lineH
  const subtitleText = input.subtitle?.trim()
  const subFontSize = box.isPortrait ? 36 : box.isSquare ? 30 : 28
  const blockH = totalTitleH + (subtitleText ? subFontSize * 1.9 : 0)

  // Center vertically inside remaining safe box area
  const availTop = headlineTopY
  const availBottom = box.y + box.h - (box.isPortrait ? 60 : 72)
  const startY = Math.max(availTop, availTop + (availBottom - availTop - blockH) / 2)

  ctx.font = buildTitleFont(fontSize)
  ctx.textAlign = box.isPortrait ? "center" : "left"
  ctx.textBaseline = "top"
  const textX = box.isPortrait ? box.x + box.w / 2 : box.x

  // Accent bar on left for landscape/square editorial punch
  if (!box.isPortrait) {
    ctx.fillStyle = theme.accent
    roundedRect(ctx, box.x - 20, startY + 6, 9, totalTitleH - 12, 4)
    ctx.fill()
  }

  lines.forEach((line, idx) => {
    const ly = startY + idx * lineH
    const isLastHighlight = lines.length >= 2 && idx === lines.length - 1
    ctx.save()
    ctx.lineJoin = "round"
    ctx.lineWidth = Math.max(8, Math.round(fontSize * 0.14))
    ctx.strokeStyle = theme.stroke
    ctx.shadowColor = "rgba(0, 0, 0, 0.72)"
    ctx.shadowBlur = 24
    ctx.shadowOffsetY = 8
    ctx.strokeText(line, textX, ly)

    ctx.shadowColor = "transparent"
    ctx.fillStyle = isLastHighlight ? theme.accent : theme.text
    ctx.fillText(line, textX, ly)
    ctx.restore()
  })

  // 4. Optional subtitle / curiosity kicker
  if (subtitleText) {
    const subY = startY + totalTitleH + Math.round(fontSize * 0.24)
    ctx.save()
    ctx.font = hasThai
      ? `700 ${subFontSize}px "Mali", "Kanit", sans-serif`
      : `600 ${subFontSize}px "Inter", sans-serif`
    ctx.textAlign = box.isPortrait ? "center" : "left"
    ctx.textBaseline = "top"
    ctx.fillStyle = theme.subtext
    ctx.shadowColor = "rgba(0, 0, 0, 0.75)"
    ctx.shadowBlur = 14
    ctx.fillText(subtitleText, textX, subY, maxTitleW)
    ctx.restore()
  }

  // 5. Creator handle pill at bottom of safe zone (rendered when configured)
  const handleText = input.handle?.trim() || ""
  const handleFontSize = box.isPortrait ? 26 : 22
  const hPillH = Math.round(handleFontSize * 1.9)
  const hy = box.isPortrait ? box.y + box.h - hPillH : box.y + box.h - hPillH
  if (handleText) {
    ctx.save()
    ctx.font = `700 ${handleFontSize}px "IBM Plex Mono", "Inter", monospace`
    const hw = ctx.measureText(handleText).width
    const hPadX = 22
    const hPillW = hw + hPadX * 2
    const hx = box.isPortrait ? (W - hPillW) / 2 : box.x

    ctx.fillStyle = "rgba(9, 11, 20, 0.84)"
    roundedRect(ctx, hx, hy, hPillW, hPillH, hPillH / 2)
    ctx.fill()
    ctx.strokeStyle = theme.accent
    ctx.lineWidth = 2
    ctx.stroke()

    ctx.fillStyle = "#FFFFFF"
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"
    ctx.fillText(handleText, hx + hPillW / 2, hy + hPillH / 2 + 1)
    ctx.restore()
  }

  // 5b. Optional "Build with AI Platform" logo + hashtag pill
  const ai = input.aiPlatform !== undefined ? detectAiPlatform({ override: input.aiPlatform }) : null
  if (ai) {
    const aiFontSize = box.isPortrait ? 22 : 19
    const aiIconSize = Math.round(aiFontSize * 1.15)
    const aiPadL = 16
    const aiGap = 10
    const aiPadR = 18
    ctx.save()
    ctx.font = `700 ${aiFontSize}px "IBM Plex Mono", "Inter", monospace`
    const aiTextW = ctx.measureText(ai.hashtag).width
    const aiPillH = Math.round(aiFontSize * 1.95)
    const aiPillW = Math.min(box.w * 0.55, Math.round(aiPadL + aiIconSize + aiGap + aiTextW + aiPadR))
    const ax = box.isPortrait ? (W - aiPillW) / 2 : box.x + box.w - aiPillW
    const ay = box.isPortrait
      ? Math.min(H - inset - aiPillH - 20, box.profileGridBox.y + box.profileGridBox.h + 24)
      : hy + (hPillH - aiPillH) / 2

    ctx.fillStyle = "rgba(9, 11, 20, 0.86)"
    roundedRect(ctx, ax, ay, aiPillW, aiPillH, aiPillH / 2)
    ctx.fill()
    ctx.strokeStyle = ai.accent
    ctx.lineWidth = 2
    ctx.stroke()

    drawAiPlatformLogo(ctx, ai.id, ax + aiPadL + aiIconSize / 2, ay + aiPillH / 2, aiIconSize)

    ctx.fillStyle = "#FFFFFF"
    ctx.textAlign = "left"
    ctx.textBaseline = "middle"
    ctx.fillText(ai.hashtag, ax + aiPadL + aiIconSize + aiGap, ay + aiPillH / 2 + 1)
    ctx.restore()
  }

  // 6. Optional profile-grid safe crop preview (for checking 9:16 TikTok/Instagram grid crops)
  if (input.showSafeGrid && box.isPortrait) {
    ctx.save()
    ctx.setLineDash([14, 10])
    ctx.strokeStyle = "rgba(0, 240, 255, 0.85)"
    ctx.lineWidth = 3
    ctx.strokeRect(box.profileGridBox.x, box.profileGridBox.y, box.profileGridBox.w, box.profileGridBox.h)
    ctx.font = '700 22px "IBM Plex Mono", monospace'
    ctx.fillStyle = "#00F0FF"
    ctx.textAlign = "left"
    ctx.textBaseline = "top"
    ctx.fillText("1:1 PROFILE GRID SAFE AREA", box.profileGridBox.x + 18, box.profileGridBox.y + 14)
    ctx.restore()
  }

  ctx.restore()
  return box
}
