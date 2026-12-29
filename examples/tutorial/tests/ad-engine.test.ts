import { describe, expect, test } from "bun:test"
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import vm from "node:vm"
import {
  buildTemplateBlueprint,
  compileNarrationJson,
  compileScoreJs,
  compileTimingJs,
  compileVisualsJs,
  mergeLlmBlueprint,
} from "../scripts/generate-project"
import { buildVariantMatrix, parseAspectsFlag, resolveOutputStem } from "../scripts/variants"
import { FONT_SPECS } from "../src/config"
import { drawBrandOverlay, resolveBrandOverlay } from "../src/lib/brandOverlay"

const ROOT = join(import.meta.dir, "..")

function makeMockCtx() {
  const texts: string[] = []
  const draws: { op: string; args: unknown[] }[] = []
  const grad = { addColorStop: () => {} }
  const ctx = {
    font: "",
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    lineCap: "butt",
    globalAlpha: 1,
    globalCompositeOperation: "source-over",
    filter: "none",
    textAlign: "left",
    textBaseline: "alphabetic",
    shadowColor: "transparent",
    shadowBlur: 0,
    shadowOffsetY: 0,
    lineDashOffset: 0,
    save: () => {},
    restore: () => {},
    setTransform: () => {},
    translate: () => {},
    rotate: () => {},
    scale: () => {},
    beginPath: () => {},
    closePath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    quadraticCurveTo: () => {},
    arc: () => {},
    rect: () => {},
    clip: () => {},
    fill: () => {},
    stroke: () => {},
    setLineDash: () => {},
    fillRect: (...args: unknown[]) => draws.push({ op: "fillRect", args }),
    drawImage: (...args: unknown[]) => draws.push({ op: "drawImage", args }),
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    measureText: (t: string) => ({ width: String(t).length * 10 }),
    fillText: (t: string) => texts.push(String(t)),
    strokeText: (t: string) => texts.push(String(t)),
  }
  return { ctx: ctx as unknown as CanvasRenderingContext2D, texts, draws }
}

