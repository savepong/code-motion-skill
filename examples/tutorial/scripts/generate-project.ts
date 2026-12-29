// bun run generate --topic "<topic>" [--id <slug>] [--style <style>] [--lang en|th]
//   [--provider auto|aipass|gemini|anthropic|openai|template] [--series "<name>"] [--episode <n>]
//   [--next-title "<title>"] [--facts "<f1|f2|f3>"] [--tags "a,b,c"] [--force]
// Generates a complete, deterministic, lint-clean code-motion project in projects/<id>/
// (timing.js, narration.json, visuals.js, score.js, social.json) and registers it in projects/index.ts.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import {
  callOpenAiCompatibleChat,
  type LlmProvider,
  resolveActiveLlmProvider,
} from "../../../studio/lib/llm"
import {
  appendProjectTokenEvent,
  extractAnthropicUsage,
  extractGeminiUsage,
} from "../../../studio/lib/tokens"
import type { TokenUsageEvent } from "../../../studio/lib/types"
import { type AiPlatformOverride, detectAiPlatform, ensureBuildWithHashtag } from "../src/lib/aiPlatform"
import { loadSocialEnv, parseArgs, truncateForX } from "./social-utils"
import { templateHookNarration, truncateWords } from "./text-fit"
import { normalizeTtsEngineAlias } from "./tts-engines"

const VALID_GENERATED_VOICE_ENGINES = new Set([
  "local",
  "edge",
  "creator",
  "elevenlabs",
  "gcp",
  "openai",
  "gemini",
  "paxa",
  "say",
])

export function normalizeVoiceEngineFlag(raw: string): string {
  const normalized = normalizeTtsEngineAlias(raw)
  if (!VALID_GENERATED_VOICE_ENGINES.has(normalized)) {
    throw new Error(
      `Unsupported --voice-engine "${raw}". Expected one of: ${[...VALID_GENERATED_VOICE_ENGINES].join(", ")}.`
    )
  }
  return normalized
}

export type GeneratorProvider = "auto" | LlmProvider | "template"
export type VideoFormat = "explainer" | "ad"
export type DiagramKind =
  | "hero"
  | "metric"
  | "compare"
  | "timeline"
  | "bars"
  | "poll"
  | "outro"
  | "packshot"
  | "price"
  | "review"
  | "beforeAfter"
  | "offer"

export interface AdBlueprintMeta {
  brandName: string
  ctaLabel: string
  ctaUrl: string
  oldPrice?: string
  newPrice?: string
  promoCode?: string
  offerBadge?: string
  productImage?: string
  brandLogo?: string
  reviewQuote?: string
  reviewAuthor?: string
}

export interface BlueprintBeat {
  id: string
  chapter: string
  kicker: string
  headline: string
  stat?: string
  statLabel?: string
  bullets: string[]
  diagram: DiagramKind
  narration: string
  dur: number
}

export interface VideoBlueprint {
  id: string
  format?: VideoFormat
  topic: string
  title: string
  subtitle: string
  badge: string
  style: string
  lang: "en" | "th"
  voiceEngine?: string
  voice: string
  rate: string
  captionTheme: string
  highlightWords: string[]
  ad?: AdBlueprintMeta
  hooks?: { id: string; text: string }[]
  series?: {
    name: string
    episode: number
    nextTitle?: string
  }
  poll?: {
    question: string
    options: [string, string]
  }
  beats: BlueprintBeat[]
  social: {
    youtube: {
      title: string
      description: string
      tags: string[]
      categoryId: string
      defaultLanguage: "en" | "th"
      privacyStatus: "private" | "public" | "unlisted"
      pinnedComment?: string
    }
    instagram: { caption: string; thumbOffsetMs: number }
    tiktok: { caption: string; privacyLevel: "PUBLIC_TO_EVERYONE" }
    facebook: { description: string }
    x: { text: string; replyText?: string }
    linkedin: { title: string; commentary: string; visibility: "PUBLIC" | "CONNECTIONS" }
  }
}

export interface StylePalette {
  id: string
  bgTop: string
  bgBottom: string
  cardBg: string
  cardBorder: string
  accent: string
  accent2: string
  danger: string
  text: string
  muted: string
  gridColor: string
  displayFont: string
  bodyFont: string
  monoFont: string
  captionTheme: string
  lightTheme?: boolean
}

export const STYLE_PALETTES: Record<string, StylePalette> = {
  "tech-glow": {
    id: "tech-glow",
    bgTop: "#050918",
    bgBottom: "#0c1430",
    cardBg: "rgba(10, 20, 48, 0.88)",
    cardBorder: "#00f0ff",
    accent: "#00f0ff",
    accent2: "#7c5cff",
    danger: "#ff4d6d",
    text: "#f4f8ff",
    muted: "#9db7d8",
    gridColor: "rgba(0, 240, 255, 0.14)",
    displayFont: "Inter",
    bodyFont: "Inter",
    monoFont: "IBM Plex Mono",
    captionTheme: "neon-tech",
  },
  wireframe: {
    id: "wireframe",
    bgTop: "#04081e",
    bgBottom: "#091338",
    cardBg: "rgba(4, 10, 32, 0.90)",
    cardBorder: "#7feaff",
    accent: "#7feaff",
    accent2: "#ffd36b",
    danger: "#ff5a6e",
    text: "#f4f8ff",
    muted: "#94b4d4",
    gridColor: "rgba(127, 234, 255, 0.16)",
    displayFont: "IBM Plex Mono",
    bodyFont: "Inter",
    monoFont: "Space Mono",
    captionTheme: "neon-tech",
  },
  "flat-science": {
    id: "flat-science",
    bgTop: "#0b1026",
    bgBottom: "#1b1d4a",
    cardBg: "rgba(22, 27, 68, 0.90)",
    cardBorder: "#38e8ff",
    accent: "#38e8ff",
    accent2: "#ffbe0b",
    danger: "#ff5c8a",
    text: "#ffffff",
    muted: "#b8c3f0",
    gridColor: "rgba(255, 255, 255, 0.08)",
    displayFont: "Fredoka",
    bodyFont: "Inter",
    monoFont: "IBM Plex Mono",
    captionTheme: "science-pop",
  },
  synthwave: {
    id: "synthwave",
    bgTop: "#120428",
    bgBottom: "#2b0a4d",
    cardBg: "rgba(24, 8, 52, 0.88)",
    cardBorder: "#ff2a85",
    accent: "#ff2a85",
    accent2: "#00f5d4",
    danger: "#ffbe0b",
    text: "#fff5ff",
    muted: "#d2a8f5",
    gridColor: "rgba(255, 42, 133, 0.22)",
    displayFont: "Archivo Black",
    bodyFont: "Inter",
    monoFont: "Space Mono",
    captionTheme: "neon-tech",
  },
  "film-noir": {
    id: "film-noir",
    bgTop: "#0b0b0d",
    bgBottom: "#1a1816",
    cardBg: "rgba(18, 17, 16, 0.92)",
    cardBorder: "#e0b354",
    accent: "#e0b354",
    accent2: "#c93b3b",
    danger: "#e04848",
    text: "#f5efe0",
    muted: "#b5ab98",
    gridColor: "rgba(224, 179, 84, 0.12)",
    displayFont: "Archivo Black",
    bodyFont: "Inter",
    monoFont: "Space Mono",
    captionTheme: "noir-editorial",
  },
  "retro-crt": {
    id: "retro-crt",
    bgTop: "#031008",
    bgBottom: "#062111",
    cardBg: "rgba(4, 24, 12, 0.92)",
    cardBorder: "#38ff7a",
    accent: "#38ff7a",
    accent2: "#ffd166",
    danger: "#ff595e",
    text: "#d8ffe6",
    muted: "#77c995",
    gridColor: "rgba(56, 255, 122, 0.14)",
    displayFont: "IBM Plex Mono",
    bodyFont: "IBM Plex Mono",
    monoFont: "Space Mono",
    captionTheme: "neon-tech",
  },
  blueprint: {
    id: "blueprint",
    bgTop: "#0a2458",
    bgBottom: "#103578",
    cardBg: "rgba(9, 32, 78, 0.90)",
    cardBorder: "#a8d8ff",
    accent: "#ffffff",
    accent2: "#ffd166",
    danger: "#ff7b7b",
    text: "#f2f8ff",
    muted: "#a9c9f0",
    gridColor: "rgba(168, 216, 255, 0.18)",
    displayFont: "IBM Plex Mono",
    bodyFont: "IBM Plex Mono",
    monoFont: "Space Mono",
    captionTheme: "minimal-clean",
  },
  risograph: {
    id: "risograph",
    bgTop: "#f7f1e3",
    bgBottom: "#efe4cc",
    cardBg: "rgba(255, 252, 244, 0.94)",
    cardBorder: "#1f2421",
    accent: "#d93829",
    accent2: "#1d4ed8",
    danger: "#d93829",
    text: "#181818",
    muted: "#57534e",
    gridColor: "rgba(24, 24, 24, 0.08)",
    displayFont: "Archivo Black",
    bodyFont: "Inter",
    monoFont: "IBM Plex Mono",
    captionTheme: "minimal-clean",
    lightTheme: true,
  },
  "chalkboard-math": {
    id: "chalkboard-math",
    bgTop: "#0f1e1a",
    bgBottom: "#172e27",
    cardBg: "rgba(18, 36, 30, 0.92)",
    cardBorder: "#80ed99",
    accent: "#ffd166",
    accent2: "#56cfe1",
    danger: "#ff6b6b",
    text: "#f7faf7",
    muted: "#a7c4b8",
    gridColor: "rgba(255, 255, 255, 0.09)",
    displayFont: "IBM Plex Mono",
    bodyFont: "Inter",
    monoFont: "IBM Plex Mono",
    captionTheme: "minimal-clean",
  },
}

export function slugifyTopic(topic: string, maxLen = 42): string {
  const ascii = topic
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, maxLen)
    .replace(/-+$/, "")
  return ascii || `video-${Date.now().toString(36)}`
}

