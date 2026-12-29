import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { buildAudioPolishFilter } from "../scripts/audio-polish"
import { trackToSrt, trackToVtt } from "../scripts/captions-lib"
import { buildTemplateBlueprint, compileNarrationJson, normalizeVoiceEngineFlag } from "../scripts/generate-project"
import { auditPipelineEnv } from "../scripts/pipeline-lib"
import { appendBrandFooter, detectContentLanguage, parseArgs } from "../scripts/social-utils"
import { CAPTION_THEMES, inferCaptionTheme } from "../src/KineticCaptions"
import { drawBrandOverlay } from "../src/lib/brandOverlay"
import {
  computeDuckedVolume,
  computeSpeechActivity,
  drawCreatorOverlays,
  formatEpisodeBadge,
  resolvePresenterRect,
} from "../src/lib/creatorOverlay"
import {
  drawThumbnailOverlay,
  inferThumbnailTheme,
  resolveThumbnailSafeBox,
  THUMBNAIL_THEMES,
} from "../src/lib/thumbnailOverlay"

const root = join(import.meta.dir, "..")

function createMockCtx(width: number, height: number) {
  const drawnText: string[] = []
  const noop = () => {}
  const grad = { addColorStop: noop }
  const ctx = {
    canvas: { width, height },
    fillStyle: "",
    strokeStyle: "",
    font: "",
    textAlign: "left",
    textBaseline: "top",
    lineWidth: 1,
    lineJoin: "miter",
    globalAlpha: 1,
    globalCompositeOperation: "source-over",
    shadowColor: "transparent",
    shadowBlur: 0,
    shadowOffsetY: 0,
    save: noop,
    restore: noop,
    setTransform: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    clearRect: noop,
    fillRect: noop,
    strokeRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    arc: noop,
    clip: noop,
    fill: noop,
    stroke: noop,
    setLineDash: noop,
    drawImage: noop,
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    measureText: (text: string) => ({ width: String(text).length * 14 }),
    fillText: (text: string) => drawnText.push(String(text)),
    strokeText: noop,
  }
  return { ctx: ctx as unknown as CanvasRenderingContext2D, drawnText }
}

