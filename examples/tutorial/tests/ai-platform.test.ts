import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { buildTemplateBlueprint } from "../scripts/generate-project"
import { appendBrandFooter } from "../scripts/social-utils"
import { parseVariantArgs } from "../scripts/variant-args"
import {
  AI_PLATFORMS,
  detectAiPlatform,
  drawAiPlatformLogo,
  ensureBuildWithHashtag,
  normalizeAiPlatform,
} from "../src/lib/aiPlatform"
import { drawBrandOverlay, resolveBrandOverlay } from "../src/lib/brandOverlay"
import { drawThumbnailOverlay } from "../src/lib/thumbnailOverlay"

const root = join(import.meta.dir, "..")

function createMockCtx(w = 1280, h = 720) {
  const texts: string[] = []
  let drawOps = 0
  const grad = { addColorStop: () => {} }
  const bump = () => {
    drawOps++
  }
  const ctx = {
    canvas: { width: w, height: h },
    font: "",
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    textAlign: "left",
    textBaseline: "alphabetic",
    globalAlpha: 1,
    globalCompositeOperation: "source-over",
    filter: "none",
    shadowColor: "transparent",
    shadowBlur: 0,
    shadowOffsetY: 0,
    save() {},
    restore() {},
    setTransform() {},
    translate() {},
    scale() {},
    rotate() {},
    clearRect() {},
    fillRect: bump,
    strokeRect: bump,
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    arc() {},
    clip() {},
    fill: bump,
    stroke: bump,
    setLineDash() {},
    drawImage: bump,
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    measureText(text: string) {
      return { width: String(text).length * 9 }
    },
    fillText(text: string) {
      texts.push(String(text))
    },
    strokeText() {},
  }
  return {
    ctx: ctx as unknown as CanvasRenderingContext2D,
    texts,
    getDrawOps: () => drawOps,
  }
}