export function resolvePalette(style: string): StylePalette {
  const key = style.trim().toLowerCase()
  return STYLE_PALETTES[key] ?? STYLE_PALETTES["tech-glow"]!
}

export function estimateBeatDuration(text: string, lang: "en" | "th"): number {
  if (lang === "th") {
    const chars = text.replace(/\s+/g, "").length
    return Number(Math.max(4.4, Math.min(8.2, chars / 14 + 1.2)).toFixed(2))
  }
  const words = text.trim().split(/\s+/).filter(Boolean).length
  return Number(Math.max(4.4, Math.min(8.2, words / 2.25 + 1.1)).toFixed(2))
}

export interface GenerateTopicInput {
  topic: string
  id?: string
  format?: VideoFormat
  style?: string
  lang?: "en" | "th"
  voiceEngine?: string
  facts?: string[]
  tags?: string[]
  series?: string
  episode?: number
  nextTitle?: string
  pollQuestion?: string
  pollOptions?: [string, string]
  provider?: GeneratorProvider
  aiPlatform?: AiPlatformOverride
  /** Commercial ad options (used when format === "ad") */
  brandName?: string
  ctaLabel?: string
  ctaUrl?: string
  oldPrice?: string
  newPrice?: string
  promoCode?: string
  offerBadge?: string
  productImage?: string
  brandLogo?: string
}