describe("Top 5 Creator Growth Features", () => {
  test("1. Thumbnail & 9:16 Cover Generator keeps portrait headlines inside 1:1 profile-grid safe area", () => {
    const src = readFileSync(join(root, "src/lib/thumbnailOverlay.ts"), "utf8")
    expect(src).not.toMatch(/Math\.random|Date\.now/)
    expect(Object.keys(THUMBNAIL_THEMES).length).toBeGreaterThanOrEqual(5)

    expect(inferThumbnailTheme("isan-ghost-ep01")).toBe("horror-red")
    expect(inferThumbnailTheme("flutter-2026")).toBe("neon-cyan")
    expect(inferThumbnailTheme("horoscope-2027-ep01")).toBe("editorial-gold")

    const boxVert = resolveThumbnailSafeBox(1080, 1920)
    expect(boxVert.isPortrait).toBe(true)
    expect(boxVert.profileGridBox).toEqual({ x: 0, y: 420, w: 1080, h: 1080 })
    expect(boxVert.y).toBeGreaterThanOrEqual(boxVert.profileGridBox.y)
    expect(boxVert.y + boxVert.h).toBeLessThanOrEqual(boxVert.profileGridBox.y + boxVert.profileGridBox.h)

    const { ctx, drawnText } = createMockCtx(1080, 1920)
    drawThumbnailOverlay(ctx, {
      width: 1080,
      height: 1920,
      title: "CODE YOUR VIDEOS",
      subtitle: "60 FPS Canvas Engine",
      badge: "EP. 01",
      handle: "@demo.motion",
      theme: "neon-cyan",
      showSafeGrid: true,
    })
    expect(drawnText.some((t) => t.includes("EP. 01"))).toBe(true)
    expect(drawnText.some((t) => t.includes("CODE"))).toBe(true)
    expect(drawnText.some((t) => t.includes("@demo.motion"))).toBe(true)
    expect(drawnText.some((t) => t.includes("1:1 PROFILE GRID SAFE AREA"))).toBe(true)
  })

  test("2. Creator Presence, Series Badge, Cliffhanger End-Card & Engagement Prompts render deterministically", () => {
    const src = readFileSync(join(root, "src/lib/creatorOverlay.ts"), "utf8")
    expect(src).not.toMatch(/Math\.random|Date\.now/)

    expect(formatEpisodeBadge({ episode: 1, total: 5, name: "Isan Ghost" }, "en")).toBe("Isan Ghost · EP.01 / 05")
    expect(formatEpisodeBadge({ episode: 2, total: 5, name: "ผีอีสาน" }, "th")).toBe("ผีอีสาน · ตอนที่ 2/5")

    const rectVert = resolvePresenterRect(
      { mode: "avatar", position: "bottom-right", shape: "circle", size: 0.2 },
      1080,
      1920,
      5,
      30
    )
    expect(rectVert.active).toBe(true)
    // Stays clear of TikTok right action rail (15% right margin) and bottom caption zone (28% bottom margin)
    expect(rectVert.x + rectVert.w).toBeLessThanOrEqual(Math.round(1080 * 0.86))
    expect(rectVert.y + rectVert.h).toBeLessThanOrEqual(Math.round(1920 * 0.73))

    const { ctx, drawnText } = createMockCtx(1080, 1920)
    drawCreatorOverlays(ctx, {
      t: 28.5,
      duration: 30,
      width: 1080,
      height: 1920,
      lang: "th",
      handle: "@demo.motion",
      presenter: { mode: "avatar", position: "bottom-left", label: "@demo.motion" },
      series: { episode: 1, total: 5, nextTitle: "คืนหอนที่ศาลาวัด" },
      prompts: [
        {
          type: "poll",
          start: 27,
          duration: 3,
          text: "ถ้าเป็นคุณจะอยู่ต่อหรือหนี?",
          options: ["A: อยู่ต่อ", "B: หนีทันที"],
        },
      ],
      progressBar: { enabled: true, markers: [10, 20] },
      speechLevel: 0.9,
    })

    expect(drawnText.some((t) => t.includes("EP.01 / 05"))).toBe(true)
    expect(drawnText.some((t) => t.includes("ถ้าเป็นคุณจะอยู่ต่อหรือหนี?"))).toBe(true)
    expect(drawnText.some((t) => t.includes("A: อยู่ต่อ"))).toBe(true)
    expect(drawnText.some((t) => t.includes("ตอนต่อไป EP.02"))).toBe(true)
    expect(drawnText.some((t) => t.includes("คืนหอนที่ศาลาวัด"))).toBe(true)
  })

  test("3. Style-matched Caption Themes & SRT/VTT subtitle exporters handle EN and unspaced TH", () => {
    expect(Object.keys(CAPTION_THEMES)).toContain("neon-tech")
    expect(Object.keys(CAPTION_THEMES)).toContain("horror")
    expect(inferCaptionTheme("isan-s2-ep03")).toBe("horror")
    expect(inferCaptionTheme("code-motion-launch")).toBe("neon-tech")
    expect(inferCaptionTheme("thailand-history")).toBe("gold-editorial")

    const enSrt = trackToSrt({
      locale: "en-US",
      words: [
        { word: "Code", start: 0.2, end: 0.5 },
        { word: "your", start: 0.55, end: 0.8 },
        { word: "videos.", start: 0.85, end: 1.3 },
      ],
    })
    expect(enSrt).toContain("00:00:00,200 --> 00:00:01,300")
    expect(enSrt).toContain("Code your videos.")

    const thVtt = trackToVtt({
      locale: "th-TH",
      words: [
        { word: "สร้าง", start: 1.0, end: 1.3 },
        { word: "วิดีโอ", start: 1.32, end: 1.7 },
        { word: "ด้วยโค้ด", start: 1.72, end: 2.2 },
      ],
    })
    expect(thVtt.startsWith("WEBVTT")).toBe(true)
    expect(thVtt).toContain("00:00:01.000 --> 00:00:02.200")
    expect(thVtt).toContain("สร้างวิดีโอด้วยโค้ด")
  })

  test("4. Audio Polish (-14 LUFS, --loop fades) and automatic BGM ducking under speech", () => {
    expect(buildAudioPolishFilter()).toBe("loudnorm=I=-14:TP=-1.5:LRA=11")
    const loopFilter = buildAudioPolishFilter({ targetLufs: -14, loop: true, durationSec: 30 })
    expect(loopFilter).toContain("loudnorm=I=-14:TP=-1.5:LRA=11")
    expect(loopFilter).toContain("afade=t=in:st=0:d=0.08")
    expect(loopFilter).toContain("afade=t=out:st=29.84:d=0.16")

    const words = [{ word: "Hello", start: 2.0, end: 3.0 }]
    expect(computeSpeechActivity(words, 0.5)).toBe(0)
    expect(computeSpeechActivity(words, 2.5)).toBe(1)
    expect(computeSpeechActivity(words, 3.11)).toBeGreaterThan(0.4)
    expect(computeSpeechActivity(words, 3.11)).toBeLessThan(0.6)

    const quietVol = computeDuckedVolume(words, 0.5, { hasVoice: true, baseVolume: 0.5, duckVolume: 0.12 })
    const speakingVol = computeDuckedVolume(words, 2.5, { hasVoice: true, baseVolume: 0.5, duckVolume: 0.12 })
    expect(quietVol).toBe(0.5)
    expect(speakingVol).toBe(0.12)
  })

  test("5. Distribution helpers detect Thai/English language and support TikTok/Facebook footers & flags", () => {
    expect(detectContentLanguage("เรื่องผีอีสาน ตอนที่ 1")).toBe("th")
    expect(detectContentLanguage("How Time Zones Started")).toBe("en")
    expect(detectContentLanguage("English title", "th-TH")).toBe("th")

    const demoAccounts = [
      { short: "YT", platform: "YouTube", handle: "@DemoChannel", url: "https://www.youtube.com/@DemoChannel" },
      { short: "TT", platform: "TikTok", handle: "@demo.motion", url: "https://www.tiktok.com/@demo.motion" },
      { short: "IG", platform: "Instagram", handle: "@demo.ig", url: "https://www.instagram.com/demo.ig/" },
      { short: "FB", platform: "Facebook", handle: "demo.page", url: "https://www.facebook.com/demo.page/" },
    ]
    const ttFooter = appendBrandFooter("Animated with code!", "tiktok", {
      copyrightOwner: "Demo Studio",
      copyrightYear: "2026",
      socialAccounts: demoAccounts,
    })
    expect(ttFooter).toContain("@demo.motion")
    expect(ttFooter).not.toContain("YT:")
    expect(ttFooter).not.toContain("IG:")
    expect(ttFooter).toContain("© 2026 Demo Studio")

    const fbFooter = appendBrandFooter("เรื่องเล่าด้วยโค้ด", "facebook", {
      copyrightOwner: "Demo Studio",
      copyrightYear: "2026",
      socialAccounts: demoAccounts,
    })
    expect(fbFooter).toContain("กดติดตาม")
    expect(fbFooter).toContain("demo.page")
    expect(fbFooter).not.toContain("TT:")
    expect(fbFooter).not.toContain("YT:")

    const parsed = parseArgs(["--export-kit", "--no-srt", "--no-comment", "time-zones"])
    expect(parsed.flags["export-kit"]).toBe(true)
    expect(parsed.flags["no-srt"]).toBe(true)
    expect(parsed.flags["no-comment"]).toBe(true)
    expect(parsed.positional).toEqual(["time-zones"])
  })

  test("6. Voice engine validation, default edge fallback, and portrait clean CTA overflow/overlap safety", () => {
    expect(normalizeVoiceEngineFlag("creator")).toBe("creator")
    expect(normalizeVoiceEngineFlag("f5-tts")).toBe("local")
    expect(normalizeVoiceEngineFlag("chirp3")).toBe("gcp")
    expect(() => normalizeVoiceEngineFlag("bogus-tts")).toThrow(/Unsupported --voice-engine/)

    const prevLocalUrl = process.env.LOCAL_TTS_URL
    try {
      delete process.env.LOCAL_TTS_URL
      const bp = buildTemplateBlueprint({ topic: "Test Topic" })
      const nar = JSON.parse(compileNarrationJson(bp))
      expect(nar.engine).toBe("edge")
    } finally {
      if (prevLocalUrl !== undefined) process.env.LOCAL_TTS_URL = prevLocalUrl
    }

    const auditWithLocal = auditPipelineEnv(root, { LOCAL_TTS_URL: "http://127.0.0.1:8880/v1" })
    expect(auditWithLocal.find((r) => r.service === "Voiceover TTS")?.detail).toContain("Local TTS")

    // Portrait drawBrandOverlay with attribution + AI badge + clean CTA passes maxWidth and avoids vertical overlap
    const fillCalls: Array<{ text: string; x: number; y: number; maxWidth?: number }> = []
    const { ctx } = createMockCtx(1080, 1920)
    ;(ctx as unknown as { fillText: (t: string, x: number, y: number, mw?: number) => void }).fillText = (
      text: string,
      x: number,
      y: number,
      maxWidth?: number
    ) => {
      fillCalls.push({ text: String(text), x, y, maxWidth })
    }
    drawBrandOverlay(ctx, {
      id: "suez-story-vertical",
      duration: 30,
      t: 28.5,
      width: 1080,
      height: 1920,
      brand: {
        attribution: "Imagery © Esri, Maxar, Earthstar Geographics, GIS User Community",
        aiPlatform: "gemini",
        ctaHeadline: "Follow for More Long-Form Engineering Deep Dives",
        socialHandle: "@customstudio",
      },
    })
    const aiCall = fillCalls.find((c) => c.text === "#buildwithgemini")
    const ctaHeadCall = fillCalls.find((c) => c.text.includes("Follow for More"))
    const ctaSubCall = fillCalls.find((c) => c.text === "@customstudio")
    expect(aiCall).toBeDefined()
    expect(ctaHeadCall?.maxWidth).toBeGreaterThan(0)
    expect(ctaSubCall?.maxWidth).toBeGreaterThan(0)
    // CTA headline must sit cleanly below the wrapped AI platform pill
    expect(ctaHeadCall!.y).toBeGreaterThan(aiCall!.y)
  })
})
