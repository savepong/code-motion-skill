import type { AiPlatformOverride } from "./lib/aiPlatform"

export const FPS = 60
export const WIDTH = 1280
export const HEIGHT = 720
export const SQUARE_SIZE = 1080
export const SAMPLE_RATE = 48000

export type AspectRatio = "16:9" | "9:16" | "1:1"

export const ASPECT_PRESETS: Record<AspectRatio, { width: number; height: number; suffix?: string }> = {
  "16:9": { width: WIDTH, height: HEIGHT },
  "9:16": { width: 1080, height: 1920, suffix: "vertical" },
  "1:1": { width: SQUARE_SIZE, height: SQUARE_SIZE, suffix: "square" },
}

export function parseAspectRatio(raw: string | undefined): AspectRatio | undefined {
  if (!raw) return undefined
  const norm = raw.trim().toLowerCase()
  if (norm === "16:9" || norm === "landscape" || norm === "wide") return "16:9"
  if (norm === "9:16" || norm === "vertical" || norm === "portrait") return "9:16"
  if (norm === "1:1" || norm === "square") return "1:1"
  return undefined
}
// Every weight the videos use; rendering waits for each one.
export const FONT_SPECS = [
  '400 30px "IBM Plex Mono"',
  '600 30px "IBM Plex Mono"',
  '700 40px "Space Mono"',
  '400 64px "Archivo Black"',
  '400 30px "Patrick Hand"',
  '400 34px "VT323"',
  '700 40px "Mali"',
  '400 30px "Kanit"',
  '600 36px "Kanit"',
  '800 52px "Kanit"',
  '400 28px "IBM Plex Sans Thai"',
  '600 32px "IBM Plex Sans Thai"',
  '700 44px "IBM Plex Sans Thai"',
  '300 40px "Inter"',
  '400 30px "Inter"',
  '500 28px "Inter"',
  '600 30px "Inter"',
  '700 28px "Inter"',
  '800 88px "Inter"',
  '500 32px "Oswald"',
  '700 64px "Oswald"',
  '400 32px "Special Elite"',
  '400 24px "Silkscreen"',
  '400 40px "Fredoka"',
  '700 48px "Fredoka"',
  '400 30px "Montserrat"',
  '600 30px "Montserrat"',
  '700 36px "Montserrat"',
  '800 64px "Montserrat"',
]
// Text that covers the scripts on screen, so the right font files load.
export const FONT_SAMPLE = "AaZz09 © ติดตั้งอนุมัติ กดติดตามสงวนลิขสิทธิ์"
export const LOGO = readEnv("REMOTION_LOGO_PATH") ?? ""

export type BrandLanguage = "en" | "th" | "auto"
export type CtaPosition = "auto" | "top-right" | "top-center" | "bottom-center"
export type CtaMode = "auto" | "clean" | "multi-platform"

export interface SocialAccount {
  /** Short badge label shown on video (e.g. "YT", "TT", "IG", "FB") */
  short: string
  /** Platform display name (e.g. "YouTube", "Instagram", "Facebook") */
  platform: string
  /** Account handle or slug shown on video (e.g. "@yourchannel", "@yourhandle") */
  handle: string
  /** Full profile URL used in YouTube descriptions & social metadata */
  url: string
}

export interface BrandConfig {
  /** Global toggle for the automatic copyright watermark and Subscribe/Follow CTA overlay. */
  enabled: boolean
  /** Copyright owner / channel / studio name. Override via REMOTION_COPYRIGHT_OWNER in .env. */
  copyrightOwner: string
  /** Copyright year or year range. Override via REMOTION_COPYRIGHT_YEAR in .env. */
  copyrightYear: string
  /** Primary social media handle fallback. Override via REMOTION_SOCIAL_HANDLE in .env. */
  socialHandle: string
  /** Social platforms fallback list. Override via REMOTION_SOCIAL_PLATFORMS in .env. */
  platforms: string[]
  /** Per-platform social accounts (YT, TT, IG, FB) shown on every video CTA and social footer. */
  socialAccounts: SocialAccount[]
  /** Language mode: "auto" adapts per video (Thai/English), or force "en" / "th" via REMOTION_BRAND_LANG. */
  defaultLang: BrandLanguage
  /** Seconds before the end of the video when the Subscribe/Follow CTA pill appears. */
  ctaDurationSec: number
  /** CTA pill placement: "auto" (top-right in 16:9, top-center in 9:16 and 1:1), "top-right", "top-center", or "bottom-center". */
  ctaPosition: CtaPosition
  /**
   * Cross-platform CTA safety mode:
   * - "auto" (default): watermark-safe single-handle CTA on 9:16 portrait (no competitor YT/TT/IG/FB logos for TikTok/Reels), multi-platform grid on 16:9/1:1
   * - "clean": always use single-handle watermark-safe CTA with neutral follow badge
   * - "multi-platform": always show full multi-platform social grid
   */
  ctaMode: CtaMode
  /** Auto-detected or explicit AI platform badge ("auto", "gemini", "claude", "codex", "cursor", ..., or "none" / false). */
  aiPlatform: AiPlatformOverride
  /** Toggle for the on-video "Build with AI Platform" logo + hashtag badge. */
  showAiPlatform: boolean
}