export function buildTemplateBlueprint(input: GenerateTopicInput): VideoBlueprint {
  const format: VideoFormat = input.format === "ad" ? "ad" : "explainer"
  const lang: "en" | "th" = input.lang ?? (/[\u0E00-\u0E7F]/.test(input.topic) ? "th" : "en")
  const style = input.style?.trim().toLowerCase() || (format === "ad" ? "product-launch" : "tech-glow")
  const palette = resolvePalette(style)
  const id = input.id ? slugifyTopic(input.id) : slugifyTopic(input.topic)
  const facts = (input.facts || []).map((f) => f.trim()).filter(Boolean)
  const handle =
    process.env.REMOTION_TIKTOK_HANDLE?.trim() ||
    process.env.REMOTION_SOCIAL_HANDLE?.trim() ||
    process.env.REMOTION_YOUTUBE_HANDLE?.trim() ||
    ""

  const ai = detectAiPlatform({
    override: input.aiPlatform,
    provider: input.provider && input.provider !== "auto" && input.provider !== "template" ? input.provider : undefined,
    cwd: process.cwd(),
  })

  if (format === "ad") {
    const brandName = input.brandName?.trim() || input.topic.split(/\s+/).slice(0, 2).join(" ") || "Brand"
    const ctaLabel = input.ctaLabel?.trim() || (lang === "th" ? "สั่งซื้อเลย" : "Shop Now")
    const ctaUrl = input.ctaUrl?.trim() || (lang === "th" ? `LINE @${slugifyTopic(brandName)}` : `shop.${slugifyTopic(brandName)}.com`)
    const oldPrice = input.oldPrice?.trim() || (lang === "th" ? "฿1,490" : "$79")
    const newPrice = input.newPrice?.trim() || (lang === "th" ? "฿890" : "$49")
    const promoCode = input.promoCode?.trim() || "SAVE40"
    const offerBadge = input.offerBadge?.trim() || (lang === "th" ? "ลดสูงสุด 40%" : "40% OFF")
    const benefit1 =
      facts[0] ||
      (lang === "th" ? `เห็นผลไว ใช้งานง่าย ตอบโจทย์ทุกวัน` : `Faster results with zero setup friction.`)
    const benefit2 =
      facts[1] ||
      (lang === "th" ? `ออกแบบเพื่อความคุ้มค่าและคุณภาพระดับพรีเมียม` : `Engineered for everyday performance and reliability.`)
    const socialProof =
      facts[2] ||
      (lang === "th" ? `รีวิวจริง 4.9 ดาว จากลูกค้ากว่า 5,000 คน` : `Rated 4.9 stars by over 5,000 verified customers.`)

    const rawAdBeats: Omit<BlueprintBeat, "dur">[] =
      lang === "th"
        ? [
            {
              id: "hook",
              chapter: "Hook",
              kicker: offerBadge,
              headline: truncateWords(input.topic, 44),
              stat: offerBadge,
              statLabel: brandName,
              bullets: [truncateWords(benefit1, 56)],
              diagram: "hero",
              narration: `หยุดก่อน! ถ้านี่คือปัญหาที่คุณเจอทุกวัน ลองดู ${input.topic} ชิ้นนี้`,
            },
            {
              id: "pain",
              chapter: "Problem & Shift",
              kicker: "ก่อน vs หลังใช้",
              headline: "เปลี่ยนความยุ่งยากให้จบในขั้นตอนเดียว",
              bullets: [truncateWords(benefit1, 56), truncateWords(benefit2, 56)],
              diagram: "beforeAfter",
              narration: `ไม่ต้องเสียเวลาลองผิดลองถูกอีกต่อไป เพราะ ${benefit1}`,
            },
            {
              id: "reveal",
              chapter: "Product Reveal",
              kicker: brandName,
              headline: truncateWords(input.topic, 44),
              stat: newPrice,
              statLabel: "ราคาพิเศษเปิดตัว",
              bullets: [truncateWords(benefit2, 56), "พร้อมส่งทันทีทั่วประเทศ"],
              diagram: "packshot",
              narration: `พบกับ ${input.topic} จาก ${brandName} ${benefit2}`,
            },
            {
              id: "proof",
              chapter: "Social Proof",
              kicker: "รีวิวจากผู้ใช้จริง",
              headline: "การันตีความพึงพอใจ 4.9 ดาว",
              stat: "4.9★",
              statLabel: "ผู้ซื้อจริงกว่า 5,000+ ราย",
              bullets: [truncateWords(socialProof, 58)],
              diagram: "review",
              narration: socialProof,
            },
            {
              id: "offer",
              chapter: "Offer & CTA",
              kicker: "โปรโมชันจำกัดเวลา",
              headline: `พิเศษเพียง ${newPrice}`,
              stat: newPrice,
              statLabel: `จากปกติ ${oldPrice}`,
              bullets: [`ใช้โค้ด ${promoCode}`, ctaUrl],
              diagram: "offer",
              narration: `โปรพิเศษวันนี้เพียง ${newPrice} ใช้โค้ด ${promoCode} กด${ctaLabel}ได้เลยตอนนี้`,
            },
          ]
        : [
            {
              id: "hook",
              chapter: "Hook",
              kicker: offerBadge,
              headline: truncateWords(input.topic, 44),
              stat: offerBadge,
              statLabel: brandName.toUpperCase(),
              bullets: [truncateWords(benefit1, 56)],
              diagram: "hero",
              narration: `Stop scrolling. If you want faster results every day, meet ${input.topic}.`,
            },
            {
              id: "pain",
              chapter: "Before vs After",
              kicker: "THE UPGRADE",
              headline: "Ditch the Old Way for Good",
              bullets: [truncateWords(benefit1, 56), truncateWords(benefit2, 56)],
              diagram: "beforeAfter",
              narration: `Skip the frustration and guesswork. ${benefit1}`,
            },
            {
              id: "reveal",
              chapter: "Product Reveal",
              kicker: brandName.toUpperCase(),
              headline: truncateWords(input.topic, 44),
              stat: newPrice,
              statLabel: "LAUNCH OFFER",
              bullets: [truncateWords(benefit2, 56), "Ships fast with full warranty"],
              diagram: "packshot",
              narration: `Introducing ${input.topic} by ${brandName}. ${benefit2}`,
            },
            {
              id: "proof",
              chapter: "Social Proof",
              kicker: "VERIFIED REVIEWS",
              headline: "Loved by 5,000+ Customers",
              stat: "4.9★",
              statLabel: "VERIFIED RATING",
              bullets: [truncateWords(socialProof, 58)],
              diagram: "review",
              narration: socialProof,
            },
            {
              id: "offer",
              chapter: "Offer & CTA",
              kicker: "LIMITED-TIME OFFER",
              headline: `Now Only ${newPrice}`,
              stat: newPrice,
              statLabel: `WAS ${oldPrice}`,
              bullets: [`Code ${promoCode}`, ctaUrl],
              diagram: "offer",
              narration: `Grab yours today for just ${newPrice} with code ${promoCode}. Tap ${ctaLabel} now.`,
            },
          ]

    const adBeats: BlueprintBeat[] = rawAdBeats.map((b) => ({
      ...b,
      dur: Number(Math.max(3.6, Math.min(6.2, estimateBeatDuration(b.narration, lang) - 0.5)).toFixed(2)),
    }))
    const adHooks =
      lang === "th"
        ? [
            { id: "pain", text: `เบื่อไหมกับปัญหาเดิมๆ? ลองดู ${input.topic} ที่จบทุกปัญหาในชิ้นเดียว` },
            { id: "offer", text: `ลดแรง ${offerBadge}! ${input.topic} เหลือเพียง ${newPrice} เฉพาะวันนี้` },
          ]
        : [
            { id: "pain", text: `Still wasting time the old way? See why everyone is switching to ${input.topic}.` },
            { id: "offer", text: `Save ${offerBadge} today—get ${input.topic} for just ${newPrice} while stock lasts.` },
          ]

    const adTags = [
      ...(input.tags || []),
      slugifyTopic(brandName),
      ...id.split("-").filter((w) => w.length > 2),
      "promo",
      "ad",
      "offer",
      ...(ai ? [ai.tag] : []),
    ]
    const uniqueAdTags = [...new Set(adTags.map((t) => t.trim().toLowerCase()).filter(Boolean))].slice(0, 12)
    const adHashtagList = uniqueAdTags
      .slice(0, 6)
      .map((t) => `#${t.replace(/[^a-z0-9\u0E00-\u0E7F]/gi, "")}`)
      .filter((h) => h.length > 1)
    if (ai && !adHashtagList.some((h) => h.toLowerCase() === ai.hashtag.toLowerCase())) {
      adHashtagList.push(ai.hashtag)
    }
    const adHashtags = adHashtagList.join(" ")

    const adCaption = [
      `${input.topic} — ${offerBadge} (${newPrice})`,
      benefit1,
      lang === "th" ? `ใช้โค้ด ${promoCode} · ${ctaLabel}: ${ctaUrl}` : `Use code ${promoCode} · ${ctaLabel}: ${ctaUrl}`,
      adHashtags,
    ].join("\n\n")

    return {
      id,
      format: "ad",
      topic: input.topic,
      title: truncateWords(input.topic, 46),
      subtitle: truncateWords(`${brandName} · ${offerBadge}`, 60),
      badge: offerBadge,
      style: palette.id,
      lang,
      voice: lang === "th" ? "th-TH-PremwadeeNeural" : "en-US-JennyNeural",
      rate: lang === "th" ? "+10%" : "+12%",
      captionTheme: "pop-coral",
      highlightWords: [brandName, newPrice, promoCode, offerBadge, ctaLabel].filter(Boolean),
      ad: {
        brandName,
        ctaLabel,
        ctaUrl,
        oldPrice,
        newPrice,
        promoCode,
        offerBadge,
        productImage: input.productImage,
        brandLogo: input.brandLogo,
        reviewQuote: socialProof,
        reviewAuthor: lang === "th" ? "ลูกค้ายืนยันการสั่งซื้อ" : "Verified Buyer",
      },
      hooks: adHooks,
      beats: adBeats,
      social: {
        youtube: {
          title: truncateWords(`${input.topic} — ${offerBadge} | ${brandName}`, 98),
          description: adCaption,
          tags: uniqueAdTags,
          categoryId: "22",
          defaultLanguage: lang,
          privacyStatus: "private",
          pinnedComment: `${ctaLabel}: ${ctaUrl} (${promoCode})`,
        },
        instagram: { caption: adCaption, thumbOffsetMs: 1200 },
        tiktok: { caption: adCaption, privacyLevel: "PUBLIC_TO_EVERYONE" },
        facebook: { description: adCaption },
        x: {
          text: truncateForX(`${input.topic} — ${offerBadge} (${newPrice})\nCode: ${promoCode} · ${ctaUrl}`, 240),
        },
        linkedin: {
          title: truncateWords(`${brandName}: ${input.topic}`, 180),
          commentary: adCaption,
          visibility: "PUBLIC",
        },
      },
    }
  }

  const epLabel = input.episode ? `EP.${String(input.episode).padStart(2, "0")}` : "DEEP DIVE"

  const f1 =
    facts[0] ||
    (lang === "th"
      ? `เบื้องหลังที่คนส่วนใหญ่มองข้ามเกี่ยวกับ ${input.topic}`
      : `The hidden mechanism behind ${input.topic} runs in milliseconds.`)
  const f2 =
    facts[1] ||
    (lang === "th"
      ? `จุดเปลี่ยนสำคัญที่ทำให้ระบบทำงานได้อย่างแม่นยำ`
      : `One architectural constraint decides whether it scales or fails.`)
  const f3 =
    facts[2] ||
    (lang === "th"
      ? `ผลลัพธ์จริงที่กระทบกับชีวิตประจำวันและโลกเทคโนโลยี`
      : `Real-world systems handle millions of events using this exact pattern.`)

  const pollQuestion =
    input.pollQuestion ||
    (lang === "th" ? "คุณคิดว่าปัจจัยไหนสำคัญที่สุด?" : "Which factor matters most? Comment A or B!")
  const pollOptions: [string, string] = input.pollOptions ?? [
    lang === "th" ? "A: โครงสร้างระบบ" : "A: Core Design",
    lang === "th" ? "B: การใช้งานจริง" : "B: Real-World Scale",
  ]

  const rawBeats: Omit<BlueprintBeat, "dur">[] =
    lang === "th"
      ? [
          {
            id: "hook",
            chapter: "จุดเริ่มต้น",
            kicker: epLabel,
            headline: truncateWords(input.topic, 44),
            stat: "60 FPS",
            statLabel: "อธิบายจบใน 30 วินาที",
            bullets: [truncateWords(f1, 64)],
            diagram: "hero",
            narration: `${input.topic} ทำงานอย่างไรในโลกจริง มาดูคำตอบในสามสิบวินาที`,
          },
          {
            id: "context",
            chapter: "ปัญหาหลัก",
            kicker: "01 · บริบท",
            headline: "ทำไมเรื่องนี้ถึงสำคัญ",
            stat: "3x",
            statLabel: "ผลกระทบต่อระบบ",
            bullets: [truncateWords(f1, 60), truncateWords(f2, 60)],
            diagram: "metric",
            narration: f1,
          },
          {
            id: "mechanism",
            chapter: "กลไกเบื้องหลัง",
            kicker: "02 · กลไก",
            headline: "ขั้นตอนการทำงานจริง",
            stat: "99.9%",
            statLabel: "ความแม่นยำ",
            bullets: [truncateWords(f2, 60), "ทำงานอัตโนมัติแบบเรียลไทม์"],
            diagram: "timeline",
            narration: f2,
          },
          {
            id: "impact",
            chapter: "ผลลัพธ์จริง",
            kicker: "03 · ผลลัพธ์",
            headline: "ตัวเลขและผลกระทบ",
            stat: "10x",
            statLabel: "ประสิทธิภาพที่เพิ่มขึ้น",
            bullets: [truncateWords(f3, 60), "พิสูจน์แล้วในระบบขนาดใหญ่"],
            diagram: "bars",
            narration: f3,
          },
          {
            id: "poll",
            chapter: "ร่วมโหวต",
            kicker: "04 · คำถามชวนคิด",
            headline: truncateWords(pollQuestion, 44),
            bullets: [pollOptions[0], pollOptions[1]],
            diagram: "poll",
            narration: `${pollQuestion} คอมเมนต์เอหรือบีบอกกันได้เลย`,
          },
          {
            id: "outro",
            chapter: "ตอนต่อไป",
            kicker: "ติดตามตอนต่อไป",
            headline: input.nextTitle ? `ตอนหน้า: ${truncateWords(input.nextTitle, 34)}` : "กดติดตามเพื่อดูตอนต่อไป",
            bullets: [`ติดตาม ${handle}`],
            diagram: "outro",
            narration: `กดติดตามช่องไว้เลย แล้วเจอกันใหม่ในตอนหน้าครับ`,
          },
        ]
      : [
          {
            id: "hook",
            chapter: "The Hook",
            kicker: epLabel,
            headline: truncateWords(input.topic, 44),
            stat: "30 SEC",
            statLabel: "VISUAL BREAKDOWN",
            bullets: [truncateWords(f1, 64)],
            diagram: "hero",
            narration: templateHookNarration(input.topic),
          },
          {
            id: "problem",
            chapter: "The Bottleneck",
            kicker: "01 · THE CONSTRAINT",
            headline: "Why Standard Approaches Break",
            stat: "100x",
            statLabel: "COST OF GETTING IT WRONG",
            bullets: [truncateWords(f1, 60), truncateWords(f2, 60)],
            diagram: "metric",
            narration: f1,
          },
          {
            id: "mechanism",
            chapter: "Under the Hood",
            kicker: "02 · ARCHITECTURE",
            headline: "The Core Mechanism",
            stat: "3 STEPS",
            statLabel: "DETERMINISTIC PIPELINE",
            bullets: [truncateWords(f2, 60), "Zero guesswork, repeatable at scale"],
            diagram: "timeline",
            narration: f2,
          },
          {
            id: "impact",
            chapter: "Real-World Impact",
            kicker: "03 · REAL-WORLD SCALE",
            headline: "Measured Performance Gain",
            stat: "99.99%",
            statLabel: "RELIABILITY TARGET",
            bullets: [truncateWords(f3, 60), "Battle-tested in production"],
            diagram: "bars",
            narration: f3,
          },
          {
            id: "poll",
            chapter: "Audience Poll",
            kicker: "04 · YOUR TAKE",
            headline: truncateWords(pollQuestion, 44),
            bullets: [pollOptions[0], pollOptions[1]],
            diagram: "poll",
            narration: `${pollQuestion} Drop A or B in the comments.`,
          },
          {
            id: "outro",
            chapter: "Next Episode",
            kicker: "UP NEXT",
            headline: input.nextTitle ? `Next: ${truncateWords(input.nextTitle, 36)}` : "Follow for More Breakdowns",
            bullets: [`Follow ${handle} · Animated in code`],
            diagram: "outro",
            narration: input.nextTitle
              ? `Follow for the next episode: ${input.nextTitle}.`
              : `Follow for more sixty-F-P-S visual explainers built entirely in code.`,
          },
        ]

  const beats: BlueprintBeat[] = rawBeats.map((b) => ({
    ...b,
    dur: estimateBeatDuration(b.narration, lang),
  }))

  const cleanTags = [
    ...(input.tags || []),
    ...id.split("-").filter((w) => w.length > 2),
    "codemotion",
    "explainer",
    "tech",
    "shorts",
    ...(ai ? [ai.tag] : []),
  ]
  const uniqueTags = [...new Set(cleanTags.map((t) => t.trim().toLowerCase()).filter(Boolean))].slice(0, 12)
  const hashtagList = uniqueTags
    .slice(0, 6)
    .map((t) => `#${t.replace(/[^a-z0-9\u0E00-\u0E7F]/gi, "")}`)
    .filter((h) => h.length > 1)
  if (ai && !hashtagList.some((h) => h.toLowerCase() === ai.hashtag.toLowerCase())) {
    hashtagList.push(ai.hashtag)
  }
  const hashtags = hashtagList.join(" ")

  const ytTitle = `${truncateWords(`${input.topic}${input.episode ? ` (${epLabel})` : ""}`, 98 - " #shorts".length)} #shorts`
  const ytDesc = [
    `${input.topic} — explained visually at 60 FPS.`,
    f1,
    f2,
    f3,
    `${pollQuestion} (${pollOptions[0]} / ${pollOptions[1]})`,
    hashtags,
  ].join("\n\n")

  const shortCaption = [`${input.topic} ⚡`, f1, `${pollQuestion} 👇`, hashtags].join("\n\n")
  const xHashtags = [...hashtagList.slice(0, 2), ...(ai ? [ai.hashtag] : [])]
    .filter((v, i, arr) => arr.indexOf(v) === i)
    .slice(0, 3)
    .join(" ")
  const xText = truncateForX(`${input.topic} — explained in 30s.\n\n${f1}\n\n${xHashtags}`, 240)
  const liCommentary = [
    `${input.topic} — a 30-second visual breakdown built programmatically at 60 FPS.`,
    `Key takeaways:\n• ${f1}\n• ${f2}\n• ${f3}`,
    `${pollQuestion} (${pollOptions[0]} vs ${pollOptions[1]})`,
    hashtags,
  ].join("\n\n")

  const highlightWords = input.topic
    .split(/\s+/)
    .map((w) => w.replace(/[^a-zA-Z0-9\u0E00-\u0E7F]/g, ""))
    .filter((w) => w.length >= 3)
    .slice(0, 8)

  return {
    id,
    topic: input.topic,
    title: truncateWords(input.topic, 46),
    subtitle: truncateWords(f1 || "60 FPS Visual Explainer", 60),
    badge: epLabel,
    style: palette.id,
    lang,
    voice: lang === "th" ? "th-TH-NiwatNeural" : "en-US-ChristopherNeural",
    rate: lang === "th" ? "+8%" : "+10%",
    captionTheme: palette.captionTheme,
    highlightWords,
    series: input.series || input.episode
      ? {
          name: input.series || process.env.REMOTION_DEFAULT_SERIES?.trim() || "Series",
          episode: input.episode || 1,
          nextTitle: input.nextTitle,
        }
      : undefined,
    poll: {
      question: pollQuestion,
      options: pollOptions,
    },
    beats,
    social: {
      youtube: {
        title: ytTitle,
        description: ytDesc,
        tags: uniqueTags,
        categoryId: "27",
        defaultLanguage: lang,
        privacyStatus: "private",
        pinnedComment: `${pollQuestion} (${pollOptions[0]} or ${pollOptions[1]}) 👇`,
      },
      instagram: { caption: shortCaption, thumbOffsetMs: 3500 },
      tiktok: { caption: shortCaption, privacyLevel: "PUBLIC_TO_EVERYONE" },
      facebook: { description: shortCaption },
      x: {
        text: xText,
        replyText: `${pollQuestion} (${pollOptions[0]} / ${pollOptions[1]})`,
      },
      linkedin: {
        title: truncateWords(input.topic, 180),
        commentary: liCommentary,
        visibility: "PUBLIC",
      },
    },
  }
}

