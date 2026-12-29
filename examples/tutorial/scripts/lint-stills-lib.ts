export type Box = [number, number, number, number]
export type TextEntry = { text: string; box: Box; fontSize?: number }
export type LintFrame = { frame: number; texts: TextEntry[]; overlays?: TextEntry[]; captions: Box | null }
export type TimedLintFrame = LintFrame & { t: number }
export type Issue = { level: "error" | "warning"; rule: string; text: string; times: number[] }
export type SafeZoneMode = "organic" | "ad"

export type EvaluateOptions = {
  width: number
  height: number
  safeMode?: SafeZoneMode
  tvMode?: boolean
  slack?: number
  overlayPadX?: number
  overlayPadY?: number
}

export type EvaluateResult = {
  safe: Box
  issues: Issue[]
  errors: number
  warnings: number
  totalTexts: number
  emptyTextWarning: boolean
}

export function computeSafeBox(width: number, height: number, safeMode: SafeZoneMode = "organic"): Box {
  const vertical = height > width * 1.1
  const square = !vertical && width <= height * 1.1
  const Z =
    safeMode === "ad"
      ? vertical
        ? { top: 0.12, bottom: 0.3, left: 0.06, right: 0.15 }
        : square
          ? { top: 0.08, bottom: 0.16, left: 0.06, right: 0.06 }
          : { top: 0.07, bottom: 0.16, left: 0.06, right: 0.08 }
      : vertical
        ? { top: 0.1, bottom: 0.2, left: 0.06, right: 0.14 }
        : square
          ? { top: 0.07, bottom: 0.12, left: 0.06, right: 0.06 }
          : { top: 0.06, bottom: 0.1, left: 0.06, right: 0.06 }
  return [width * Z.left, height * Z.top, width * (1 - Z.right), height * (1 - Z.bottom)]
}

export function overlaps(a: Box, b: Box): boolean {
  return a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]
}

export function boxArea(b: Box): number {
  return Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1])
}

export function overlapMetrics(a: Box, b: Box): { iw: number; ih: number; ratio: number } {
  const iw = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0]))
  const ih = Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]))
  const minA = Math.min(boxArea(a), boxArea(b))
  const ratio = minA > 0 ? (iw * ih) / minA : 0
  return { iw, ih, ratio }
}

export function expandBox(b: Box, padX: number, padY: number): Box {
  return [b[0] - padX, b[1] - padY, b[2] + padX, b[3] + padY]
}

export function shortLabel(s: string, maxLen = 28): string {
  return s.length > maxLen ? `${s.slice(0, maxLen - 3)}...` : s
}

export function normalizeDigits(s: string): string {
  return s.replace(/\d/g, "#")
}

// Tolerance for skipping intentional duplicate-text shadow/glow/double-stroke passes,
// scaled by font size so small labels don't suppress distinct neighbors and large titles
// don't false-positive on wider drop shadows.
export function shadowDedupTolerance(a: TextEntry, b: TextEntry): number {
  const refSize = Math.max(a.fontSize ?? 0, b.fontSize ?? 0, a.box[3] - a.box[1], b.box[3] - b.box[1], 16)
  return Math.max(6, Math.min(32, Math.round(refSize * 0.28)))
}

export function evaluateFrames(frames: TimedLintFrame[], opts: EvaluateOptions): EvaluateResult {
  const {
    width: W,
    height: H,
    safeMode = "organic",
    tvMode = false,
    slack = 2,
    overlayPadX = 12,
    overlayPadY = 6,
  } = opts
  const safe = computeSafeBox(W, H, safeMode)
  const minTvFontHeightPx = tvMode ? Math.round(H * 0.022) : 0
  const issues = new Map<string, Issue>()

  const flag = (level: Issue["level"], rule: string, text: string, t: number) => {
    // Group text and peer labels that differ only in digits (timers, counters) into one finding.
    const k = `${normalizeDigits(rule)}\u0000${normalizeDigits(text)}`
    const existing = issues.get(k)
    if (existing) {
      if (level === "error" && existing.level !== "error") existing.level = "error"
      if (!existing.times.includes(t)) existing.times.push(t)
      return
    }
    issues.set(k, { level, rule, text, times: [t] })
  }

  let totalTexts = 0
  for (const f of frames) {
    totalTexts += f.texts.length
    for (let i = 0; i < f.texts.length; i++) {
      const entry = f.texts[i]!
      const { text, box, fontSize } = entry
      const [x0, y0, x1, y1] = box

      if (x0 < -slack || y0 < -slack || x1 > W + slack || y1 > H + slack) {
        flag("error", "runs off the canvas", text, f.t)
      } else if (x0 < safe[0] - slack || y0 < safe[1] - slack || x1 > safe[2] + slack || y1 > safe[3] + slack) {
        flag("warning", "outside the safe area", text, f.t)
      }

      if (f.captions && overlaps(box, f.captions)) {
        flag("warning", "under the captions", text, f.t)
      }

      const measuredHeight = fontSize && fontSize > 0 ? fontSize : y1 - y0
      if (tvMode && measuredHeight > 0 && measuredHeight < minTvFontHeightPx && text.trim().length > 2) {
        flag("warning", `too small for 3m TV viewing (<${minTvFontHeightPx}px tall)`, text, f.t)
      }

      for (let j = i + 1; j < f.texts.length; j++) {
        const other = f.texts[j]!
        const tol = shadowDedupTolerance(entry, other)
        if (text === other.text && Math.abs(box[0] - other.box[0]) < tol && Math.abs(box[1] - other.box[1]) < tol) {
          continue
        }
        const { iw, ih, ratio } = overlapMetrics(box, other.box)
        if (iw >= 6 && ih >= 10 && ratio >= 0.25) {
          flag("error", `overlaps text "${shortLabel(other.text)}"`, text, f.t)
        } else if (iw >= 6 && ih >= 5 && ratio >= 0.12) {
          flag("warning", `tightly overlaps text "${shortLabel(other.text)}"`, text, f.t)
        }
      }

      for (const ov of f.overlays ?? []) {
        const direct = overlapMetrics(box, ov.box)
        if (direct.iw >= 6 && direct.ih >= 6 && direct.ratio >= 0.15) {
          flag("error", `overlaps overlay "${shortLabel(ov.text)}"`, text, f.t)
          continue
        }
        if (overlayPadX > 0 || overlayPadY > 0) {
          const padded = overlapMetrics(box, expandBox(ov.box, overlayPadX, overlayPadY))
          if (padded.iw >= 8 && padded.ih >= 8 && padded.ratio >= 0.2) {
            flag("warning", `tightly overlaps overlay "${shortLabel(ov.text)}"`, text, f.t)
          }
        }
      }
    }
  }

  const list = [...issues.values()].sort((a, b) => (a.level === b.level ? 0 : a.level === "error" ? -1 : 1))
  const errors = list.filter((i) => i.level === "error").length
  const warnings = list.length - errors
  return {
    safe,
    issues: list,
    errors,
    warnings,
    totalTexts,
    emptyTextWarning: frames.length > 0 && totalTexts === 0,
  }
}
