import { useMemo } from "react"
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion"

export type CaptionWord = { word: string; start: number; end: number }
export type CaptionTrack = { locale: string; words: CaptionWord[] }

export type CaptionThemeName =
  | "default"
  | "neon-tech"
  | "horror"
  | "gold-editorial"
  | "minimal-pill"
  | "pop-coral"

export interface CaptionThemeStyle {
  activeColor: string
  inactiveColor: string
  emphasisColor: string
  strokeColor: string
  shadowColor: string
  pillBg?: string
  pillBorder?: string
  fontFamily: string
  uppercase: boolean
}

export const CAPTION_THEMES: Record<CaptionThemeName, CaptionThemeStyle> = {
  default: {
    activeColor: "#FFE600",
    inactiveColor: "#FFFFFF",
    emphasisColor: "#00F0FF",
    strokeColor: "#000000",
    shadowColor: "rgba(0, 0, 0, 0.9)",
    fontFamily: '"Inter", "Kanit", sans-serif',
    uppercase: true,
  },
  "neon-tech": {
    activeColor: "#00F0FF",
    inactiveColor: "#F8FAFC",
    emphasisColor: "#FF2E63",
    strokeColor: "#05070E",
    shadowColor: "rgba(0, 240, 255, 0.45)",
    pillBg: "rgba(9, 11, 20, 0.72)",
    pillBorder: "rgba(0, 240, 255, 0.35)",
    fontFamily: '"Inter", "Kanit", sans-serif',
    uppercase: true,
  },
  horror: {
    activeColor: "#EF4444",
    inactiveColor: "#F1F5F9",
    emphasisColor: "#FCA5A5",
    strokeColor: "#040102",
    shadowColor: "rgba(220, 38, 38, 0.55)",
    fontFamily: '"Kanit", "Oswald", "Inter", sans-serif',
    uppercase: true,
  },
  "gold-editorial": {
    activeColor: "#FBBF24",
    inactiveColor: "#FFFBEB",
    emphasisColor: "#FDE68A",
    strokeColor: "#140D04",
    shadowColor: "rgba(0, 0, 0, 0.92)",
    pillBg: "rgba(18, 12, 5, 0.66)",
    pillBorder: "rgba(251, 191, 36, 0.35)",
    fontFamily: '"Kanit", "Inter", sans-serif',
    uppercase: false,
  },
  "minimal-pill": {
    activeColor: "#090B14",
    inactiveColor: "#FFFFFF",
    emphasisColor: "#FFE600",
    strokeColor: "transparent",
    shadowColor: "rgba(0, 0, 0, 0.4)",
    pillBg: "rgba(9, 11, 20, 0.84)",
    pillBorder: "rgba(255, 255, 255, 0.18)",
    fontFamily: '"Inter", "Kanit", sans-serif',
    uppercase: false,
  },
  "pop-coral": {
    activeColor: "#FF2E63",
    inactiveColor: "#FFFFFF",
    emphasisColor: "#FFE600",
    strokeColor: "#090B14",
    shadowColor: "rgba(0, 0, 0, 0.88)",
    fontFamily: '"Fredoka", "Kanit", "Inter", sans-serif',
    uppercase: true,
  },
}

export function inferCaptionTheme(id: string): CaptionThemeName {
  const lower = id.toLowerCase()
  if (/ghost|horror|halloween|devil|isan/.test(lower)) return "horror"
  if (/horoscope|history|suez|wwii|thailand/.test(lower)) return "gold-editorial"
  if (/flutter|code-motion|pqc|wcag|password|knight|tech/.test(lower)) return "neon-tech"
  return "default"
}

const MAX_WORDS = 3
const MAX_CHARS = 18
const BREAK_GAP = 0.35 // a pause this long starts a new phrase
const HOLD = 0.4 // seconds a phrase stays after its last word, unless the next one starts first

type Phrase = { words: CaptionWord[]; start: number; end: number }

// Fixed phrases of up to three words, broken at punctuation and pauses, so the line doesn't slide
// one word at a time. The phrase stays put while its words light up in turn.
const toPhrases = (words: CaptionWord[]): Phrase[] => {
  const groups: CaptionWord[][] = []
  let group: CaptionWord[] = []
  words.forEach((w, i) => {
    group.push(w)
    const next = words[i + 1]
    const chars = group.reduce((n, g) => n + g.word.length, 0)
    if (
      !next ||
      group.length >= MAX_WORDS ||
      chars + next.word.length > MAX_CHARS ||
      next.start - w.end > BREAK_GAP ||
      /[,;:.!?…—、。，！？]$/.test(w.word)
    ) {
      groups.push(group)
      group = []
    }
  })
  return groups.map((g, i) => {
    const nextStart = groups[i + 1]?.[0]!.start ?? Infinity
    return { words: g, start: g[0]!.start, end: Math.min(g[g.length - 1]!.end + HOLD, nextStart) }
  })
}