function extractJsonObject(raw: string): unknown {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidate = (fenced ? fenced[1] : raw)!.trim()
  const start = candidate.indexOf("{")
  const end = candidate.lastIndexOf("}")
  if (start === -1 || end === -1 || end <= start) {
    throw new Error("LLM response did not contain a valid JSON object.")
  }
  return JSON.parse(candidate.slice(start, end + 1))
}

export function detectAvailableLlmProvider(
  env: NodeJS.ProcessEnv = process.env,
  repoRoot?: string
): Exclude<GeneratorProvider, "auto"> {
  return resolveActiveLlmProvider(env, { repoRoot }) ?? "template"
}

async function generateBlueprintWithLlm(
  input: GenerateTopicInput,
  provider: LlmProvider,
  onTokenUsage?: (usage: Partial<TokenUsageEvent>) => void,
  repoRoot?: string
): Promise<VideoBlueprint> {
  const base = buildTemplateBlueprint(input)
  const isAd = base.format === "ad"
  const prompt = isAd
    ? `You are a high-converting performance ad scriptwriter & motion designer for code-motion-skill.
Create a punchy 20-28 second AIDA/PAS commercial ad video blueprint for:
Product/Offer: "${input.topic}"
Brand: "${base.ad?.brandName ?? input.topic}"
Language: "${base.lang}" (${base.lang === "th" ? "Thai" : "English"})
Style: "${base.style}"
Offer: oldPrice="${base.ad?.oldPrice ?? ""}", newPrice="${base.ad?.newPrice ?? ""}", promoCode="${base.ad?.promoCode ?? ""}", cta="${base.ad?.ctaLabel ?? ""}"
${input.facts?.length ? `Key selling points:\n- ${input.facts.join("\n- ")}` : ""}

Return ONLY valid JSON matching this exact shape (no prose outside JSON):
{
  "title": "Short punchy cover title (<=42 chars)",
  "subtitle": "Short offer kicker (<=54 chars)",
  "highlightWords": ["6-10 punchy keywords from narration"],
  "beats": [
    {
      "id": "hook|pain|reveal|proof|offer",
      "chapter": "2-3 word beat title",
      "kicker": "Short badge/kicker",
      "headline": "Punchy ad headline (<=42 chars)",
      "stat": "Eye-catching offer or proof metric",
      "statLabel": "3-5 word label",
      "bullets": ["Short benefit 1 (<=52 chars)", "Short benefit 2 (<=52 chars)"],
      "diagram": "hero|beforeAfter|packshot|review|offer",
      "narration": "Punchy spoken commercial line (8-16 words, persuasive, clear)"
    }
  ],
  "social": {
    "youtubeTitle": "High-CTR ad title <=95 chars",
    "youtubeDescription": "Short benefit summary + promo code + CTA",
    "tags": ["8-10 lowercase tags"],
    "instagramCaption": "Punchy Reels ad caption + CTA + hashtags",
    "tiktokCaption": "Short TikTok ad caption + CTA + hashtags",
    "xText": "Sharp X promo post <=230 chars",
    "linkedinCommentary": "Product launch ad post with bullets + CTA"
  }
}`
    : `You are a viral short-form educational video scriptwriter & motion designer for code-motion-skill.
Create a concise, accurate, high-retention 30-38 second vertical/landscape video blueprint about:
Topic: "${input.topic}"
Language: "${base.lang}" (${base.lang === "th" ? "Thai" : "English"})
Style: "${base.style}"
${input.facts?.length ? `Facts to incorporate:\n- ${input.facts.join("\n- ")}` : ""}
${input.series ? `Series: ${input.series} EP.${input.episode ?? 1}` : ""}

Return ONLY valid JSON matching this exact shape (no prose outside JSON):
{
  "title": "Short punchy cover title (<=42 chars)",
  "subtitle": "Short sub-kicker (<=54 chars)",
  "highlightWords": ["6-10 punchy keywords from narration"],
  "poll": { "question": "Short A/B comment question", "options": ["A: ...", "B: ..."] },
  "beats": [
    {
      "id": "hook|problem|mechanism|impact|poll|outro",
      "chapter": "2-4 word chapter title",
      "kicker": "Short uppercase kicker",
      "headline": "Punchy visual headline (<=42 chars)",
      "stat": "Short eye-catching metric (e.g. 99.9%, $440M, 3x)",
      "statLabel": "3-5 word label",
      "bullets": ["Short bullet 1 (<=52 chars)", "Short bullet 2 (<=52 chars)"],
      "diagram": "hero|metric|timeline|bars|poll|outro",
      "narration": "Spoken sentence (10-18 words, conversational, punchy, accurate)"
    }
  ],
  "social": {
    "youtubeTitle": "High-CTR title <=95 chars ending with #shorts",
    "youtubeDescription": "3 short paragraphs + CTA + hashtags",
    "tags": ["8-10 lowercase tags"],
    "instagramCaption": "Punchy Reels caption + poll CTA + hashtags",
    "tiktokCaption": "Short TikTok caption + #fyp + niche hashtags",
    "xText": "Sharp X post <=230 chars with 2-3 hashtags",
    "linkedinCommentary": "Insightful LinkedIn summary with bullet points + discussion prompt"
  }
}`

  let rawText = ""
  let capturedUsage: Partial<TokenUsageEvent> | undefined
  if (provider === "gemini") {
    const apiKey = process.env.GEMINI_API_KEY?.trim()
    if (!apiKey) throw new Error("GEMINI_API_KEY is not set.")
    const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash"
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json", temperature: 0.7 },
        }),
      }
    )
    if (!res.ok) throw new Error(`Gemini API error (${res.status}): ${await res.text()}`)
    const data = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[]
      usageMetadata?: Record<string, unknown>
    }
    rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || ""
    const usage = extractGeminiUsage(data)
    if (usage) {
      capturedUsage = {
        source: "api",
        stage: "generate",
        provider: "gemini",
        model,
        ...usage,
        notes: `bun run generate (${input.format ?? "explainer"})`,
      }
    }
  } else if (provider === "anthropic") {
    const apiKey = process.env.ANTHROPIC_API_KEY?.trim()
    if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not set.")
    const model = process.env.ANTHROPIC_MODEL?.trim() || "claude-sonnet-4-20250514"
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        max_tokens: 2048,
        messages: [{ role: "user", content: prompt }],
      }),
    })
    if (!res.ok) throw new Error(`Anthropic API error (${res.status}): ${await res.text()}`)
    const data = (await res.json()) as {
      content?: { text?: string }[]
      usage?: Record<string, unknown>
    }
    rawText = data.content?.map((c) => c.text || "").join("\n") || ""
    const usage = extractAnthropicUsage(data)
    if (usage) {
      capturedUsage = {
        source: "api",
        stage: "generate",
        provider: "anthropic",
        model,
        ...usage,
        notes: `bun run generate (${input.format ?? "explainer"})`,
      }
    }
  } else {
    const result = await callOpenAiCompatibleChat({
      provider,
      messages: [{ role: "user", content: prompt }],
      jsonMode: true,
      repoRoot,
      stage: "generate",
    })
    rawText = result.text
    if (result.usage) {
      capturedUsage = {
        source: "api",
        stage: "generate",
        provider: result.provider,
        model: result.model,
        ...result.usage,
        ...(result.provider === "aipass" ? { costUsd: 0 } : {}),
        notes:
          result.provider === "aipass"
            ? `bun run generate (${input.format ?? "explainer"}) via TH-AI Passport`
            : `bun run generate (${input.format ?? "explainer"})`,
      }
    }
  }
  if (capturedUsage && onTokenUsage) {
    onTokenUsage(capturedUsage)
  }

  const parsed = extractJsonObject(rawText) as RawLlmBlueprint
  return mergeLlmBlueprint(base, parsed, input, provider)
}