function readEnv(key: string): string | undefined {
  if (typeof process === "undefined" || !process.env) return undefined
  const val = process.env[key]
  return typeof val === "string" && val.trim().length > 0 ? val.trim() : undefined
}

function parseBool(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined) return fallback
  return !["0", "false", "no", "off"].includes(raw.toLowerCase())
}

function parseLang(raw: string | undefined): BrandLanguage {
  const norm = raw?.toLowerCase()
  if (norm === "th" || norm === "en" || norm === "auto") return norm
  return "auto"
}

function parsePosition(raw: string | undefined): CtaPosition {
  const norm = raw?.toLowerCase()
  if (norm === "top-right" || norm === "top-center" || norm === "bottom-center" || norm === "auto") return norm
  return "auto"
}

function parseCtaMode(raw: string | undefined): CtaMode {
  const norm = raw?.toLowerCase()
  if (norm === "clean" || norm === "multi-platform" || norm === "auto") return norm
  return "auto"
}

function parseNumber(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback
  const n = Number(raw)
  return Number.isFinite(n) && n > 0 ? n : fallback
}

function buildEnvSocialAccount(
  short: string,
  platform: string,
  handleKey: string,
  urlKey: string,
  deriveUrl: (handle: string) => string
): SocialAccount | null {
  const handle = readEnv(handleKey) ?? ""
  const url = readEnv(urlKey) ?? (handle ? deriveUrl(handle) : "")
  if (!handle && !url) return null
  return { short, platform, handle, url }
}

const DEFAULT_SOCIAL_ACCOUNTS: SocialAccount[] = [
  buildEnvSocialAccount("YT", "YouTube", "REMOTION_YOUTUBE_HANDLE", "REMOTION_YOUTUBE_URL", (h) => {
    const clean = h.startsWith("@") ? h : `@${h}`
    return `https://www.youtube.com/${clean}`
  }),
  buildEnvSocialAccount("TT", "TikTok", "REMOTION_TIKTOK_HANDLE", "REMOTION_TIKTOK_URL", (h) => {
    const clean = h.startsWith("@") ? h : `@${h}`
    return `https://www.tiktok.com/${clean}`
  }),
  buildEnvSocialAccount("IG", "Instagram", "REMOTION_INSTAGRAM_HANDLE", "REMOTION_INSTAGRAM_URL", (h) => {
    const bare = h.replace(/^@+/, "")
    return `https://www.instagram.com/${bare}/`
  }),
  buildEnvSocialAccount("FB", "Facebook", "REMOTION_FACEBOOK_HANDLE", "REMOTION_FACEBOOK_URL", (h) => {
    const bare = h.replace(/^@+/, "")
    return `https://www.facebook.com/${bare}/`
  }),
].filter((a): a is SocialAccount => a !== null)

// Default branding overlay applied automatically to every rendered video via VideoCanvas.
// Customize via REMOTION_* variables in examples/tutorial/.env.
export const BRAND: BrandConfig = {
  enabled: parseBool(readEnv("REMOTION_BRAND_ENABLED"), true),
  copyrightOwner: readEnv("REMOTION_COPYRIGHT_OWNER") ?? "",
  copyrightYear: readEnv("REMOTION_COPYRIGHT_YEAR") ?? String(new Date().getFullYear()),
  socialHandle:
    readEnv("REMOTION_SOCIAL_HANDLE") ??
    readEnv("REMOTION_YOUTUBE_HANDLE") ??
    readEnv("REMOTION_TIKTOK_HANDLE") ??
    "",
  platforms: (readEnv("REMOTION_SOCIAL_PLATFORMS") ?? "YouTube,TikTok,Instagram,Facebook")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  socialAccounts: DEFAULT_SOCIAL_ACCOUNTS.filter((a) => a.handle.length > 0),
  defaultLang: parseLang(readEnv("REMOTION_BRAND_LANG")),
  ctaDurationSec: parseNumber(readEnv("REMOTION_CTA_DURATION"), 4.0),
  ctaPosition: parsePosition(readEnv("REMOTION_CTA_POSITION")),
  ctaMode: parseCtaMode(readEnv("REMOTION_CTA_MODE")),
  aiPlatform: readEnv("REMOTION_AI_PLATFORM") ?? "auto",
  showAiPlatform: parseBool(readEnv("REMOTION_SHOW_AI_PLATFORM"), true),
}