describe("Commercial Ad Engine Upgrades (1 -> 5)", () => {
  test("1. Self-hosted Thai ad fonts (IBM Plex Sans Thai & Kanit 400/600/800) exist and are registered", () => {
    const cssPath = join(ROOT, "public/fonts/fonts.css")
    const css = readFileSync(cssPath, "utf8")
    expect(css).toContain("font-family: 'IBM Plex Sans Thai'")
    expect(css).toContain("kanit-400-thai.woff2")
    expect(css).toContain("kanit-600-thai.woff2")
    expect(css).toContain("ibm-plex-sans-thai-400-thai.woff2")
    expect(css).toContain("ibm-plex-sans-thai-600-thai.woff2")
    expect(css).toContain("ibm-plex-sans-thai-700-thai.woff2")

    // Verify every woff2 file referenced in fonts.css exists on disk
    const urls = [...css.matchAll(/url\(['"]?([^'")\s]+\.woff2)['"]?\)/g)].map((m) => m[1]!)
    expect(urls.length).toBeGreaterThanOrEqual(20)
    for (const file of urls) {
      expect(existsSync(join(ROOT, "public/fonts", file))).toBe(true)
    }

    expect(FONT_SPECS.some((s) => s.includes('"IBM Plex Sans Thai"') && s.startsWith("400 "))).toBe(true)
    expect(FONT_SPECS.some((s) => s.includes('"IBM Plex Sans Thai"') && s.startsWith("700 "))).toBe(true)
    expect(FONT_SPECS.some((s) => s.includes('"Kanit"') && s.startsWith("400 "))).toBe(true)
    expect(FONT_SPECS.some((s) => s.includes('"Kanit"') && s.startsWith("600 "))).toBe(true)
  })

  test("2. BrandOverlay commercial CTA mode renders client CTA without Subscribe grid and supports per-brand logo", () => {
    const resolved = resolveBrandOverlay({
      id: "glowlab-serum-ad",
      duration: 24,
      t: 22.5,
      width: 1080,
      height: 1920,
      lang: "th",
      safeMode: "ad",
      brand: {
        ctaStyle: "commercial",
        copyrightOwner: "GlowLab Thailand",
        ctaHeadline: "เซรั่มวิตามินซี เหลือ ฿690",
        ctaButtonLabel: "สั่งซื้อเลย",
        ctaUrl: "LINE @glowlab",
        ctaAccent: "#FF3B5C",
        ctaPosition: "bottom-center",
      },
    })

    expect(resolved.ctaStyle).toBe("commercial")
    expect(resolved.ctaActive).toBe(true)
    expect(resolved.socialAccounts.length).toBe(0)
    expect(resolved.ctaButtonLabel).toBe("สั่งซื้อเลย")
    expect(resolved.ctaSubtext).toBe("LINE @glowlab")
    expect(resolved.copyrightText).toContain("GlowLab Thailand")

    const mockLogo = { naturalWidth: 256, naturalHeight: 256 } as unknown as HTMLImageElement
    const { ctx, texts, draws } = makeMockCtx()
    drawBrandOverlay(ctx, {
      id: "glowlab-serum-ad",
      duration: 24,
      t: 22.5,
      width: 1080,
      height: 1920,
      lang: "th",
      safeMode: "ad",
      logoImage: mockLogo,
      brand: {
        ctaStyle: "commercial",
        copyrightOwner: "GlowLab Thailand",
        ctaHeadline: "เซรั่มวิตามินซี เหลือ ฿690",
        ctaButtonLabel: "สั่งซื้อเลย",
        ctaUrl: "LINE @glowlab",
        ctaPosition: "bottom-center",
      },
    })

    expect(texts.some((t) => t.includes("สั่งซื้อเลย →"))).toBe(true)
    expect(texts.some((t) => t.includes("LINE @glowlab"))).toBe(true)
    expect(texts.some((t) => t.includes("Subscribe"))).toBe(false)
    expect(draws.some((d) => d.op === "drawImage")).toBe(true)
  })

  test("3. Paid-ads safe-zone preset reserves larger bottom area for Shop Now / Skip Ad bars", () => {
    const sandbox: Record<string, unknown> = {}
    sandbox.window = sandbox
    vm.runInNewContext(readFileSync(join(ROOT, "src/lib/layout.js"), "utf8"), sandbox)
    const LAYOUT = sandbox.LAYOUT as {
      AD_ZONES: Record<string, { bottom: number; caption: number }>
      viewport: (w: number, h: number, opts?: string | { mode?: string }) => {
        mode: string
        captionBottom: number
        safe: { bottom: number; h: number }
      }
    }

    const organic916 = LAYOUT.viewport(1080, 1920)
    const ad916 = LAYOUT.viewport(1080, 1920, "ad")
    const ad916Obj = LAYOUT.viewport(1080, 1920, { mode: "ad" })

    expect(organic916.mode).toBe("organic")
    expect(ad916.mode).toBe("ad")
    expect(ad916.safe.bottom).toBeLessThan(organic916.safe.bottom)
    expect(ad916.safe.bottom).toBe(Math.round(1920 * 0.7))
    expect(ad916.captionBottom).toBeGreaterThan(organic916.captionBottom)
    expect(ad916Obj.captionBottom).toBe(ad916.captionBottom)

    const organic169 = LAYOUT.viewport(1280, 720)
    const ad169 = LAYOUT.viewport(1280, 720, "ad")
    expect(ad169.safe.bottom).toBeLessThan(organic169.safe.bottom)
  })

  test("4. AdKit component library is deterministic and renders all 8 commercial components cleanly", () => {
    const adKitSrc = readFileSync(join(ROOT, "src/lib/adKit.js"), "utf8")
    expect(adKitSrc).not.toMatch(/\bMath\.random\s*\(/)
    expect(adKitSrc).not.toMatch(/\bDate\.now\s*\(/)

    const sandbox: Record<string, unknown> = {}
    sandbox.window = sandbox
    vm.runInNewContext(readFileSync(join(ROOT, "src/lib/layout.js"), "utf8"), sandbox)
    vm.runInNewContext(adKitSrc, sandbox)

    const ADKIT = sandbox.ADKIT as Record<string, (...args: unknown[]) => void>
    for (const fn of ["packshot", "priceSlash", "promoBadge", "promoCode", "reviewCard", "beforeAfter", "countdownBar", "endCard"]) {
      expect(typeof ADKIT[fn]).toBe("function")
    }

    const { ctx, texts } = makeMockCtx()
    ADKIT.packshot!(ctx, null, 540, 600, 420, 420, 1.5, { shine: true, placeholderLabel: "GLOW SERUM" })
    ADKIT.priceSlash!(ctx, 540, 820, 1.2, { oldPrice: "฿1,290", newPrice: "฿690", saveLabel: "ประหยัด 46%" })
    ADKIT.promoBadge!(ctx, 200, 200, "-46%", 1.0, { shape: "burst", pulse: true })
    ADKIT.promoCode!(ctx, 540, 980, "GLOW40", 1.2, { label: "ใช้โค้ดส่วนลด" })
    ADKIT.reviewCard!(ctx, 80, 400, 900, 280, 1.0, {
      rating: 4.9,
      quote: "ผิวใสขึ้นจริงใน 7 วัน ซึมไวไม่เหนียว",
      author: "คุณมายด์",
      badge: "ยืนยันผู้ซื้อจริง",
    })
    ADKIT.beforeAfter!(ctx, 80, 300, 900, 400, 1.5, { beforeLabel: "ก่อนใช้", afterLabel: "หลังใช้" })
    ADKIT.countdownBar!(ctx, 80, 1100, 900, 48, 0.65, { label: "โปรโมชันจำกัดเวลา", rightLabel: "เหลือ 24 ชม." })
    ADKIT.endCard!(ctx, 1080, 1920, 2.0, {
      headline: "GlowLab Vitamin C",
      offer: "ลดสูงสุด 46% ส่งฟรีวันนี้",
      code: "GLOW40",
      ctaLabel: "สั่งซื้อเลย",
      contact: "LINE @glowlab",
      qrSeed: "glowlab-promo",
    })

    expect(texts.some((t) => t.includes("฿690"))).toBe(true)
    expect(texts.some((t) => t.includes("GLOW40"))).toBe(true)
    expect(texts.some((t) => t.includes("สั่งซื้อเลย →"))).toBe(true)
    expect(texts.some((t) => t.includes("ยืนยันผู้ซื้อจริง"))).toBe(true)
  })

  test("5. Ad generator (--format ad) compiles runnable AIDA/PAS project and variants builds multi-aspect matrix", () => {
    const bp = buildTemplateBlueprint({
      format: "ad",
      topic: "เซรั่มวิตามินซี GlowLab",
      id: "glowlab-ad-test",
      lang: "th",
      brandName: "GlowLab",
      oldPrice: "฿1,290",
      newPrice: "฿690",
      promoCode: "GLOW40",
      offerBadge: "ลด 46%",
      ctaLabel: "สั่งซื้อเลย",
      ctaUrl: "LINE @glowlab",
    })

    expect(bp.format).toBe("ad")
    expect(bp.beats.length).toBe(5)
    expect(bp.hooks?.length).toBe(2)
    expect(bp.ad?.promoCode).toBe("GLOW40")

    const narration = JSON.parse(compileNarrationJson(bp))
    expect(narration.hooks.length).toBe(2)
    expect(narration.beats.length).toBe(5)

    // Execute generated timing.js + visuals.js + score.js inside VM with real harness/layout/adKit
    const sandbox: Record<string, unknown> = {}
    sandbox.window = sandbox
    vm.runInNewContext(readFileSync(join(ROOT, "src/lib/harness.js"), "utf8"), sandbox)
    vm.runInNewContext(readFileSync(join(ROOT, "src/lib/layout.js"), "utf8"), sandbox)
    vm.runInNewContext(readFileSync(join(ROOT, "src/lib/adKit.js"), "utf8"), sandbox)
    vm.runInNewContext(compileTimingJs(bp), sandbox)
    vm.runInNewContext(compileVisualsJs(bp), sandbox)
    vm.runInNewContext(compileScoreJs(bp), sandbox)

    const videos = sandbox.VIDEOS as Record<
      string,
      {
        safeMode?: string
        brand?: { ctaStyle?: string; copyrightOwner?: string }
        draw: (ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => void
        duration: number
      }
    >
    const adVideo = videos["glowlab-ad-test-vertical"]!
    expect(adVideo).toBeDefined()
    expect(adVideo.safeMode).toBe("ad")
    expect(adVideo.brand?.ctaStyle).toBe("commercial")
    expect(adVideo.brand?.copyrightOwner).toBe("GlowLab")

    // Draw across every beat in 9:16 without throwing
    const { ctx } = makeMockCtx()
    for (const frac of [0.05, 0.28, 0.5, 0.72, 0.92]) {
      adVideo.draw(ctx, 1080, 1920, adVideo.duration * frac)
    }

    // Multi-aspect variants matrix helpers
    expect(parseAspectsFlag("all")).toEqual(["9:16", "1:1", "16:9"])
    expect(parseAspectsFlag("9:16,1:1")).toEqual(["9:16", "1:1"])
    expect(() => parseAspectsFlag("4:3")).toThrow(/Unsupported aspect/)

    const matrix = buildVariantMatrix({
      langs: ["th", "en"],
      hooksByLang: { th: ["pain", "offer"], en: ["pain"] },
      aspects: ["9:16", "1:1", "16:9"],
    })
    expect(matrix.length).toBe(3) // 3 voice tracks, each rendered across 3 aspects = 9 renders
    expect(matrix.reduce((sum, c) => sum + c.aspects.length, 0)).toBe(9)
    expect(resolveOutputStem("glowlab-ad", { hook: "pain", lang: "th" }, "9:16")).toBe("glowlab-ad-th-pain-vertical")
    expect(resolveOutputStem("glowlab-ad", { hook: "offer" }, "1:1")).toBe("glowlab-ad-offer-square")
    expect(resolveOutputStem("glowlab-ad", {}, "16:9")).toBe("glowlab-ad")
  })

  test("6. Ad LLM blueprint merge handles missing poll and preserves all 5 commercial diagram kinds", () => {
    const input = {
      format: "ad" as const,
      topic: "GlowLab Vitamin C Serum",
      id: "glowlab-llm-ad",
      lang: "en" as const,
      brandName: "GlowLab",
      oldPrice: "$79",
      newPrice: "$49",
      promoCode: "GLOW40",
      offerBadge: "40% OFF",
      ctaLabel: "Shop Now",
      ctaUrl: "shop.glowlab.com",
    }
    const base = buildTemplateBlueprint(input)
    expect(base.poll).toBeUndefined()

    const merged = mergeLlmBlueprint(
      base,
      {
        title: "Glow Faster in 7 Days",
        subtitle: "GlowLab · 40% OFF",
        highlightWords: ["GlowLab", "$49", "GLOW40"],
        beats: [
          { id: "hook", chapter: "Hook", kicker: "40% OFF", headline: "Dull skin?", diagram: "beforeAfter", bullets: ["Visible glow"], narration: "Stop hiding tired skin every morning." },
          { id: "reveal", chapter: "Reveal", kicker: "GLOWLAB", headline: "Pure Vitamin C", diagram: "packshot", bullets: ["20% L-Ascorbic"], narration: "Meet GlowLab Vitamin C Serum." },
          { id: "proof", chapter: "Proof", kicker: "4.9 STARS", headline: "5,000+ Reviews", diagram: "review", bullets: ["Verified buyers"], narration: "Loved by five thousand verified buyers." },
          { id: "price", chapter: "Value", kicker: "SAVE 40%", headline: "Now Only $49", diagram: "price", bullets: ["Was $79"], narration: "Down from seventy-nine to just forty-nine dollars." },
          { id: "offer", chapter: "CTA", kicker: "TODAY ONLY", headline: "Use GLOW40", diagram: "offer", bullets: ["Free shipping"], narration: "Use code GLOW40 and tap Shop Now." },
        ],
        social: {
          youtubeTitle: "GlowLab Vitamin C — 40% OFF",
          youtubeDescription: "Brighter skin in 7 days.",
          tags: ["glowlab", "skincare"],
          instagramCaption: "40% OFF today with GLOW40!",
          tiktokCaption: "Glow faster with GLOW40!",
          xText: "GlowLab Vitamin C is 40% OFF today with code GLOW40.",
          linkedinCommentary: "Launching GlowLab Vitamin C.",
        },
      },
      input,
      "gemini"
    )

    expect(merged.format).toBe("ad")
    expect(merged.poll).toBeUndefined()
    expect(merged.beats.map((b) => b.diagram)).toEqual(["beforeAfter", "packshot", "review", "price", "offer"])
    expect(merged.social.youtube.pinnedComment).toContain("GLOW40")
    expect(merged.social.x.replyText).toBeUndefined()
  })
})