export interface RawLlmBlueprint {
  title?: string
  subtitle?: string
  highlightWords?: string[]
  poll?: { question?: string; options?: string[] }
  beats?: Partial<BlueprintBeat>[]
  social?: {
    youtubeTitle?: string
    youtubeDescription?: string
    tags?: string[]
    instagramCaption?: string
    tiktokCaption?: string
    xText?: string
    linkedinCommentary?: string
  }
}

export function mergeLlmBlueprint(
  base: VideoBlueprint,
  parsed: RawLlmBlueprint,
  input: GenerateTopicInput,
  provider: LlmProvider
): VideoBlueprint {
  const isAd = base.format === "ad"
  const allowedDiagrams = new Set<DiagramKind>(
    isAd
      ? ["hero", "beforeAfter", "packshot", "review", "offer", "price", "metric", "compare", "timeline", "bars", "outro"]
      : ["hero", "metric", "compare", "timeline", "bars", "poll", "outro"]
  )
  const mergedBeats: BlueprintBeat[] =
    Array.isArray(parsed.beats) && parsed.beats.length >= 4
      ? parsed.beats.slice(0, 7).map((b, i) => {
          const fallback = base.beats[Math.min(i, base.beats.length - 1)]!
          const narration = (b.narration || fallback.narration).trim()
          const beatId = slugifyTopic(b.id || fallback.id || `beat-${i + 1}`, 20).replace(/-/g, "_")
          const diagram = allowedDiagrams.has(b.diagram as DiagramKind) ? (b.diagram as DiagramKind) : fallback.diagram
          return {
            id: beatId || `beat_${i + 1}`,
            chapter: truncateWords(b.chapter || fallback.chapter, 40),
            kicker: truncateWords(b.kicker || fallback.kicker, 32),
            headline: truncateWords(b.headline || fallback.headline, 48),
            stat: b.stat ? truncateWords(String(b.stat), 16) : fallback.stat,
            statLabel: b.statLabel ? truncateWords(String(b.statLabel), 34) : fallback.statLabel,
            bullets: Array.isArray(b.bullets) && b.bullets.length ? b.bullets.slice(0, 3).map((x) => truncateWords(String(x), 64)) : fallback.bullets,
            diagram,
            narration,
            dur: isAd
              ? Number(Math.max(3.6, Math.min(6.2, estimateBeatDuration(narration, base.lang) - 0.5)).toFixed(2))
              : estimateBeatDuration(narration, base.lang),
          }
        })
      : base.beats

  // Ensure unique beat IDs
  const seenIds = new Set<string>()
  for (let i = 0; i < mergedBeats.length; i++) {
    let bid = mergedBeats[i]!.id
    if (seenIds.has(bid)) bid = `${bid}_${i + 1}`
    seenIds.add(bid)
    mergedBeats[i]!.id = bid
  }

  const hasParsedPollOptions = Boolean(parsed.poll?.options && parsed.poll.options.length >= 2)
  const mergedPoll: VideoBlueprint["poll"] =
    !isAd && (base.poll || parsed.poll?.question)
      ? {
          question: truncateWords(parsed.poll?.question || base.poll?.question || "", 72),
          options: hasParsedPollOptions
            ? [truncateWords(String(parsed.poll!.options![0]), 34), truncateWords(String(parsed.poll!.options![1]), 34)]
            : (base.poll?.options ?? ["A", "B"]),
        }
      : base.poll

  const ai = detectAiPlatform({ override: input.aiPlatform, provider, cwd: process.cwd() })
  const llmTags =
    Array.isArray(parsed.social?.tags) && parsed.social.tags.length
      ? parsed.social.tags.slice(0, 12).map((t) => String(t))
      : base.social.youtube.tags
  const mergedTags =
    ai && !llmTags.some((t) => t.toLowerCase() === ai.tag) ? [...llmTags, ai.tag].slice(0, 12) : llmTags

  const pollReplyLine = mergedPoll
    ? `${mergedPoll.question} (${mergedPoll.options[0]} / ${mergedPoll.options[1]})`
    : undefined

  return {
    ...base,
    title: truncateWords(parsed.title || base.title, 46),
    subtitle: truncateWords(parsed.subtitle || base.subtitle, 60),
    highlightWords:
      Array.isArray(parsed.highlightWords) && parsed.highlightWords.length
        ? parsed.highlightWords.slice(0, 10).map((w) => String(w))
        : base.highlightWords,
    ...(mergedPoll ? { poll: mergedPoll } : {}),
    beats: mergedBeats,
    social: {
      youtube: {
        ...base.social.youtube,
        title: truncateWords(parsed.social?.youtubeTitle || base.social.youtube.title, 98),
        description: ensureBuildWithHashtag(parsed.social?.youtubeDescription || base.social.youtube.description, ai),
        tags: mergedTags,
        pinnedComment: isAd
          ? base.social.youtube.pinnedComment
          : pollReplyLine
            ? `${pollReplyLine} 👇`
            : base.social.youtube.pinnedComment,
      },
      instagram: {
        ...base.social.instagram,
        caption: ensureBuildWithHashtag(parsed.social?.instagramCaption || base.social.instagram.caption, ai),
      },
      tiktok: {
        ...base.social.tiktok,
        caption: ensureBuildWithHashtag(
          parsed.social?.tiktokCaption || parsed.social?.instagramCaption || base.social.tiktok.caption,
          ai
        ),
      },
      facebook: {
        description: ensureBuildWithHashtag(parsed.social?.instagramCaption || base.social.facebook.description, ai),
      },
      x: {
        text: ensureBuildWithHashtag(truncateForX(parsed.social?.xText || base.social.x.text, 240), ai, { maxLength: 240 }),
        ...(isAd
          ? base.social.x.replyText
            ? { replyText: base.social.x.replyText }
            : {}
          : pollReplyLine
            ? { replyText: pollReplyLine }
            : {}),
      },
      linkedin: {
        ...base.social.linkedin,
        title: truncateWords(parsed.title || base.social.linkedin.title, 180),
        commentary: ensureBuildWithHashtag(parsed.social?.linkedinCommentary || base.social.linkedin.commentary, ai),
      },
    },
  }
}

export function compileTimingJs(bp: VideoBlueprint): string {
  const beatRows = bp.beats.map((b) => ({
    id: b.id,
    dur: b.dur,
    items: [0.0, 0.45, 1.25, 2.25, Math.max(2.9, Number((b.dur - 1.1).toFixed(2)))],
  }))
  return `// Auto-generated shared timing table for ${bp.id}
;(function () {
  "use strict"

  const beats = ${JSON.stringify(beatRows, null, 2)}

  let t = 0
  for (const b of beats) {
    b.start = Number(t.toFixed(3))
    b.end = Number((t + b.dur).toFixed(3))
    b.at = (b.items || []).map((dt) => Number((b.start + dt).toFixed(3)))
    t += b.dur
  }

  const shift = (fromId, dt) => {
    let on = false
    for (const b of beats) {
      if (b.id === fromId) on = true
      if (on) {
        b.start = Number((b.start + dt).toFixed(3))
        b.end = Number((b.end + dt).toFixed(3))
        b.at = b.at.map((x) => Number((x + dt).toFixed(3)))
      }
    }
  }

  const T = Object.fromEntries(beats.map((b) => [b.id, b]))
  window.TIMING = window.TIMING || {}
  window.TIMING[${JSON.stringify(bp.id)}] = {
    beats,
    T,
    shift,
    duration: Number(t.toFixed(3)),
  }
})()
`
}

function rateToLocalSpeed(rate?: string): number | undefined {
  if (!rate) return undefined
  const m = rate.trim().match(/^([+-]?\d+(?:\.\d+)?)%$/)
  if (!m) return undefined
  const pct = Number(m[1])
  if (!Number.isFinite(pct) || pct === 0) return undefined
  return Number(Math.min(2, Math.max(0.5, 1 + pct / 100)).toFixed(2))
}

export function compileNarrationJson(bp: VideoBlueprint): string {
  let cursor = 0
  const beats = bp.beats.map((b) => {
    const start = Number((cursor + 0.15).toFixed(2))
    cursor += b.dur
    return {
      start,
      chapter: b.chapter,
      text: b.narration,
    }
  })
  const defaultEngine = process.env.LOCAL_TTS_URL?.trim() ? "local" : "edge"
  const engine = bp.voiceEngine?.trim() ? normalizeVoiceEngineFlag(bp.voiceEngine) : defaultEngine
  const localSpeed = rateToLocalSpeed(bp.rate)
  const localVoice = bp.lang === "th" ? "default" : "am_michael"
  const doc: Record<string, unknown> = {
    engine,
    voice: bp.voice,
    rate: bp.rate,
    gap: 0.2,
    duration: Number(cursor.toFixed(2)),
    local: {
      model: "auto",
      voice: localVoice,
      ...(localSpeed ? { speed: localSpeed } : {}),
    },
    elevenlabs: {
      voice: "JBFqnCBsd6RMkjVDRZzb",
      model: "eleven_multilingual_v2",
    },
    social: {
      title: bp.social.youtube.title,
      description: bp.social.youtube.description,
      tags: bp.social.youtube.tags,
    },
    ...(bp.hooks?.length ? { hooks: bp.hooks } : {}),
    beats,
  }
  return JSON.stringify(doc, null, 2) + "\n"
}