describe("Build with AI Platform detection, logos & hashtags", () => {
  test("detectAiPlatform detects all major AI coding runtimes, env vars, paths, providers, and opt-outs", () => {
    // Clean environment -> null (no false positives)
    expect(detectAiPlatform({ env: {}, cwd: "/tmp/plain-project" })).toBeNull()

    // Antigravity / Gemini CLI / IDX -> #buildwithgemini
    expect(detectAiPlatform({ env: { ANTIGRAVITY_AGENT: "1" } })?.hashtag).toBe("#buildwithgemini")
    expect(detectAiPlatform({ env: { GEMINI_CLI: "1" } })?.hashtag).toBe("#buildwithgemini")
    expect(detectAiPlatform({ env: { IDX_CHANNEL: "stable" } })?.hashtag).toBe("#buildwithgemini")

    // Claude Code -> #buildwithclaude
    const claude = detectAiPlatform({ env: { CLAUDECODE: "1" } })
    expect(claude?.id).toBe("claude")
    expect(claude?.hashtag).toBe("#buildwithclaude")
    expect(claude?.source).toBe("runtime")

    // OpenAI Codex -> #buildwithcodex
    expect(detectAiPlatform({ env: { CODEX_CI: "1" } })?.hashtag).toBe("#buildwithcodex")

    // Cursor -> #buildwithcursor
    expect(detectAiPlatform({ env: { CURSOR_AGENT: "1" } })?.hashtag).toBe("#buildwithcursor")
    expect(detectAiPlatform({ env: { TERM_PROGRAM: "cursor" } })?.hashtag).toBe("#buildwithcursor")

    // Windsurf & Copilot
    expect(detectAiPlatform({ env: { WINDSURF_AGENT: "1" } })?.hashtag).toBe("#buildwithwindsurf")
    expect(detectAiPlatform({ env: { GITHUB_COPILOT: "1" } })?.hashtag).toBe("#buildwithcopilot")

    // Explicit env override beats runtime
    const envWin = detectAiPlatform({
      env: { CLAUDECODE: "1", REMOTION_AI_PLATFORM: "gemini" },
    })
    expect(envWin?.id).toBe("gemini")
    expect(envWin?.source).toBe("env")

    // Explicit opt-out via override or env
    expect(detectAiPlatform({ env: { CLAUDECODE: "1" }, override: false })).toBeNull()
    expect(detectAiPlatform({ env: { CLAUDECODE: "1" }, override: "none" })).toBeNull()
    expect(detectAiPlatform({ env: { CLAUDECODE: "1", REMOTION_AI_PLATFORM: "none" } })).toBeNull()

    // Explicit override beats env
    const overrideWin = detectAiPlatform({
      env: { REMOTION_AI_PLATFORM: "gemini" },
      override: "claude-code",
    })
    expect(overrideWin?.id).toBe("claude")
    expect(overrideWin?.hashtag).toBe("#buildwithclaude")
    expect(overrideWin?.source).toBe("override")

    // Skill / workspace path hint fallback
    expect(detectAiPlatform({ env: {}, hintPath: "/Users/dev/.claude/skills/code-motion" })?.hashtag).toBe(
      "#buildwithclaude"
    )
    expect(detectAiPlatform({ env: {}, hintPath: "/Users/dev/.gemini/skills/code-motion" })?.hashtag).toBe(
      "#buildwithgemini"
    )
    expect(detectAiPlatform({ env: {}, hintPath: "/Users/dev/.cursor/skills/code-motion" })?.hashtag).toBe(
      "#buildwithcursor"
    )

    // LLM provider fallback
    expect(detectAiPlatform({ env: {}, provider: "gemini" })?.hashtag).toBe("#buildwithgemini")
    expect(detectAiPlatform({ env: {}, provider: "anthropic" })?.hashtag).toBe("#buildwithclaude")
    expect(detectAiPlatform({ env: {}, provider: "openai" })?.hashtag).toBe("#buildwithopenai")

    // Custom platforms & explicit antigravity alias
    expect(normalizeAiPlatform("antigravity")?.hashtag).toBe("#buildwithantigravity")
    expect(normalizeAiPlatform("bolt")?.hashtag).toBe("#buildwithbolt")
    expect(normalizeAiPlatform("#buildwithv0")?.hashtag).toBe("#buildwithv0")
    expect(normalizeAiPlatform({ id: "lovable", name: "Lovable" })?.hashtag).toBe("#buildwithlovable")
  })

  test("aiPlatform.ts is deterministic and draws vector logos for every built-in and custom platform", () => {
    const src = readFileSync(join(root, "src/lib/aiPlatform.ts"), "utf8")
    expect(src).not.toMatch(/Math\.random|Date\.now/)

    for (const id of [...Object.keys(AI_PLATFORMS), "custom-ai"]) {
      const { ctx, getDrawOps } = createMockCtx(1280, 720)
      drawAiPlatformLogo(ctx, id, 64, 64, 24)
      expect(getDrawOps()).toBeGreaterThan(0)
    }
  })

  test("brandOverlay renders AI platform logo + hashtag across 16:9, 9:16, and 1:1 and respects opt-out", () => {
    const resolvedGemini = resolveBrandOverlay({
      id: "tutorial",
      duration: 30,
      t: 2,
      width: 1280,
      height: 720,
      aiPlatform: "gemini",
    })
    expect(resolvedGemini.showAiPlatform).toBe(true)
    expect(resolvedGemini.aiPlatform?.hashtag).toBe("#buildwithgemini")

    const resolvedHidden = resolveBrandOverlay({
      id: "tutorial",
      duration: 30,
      t: 2,
      width: 1280,
      height: 720,
      brand: { aiPlatform: false },
    })
    expect(resolvedHidden.showAiPlatform).toBe(false)
    expect(resolvedHidden.aiPlatform).toBeNull()

    // 16:9 with Claude
    const wide = createMockCtx(1280, 720)
    drawBrandOverlay(wide.ctx, {
      id: "tutorial",
      duration: 30,
      t: 2,
      width: 1280,
      height: 720,
      aiPlatform: "claude",
    })
    expect(wide.texts).toContain("#buildwithclaude")

    // 9:16 with Gemini + map attribution side-by-side / stacked cleanly
    const vert = createMockCtx(1080, 1920)
    drawBrandOverlay(vert.ctx, {
      id: "suez-story-vertical",
      duration: 27,
      t: 5,
      width: 1080,
      height: 1920,
      brand: { attribution: "Imagery © Esri", aiPlatform: "gemini" },
    })
    expect(vert.texts).toContain("Imagery © Esri")
    expect(vert.texts).toContain("#buildwithgemini")

    // 1:1 square with Cursor
    const sq = createMockCtx(1080, 1080)
    drawBrandOverlay(sq.ctx, {
      id: "tutorial-square",
      duration: 30,
      t: 28,
      width: 1080,
      height: 1080,
      aiPlatform: "cursor",
    })
    expect(sq.texts).toContain("#buildwithcursor")
  })

  test("thumbnailOverlay draws optional AI platform badge cleanly on 16:9 and 9:16", () => {
    const thumb = createMockCtx(1280, 720)
    drawThumbnailOverlay(thumb.ctx, {
      width: 1280,
      height: 720,
      title: "CODE MOTION",
      aiPlatform: "gemini",
    })
    expect(thumb.texts).toContain("#buildwithgemini")

    const cover = createMockCtx(1080, 1920)
    drawThumbnailOverlay(cover.ctx, {
      width: 1080,
      height: 1920,
      title: "CODE MOTION",
      aiPlatform: "claude",
    })
    expect(cover.texts).toContain("#buildwithclaude")
  })

  test("ensureBuildWithHashtag and appendBrandFooter add #buildwith<platform> idempotently and respect X 280 limit", () => {
    const gemini = AI_PLATFORMS.gemini
    const claude = AI_PLATFORMS.claude

    expect(ensureBuildWithHashtag("Great demo\n\n#shorts #code", gemini)).toBe(
      "Great demo\n\n#shorts #code #buildwithgemini"
    )
    // Idempotent even if another #buildwith tag is already present
    expect(ensureBuildWithHashtag("Demo #buildwithclaude", gemini)).toBe("Demo #buildwithclaude")

    const yt = appendBrandFooter("How DNS works.\n\n#shorts #tech", "youtube", {
      copyrightOwner: "Demo Studio",
      copyrightYear: "2026",
      socialHandle: "@DemoStudio",
      aiPlatform: "claude",
    })
    expect(yt).toContain("#buildwithclaude")
    expect(appendBrandFooter(yt, "youtube", { copyrightOwner: "Demo Studio", aiPlatform: "claude" })).toBe(yt)

    const xPost = appendBrandFooter("Short explainer on DNS #tech", "x", {
      copyrightOwner: "Demo Studio",
      copyrightYear: "2026",
      socialHandle: "@demostudio",
      aiPlatform: "gemini",
    })
    expect(xPost.length).toBeLessThanOrEqual(280)
    expect(xPost).toContain("#buildwithgemini")

    // Opting out omits the hashtag
    const noAi = appendBrandFooter("Plain explainer", "instagram", {
      copyrightOwner: "Demo Studio",
      copyrightYear: "2026",
      socialHandle: "@DemoStudio",
      aiPlatform: false,
    })
    expect(noAi).not.toMatch(/#buildwith/i)

    // generate-project blueprint includes detected/overridden AI platform tag & hashtag
    const bp = buildTemplateBlueprint({
      topic: "How TLS 1.3 Handshake Works",
      aiPlatform: "claude",
    })
    expect(bp.social.youtube.tags).toContain("buildwithclaude")
    expect(bp.social.youtube.description).toContain("#buildwithclaude")
    expect(bp.social.instagram.caption).toContain("#buildwithclaude")
    expect(bp.social.x.text).toContain("#buildwithclaude")

    // variant-args parses --ai-platform
    const parsedGemini = parseVariantArgs(["tutorial", "--ai-platform", "gemini"])
    expect(parsedGemini.aiPlatform?.hashtag).toBe("#buildwithgemini")
    expect(parsedGemini.aiPlatformProp).toBe("gemini")

    const parsedNone = parseVariantArgs(["tutorial", "--ai-platform=none"])
    expect(parsedNone.aiPlatform).toBeNull()
    expect(parsedNone.aiPlatformProp).toBe("none")
  })
})