const UNSPACED = /^(th|lo|km|my|ja|zh)\b/

const isEmphasizedWord = (word: string, highlightSet: Set<string>): boolean => {
  const cleaned = word.replace(/[^\p{L}\p{N}%$]/gu, "").toLowerCase()
  if (!cleaned) return false
  if (highlightSet.has(cleaned)) return true
  // Automatically highlight eye-catching stats/numbers (e.g., "100%", "$440M", "60FPS")
  return /\d/.test(cleaned)
}

// `bottom` overrides where the caption line sits, as a fraction of the height from the bottom edge.
export const KineticCaptions = ({
  track,
  bottom,
  safeMode,
  theme = "default",
  highlightWords,
}: {
  track: CaptionTrack
  bottom?: number
  safeMode?: "organic" | "ad"
  theme?: CaptionThemeName
  highlightWords?: string[]
}) => {
  const frame = useCurrentFrame()
  const { fps, width, height } = useVideoConfig()
  const phrases = useMemo(() => toPhrases(track.words), [track])
  const highlightSet = useMemo(
    () => new Set((highlightWords ?? []).map((w) => w.trim().toLowerCase()).filter(Boolean)),
    [highlightWords]
  )
  const t = frame / fps

  const phrase = phrases.find((p) => t >= p.start && t < p.end)
  if (!phrase) return null

  let active = 0
  for (let i = phrase.words.length - 1; i >= 0; i--) {
    if (t >= phrase.words[i]!.start) {
      active = i
      break
    }
  }
  const vp = window.LAYOUT.viewport(width, height, safeMode)
  const vertical = vp.vertical
  const fontSize = Math.round(Math.min(width, height) * (vertical ? 0.068 : vp.square ? 0.062 : 0.06))
  const enter = spring({ frame: frame - phrase.start * fps, fps, config: { damping: 14, mass: 0.5, stiffness: 200 } })
  const pop = spring({ frame: frame - phrase.words[active]!.start * fps, fps, config: { damping: 12, mass: 0.5, stiffness: 220 } })
  const style = CAPTION_THEMES[theme] ?? CAPTION_THEMES.default
  const unspaced = UNSPACED.test(track.locale)
  const isMinimalPill = theme === "minimal-pill"

  return (
    <div
      data-captions
      style={{
        position: "absolute",
        left: width * 0.07,
        right: width * 0.07,
        // Above the platform's handle/description area on phones, lower third on widescreen.
        bottom: bottom !== undefined ? height * bottom : vp.captionBottom,
        display: "flex",
        justifyContent: "center",
        transform: `translateY(${interpolate(enter, [0, 1], [fontSize * 0.4, 0])}px)`,
        opacity: enter,
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          display: "inline-flex",
          flexWrap: "wrap",
          justifyContent: "center",
          alignItems: "center",
          columnGap: unspaced ? fontSize * 0.08 : fontSize * 0.38,
          rowGap: fontSize * 0.12,
          padding: style.pillBg ? `${Math.round(fontSize * 0.22)}px ${Math.round(fontSize * 0.48)}px` : 0,
          borderRadius: style.pillBg ? Math.round(fontSize * 0.36) : 0,
          backgroundColor: style.pillBg ?? "transparent",
          border: style.pillBorder ? `2px solid ${style.pillBorder}` : "none",
        }}
      >
        {phrase.words.map((w, i) => {
          const isActive = i === active
          const isEmph = isEmphasizedWord(w.word, highlightSet)
          const color = isActive
            ? style.activeColor
            : isEmph
              ? style.emphasisColor
              : style.inactiveColor
          return (
            <span
              key={`${phrase.start}-${i}`}
              style={{
                fontFamily: style.fontFamily,
                fontWeight: 800,
                fontSize,
                lineHeight: 1.15,
                textTransform: style.uppercase && !unspaced ? "uppercase" : "none",
                color,
                backgroundColor: isMinimalPill && isActive ? "#FFE600" : "transparent",
                padding: isMinimalPill && isActive ? `0 ${Math.round(fontSize * 0.22)}px` : 0,
                borderRadius: isMinimalPill && isActive ? Math.round(fontSize * 0.2) : 0,
                WebkitTextStroke:
                  style.strokeColor === "transparent" ? undefined : `${Math.round(fontSize * 0.12)}px ${style.strokeColor}`,
                paintOrder: "stroke fill",
                textShadow: `0 ${fontSize * 0.08}px ${fontSize * 0.2}px ${style.shadowColor}`,
                transform: `scale(${isActive ? interpolate(pop, [0, 1], [0.9, 1.08]) : 1})`,
                display: "inline-block",
              }}
            >
              {w.word}
            </span>
          )
        })}
      </div>
    </div>
  )
}