export function compileScoreJs(bp: VideoBlueprint): string {
  return `// Auto-generated Web Audio score & micro-SFX for ${bp.id}
;(function () {
  "use strict"

  const ID = ${JSON.stringify(bp.id)}
  const { beats, duration } = window.TIMING[ID]

  function score(k) {
    const sfx = k.sfx

    beats.forEach((b, idx) => {
      if (idx === 0) {
        sfx.subDrop(b.start + 0.04, { dur: 0.9, gain: 0.48 })
        sfx.whoosh(b.start + 0.2, { dur: 0.34, dir: "up", gain: 0.32 })
      } else if (idx === beats.length - 1) {
        sfx.riser(Math.max(0, b.start - 0.8), { dur: 0.8, gain: 0.18, f0: 180, f1: 880 })
        sfx.subDrop(b.start + 0.04, { dur: 0.85, gain: 0.42 })
      } else {
        sfx.whoosh(b.start, { dur: 0.32, dir: idx % 2 === 0 ? "up" : "down", gain: 0.32 })
        sfx.pop(b.start + 0.25, { f: 520 + idx * 70, gain: 0.22, pan: idx % 2 === 0 ? -0.25 : 0.25 })
      }
      sfx.click(b.start + 1.15, { f: 980 + idx * 90, gain: 0.13 })
      sfx.click(b.start + 2.2, { f: 1180 + idx * 60, gain: 0.11 })
    })

    // Subtle rhythmic pulse bed (auto-ducked under voiceover)
    const notes = [65.41, 65.41, 73.42, 82.41]
    for (let t = 0.25; t < duration - 0.5; t += 0.5) {
      const hz = notes[Math.floor(t / 2) % notes.length]
      k.tone(t, { f: hz, type: "triangle", dur: 0.3, gain: 0.09 })
    }
  }

  window.VIDEOS = window.VIDEOS || {}
  for (const suffix of ["", "-vertical", "-square"]) {
    const key = ID + suffix
    window.VIDEOS[key] = window.VIDEOS[key] || {}
    window.VIDEOS[key].score = score
  }
})()
`
}

export function compileVisualsJs(bp: VideoBlueprint): string {
  const palette = resolvePalette(bp.style)
  const seed = Array.from(bp.id).reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) % 99991, 137)
  const pollIdx = bp.beats.findIndex((b) => b.diagram === "poll")

  const isAd = bp.format === "ad"
  const adMeta = bp.ad ?? null
  const brandMeta = isAd && adMeta
    ? {
        ctaStyle: "commercial",
        copyrightOwner: adMeta.brandName,
        ctaHeadline: bp.lang === "th" ? `${bp.title} · ${adMeta.newPrice ?? ""}`.trim() : `${bp.title} · ${adMeta.newPrice ?? ""}`.trim(),
        ctaButtonLabel: adMeta.ctaLabel,
        ctaUrl: adMeta.ctaUrl,
        ctaAccent: palette.accent,
        ctaDurationSec: 3.4,
      }
    : { ctaDurationSec: 2.6 }

  const sceneData = bp.beats.map((b, i) => {
    // The poll card overlay (engagementPrompts) already shows the question and the
    // A/B options. A separate scene headline would sit under the card, so drop it
    // and keep the scene bullets identical to the card's options.
    const isPollScene = i === pollIdx && Boolean(bp.poll)
    return {
      id: b.id,
      kicker: b.kicker,
      headline: isPollScene ? "" : b.headline,
      stat: b.stat || "",
      statLabel: b.statLabel || "",
      bullets: isPollScene ? [...bp.poll!.options] : b.bullets,
      diagram: b.diagram,
    }
  })
  const pollPrompt =
    bp.poll && pollIdx >= 0
      ? `{ type: "poll", start: beats[${pollIdx}].start + 0.15, duration: Math.max(2.5, beats[${pollIdx}].dur - 0.4), text: ${JSON.stringify(bp.poll.question)}, options: ${JSON.stringify(bp.poll.options)} }`
      : null

  return `// Auto-generated deterministic Canvas 2D video for ${bp.id}
// Topic: ${bp.topic} | Format: ${bp.format ?? "explainer"} | Style: ${palette.id} | 100% pure function draw(ctx, W, H, t)
;(function () {
  "use strict"

  const ID = ${JSON.stringify(bp.id)}
  const IS_AD = ${JSON.stringify(isAd)}
  const AD = ${JSON.stringify(adMeta, null, 2)}
  const H = window.H
  const { beats, duration } = window.TIMING[ID]
  const nz = H.makeNoise(${seed})
  const P = ${JSON.stringify(palette, null, 2)}
  const SCENES = ${JSON.stringify(sceneData, null, 2)}

  const ph = (t, a, b) => H.clamp((t - a) / Math.max(0.001, b - a))
  const EO = (t, a, b) => H.ease.out(ph(t, a, b))

  function roundRect(ctx, x, y, w, h, r) {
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

  function wrapLines(ctx, text, maxW, maxLines) {
    const raw = String(text || "").trim()
    if (!raw) return []
    if (window.LAYOUT && window.LAYOUT.wrap) {
      return window.LAYOUT.wrap(ctx, raw, maxW).slice(0, maxLines)
    }
    const words = raw.split(/\\s+/)
    const lines = []
    let cur = ""
    for (const word of words) {
      const next = cur ? cur + " " + word : word
      if (ctx.measureText(next).width <= maxW || !cur) {
        cur = next
      } else {
        lines.push(cur)
        cur = word
        if (lines.length >= maxLines - 1) break
      }
    }
    if (cur && lines.length < maxLines) lines.push(cur)
    return lines.slice(0, maxLines)
  }

  function drawBackdrop(ctx, W, Hh, t) {
    const grad = ctx.createLinearGradient(0, 0, 0, Hh)
    grad.addColorStop(0, P.bgTop)
    grad.addColorStop(1, P.bgBottom)
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, W, Hh)

    // Subtle animated perspective grid
    ctx.save()
    ctx.strokeStyle = P.gridColor
    ctx.lineWidth = 1
    const spacing = W > Hh ? 56 : 64
    const offset = (t * 24) % spacing
    for (let x = -spacing; x <= W + spacing; x += spacing) {
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x, Hh)
      ctx.stroke()
    }
    for (let y = offset; y <= Hh; y += spacing) {
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(W, y)
      ctx.stroke()
    }

    // Deterministic ambient glow orbs
    for (let i = 0; i < 4; i++) {
      const ox = W * (0.18 + 0.22 * i) + Math.sin(t * (0.4 + i * 0.13) + i * 2) * W * 0.05
      const oy = Hh * (0.24 + 0.16 * (i % 3)) + Math.cos(t * (0.35 + i * 0.11) + i) * Hh * 0.04
      const r = Math.min(W, Hh) * (0.2 + 0.04 * (i % 2))
      const rg = ctx.createRadialGradient(ox, oy, 0, ox, oy, r)
      rg.addColorStop(0, i % 2 === 0 ? P.accent + "22" : P.accent2 + "1c")
      rg.addColorStop(1, "rgba(0,0,0,0)")
      ctx.fillStyle = rg
      ctx.fillRect(ox - r, oy - r, r * 2, r * 2)
    }
    ctx.restore()
  }

  function drawDiagram(ctx, scene, box, enter, t, localT) {
    const { x, y, w, h } = box
    const adKit = window.ADKIT
    if (adKit && scene.diagram === "packshot") {
      const img = AD && AD.productImage && window.LOADED_IMAGES ? window.LOADED_IMAGES[AD.productImage] : null
      adKit.packshot(ctx, img || null, x + w / 2, y + h / 2, w * 0.78, h * 0.86, t, {
        enter,
        rimColor: P.accent + "55",
        borderColor: P.cardBorder,
        shine: true,
        placeholderLabel: (AD && AD.brandName) || scene.headline,
      })
      if (AD && AD.offerBadge) {
        adKit.promoBadge(ctx, x + w - 84, y + 36, AD.offerBadge, t, {
          bg: P.danger,
          fg: "#FFFFFF",
          fontSize: Math.round(Math.max(18, Math.min(28, w * 0.036))),
          rotateDeg: 6,
          pulse: true,
          enter,
        })
      }
      return
    }
    if (adKit && scene.diagram === "beforeAfter") {
      adKit.beforeAfter(ctx, x, y, w, h, t, {
        split: 0.25 + 0.5 * EO(localT, 0.2, 2.2),
        beforeLabel: ${JSON.stringify(bp.lang === "th" ? "ก่อนใช้" : "BEFORE")},
        afterLabel: ${JSON.stringify(bp.lang === "th" ? "หลังใช้" : "AFTER")},
        beforeBg: "#1E293B",
        afterBg: P.accent2,
        afterBadgeBg: P.accent,
        accent: "#FFFFFF",
      })
      return
    }
    if (adKit && scene.diagram === "review") {
      adKit.reviewCard(ctx, x, y, w, h, t, {
        rating: 4.9,
        quote: (AD && AD.reviewQuote) || (scene.bullets && scene.bullets[0]) || scene.headline,
        author: (AD && AD.reviewAuthor) || (AD && AD.brandName) || "Verified Customer",
        badge: ${JSON.stringify(bp.lang === "th" ? "ยืนยันผู้ซื้อจริง" : "Verified Buyer")},
        accent: "#FBBF24",
        dark: !P.lightTheme,
        enter,
      })
      return
    }
    if (adKit && (scene.diagram === "price" || scene.diagram === "offer")) {
      ctx.save()
      roundRect(ctx, x, y, w, h, 22)
      ctx.fillStyle = P.cardBg
      ctx.fill()
      ctx.lineWidth = 2
      ctx.strokeStyle = P.cardBorder
      ctx.stroke()
      ctx.restore()

      adKit.priceSlash(ctx, x + w / 2, y + h * 0.42, localT, {
        oldPrice: (AD && AD.oldPrice) || "",
        newPrice: (AD && AD.newPrice) || scene.stat,
        saveLabel: AD && AD.offerBadge,
        accent: P.danger,
        priceColor: P.text,
        newSize: Math.round(Math.min(w * 0.14, h * 0.28, 76)),
        oldSize: Math.round(Math.min(w * 0.06, h * 0.13, 32)),
        enter,
      })
      if (AD && AD.promoCode && h >= 220) {
        adKit.promoCode(ctx, x + w / 2, y + h - 56, AD.promoCode, t, {
          label: ${JSON.stringify(bp.lang === "th" ? "ใช้โค้ดส่วนลด" : "PROMO CODE")},
          accent: P.accent,
          width: Math.min(w - 40, 340),
          height: 68,
          enter,
        })
      }
      return
    }

    ctx.save()
    roundRect(ctx, x, y, w, h, 22)
    ctx.fillStyle = P.cardBg
    ctx.fill()
    ctx.lineWidth = 2
    ctx.strokeStyle = P.cardBorder
    ctx.stroke()
    ctx.clip()

    const pad = Math.round(Math.min(w, h) * 0.08)
    const innerW = w - pad * 2

    if (scene.diagram === "bars") {
      const bars = [
        { label: "Baseline", val: 0.32, color: P.muted },
        { label: "Optimized", val: 0.68, color: P.accent2 },
        { label: "Target", val: 0.94, color: P.accent },
      ]
      const rowH = Math.min(82, (h - pad * 2) / bars.length)
      bars.forEach((bar, i) => {
        const p = EO(enter, i * 0.14, 0.55 + i * 0.14)
        const by = y + pad + i * rowH + 8
        const bw = Math.max(14, innerW * bar.val * p)
        ctx.fillStyle = P.muted
        ctx.font = "600 " + Math.round(Math.max(18, w * 0.026)) + "px " + P.monoFont
        ctx.textAlign = "left"
        ctx.textBaseline = "top"
        ctx.fillText(bar.label.toUpperCase(), x + pad, by)
        roundRect(ctx, x + pad, by + 28, bw, Math.max(18, rowH * 0.34), 9)
        ctx.fillStyle = bar.color
        ctx.fill()
      })
    } else if (scene.diagram === "timeline") {
      const steps = ["INPUT", "PROCESS", "VERIFY", "OUTPUT"]
      const cy = y + h * 0.54
      ctx.strokeStyle = P.accent + "66"
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.moveTo(x + pad + 24, cy)
      ctx.lineTo(x + pad + 24 + (innerW - 48) * enter, cy)
      ctx.stroke()
      steps.forEach((step, i) => {
        const nx = x + pad + 24 + ((innerW - 48) * i) / (steps.length - 1)
        const p = EO(enter, i * 0.15, 0.45 + i * 0.15)
        ctx.beginPath()
        ctx.arc(nx, cy, 16 * p + 2, 0, Math.PI * 2)
        ctx.fillStyle = i % 2 === 0 ? P.accent : P.accent2
        ctx.fill()
        ctx.fillStyle = P.text
        ctx.font = "700 " + Math.round(Math.max(14, w * 0.022)) + "px " + P.monoFont
        ctx.textAlign = "center"
        ctx.textBaseline = "top"
        ctx.fillText(step, nx, cy + 26)
      })
    } else {
      // Hero / Metric / Poll / Outro visual card with stat + live waveform pulse
      const statSize = Math.round(Math.min(w * 0.14, h * 0.28, 96))
      if (scene.stat) {
        ctx.fillStyle = P.accent
        ctx.font = "800 " + statSize + "px " + P.displayFont
        ctx.textAlign = "left"
        ctx.textBaseline = "top"
        ctx.fillText(scene.stat, x + pad, y + pad)
      }
      if (scene.statLabel) {
        ctx.fillStyle = P.muted
        ctx.font = "600 " + Math.round(Math.max(18, w * 0.028)) + "px " + P.monoFont
        ctx.textAlign = "left"
        ctx.textBaseline = "top"
        ctx.fillText(scene.statLabel.toUpperCase(), x + pad, y + pad + statSize + 10)
      }

      // Deterministic animated signal wave at bottom of card
      const waveY = y + h - pad - 24
      ctx.beginPath()
      for (let sx = 0; sx <= innerW; sx += 10) {
        const n = nz.n2(sx * 0.015 + t * 1.6, 0.5) * 18 * enter
        const px = x + pad + sx
        const py = waveY + Math.sin(sx * 0.03 + t * 5) * 10 * enter + n
        if (sx === 0) ctx.moveTo(px, py)
        else ctx.lineTo(px, py)
      }
      ctx.strokeStyle = P.accent2
      ctx.lineWidth = 3
      ctx.stroke()
    }
    ctx.restore()
  }

  function draw(ctx, W, Hh, t) {
    drawBackdrop(ctx, W, Hh, t)

    const vp = window.LAYOUT
      ? window.LAYOUT.viewport(W, Hh, IS_AD ? "ad" : "organic")
      : {
          vertical: Hh > W * 1.1,
          safe: { left: W * 0.08, right: W * 0.86, top: Hh * 0.11, bottom: Hh * 0.78, w: W * 0.78, h: Hh * 0.67 },
        }

    // Resolve active beat
    let idx = beats.length - 1
    for (let i = 0; i < beats.length; i++) {
      if (t >= beats[i].start && t < beats[i].end) {
        idx = i
        break
      }
    }
    const beat = beats[idx]
    const scene = SCENES[idx] || SCENES[0]
    const enter = EO(t, beat.start, beat.start + 0.55)

    const sx = vp.safe.left
    const sw = vp.safe.w
    const topY = vp.vertical ? vp.safe.top + 88 : vp.safe.top + 36

    // Kicker pill
    ctx.save()
    ctx.globalAlpha = enter
    const kickerSize = Math.round(vp.vertical ? 26 : 20)
    ctx.font = "700 " + kickerSize + "px " + P.monoFont
    const kickerText = String(scene.kicker || "").toUpperCase()
    const kw = Math.min(sw, ctx.measureText(kickerText).width + 32)
    roundRect(ctx, sx, topY, kw, kickerSize + 18, 10)
    ctx.fillStyle = P.accent + "24"
    ctx.fill()
    ctx.strokeStyle = P.accent
    ctx.lineWidth = 1.5
    ctx.stroke()
    ctx.fillStyle = P.accent
    ctx.textAlign = "left"
    ctx.textBaseline = "top"
    ctx.fillText(kickerText, sx + 16, topY + 9)

    // Headline (wrapped safely inside safe width)
    const headSize = Math.round(vp.vertical ? 54 : 44)
    ctx.font = "800 " + headSize + "px " + P.displayFont
    ctx.fillStyle = P.text
    const headLines = wrapLines(ctx, scene.headline, sw, 2)
    const headTop = topY + kickerSize + 36
    headLines.forEach((line, li) => {
      ctx.fillText(line, sx, headTop + li * (headSize * 1.18))
    })

    // Visual diagram card
    // Reserve at least one headline row so a headline-less scene (poll) keeps its panel clear of the overlay card
    const cardTop = headTop + Math.max(1, headLines.length) * (headSize * 1.18) + (vp.vertical ? 34 : 24)
    const cardH = Math.round(vp.vertical ? (IS_AD ? 380 : 360) : 220)
    drawDiagram(ctx, scene, { x: sx, y: cardTop, w: sw, h: cardH }, enter, t, t - beat.start)

    // Bullet points (guaranteed inside safe area above kinetic captions)
    const bulletTop = cardTop + cardH + (vp.vertical ? 34 : 22)
    const bulletSize = Math.round(vp.vertical ? 30 : 22)
    ctx.font = "600 " + bulletSize + "px " + P.bodyFont
    const maxY = vp.safe.bottom - (vp.vertical ? 140 : 48)
    let curY = bulletTop
    ;(scene.bullets || []).slice(0, 2).forEach((bText, bi) => {
      const bpEnter = EO(t, beat.start + 0.35 + bi * 0.35, beat.start + 0.85 + bi * 0.35)
      if (bpEnter <= 0.01 || curY + bulletSize > maxY) return
      ctx.save()
      ctx.globalAlpha = bpEnter
      ctx.fillStyle = P.accent2
      ctx.fillText("▸", sx, curY)
      ctx.fillStyle = P.text
      const bLines = wrapLines(ctx, bText, sw - 34, 2)
      bLines.forEach((bl) => {
        if (curY + bulletSize <= maxY) {
          ctx.fillText(bl, sx + 30, curY)
          curY += Math.round(bulletSize * 1.28)
        }
      })
      curY += 10
      ctx.restore()
    })
    ctx.restore()
  }

  ${pollPrompt ? `const POLL_PROMPT = ${pollPrompt}
` : ""}
  const sharedMeta = {
    duration,
    fps: 60,
    lang: ${JSON.stringify(bp.lang)},
    ${isAd ? `safeMode: "ad",` : ""}
    ${isAd && adMeta?.brandLogo ? `logo: ${JSON.stringify(adMeta.brandLogo)},` : ""}
    ${isAd && adMeta?.productImage ? `images: [${JSON.stringify(adMeta.productImage)}],` : ""}
    voice: ID + "-voice.mp3",
    captionTheme: ${JSON.stringify(bp.captionTheme)},
    highlightWords: ${JSON.stringify(bp.highlightWords)},
    brand: ${JSON.stringify(brandMeta)},
    ${
      bp.series
        ? `series: ${JSON.stringify({ ...bp.series, cliffhangerSec: 2.6, showBadge: true })},`
        : ""
    }
    ${pollPrompt ? `engagementPrompts: [{ ...POLL_PROMPT, position: "top" }],` : ""}
    progressBar: {
      enabled: true,
      position: "top",
      color: P.accent,
      markers: beats.slice(1).map((b) => b.start),
    },
  }

  window.VIDEOS = window.VIDEOS || {}
  window.VIDEOS[ID] = { draw, width: 1280, height: 720, ...sharedMeta }
  window.VIDEOS[ID + "-vertical"] = {
    draw, width: 1080, height: 1920, ...sharedMeta,
    ${pollPrompt ? `// Portrait: the bottom slot (y≈H*0.62) clears the scene panel and the captions
    engagementPrompts: [{ ...POLL_PROMPT, position: "bottom" }],` : ""}
  }
  window.VIDEOS[ID + "-square"] = { draw, width: 1080, height: 1080, ...sharedMeta }
})()
`
}

export function compileSocialJson(bp: VideoBlueprint): string {
  const doc = {
    youtube: bp.social.youtube,
    instagram: bp.social.instagram,
    tiktok: bp.social.tiktok,
    facebook: bp.social.facebook,
    x: bp.social.x,
    linkedin: bp.social.linkedin,
    files: {
      verticalVideo: `out/${bp.id}-vertical.mp4`,
      landscapeVideo: `out/${bp.id}.mp4`,
      squareVideo: `out/${bp.id}-square.mp4`,
      thumbnail: `out/${bp.id}-thumb.png`,
      coverVertical: `out/${bp.id}-cover-vertical.png`,
      srt: `out/${bp.id}.srt`,
    },
  }
  return JSON.stringify(doc, null, 2) + "\n"
}

export function registerProjectInIndex(repoRoot: string, id: string): boolean {
  const indexPath = join(repoRoot, "projects", "index.ts")
  const existing = existsSync(indexPath) ? readFileSync(indexPath, "utf8") : ""
  const imports = [`import "./${id}/timing.js"`, `import "./${id}/visuals.js"`, `import "./${id}/score.js"`]
  const missing = imports.filter((line) => !existing.includes(line))
  if (missing.length === 0) return false
  const sep = existing.endsWith("\n") || existing.length === 0 ? "" : "\n"
  writeFileSync(indexPath, `${existing}${sep}${missing.join("\n")}\n`)
  return true
}

export async function generateProject(
  repoRoot: string,
  input: GenerateTopicInput,
  opts: { force?: boolean } = {}
): Promise<{
  id: string
  projectDir: string
  providerUsed: Exclude<GeneratorProvider, "auto">
  blueprint: VideoBlueprint
  createdFiles: string[]
  tokenUsage?: TokenUsageEvent
}> {
  const requested = input.provider ?? "auto"
  const providerUsed: Exclude<GeneratorProvider, "auto"> =
    requested === "auto" ? detectAvailableLlmProvider(process.env, repoRoot) : requested

  let capturedTokenUsage: Partial<TokenUsageEvent> | undefined
  const blueprint =
    providerUsed === "template"
      ? buildTemplateBlueprint(input)
      : await generateBlueprintWithLlm(
          input,
          providerUsed,
          (u) => {
            capturedTokenUsage = u
          },
          repoRoot
        )

  if (input.voiceEngine?.trim()) {
    blueprint.voiceEngine = normalizeVoiceEngineFlag(input.voiceEngine)
  } else if (!blueprint.voiceEngine) {
    blueprint.voiceEngine = process.env.LOCAL_TTS_URL?.trim() ? "local" : "edge"
  }

  const projectDir = join(repoRoot, "projects", blueprint.id)
  if (existsSync(join(projectDir, "visuals.js")) && !opts.force) {
    throw new Error(`Project already exists at ${projectDir}. Pass --force to overwrite.`)
  }
  mkdirSync(projectDir, { recursive: true })

  const files: [string, string][] = [
    ["timing.js", compileTimingJs(blueprint)],
    ["narration.json", compileNarrationJson(blueprint)],
    ["visuals.js", compileVisualsJs(blueprint)],
    ["score.js", compileScoreJs(blueprint)],
    ["social.json", compileSocialJson(blueprint)],
  ]

  const createdFiles: string[] = []
  for (const [name, content] of files) {
    const filePath = join(projectDir, name)
    writeFileSync(filePath, content)
    createdFiles.push(filePath)
  }

  let savedTokenUsage: TokenUsageEvent | undefined
  if (capturedTokenUsage) {
    const res = appendProjectTokenEvent(projectDir, blueprint.id, capturedTokenUsage)
    savedTokenUsage = res.event
    createdFiles.push(join(projectDir, "usage.json"))
  }

  registerProjectInIndex(repoRoot, blueprint.id)

  return {
    id: blueprint.id,
    projectDir,
    providerUsed,
    blueprint,
    createdFiles,
    tokenUsage: savedTokenUsage,
  }
}

async function main() {
  const tutorialRoot = join(import.meta.dir, "..")
  const repoRoot = join(tutorialRoot, "..", "..")
  loadSocialEnv(tutorialRoot)

  const { flags, positional } = parseArgs(process.argv.slice(2))
  const topic = (typeof flags.topic === "string" && flags.topic.trim()) || positional.join(" ").trim()

  if (!topic || flags.help || flags.h) {
    console.log(`
Usage: bun run generate --topic "<topic>" [options]

Options:
  --topic "<text>"         Topic or product to generate a video about (or pass as positional arg)
  --id <slug>              Custom project slug (default: slugified topic)
  --format <explainer|ad>  Video structure: explainer (default) or ad (AIDA/PAS commercial)
  --style <style>          Visual style (${Object.keys(STYLE_PALETTES).join(" | ")})
  --lang <en|th>           Narration & copy language (auto-detected if omitted)
  --voice-engine <name>    TTS engine (edge | local | creator | elevenlabs | gcp | openai | gemini | paxa | say)
  --provider <name>        auto | aipass | gemini | anthropic | openai | template (default: auto)
  --ai-platform <id>       Override AI platform badge/hashtag (gemini|claude|codex|cursor|...|auto|none)
  --facts "<f1|f2|f3>"     Pipe-separated facts or product selling points
  --tags "<a,b,c>"         Comma-separated SEO tags
  --series "<name>"        Series name for episode badge (e.g. "Tech Stories")
  --episode <n>            Episode number
  --next-title "<title>"   Cliffhanger next episode title
  --brand "<name>"         [ad] Brand / advertiser name
  --cta "<label>"          [ad] Commercial CTA button text (e.g. "สั่งซื้อเลย", "Shop Now")
  --url "<text>"           [ad] Destination URL / LINE OA shown in commercial CTA
  --old-price "<price>"    [ad] Strikethrough original price (e.g. "฿1,490")
  --price "<price>"        [ad] Promotional price (e.g. "฿890")
  --code "<promo>"         [ad] Promo / coupon code (e.g. "SAVE40")
  --badge "<label>"        [ad] Offer badge label (e.g. "ลด 40%")
  --image "<path>"         [ad] Product photo path relative to public/
  --logo "<path>"          [ad] Brand logo path relative to public/
  --force                  Overwrite existing project files in projects/<id>/

Examples:
  bun run generate --topic "Why GPS Needs Einstein's Relativity" --style flat-science
  bun run generate --format ad --topic "เซรั่มวิตามินซี GlowLab" --brand "GlowLab" --old-price "฿1,290" --price "฿690" --code "GLOW40" --provider template
`)
    process.exit(0)
  }

  const rawFacts = typeof flags.facts === "string" ? flags.facts.split("|").map((s) => s.trim()).filter(Boolean) : []
  const rawTags = typeof flags.tags === "string" ? flags.tags.split(",").map((s) => s.trim()).filter(Boolean) : []
  const lang = flags.lang === "th" || flags.lang === "en" ? flags.lang : undefined
  const provider =
    typeof flags.provider === "string" &&
    ["auto", "aipass", "gemini", "anthropic", "openai", "template"].includes(flags.provider)
      ? (flags.provider as GeneratorProvider)
      : "auto"

  const format: VideoFormat = flags.format === "ad" ? "ad" : "explainer"
  const result = await generateProject(
    repoRoot,
    {
      topic,
      id: typeof flags.id === "string" ? flags.id : undefined,
      format,
      style: typeof flags.style === "string" ? flags.style : undefined,
      lang,
      voiceEngine: typeof flags["voice-engine"] === "string" ? flags["voice-engine"] : undefined,
      facts: rawFacts,
      tags: rawTags,
      series: typeof flags.series === "string" ? flags.series : undefined,
      episode: typeof flags.episode === "string" ? Number(flags.episode) : undefined,
      nextTitle: typeof flags["next-title"] === "string" ? flags["next-title"] : undefined,
      brandName: typeof flags.brand === "string" ? flags.brand : undefined,
      ctaLabel: typeof flags.cta === "string" ? flags.cta : undefined,
      ctaUrl: typeof flags.url === "string" ? flags.url : undefined,
      oldPrice: typeof flags["old-price"] === "string" ? flags["old-price"] : undefined,
      newPrice: typeof flags.price === "string" ? flags.price : undefined,
      promoCode: typeof flags.code === "string" ? flags.code : undefined,
      offerBadge: typeof flags.badge === "string" ? flags.badge : undefined,
      productImage: typeof flags.image === "string" ? flags.image : undefined,
      brandLogo: typeof flags.logo === "string" ? flags.logo : undefined,
      provider,
      aiPlatform: typeof flags["ai-platform"] === "string" ? flags["ai-platform"] : undefined,
    },
    { force: Boolean(flags.force) }
  )

  console.log(`\n✅ Generated code-motion project: ${result.id}`)
  console.log(`   Provider: ${result.providerUsed}`)
  if (result.tokenUsage) {
    const t = result.tokenUsage
    console.log(
      `   Tokens:   ${t.inputTokens.toLocaleString()} in / ${t.outputTokens.toLocaleString()} out${t.cachedInputTokens ? ` / ${t.cachedInputTokens.toLocaleString()} cached` : ""} (${t.model})`
    )
  }
  console.log(`   Style:    ${result.blueprint.style} (${result.blueprint.lang})`)
  console.log(`   Beats:    ${result.blueprint.beats.length} (${result.blueprint.beats.reduce((s, b) => s + b.dur, 0).toFixed(1)}s)`)
  console.log(`   Folder:   ${result.projectDir}`)
  for (const f of result.createdFiles) console.log(`   - ${f}`)
}

if (import.meta.main) {
  main().catch((err) => {
    console.error(`\n❌ [ERROR] ${err.message}`)
    process.exit(1)
  })
}
