import { describe, expect, test } from "bun:test"
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { runInNewContext } from "node:vm"
import { buildTrack, localeOf, parseEdgeMetadata, parseElevenAlignment, tokenize } from "../scripts/captions-lib"
import {
  buildGeminiTtsRequest,
  DEFAULT_GEMINI_TTS_MODEL,
  DEFAULT_GEMINI_TTS_VOICE,
  isDailyQuotaError,
  parsePcmSampleRate,
  parseRetryDelayMs,
} from "../scripts/gemini-tts"
import { computeInkBounds } from "../scripts/inkbox"
import { baseLang, hasNarration, loadSpec, variantFiles, variantName } from "../scripts/narration"
import { buildStyleSpec, scaffoldPromptTemplate, scaffoldStyleEngine } from "../scripts/new-style"
import { stripAspectSuffix } from "../scripts/project-paths"
import { buildExtractedEngine, parseAtlasPrompt } from "../scripts/setup-style"
import { appendBrandFooter, parseArgs } from "../scripts/social-utils"
import {
  buildBeatCacheHash,
  buildGcpTtsRequest,
  buildLocalTtsRequest,
  buildOpenAiTtsRequest,
  DEFAULT_GCP_TTS_VOICE_EN,
  DEFAULT_GCP_TTS_VOICE_TH,
  DEFAULT_LOCAL_TTS_MODEL,
  DEFAULT_LOCAL_TTS_VOICE,
  DEFAULT_OPENAI_TTS_MODEL,
  DEFAULT_OPENAI_TTS_VOICE,
  fetchElevenLabsWithRetry,
  isQuotaOrRateLimitError,
  normalizeTtsEngineAlias,
  resolveCreatorVoicePreset,
  resolveTtsFallbackChain,
  synthesizeGcpClip,
  synthesizeLocalClip,
  synthesizeOpenAiClip,
} from "../scripts/tts-engines"
import { parseFlags, parseVariantArgs } from "../scripts/variant-args"
import { buildMixFilter, resolveBeatVoice, VALID_VOICE_ENGINES, type NarrationSpec } from "../scripts/voiceover"
import { resolveVoiceoverBeatsEngine, resolveVoiceoverBeatsVoice } from "../scripts/voiceover-beats"
import { ASPECT_PRESETS, parseAspectRatio } from "../src/config"
import { drawBrandOverlay, resolveBrandOverlay } from "../src/lib/brandOverlay"

const root = join(import.meta.dir, "..")
const repoRoot = join(root, "..", "..")

function createMockCanvas2D(w = 640, h = 360) {
  const grad = { addColorStop: () => {} }
  const ctx: Record<string, any> = {
    canvas: { width: w, height: h },
    fillStyle: "#000",
    strokeStyle: "#000",
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    font: '400 24px "Inter"',
    textAlign: "left",
    textBaseline: "alphabetic",
    globalAlpha: 1,
    globalCompositeOperation: "source-over",
    shadowColor: "transparent",
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    filter: "none",
    imageSmoothingEnabled: true,
    save: () => {},
    restore: () => {},
    translate: () => {},
    rotate: () => {},
    scale: () => {},
    transform: () => {},
    setTransform: () => {},
    clearRect: () => {},
    fillRect: () => {},
    strokeRect: () => {},
    beginPath: () => {},
    closePath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    quadraticCurveTo: () => {},
    bezierCurveTo: () => {},
    arc: () => {},
    ellipse: () => {},
    rect: () => {},
    roundRect: () => {},
    fill: () => {},
    stroke: () => {},
    clip: () => {},
    setLineDash: () => {},
    fillText: () => {},
    strokeText: () => {},
    measureText: (t: string) => ({ width: String(t).length * 14 }),
    drawImage: () => {},
    createPattern: () => ({}),
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    createConicGradient: () => grad,
    createImageData: (iw: number, ih: number) => ({ width: iw, height: ih, data: new Uint8ClampedArray(iw * ih * 4) }),
    getImageData: (sx: number, sy: number, sw: number, sh: number) => ({
      width: sw,
      height: sh,
      data: new Uint8ClampedArray(sw * sh * 4),
    }),
    putImageData: () => {},
  }
  return ctx
}

function loadBrowserScripts(paths: string[], extra: Record<string, unknown> = {}) {
  const ctx: Record<string, any> = {
    window: {},
    console,
    Math,
    Uint8Array,
    Uint8ClampedArray,
    Float32Array,
    Int16Array,
    Map,
    Set,
    Array,
    Object,
    JSON,
    Number,
    String,
    Boolean,
    document: {
      createElement: () => {
        const c: Record<string, any> = { width: 100, height: 100 }
        c.getContext = () => createMockCanvas2D(c.width, c.height)
        return c
      },
    },
    ...extra,
  }
  ctx.window = ctx
  for (const rel of paths) {
    const code = readFileSync(join(root, rel), "utf8")
    runInNewContext(code, ctx, { filename: rel })
  }
  return ctx
}

describe("harness.js", () => {
  test("seeded rng and noise are deterministic", () => {
    const w = loadBrowserScripts(["src/lib/harness.js"])
    const r1 = w.H.rng("seed-42")
    const r2 = w.H.rng("seed-42")
    expect([r1(), r1(), r1.int(1, 10)]).toEqual([r2(), r2(), r2.int(1, 10)])

    const n1 = w.H.makeNoise(9)
    const n2 = w.H.makeNoise(9)
    expect(n1.fbm2(1.25, -3.5, 4)).toBe(n2.fbm2(1.25, -3.5, 4))
    expect(w.H.hex("#0f8")).toEqual([0, 255, 136])
    expect(w.H.clamp(2.5, 0, 1)).toBe(1)
  })
})

describe("sound.js", () => {
  test("converts note names and respects voiceover ducking mode", () => {
    const w = loadBrowserScripts(["src/lib/sound.js"])
    expect(w.SOUND.hz("A4")).toBeCloseTo(440, 5)
    expect(w.SOUND.hz("C5")).toBeCloseTo(523.25, 1)

    const scheduledGains: number[] = []
    const makeParam = (track = false) => ({
      value: 0,
      setValueAtTime: () => {},
      linearRampToValueAtTime: (v: number) => {
        if (track) scheduledGains.push(v)
      },
      exponentialRampToValueAtTime: () => {},
    })
    const fakeCtx = {
      currentTime: 0,
      sampleRate: 48000,
      destination: {},
      createGain: () => ({ gain: makeParam(true), connect: () => {} }),
      createDynamicsCompressor: () => ({
        threshold: makeParam(),
        knee: makeParam(),
        ratio: makeParam(),
        attack: makeParam(),
        release: makeParam(),
        connect: () => {},
      }),
      createConvolver: () => ({ buffer: null, connect: () => {} }),
      createBuffer: (ch: number, len: number) => ({ getChannelData: () => new Float32Array(len) }),
      createStereoPanner: () => ({ pan: makeParam(), connect: () => {} }),
      createBiquadFilter: () => ({ type: "lowpass", Q: makeParam(), frequency: makeParam(), connect: () => {} }),
      createOscillator: () => ({
        type: "sine",
        frequency: makeParam(),
        detune: makeParam(),
        connect: () => {},
        start: () => {},
        stop: () => {},
      }),
      createBufferSource: () => ({
        buffer: null,
        loop: false,
        playbackRate: makeParam(),
        connect: () => {},
        start: () => {},
        stop: () => {},
      }),
    }

    const fullKit = w.SOUND.kit(fakeCtx, { voiceover: false })
    fullKit.bed("room", 0, 4)
    const countAfterFullBed = scheduledGains.length
    expect(countAfterFullBed).toBeGreaterThan(0)

    scheduledGains.length = 0
    const voKit = w.SOUND.kit(fakeCtx, { voiceover: true })
    voKit.bed("room", 0, 4)
    voKit.music("pad", 0, 4)
    expect(scheduledGains.length).toBe(0)

    voKit.tone(0, { f: 440, gain: 0.5, minor: true })
    expect(scheduledGains.at(-1)).toBeCloseTo(0.3, 5)
  })
})

describe("tutorial timing.js", () => {
  test("computes monotonic offsets and shifts downstream pages together", () => {
    const w = loadBrowserScripts(["src/videos/tutorial/timing.js"])
    const timing = w.TIMING.tutorial
    const beforeDur = timing.duration
    const beforePage3 = timing.T.page3.start
    expect(timing.T.page1.start).toBeGreaterThan(timing.T.cover.end)

    timing.shift("page1", 1.5)
    expect(timing.duration).toBeCloseTo(beforeDur + 1.5, 6)
    expect(timing.T.page3.start).toBeCloseTo(beforePage3 + 1.5, 6)
  })
})

describe("style modules", () => {
  const ALL_STYLE_FILES = [
    "src/style/manga.js",
    "src/style/blueprint.js",
    "src/style/voxel.js",
    "src/style/music-video.js",
    "src/style/product-launch.js",
    "src/style/lithograph.js",
    "src/style/wireframe.js",
    "src/style/low-poly.js",
    "src/style/flat-science.js",
    "src/style/tech-glow.js",
    "src/style/chalkboard-math.js",
    "src/style/risograph.js",
    "src/style/retro-crt.js",
    "src/style/synthwave.js",
    "src/style/film-noir.js",
    "src/style/whiteboard.js",
    "src/style/watercolor.js",
    "src/style/clay-iso.js",
    "src/style/editorial-map.js",
    "src/style/swiss-bauhaus.js",
    "src/style/news-journal.js",
    "src/style/brutalist.js",
    "src/style/circuit-pcb.js",
    "src/style/xray-scan.js",
    "src/style/pixel-rpg.js",
    "src/style/ukiyoe.js",
    "src/style/art-deco.js",
    "src/style/origami.js",
    "src/style/visual-parable.js",
    "src/style/data-chart.js",
    "src/style/timeline.js",
    "src/style/registry.js",
  ]

  test("all 31 style modules and STYLE_CATALOG register cleanly", () => {
    const w = loadBrowserScripts(["src/lib/harness.js", "src/lib/world-atlas.js", "src/lib/map.js", ...ALL_STYLE_FILES])
    expect(Array.isArray(w.STYLE_CATALOG)).toBe(true)
    expect(w.STYLE_CATALOG).toHaveLength(31)

    const galleryHtml = readFileSync(join(root, "style-gallery.html"), "utf8")
    const ids = new Set<string>()
    for (const entry of w.STYLE_CATALOG) {
      expect(ids.has(entry.id)).toBe(false)
      ids.add(entry.id)
      expect(existsSync(join(root, entry.file))).toBe(true)
      expect(typeof w[entry.global]).toBe("object")
      expect(w.getStyleMeta(entry.id)?.global).toBe(entry.global)
      expect(galleryHtml.includes(`src="${entry.file}"`)).toBe(true)
      // All tracked prompt templates (except gitignored third-party blueprint.md) must exist on disk
      if (entry.prompt !== "prompts/blueprint.md") {
        expect(existsSync(join(repoRoot, entry.prompt))).toBe(true)
      }
    }

    // Core existing module checks
    expect(typeof w.MANGA.focusLines).toBe("function")
    expect(w.MANGA.rrPts(0, 0, 100, 60, 10).length).toBeGreaterThan(8)
    expect(w.VOXEL.makeProj(0, 0, 10)(1, 2, 3).length).toBe(2)
    expect(w.BP.camAt([[0, 0, 0, 1], [2, 100, 200, 2]], 1)[0]).toBeCloseTo(50, 5)
    expect(w.MV.beat(0, 120).isDownbeat).toBe(true)
  })

  test("all style engines are deterministic (no Math.random or Date.now) and declare valid SOUND names", () => {
    const w = loadBrowserScripts([
      "src/lib/harness.js",
      "src/lib/sound.js",
      "src/lib/world-atlas.js",
      "src/lib/map.js",
      ...ALL_STYLE_FILES,
    ])
    const fakeParam = { value: 0, setValueAtTime: () => {}, linearRampToValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} }
    const fakeCtx = {
      currentTime: 0,
      sampleRate: 48000,
      destination: {},
      createGain: () => ({ gain: fakeParam, connect: () => {} }),
      createDynamicsCompressor: () => ({
        threshold: fakeParam, knee: fakeParam, ratio: fakeParam, attack: fakeParam, release: fakeParam, connect: () => {},
      }),
      createConvolver: () => ({ buffer: null, connect: () => {} }),
      createBuffer: (_ch: number, len: number) => ({ getChannelData: () => new Float32Array(len) }),
    }
    const validSounds = new Set<string>(w.SOUND.kit(fakeCtx).sounds)

    for (const rel of ["src/lib/map.js", ...ALL_STYLE_FILES]) {
      const src = readFileSync(join(root, rel), "utf8")
      expect(src.includes("Math.random(")).toBe(false)
      expect(src.includes("Date.now(")).toBe(false)
    }

    for (const entry of w.STYLE_CATALOG) {
      for (const s of entry.sounds) {
        expect(validSounds.has(s)).toBe(true)
      }
    }
  })

  test("new and extracted style engines execute pure math and Canvas 2D primitives cleanly", () => {
    const w = loadBrowserScripts(["src/lib/harness.js", "src/lib/world-atlas.js", "src/lib/map.js", ...ALL_STYLE_FILES])
    const ctx = createMockCanvas2D(640, 360)

    // Product Launch
    const lc = w.LAUNCH_STYLE.cam(
      w.LAUNCH_STYLE.keyed(
        [{ t: 0, cx: 320, cy: 200, s: 0.6, yaw: -0.4, pitch: 0.3 }, { t: 2, cx: 320, cy: 180, s: 0.7, yaw: 0.2, pitch: 0.4 }],
        1
      )
    )
    w.LAUNCH_STYLE.stage(ctx, 640, 360, lc, { key: 1 }, 1)
    w.LAUNCH_STYLE.slab(ctx, lc, { key: 1, rim: 1, spec: 0.5, ring: 0.8 })
    w.LAUNCH_STYLE.gradText(ctx, "99%", 320, 120, { glow: 12 })
    w.LAUNCH_STYLE.words(ctx, ["Introducing", "Code", "Motion"], 320, 80, 1.0, [0, 0.2, 0.4])
    w.LAUNCH_STYLE.callout(ctx, [320, 200], [420, 140], "60 FPS", "DETERMINISTIC", 1)
    w.LAUNCH_STYLE.sweepWipe(ctx, 640, 360, 0.5)
    w.LAUNCH_STYLE.finish(ctx, 640, 360, 1)

    // Vintage Lithograph
    w.LITHO.parchment(ctx, 640, 360)
    w.LITHO.crosshatch(ctx, 40, 40, 120, 80)
    w.LITHO.stipple(ctx, 40, 40, 120, 80, 30, 7)
    w.LITHO.ornamentRule(ctx, 320, 100, 300, 1)
    w.LITHO.banner(ctx, 320, 60, 280, 50, "1883", "RAILROAD TIME")
    w.LITHO.watch(ctx, 320, 200, 60, 0.5, 1.2, 2.0, "NOON", "12:00")
    w.LITHO.letterpress(ctx, "STANDARD TIME", 320, 300, 1)
    w.LITHO.finish(ctx, 640, 360, 1)

    // Hidden-Line Wireframe
    const wfCam = w.WIREFRAME.makeCam([0, 20, -10], 0.1, 0.15, 500, 320, 180)
    expect(wfCam(0, 0, 20).length).toBe(3)
    w.WIREFRAME.sky(ctx, 640, 360, wfCam.horizonY)
    w.WIREFRAME.terrain(ctx, wfCam, (x: number, z: number) => Math.sin(x * 0.1) + Math.cos(z * 0.1), { step: 20, x0: -40, x1: 40, z0: 10, z1: 50 })
    w.WIREFRAME.sphere(ctx, 460, 100, 40, 0.5)
    w.WIREFRAME.wireBox(ctx, wfCam, [0, 4, 25], [8, 8, 8])
    w.WIREFRAME.hudBox(ctx, 20, 20, 220, 80, 1)
    w.WIREFRAME.hudTag(ctx, 130, 60, "ONLINE", { k: 1 })
    w.WIREFRAME.arrow(ctx, [[100, 100], [200, 120], [300, 100]], 1)
    w.WIREFRAME.finish(ctx, 640, 360, 1)

    // Low-Poly Faceted
    const lpCam = w.LOWPOLY.makeCam([0, 2, -8], 0, 0.1, 450, 320, 180)
    const gem = w.LOWPOLY.geodesic(1, 0.04, 17)
    expect(gem.f.length).toBe(80)
    w.LOWPOLY.sky(ctx, 640, 360)
    w.LOWPOLY.drawMesh(ctx, lpCam, gem, { pos: [0, 0, 4], scale: 2, rotY: 0.4 })
    w.LOWPOLY.tag(ctx, 320, 80, "ENTROPY")
    w.LOWPOLY.arrow(ctx, [100, 280], [320, 200], [520, 280], 1)
    w.LOWPOLY.finish(ctx, 640, 360, 1)

    // Flat-Vector Science
    w.FLAT_SCI.backdrop(ctx, 640, 360)
    w.FLAT_SCI.starfield(ctx, 640, 360, 1.5, { count: 20 })
    w.FLAT_SCI.orb(ctx, 320, 180, 60)
    w.FLAT_SCI.capsule(ctx, 80, 80, 120, 40)
    w.FLAT_SCI.orbitRing(ctx, 320, 180, 120, 40, -0.2, { dotAngle: 1.2 })
    w.FLAT_SCI.badge(ctx, 320, 60, "GRAVITY")
    w.FLAT_SCI.statCard(ctx, 40, 200, 180, 110, "9.8", "m/s^2")
    w.FLAT_SCI.flowArrow(ctx, [120, 120], [240, 60], [380, 120], 1)
    w.FLAT_SCI.irisWipe(ctx, 640, 360, 0.3)
    w.FLAT_SCI.finish(ctx, 640, 360, 1)

    // Tech Glow HUD
    w.TECH_GLOW.backdrop(ctx, 640, 360)
    w.TECH_GLOW.gridFloor(ctx, 640, 360, 1.2)
    w.TECH_GLOW.glassCard(ctx, 40, 40, 240, 140)
    w.TECH_GLOW.dataStream(ctx, [280, 110], [340, 110], [360, 200], [420, 200], 1.2)
    w.TECH_GLOW.codeCard(ctx, 360, 40, 240, 160, "agent.ts", ["const ok = true", "render()"], 0.8)
    w.TECH_GLOW.metricBar(ctx, 40, 260, 240, 16, 0.78, "THROUGHPUT")
    w.TECH_GLOW.pill(ctx, 160, 320, "v2.0 READY")
    w.TECH_GLOW.finish(ctx, 640, 360, 1)

    // Chalkboard / Manim Math
    w.CHALK_MATH.slate(ctx, 640, 360)
    const { toScreen } = w.CHALK_MATH.axes(ctx, 320, 180, 40, { prog: 1 })
    const curve = w.CHALK_MATH.plotCurve(ctx, toScreen, (x: number) => Math.sin(x), -4, 4, 1, { samples: 24 })
    expect(curve.length).toBeGreaterThan(10)
    w.CHALK_MATH.vector(ctx, toScreen(0, 0), toScreen(2, 2), 1)
    w.CHALK_MATH.chalkPath(ctx, [[100, 100], [200, 140], [300, 110]], 1)
    expect(w.CHALK_MATH.morphPath([[0, 0], [10, 10]], [[10, 0], [20, 30]], 0.5)).toEqual([[5, 0], [15, 20]])
    w.CHALK_MATH.brace(ctx, 200, 440, 260, "dx", 1)
    w.CHALK_MATH.calloutBox(ctx, 80, 40, 160, 60, 1)
    w.CHALK_MATH.finish(ctx, 640, 360, 1)

    // Paper Cutout / Risograph
    w.RISO.paper(ctx, 640, 360)
    w.RISO.risoRect(ctx, 60, 60, 180, 120)
    w.RISO.halftone(ctx, 280, 60, 140, 120)
    w.RISO.cutoutCard(ctx, 120, 140, 240, 140, { angle: -0.04 })
    w.RISO.tapeStrip(ctx, 240, 140)
    w.RISO.highlighter(ctx, 140, 200, 180, 34, 1)
    w.RISO.risoText(ctx, "PRINT", 320, 100)
    w.RISO.finish(ctx, 640, 360, 1)

    // Retro CRT
    expect(w.CRT.theme("amber").fg).toBe("#ffb338")
    w.CRT.screen(ctx, 640, 360, { theme: "green" })
    w.CRT.box(ctx, 40, 40, 560, 280, "SYSTEM.LOG")
    w.CRT.typeLines(ctx, 64, 80, ["> BOOT OK", "> READY"], 0.9, 1.0)
    w.CRT.bar(ctx, 64, 240, 400, 22, 0.65, "LOADING")
    w.CRT.chromaText(ctx, "ONLINE", 320, 180)
    w.CRT.glitchBars(ctx, 640, 360, 1.0, 0.5)
    w.CRT.finish(ctx, 640, 360, 1)

    // Synthwave Neon
    w.SYNTHWAVE.sky(ctx, 640, 360, 200)
    w.SYNTHWAVE.retroSun(ctx, 320, 170, 75, 1.2)
    w.SYNTHWAVE.mountains(ctx, 640, 200)
    w.SYNTHWAVE.laserGrid(ctx, 640, 360, 200, 1.2)
    w.SYNTHWAVE.neonBox(ctx, 120, 60, 400, 100)
    w.SYNTHWAVE.chromeText(ctx, "OUTRUN", 320, 110)
    w.SYNTHWAVE.finish(ctx, 640, 360, 1)

    // Film Noir Documentary
    w.NOIR.backdrop(ctx, 640, 360)
    w.NOIR.blinds(ctx, 640, 360)
    w.NOIR.evidenceCard(ctx, 80, 60, 320, 200, "FILE #04", ["DATE: 1983", "STATUS: OPEN"])
    w.NOIR.redaction(ctx, 110, 150, 180, 28, 0.6, { reveal: true })
    w.NOIR.stamp(ctx, 360, 220, "CLASSIFIED", 1)
    w.NOIR.finish(ctx, 640, 360, 1, { letterbox: true })

    // Whiteboard Marker
    w.WHITEBOARD.board(ctx, 640, 360)
    w.WHITEBOARD.markerRect(ctx, 60, 60, 200, 120, 1)
    w.WHITEBOARD.markerCircle(ctx, 420, 120, 60, 45, 1)
    w.WHITEBOARD.markerArrow(ctx, [260, 120], [350, 120], 1)
    w.WHITEBOARD.highlight(ctx, 80, 220, 220, 32, 1)
    w.WHITEBOARD.stickyNote(ctx, 420, 200, 140, 120, "Ship it!")
    w.WHITEBOARD.eraserWipe(ctx, 640, 360, 0.25)
    w.WHITEBOARD.finish(ctx, 640, 360, 1)

    // Watercolor / Botanical Wash
    w.WATERCOLOR.paper(ctx, 640, 360)
    w.WATERCOLOR.washTex(64, 36)
    w.WATERCOLOR.bloom(ctx, 200, 160, 70)
    w.WATERCOLOR.wash(ctx, [[120, 120], [220, 100], [240, 200], [110, 190]])
    w.WATERCOLOR.contour(ctx, [[120, 120], [220, 100], [240, 200], [110, 190]])
    w.WATERCOLOR.plateLabel(ctx, [220, 140], [360, 110], "Fig. I", "Specimen", 1)
    w.WATERCOLOR.finish(ctx, 640, 360, 1)

    // Claymation / Isometric Pastel
    expect(w.CLAY.stepT(1.19, 12)).toBeCloseTo(14 / 12, 6)
    const iso = w.CLAY.makeIso(320, 200, 28)
    w.CLAY.backdrop(ctx, 640, 360)
    w.CLAY.clayBox(ctx, iso, 0, 0, 0, 2, 2, 1.5)
    w.CLAY.claySphere(ctx, 460, 160, 32)
    w.CLAY.clayTag(ctx, 320, 70, "PASTEL")
    w.CLAY.trail(ctx, [140, 260], [320, 220], [500, 260], 1)
    w.CLAY.finish(ctx, 640, 360, 1)

    // Editorial Documentary Map
    expect(w.DOC_MAP.theme("tactical").dark).toBe(true)
    const dmProj = w.DOC_MAP.renderMap(
      ctx,
      640,
      360,
      { lat: 26, lng: 34, zoom: 2.2 },
      { highlights: [{ query: "Egypt" }] }
    )
    expect(dmProj.mode).toBe("mercator")
    w.DOC_MAP.highlightCountry(ctx, dmProj, "EG")
    const rInfo = w.DOC_MAP.route(ctx, dmProj, [[51.92, 4.48], [30.58, 32.27], [1.35, 103.82]], 0.8, { marker: "ship" })
    expect(rInfo.distanceKm).toBeGreaterThan(8000)
    w.DOC_MAP.pin(ctx, dmProj, 30.58, 32.27, { pulse: true, t: 1.2, label: "SUEZ" })
    w.DOC_MAP.callout(ctx, dmProj, 30.58, 32.27, { kicker: "1869", title: "193 KM", subtitle: "Suez Canal" })
    w.DOC_MAP.headline(ctx, 70, 50, "CHOKEPOINT", { kicker: "CHAPTER 01", highlightProg: 1 })
    w.DOC_MAP.statCard(ctx, 400, 180, 220, 110, "12%", "Global trade", { tape: true, highlightProg: 1 })
    w.DOC_MAP.hud(ctx, dmProj)
    w.DOC_MAP.timeline(ctx, 640, 360, 0.5, [{ at: 0, label: "1869" }, { at: 1, label: "TODAY" }])
    w.DOC_MAP.finish(ctx, 640, 360, 1)

    // Swiss Grid / Bauhaus Kinetic
    w.SWISS.canvas(ctx, 640, 360)
    w.SWISS.geoBlock(ctx, "circle", 480, 180, 120)
    w.SWISS.geoBlock(ctx, "quarter", 420, 260, 90)
    w.SWISS.kineticMask(ctx, "BAUHAUS", 48, 150, 0.9)
    w.SWISS.splitFlap(ctx, 140, 260, 96, 56, "1923")
    w.SWISS.ruleBar(ctx, 48, 60, 540, "01", "GRID", 1)
    w.SWISS.finish(ctx, 640, 360, 1)

    // Financial Data Journal
    w.JOURNAL.page(ctx, 640, 360)
    w.JOURNAL.masthead(ctx, 640, "Markets", "ECONOMY", "2026")
    w.JOURNAL.barChart(ctx, 40, 140, 260, 150, [{ label: "A", value: 25 }, { label: "B", value: 60 }], 1)
    const tip = w.JOURNAL.lineChart(ctx, 340, 140, 260, 140, [10, 24, 18, 45], 0.8)
    expect(tip?.length).toBe(2)
    w.JOURNAL.pullQuote(ctx, 40, 200, 220, 80, "+42%", "YoY Growth")
    w.JOURNAL.ticker(ctx, 640, 324, 36, [{ sym: "SPX", val: "5800", delta: "+1.2%" }], 1.2)
    w.JOURNAL.finish(ctx, 640, 360, 1)

    // Neo-Brutalist Social Reels
    w.BRUTAL.backdrop(ctx, 640, 360)
    w.BRUTAL.card(ctx, 60, 60, 320, 180)
    w.BRUTAL.wordSlam(ctx, "HOOK!", 220, 140, 1, { pill: true })
    w.BRUTAL.marquee(ctx, 640, 280, 42, "CODE MOTION", 1.2)
    w.BRUTAL.sticker(ctx, 510, 130, 56, "NEW")
    w.BRUTAL.chunkyBar(ctx, 80, 200, 260, 26, 0.72)
    w.BRUTAL.finish(ctx, 640, 360, 1)

    // Circuit PCB / Hardware Schematic
    w.PCB.board(ctx, 640, 360)
    w.PCB.trace(ctx, [[40, 120], [180, 120], [220, 160], [320, 160]], 1.4)
    w.PCB.pad(ctx, 40, 120, 8)
    w.PCB.chip(ctx, 260, 90, 150, 140, "ALU-8", "60 MHZ")
    w.PCB.silkBox(ctx, 240, 70, 190, 180, "U1")
    w.PCB.scope(ctx, 440, 200, 160, 100, (u: number, tt: number) => Math.sin(u * 12 + tt), 1.4)
    w.PCB.finish(ctx, 640, 360, 1)

    // Medical X-Ray / Thermal Scan
    const rgb = w.XRAY.thermalColor(0.75)
    expect(rgb.length).toBe(3)
    w.XRAY.screen(ctx, 640, 360)
    w.XRAY.radiographPoly(ctx, [[260, 120], [380, 120], [410, 240], [230, 240]])
    w.XRAY.scanBeam(ctx, 640, 360, 180)
    w.XRAY.dicomHud(ctx, 640, 360)
    w.XRAY.caliper(ctx, [250, 110], [390, 110], "42 mm", 1)
    w.XRAY.finish(ctx, 640, 360, 1)

    // Pixel Art / 16-Bit RPG
    expect(w.PIXEL.palette("gameboy").border).toBe("#9bbc0f")
    w.PIXEL.ditherSky(ctx, 640, 360, { pixelSize: 16 })
    w.PIXEL.sprite(ctx, 60, 60, [".#.", "###", ".#."], { "#": "#ff004d" }, 8)
    w.PIXEL.statBar(ctx, 180, 70, 320, 24, 0.8, "HP")
    w.PIXEL.dialogBox(ctx, 48, 200, 540, 120, ["QUEST STARTED!"], 1, 1.2, { speaker: "NPC" })
    w.PIXEL.pixelWipe(ctx, 640, 360, 0.3)
    w.PIXEL.finish(ctx, 640, 360)

    // Ukiyo-e Woodblock Print
    w.UKIYOE.bokashiSky(ctx, 640, 360)
    w.UKIYOE.cloudBand(ctx, 60, 60, 180, 28)
    w.UKIYOE.waveBand(ctx, 640, 250, 20, 1.2)
    w.UKIYOE.cartouche(ctx, 420, 50, 160, 130, "EDO", "1831")
    w.UKIYOE.hanko(ctx, 90, 280, 46, "波", 1)
    w.UKIYOE.finish(ctx, 640, 360, 1)

    // Art Deco / Golden Luxury
    w.DECO.backdrop(ctx, 640, 360, { emerald: true })
    w.DECO.sunburst(ctx, 320, 190, 320, 1.2)
    w.DECO.decoFrame(ctx, 640, 360)
    w.DECO.goldText(ctx, "GATSBY", 320, 160)
    w.DECO.divider(ctx, 320, 220, 300, 1)
    w.DECO.shimmer(ctx, 640, 360, 1.2, { count: 16 })
    w.DECO.finish(ctx, 640, 360, 1)

    // Origami / Layered Papercraft
    w.ORIGAMI.backdrop(ctx, 640, 360)
    w.ORIGAMI.paperLayer(ctx, 640, 360, 260, 6)
    w.ORIGAMI.foldEmblem(ctx, 320, 140, 70, w.ORIGAMI.PALETTE.coral, 1)
    w.ORIGAMI.foldBanner(ctx, 320, 260, 300, 56, "ORIGAMI")
    w.ORIGAMI.finish(ctx, 640, 360, 1)

    // Visual Parable (wordless music-scored 2D storytelling)
    const pLayout = w.PARABLE.stageLayout(1080, 1920)
    expect(pLayout.vertical).toBe(true)
    const pCam = w.PARABLE.cameraAt(
      [
        { t: 0, x: 450, y: 650, zoom: 1.0 },
        { t: 2, x: 520, y: 580, zoom: 1.4 },
      ],
      1
    )
    expect(pCam.x).toBeCloseTo(485, 5)
    w.PARABLE.beginStage(ctx, 640, 360, pCam)
    w.PARABLE.nightSky(ctx, 1, { rainIntensity: 0.6 })
    w.PARABLE.twoTierSlope(ctx, { rainIntensity: 0.6 })
    const bRef = w.PARABLE.boulder(ctx, 260, w.PARABLE.slopeY(260, "lower"), 70, { harness: true, t: 1 })
    const cRef = w.PARABLE.character(ctx, {
      x: 460,
      y: w.PARABLE.slopeY(460, "lower"),
      role: "protagonist",
      archetype: "leo",
      aura: 0.7,
      pose: "pulling",
      expression: "strained",
      t: 1,
    })
    w.PARABLE.rope(ctx, bRef.anchorRight, cRef.shoulder, { slack: 0, t: 1 })
    w.PARABLE.rain(ctx, 1, 0.7)
    w.PARABLE.endStage(ctx, 640, 360)
    w.PARABLE.header(ctx, 640, 360, null, { sign: "leo", title: "LEO" })
    w.PARABLE.thesisReveal(ctx, 640, 360, null, [{ text: "TOO PROUD TO ASK.", at: 0 }], 1)
    w.PARABLE.curvedArrow(ctx, 420, 300, 320, 330, 220, 310, 1)
    // Follow CTA: hidden before `at` / without a handle, drawn when it fits, skipped when it would cross safe.bottom
    const vL = w.PARABLE.stageLayout(1080, 1920)
    expect(w.PARABLE.followCta(ctx, 1080, 1920, vL, 1, { handle: "@chan", at: 2, y: 1480 })).toBe(1480)
    expect(w.PARABLE.followCta(ctx, 1080, 1920, vL, 3, { at: 2, y: 1480 })).toBe(1480)
    const ctaBottom = w.PARABLE.followCta(ctx, 1080, 1920, vL, 3, { handle: "@chan", at: 2, y: 1480 })
    expect(ctaBottom).toBeGreaterThan(1480)
    expect(ctaBottom).toBeLessThanOrEqual(vL.safe.bottom)
    expect(w.PARABLE.followCta(ctx, 1080, 1920, vL, 3, { handle: "@chan", at: 2, y: vL.safe.bottom - 20 })).toBe(
      vL.safe.bottom - 20
    )
    w.PARABLE.finish(ctx, 640, 360, 1)

    // Data Chart / Leaderboard (bar race, leaderboard, line chart, hero stat)
    const S = w.STATS
    expect(S.formatValue(1234567)).toBe("1,234,567")
    expect(S.formatValue(1250000, { compact: true })).toBe("1.3M")
    expect(S.formatValue(4500, { prefix: "$" })).toBe("$4,500")
    expect(S.formatValue(3.14, { suffix: "%", decimals: 1, signed: true })).toBe("+3.1%")
    expect(S.formatValue(-2000, { compact: true })).toBe("-2K")
    const sc = S.niceScale(0, 137, 4)
    expect(sc.min).toBe(0)
    expect(sc.max).toBeGreaterThanOrEqual(137)
    expect([10, 20, 25, 50].includes(sc.step)).toBe(true)
    const dFrames = [
      { t: 0, values: { A: 100, B: 50, C: 10 } },
      { t: 2, values: { A: 100, B: 150, C: 10 } },
    ]
    expect(S.interpolateFrames(dFrames, 1).B).toBeCloseTo(100, 5)
    expect(S.interpolateFrames(dFrames, -1).B).toBe(50)
    expect(S.interpolateFrames(dFrames, 9).B).toBe(150)
    expect(S.rankOf({ A: 1, B: 3, C: 2 })).toEqual({ B: 0, C: 1, A: 2 })
    // Before the swap A leads; well after it B leads; mid-swap positions are fractional and deterministic
    expect(S.rankedRows(dFrames, 0)[0].name).toBe("A")
    const settled = S.rankedRows(dFrames, 3)
    expect(settled[0].name).toBe("B")
    expect(settled[0].pos).toBe(0)
    const midA = S.rankedRows(dFrames, 1.2).find((r: any) => r.name === "A").pos
    expect(midA).toBeGreaterThan(0)
    expect(midA).toBeLessThan(1)
    expect(S.rankedRows(dFrames, 1.2).find((r: any) => r.name === "A").pos).toBe(midA)
    // Colour index stays with the series, not the rank
    expect(settled.find((r: any) => r.name === "B").index).toBe(1)
    const dL = S.layout(1080, 1920)
    expect(dL.vertical).toBe(true)
    expect(dL.plot.y + dL.plot.h).toBeLessThanOrEqual(dL.foot.y + 1)
    S.canvas(ctx, 640, 360)
    S.canvas(ctx, 640, 360, { dark: false })
    const L169 = S.layout(640, 360)
    S.title(ctx, L169, "BIGGEST CITIES", "1950 to 2030", 1)
    S.bigStat(ctx, 320, 200, 37400000, "people in Tokyo", 0.6, { format: { compact: true }, delta: -2.1 })
    expect(S.barRace(ctx, L169.plot, dFrames, 1, { top: 2, highlight: "B", period: (t: number) => String(1950 + t) }).length).toBe(3)
    expect(S.leaderboard(ctx, L169.plot, dFrames, 3, { top: 3 }).length).toBe(3)
    const dLine = S.lineChart(ctx, L169.plot, [{ name: "A", points: [[0, 1], [1, 4], [2, 9]] }], 0.5, { xLabels: [[0, "2000"], [2, "2020"]] })
    expect(dLine.ends[0][0]).toBeCloseTo(1, 5)
    S.finish(ctx, 640, 360, 1)

    // Timeline / Day Counter (dates, axis, events, playhead, odometer, versus)
    const T = w.TIMELINE
    expect(T.toDay("1970-01-01")).toBe(0)
    expect(T.toDay("1970-01-02")).toBe(1)
    expect(T.toDay(1970)).toBe(0)
    expect(T.toDay({ y: 1970, m: 2, d: 1 })).toBe(31)
    expect(T.toDay("1969")).toBe(T.toDay("1969-01-01"))
    expect(T.daysBetween("2000-11-02", "2025-11-02")).toBe(9131)
    expect(T.daysBetween("2024-01-01", "2025-01-01")).toBe(366)
    expect(T.yearOf(T.toDay(2027.5))).toBeCloseTo(2027.5, 6)
    expect(T.formatDate(T.toDay("1969-07-20"), "day")).toBe("20 Jul 1969")
    expect(T.formatDate(T.toDay("1969-07-20"), "month")).toBe("Jul 1969")
    expect(T.formatDate(T.toDay("1969-07-20"))).toBe("1969")
    expect(T.formatCount(1234567)).toBe("1,234,567")
    expect(T.formatCount(-999.6)).toBe("-1,000")
    expect(T.formatCount(42)).toBe("42")
    expect(() => T.toDay("July 1969")).toThrow()
    expect([1, 2, 5, 10, 20, 25, 50].includes(T.yearStep(70))).toBe(true)
    expect(T.yearStep(70)).toBe(10)
    const tlL = T.layout(1280, 720)
    expect(tlL.vertical).toBe(false)
    expect(tlL.track.h).toBe(0)
    const tlV = T.layout(1080, 1920)
    expect(tlV.track.w).toBe(0)
    expect(tlV.body.y + tlV.body.h).toBeLessThanOrEqual(tlV.foot.y + 1)
    const full = T.range(1955, 2025)
    // Plain numbers are years, so the rule's ends are the range's ends
    expect(T.posOf(tlL.track, full, 1955)).toBeCloseTo(tlL.track.x, 6)
    expect(T.posOf(tlL.track, full, 2025)).toBeCloseTo(tlL.track.x + tlL.track.w, 6)
    expect(T.posOf(tlV.track, full, 1990)).toBeCloseTo(tlV.track.y + tlV.track.h / 2, 0)
    const zoomed = T.lerpRange(full, T.range(1960, 1975), 1)
    expect(zoomed.from).toBeCloseTo(T.toDay(1960), 6)
    const win = T.follow(full, 2024, 3650)
    expect(win.to).toBeCloseTo(full.to, 6)
    expect(win.to - win.from).toBeCloseTo(3650, 6)
    const tlEvents = [
      { date: "1957-10-04", label: "Sputnik 1", sub: "First satellite" },
      { date: "1961-04-12", label: "Gagarin", sub: "First human in orbit" },
      { date: "1969-07-20", label: "Apollo 11", sub: "First Moon landing", highlight: true },
      { date: "1971-04-19", label: "Salyut 1", sub: "First space station" },
      { date: "1981-04-12", label: "Shuttle" },
      { date: "1998-11-20", label: "ISS" },
    ]
    for (const [L2, w2, h2] of [[tlL, 1280, 720], [tlV, 1080, 1920]] as const) {
      const c2 = createMockCanvas2D(w2, h2)
      T.canvas(c2, w2, h2)
      T.title(c2, L2, "Firsts in orbit", "From Sputnik to landing boosters", 1)
      T.eras(c2, L2.track, full, [{ from: 1957, to: 1975, label: "Space Race" }], 1)
      expect(T.axis(c2, L2.track, full, 1).length).toBeGreaterThan(4)
      const cards = T.events(c2, L2.track, full, tlEvents, 2025)
      // Every event is shown once the playhead has passed it, and cards stay inside the body
      expect(cards).toHaveLength(tlEvents.length)
      for (const c of cards) {
        expect(c.y).toBeGreaterThanOrEqual(L2.body.y - 1)
        expect(c.y + c.h).toBeLessThanOrEqual(L2.body.y + L2.body.h + 1)
        expect(c.x + c.w).toBeLessThanOrEqual(L2.body.x + L2.body.w + 1)
      }
      // No two cards on the same side and lane overlap
      for (let i = 0; i < cards.length; i++)
        for (let j = i + 1; j < cards.length; j++) {
          const a2 = cards[i]
          const b2 = cards[j]
          const sameSlot = a2.side === b2.side && a2.lane === b2.lane
          const overlapX = a2.x < b2.x + b2.w && b2.x < a2.x + a2.w
          const overlapY = a2.y < b2.y + b2.h && b2.y < a2.y + a2.h
          if (sameSlot) expect(overlapX && overlapY).toBe(false)
        }
      T.playhead(c2, L2.track, full, 1990.4)
      T.sourceNote(c2, L2, "Source: NASA", { handle: "@code-motion" })
      T.finish(c2, w2, h2, 1)
    }
    // Before the playhead reaches an event it is hidden; just after, it is appearing
    expect(T.events(ctx, tlL.track, full, tlEvents, 1957.5)).toHaveLength(0)
    expect(T.events(ctx, tlL.track, full, tlEvents, 1958)).toHaveLength(1)
    const cues = T.eventTimes(tlEvents, 1955, 2025, 2, 9)
    expect(cues).toHaveLength(tlEvents.length)
    expect(cues[0].label).toBe("Sputnik 1")
    expect(cues[0].at).toBeGreaterThan(2)
    expect(cues[5].at).toBeLessThan(9)
    expect(T.dayCounter(ctx, 320, 200, "2000-11-02", "2025-11-02", 1).shown).toBe(9131)
    expect(T.dayCounter(ctx, 320, 200, "2000-11-02", "2025-11-02", 0).shown).toBe(0)
    expect(T.odometer(ctx, 320, 200, 1234.5, { size: 80 }).digits).toBe(4)
    const vs = T.versus(
      ctx,
      tlL.body,
      { name: "Saturn V", values: { h: 110.6, cost: 1230 } },
      { name: "Falcon Heavy", values: { h: 70, cost: 97 } },
      [{ key: "h", label: "Height (m)" }, { key: "cost", label: "Cost ($M)", lowerWins: true }],
      1
    )
    expect(vs.map((r: any) => r.winner)).toEqual(["left", "right"])
    T.canvas(ctx, 640, 360, { dark: true })
    T.finish(ctx, 640, 360, 1, { dark: true })
  })

  test("setup-style parses generic Futurepedia Atlas templates and new-style scaffolds runnable engines", () => {
    const sampleAtlasMd = [
      "Load these Google Fonts before the first draw: Inter, Space Mono",
      "STYLE CARD",
      "Name: Neon Vapor Grid",
      "Family: Retro Digital",
      "Look: Glowing vapor grid",
      "```js",
      "// harness",
      "```",
      "```js",
      "// sound",
      "```",
      "```js",
      "{",
      "  const PAL = { bg: '#050214', fg: '#ff3ea5' };",
      "  function glowLine(x) { return x * 2; }",
      "  registerStyle({ name: 'Neon Vapor Grid', draw() {} });",
      "}",
      "```",
    ].join("\n")

    const parsed = parseAtlasPrompt(sampleAtlasMd)
    expect(parsed.slug).toBe("neon-vapor-grid")
    expect(parsed.globalName).toBe("NEON_VAPOR_GRID")
    expect(parsed.fonts).toEqual(["Inter", "Space Mono"])
    expect(parsed.helperNames).toEqual(["PAL", "glowLine"])

    const extracted = buildExtractedEngine(parsed)
    const vmCtx = loadBrowserScripts(["src/lib/harness.js"])
    runInNewContext(extracted, vmCtx, { filename: "neon-vapor-grid.js" })
    expect(vmCtx.NEON_VAPOR_GRID.glowLine(21)).toBe(42)
    expect(vmCtx.NEON_VAPOR_GRID.__meta.id).toBe("neon-vapor-grid")
    expect(typeof vmCtx.NEON_VAPOR_GRID.__reference.draw).toBe("function")

    // Test new-style scaffolder
    const spec = buildStyleSpec("cyber-glass", { name: "Cyber Glass", family: "Futuristic" })
    expect(spec.globalName).toBe("CYBER_GLASS")
    const scaffoldedJs = scaffoldStyleEngine(spec)
    const scaffoldedPrompt = scaffoldPromptTemplate(spec)
    expect(scaffoldedPrompt.includes("window.CYBER_GLASS")).toBe(true)
    runInNewContext(scaffoldedJs, vmCtx, { filename: "cyber-glass.js" })
    const mockCtx = createMockCanvas2D(320, 180)
    vmCtx.CYBER_GLASS.backdrop(mockCtx, 320, 180)
    vmCtx.CYBER_GLASS.card(mockCtx, 20, 20, 120, 80)
    vmCtx.CYBER_GLASS.headline(mockCtx, "TEST", 160, 90, 1)
    vmCtx.CYBER_GLASS.finish(mockCtx, 320, 180, 1)
  })
})

describe("megacity-race data-chart demo", () => {
  test("uses sourced UN figures, finds Delhi passing Tokyo near 2028, and draws every beat in 16:9 and 9:16", () => {
    const w = loadBrowserScripts([
      "src/lib/harness.js",
      "src/lib/layout.js",
      "src/style/data-chart.js",
      "src/lib/beats.js",
      "src/videos/megacity-race/timing.js",
      "src/videos/megacity-race/visuals.js",
      "src/videos/megacity-race/score.js",
      "src/videos/megacity-race/vertical.js",
    ])
    const timing = w.TIMING["megacity-race"]
    expect(timing.duration).toBeCloseTo(32, 5)
    expect(timing.B.race.end).toBeGreaterThanOrEqual(timing.timeOfYear(2030))

    // UN DESA WUP 2018 anchor values (millions)
    expect(w.MEGACITY.Y2018.Tokyo).toBeCloseTo(37.468, 3)
    expect(w.MEGACITY.Y2030.Delhi).toBeCloseTo(38.939, 3)

    // Straight-line interpolation puts Delhi ahead of Tokyo between 2027 and 2029
    const ev = timing.events()
    expect(ev.delhiPassesAt).toBeGreaterThan(timing.timeOfYear(2027))
    expect(ev.delhiPassesAt).toBeLessThan(timing.timeOfYear(2029))
    expect(ev.swaps.length).toBeGreaterThan(3)
    for (const s of ev.swaps) {
      expect(s).toBeGreaterThanOrEqual(timing.B.race.start)
      expect(s).toBeLessThanOrEqual(timing.B.race.end)
    }
    // timing.shift() moves the race keyframes, swaps and count-ups together with the beats
    const passBefore = ev.delhiPassesAt
    const outroCountBefore = ev.countUps[2].at
    const durBefore = w.VIDEOS["megacity-race"].duration
    timing.shift("hook", 1)
    // The composition length follows the shift in both aspects, so the outro is not cut off
    expect(w.VIDEOS["megacity-race"].duration).toBeCloseTo(durBefore + 1, 6)
    expect(w.VIDEOS["megacity-race-vertical"].duration).toBeCloseTo(durBefore + 1, 6)
    expect(timing.events().delhiPassesAt).toBeCloseTo(passBefore + 1, 2)
    expect(timing.events().raceFrames[0].t).toBeCloseTo(timing.timeOfYear(2018), 6)
    expect(timing.events().countUps[2].at).toBeCloseTo(outroCountBefore + 1, 6)
    timing.shift("hook", -1)
    expect(w.VIDEOS["megacity-race"].duration).toBeCloseTo(durBefore, 6)
    expect(timing.events().delhiPassesAt).toBeCloseTo(passBefore, 6)
    // At the "2028" label the bars show the UN 2028 figures the cross scene quotes, Delhi ahead
    const at2028 = w.STATS.interpolateFrames(timing.events().raceFrames, timing.timeOfYear(2028), { ease: "linear" })
    expect(at2028.Delhi).toBeCloseTo(w.MEGACITY.Y2028.Delhi, 6)
    expect(at2028.Tokyo).toBeCloseTo(w.MEGACITY.Y2028.Tokyo, 6)
    expect(ev.delhiPassesAt).toBeLessThan(timing.timeOfYear(2028))
    expect(w.MEGACITY.yearAt(timing.timeOfYear(2024.5))).toBeCloseTo(2024.5, 5)

    expect(w.VIDEOS["megacity-race-vertical"].width).toBe(1080)
    expect(w.VIDEOS["megacity-race-vertical"].height).toBe(1920)
    expect(typeof w.VIDEOS["megacity-race-vertical"].score).toBe("function")

    const wide = createMockCanvas2D(1280, 720)
    const tall = createMockCanvas2D(1080, 1920)
    for (const sampleT of [0, 1.2, 5, 12.4, 16.6, 19, 22, 24, 28, 31.9, 40]) {
      w.VIDEOS["megacity-race"].draw(wide, 1280, 720, sampleT)
      w.VIDEOS["megacity-race-vertical"].draw(tall, 1080, 1920, sampleT)
    }

    const played: Array<[string, number]> = []
    const kit = {
      play: (n: string, t: number) => played.push([n, t]),
      music: () => {},
      bed: () => {},
      tone: () => {},
      noise: () => {},
    }
    w.VIDEOS["megacity-race"].score(kit)
    expect(played.some(([n, t]) => n === "success" && Math.abs(t - timing.events().delhiPassesAt) < 0.001)).toBe(true)
    for (const [, t] of played) {
      expect(t).toBeGreaterThanOrEqual(0)
      expect(t).toBeLessThanOrEqual(timing.duration)
    }
  }, 20000)
})

describe("orbit-firsts timeline demo", () => {
  test("uses sourced dates, cues a sound on every event pop, follows timing.shift, and draws every beat in 16:9 and 9:16", () => {
    const w = loadBrowserScripts([
      "src/lib/harness.js",
      "src/lib/layout.js",
      "src/style/timeline.js",
      "src/lib/beats.js",
      "src/videos/orbit-firsts/timing.js",
      "src/videos/orbit-firsts/visuals.js",
      "src/videos/orbit-firsts/score.js",
      "src/videos/orbit-firsts/vertical.js",
    ])
    const T = w.TIMELINE
    const O = w.ORBIT_FIRSTS
    const timing = w.TIMING["orbit-firsts"]
    expect(timing.duration).toBeCloseTo(36.5, 5)

    // Facts the scenes state
    expect(O.EVENTS.map((e: any) => e.date)).toEqual([
      "1957-10-04", "1961-04-12", "1969-07-20", "1971-04-19", "1981-04-12", "1998-11-20", "2000-11-02", "2015-12-21",
    ])
    expect(T.daysBetween(O.STREAK.from, O.STREAK.to)).toBe(9131)
    expect(Math.floor(T.yearOf(T.toDay("2015-12-21")) - T.yearOf(T.toDay("1957-10-04")))).toBe(58)
    for (const r of O.ROWS) expect(O.SATURN.values[r.key]).toBeGreaterThan(O.HEAVY.values[r.key])

    // Every event pops inside the story beat, in date order, each with a sound on that frame
    const ev = timing.events()
    expect(ev.pops).toHaveLength(O.EVENTS.length)
    for (const p of ev.pops) {
      expect(p.at).toBeGreaterThan(timing.B.story.start)
      expect(p.at).toBeLessThan(timing.B.story.end)
    }
    // The Apollo pop lands where the playhead shows July 1969 (within a day; one frame is about 30 days)
    expect(timing.yearAt(ev.apolloAt)).toBeCloseTo(T.yearOf(T.toDay("1969-07-20")), 2)
    const played: Array<[string, number]> = []
    const kit = { play: (n: string, t: number) => played.push([n, t]), music: () => {}, bed: () => {}, tone: () => {}, noise: () => {} }
    w.VIDEOS["orbit-firsts"].score(kit)
    for (const p of ev.pops) expect(played.some(([, t]) => Math.abs(t - p.at) < 0.001)).toBe(true)
    expect(played.some(([n, t]) => n === "ding" && Math.abs(t - ev.apolloAt) < 0.001)).toBe(true)
    for (const [, t] of played) {
      expect(t).toBeGreaterThanOrEqual(0)
      expect(t).toBeLessThanOrEqual(timing.duration)
    }

    // timing.shift() moves pops and lengthens both compositions together
    const durBefore = w.VIDEOS["orbit-firsts"].duration
    const firstPop = ev.pops[0].at
    timing.shift("hook", 1)
    expect(timing.events().pops[0].at).toBeCloseTo(firstPop + 1, 6)
    expect(w.VIDEOS["orbit-firsts"].duration).toBeCloseTo(durBefore + 1, 6)
    expect(w.VIDEOS["orbit-firsts-vertical"].duration).toBeCloseTo(durBefore + 1, 6)
    timing.shift("hook", -1)
    expect(timing.events().pops[0].at).toBeCloseTo(firstPop, 6)

    expect(w.VIDEOS["orbit-firsts-vertical"].width).toBe(1080)
    expect(w.VIDEOS["orbit-firsts-vertical"].height).toBe(1920)
    expect(typeof w.VIDEOS["orbit-firsts-vertical"].score).toBe("function")
    const wide = createMockCanvas2D(1280, 720)
    const tall = createMockCanvas2D(1080, 1920)
    // One frame per beat plus both edges (full-size paper grain makes each draw slow)
    for (const sampleT of [0, 2.5, 12, 23, 30, 36.4, 40]) {
      w.VIDEOS["orbit-firsts"].draw(wide, 1280, 720, sampleT)
      w.VIDEOS["orbit-firsts-vertical"].draw(tall, 1080, 1920, sampleT)
    }
  }, 20000)
})

describe("hybrid map engine & suez-story demo", () => {
  test("decodes Natural Earth TopoJSON, resolves aliases, projects accurately, and interpolates log-zoom camera", () => {
    const w = loadBrowserScripts([
      "src/lib/harness.js",
      "src/lib/world-atlas.js",
      "src/lib/map.js",
      "src/style/editorial-map.js",
      "src/lib/beats.js",
      "src/videos/suez-story/timing.js",
      "src/videos/suez-story/visuals.js",
      "src/videos/suez-story/score.js",
      "src/videos/suez-story/vertical.js",
      "src/videos/suez-story/square.js",
    ])
    const countries = w.MAP.getWorldCountries()
    expect(countries.length).toBe(177)

    const egypt = w.MAP.findCountry("EG")
    expect(egypt?.properties?.name).toBe("Egypt")
    expect(w.MAP.findCountry("USA")?.id).toBe("840")
    expect(w.MAP.findCountry("TH")?.properties?.name).toBe("Thailand")

    // Mercator project/unproject roundtrip
    const proj = w.MAP.createProjection({ mode: "mercator", width: 1280, height: 720, lat: 30, lng: 32, zoom: 3 })
    const [sx, sy] = proj.project(30.58, 32.27)
    const [rlat, rlng] = proj.unproject(sx, sy)
    expect(rlat).toBeCloseTo(30.58, 4)
    expect(rlng).toBeCloseTo(32.27, 4)

    // Orthographic visibility culling (antipode is hidden)
    const globe = w.MAP.createProjection({ mode: "orthographic", width: 1280, height: 720, lat: 30, lng: 32, zoom: 1 })
    expect(globe.project(30, 32)[2]).toBe(true)
    expect(globe.project(-30, -148)[2]).toBe(false)

    // Log-zoom camera midpoint between 1 and 4 is geometric mean = 2
    const midCam = w.MAP.cameraAt(
      [
        { t: 0, lat: 0, lng: 170, zoom: 1 },
        { t: 2, lat: 20, lng: -170, zoom: 4, ease: "linear" },
      ],
      1
    )
    expect(midCam.zoom).toBeCloseTo(2, 5)
    expect(Math.abs(midCam.lng)).toBeCloseTo(180, 5) // shortest wrap across antimeridian

    // Geodesic distance check (Rotterdam -> Suez ~ 3350-3550 km great circle)
    const dist = w.MAP.haversineKm([51.92, 4.48], [30.58, 32.27])
    expect(dist).toBeGreaterThan(3100)
    expect(dist).toBeLessThan(3700)

    // Hybrid image backdrop draw path
    const ctx = createMockCanvas2D(640, 360)
    w.MAP.drawImageBackdrop(ctx, proj, { width: 640, height: 360 }, { north: 80, south: -80, west: -180, east: 180 })

    // Suez story timing + landscape/portrait draw execution across every beat
    const timing = w.TIMING["suez-story"]
    expect(timing.duration).toBeCloseTo(27, 5)
    const beforeOutro = timing.B.outro.start
    timing.shift("detour", 1.0)
    expect(timing.B.outro.start).toBeCloseTo(beforeOutro + 1.0, 5)
    timing.shift("detour", -1.0)

    expect(w.VIDEOS["suez-story-square"].width).toBe(1080)
    expect(w.VIDEOS["suez-story-square"].height).toBe(1080)

    for (const sampleT of [0, 5.5, 11.2, 16.5, 21.0, 25.0]) {
      w.VIDEOS["suez-story"].draw(ctx, 640, 360, sampleT)
      w.VIDEOS["suez-story-vertical"].draw(ctx, 360, 640, sampleT)
      w.VIDEOS["suez-story-square"].draw(ctx, 540, 540, sampleT)
    }
  })

  test("tutorial-square and launch-square register at 1080x1080 and draw cleanly across beats", () => {
    const w = loadBrowserScripts([
      "src/lib/harness.js",
      "src/lib/layout.js",
      "src/style/manga.js",
      "src/videos/tutorial/timing.js",
      "src/videos/tutorial/visuals.js",
      "src/videos/tutorial/score.js",
      "src/videos/tutorial/square.js",
      "src/videos/launch/visuals.js",
      "src/videos/launch/score.js",
      "src/videos/launch/square.js",
    ])
    expect(w.VIDEOS["tutorial-square"].width).toBe(1080)
    expect(w.VIDEOS["tutorial-square"].height).toBe(1080)
    expect(w.VIDEOS["launch-square"].width).toBe(1080)
    expect(w.VIDEOS["launch-square"].height).toBe(1080)

    const ctx = createMockCanvas2D(1080, 1080)
    for (const t of [0, 4, 10, 20, 28, 33.5]) {
      w.VIDEOS["tutorial-square"].draw(ctx, 1080, 1080, t)
    }
    for (const t of [0, 4, 11, 18, 26.7, 31]) {
      w.VIDEOS["launch-square"].draw(ctx, 1080, 1080, t)
    }
  })
})

describe("social-utils parseArgs", () => {
  test("does not eat positional project id after boolean flags", () => {
    const res = parseArgs(["--dry-run", "--square", "time-zones", "--schedule=2026-11-01T12:00:00Z"])
    expect(res.flags["dry-run"]).toBe(true)
    expect(res.flags.square).toBe(true)
    expect(res.flags.schedule).toBe("2026-11-01T12:00:00Z")
    expect(res.positional).toEqual(["time-zones"])
  })
})

describe("inkbox computeInkBounds", () => {
  test("detects safe margin violations and respects ignored regions", () => {
    const W = 200
    const H = 200
    const buf = new Uint8Array(W * H * 3).fill(255)
    // Paint a dark pixel at (10, 10) inside a 32px margin
    const idx = (10 * W + 10) * 3
    buf[idx] = 0
    buf[idx + 1] = 0
    buf[idx + 2] = 0

    const fail = computeInkBounds(buf, W, H, 32)
    expect(fail.ok).toBe(false)
    expect([fail.x0, fail.y0]).toEqual([10, 10])

    const ignored = computeInkBounds(buf, W, H, 32, [{ x: 0, y: 0, w: 32, h: 32 }])
    expect(ignored.ok).toBe(true)
  })
})

describe("voiceover multi-character cast", () => {
  const spec: NarrationSpec = {
    engine: "elevenlabs",
    voice: "th-TH-NiwatNeural",
    rate: "-5%",
    duration: 60,
    elevenlabs: { voice: "JBFqnCBsd6RMkjVDRZzb", model: "eleven_v3" },
    paxa: { voice: "khanomkrok", model: "paxa-tts-flash-v2" },
    gemini: { voice: "Charon", model: "gemini-3.8-flash-tts", style: "Read slowly and eerily" },
    cast: {
      narrator: {
        voice: "th-TH-NiwatNeural",
        rate: "-6%",
        pitch: "-8Hz",
        elevenlabs: { voice: "JBFqnCBsd6RMkjVDRZzb", model: "eleven_v3" },
        paxa: { voice: "khanomkrok", model: "paxa-tts-flash-v2" },
        gemini: { voice: "Charon", style: "Low, suspenseful Thai storyteller" },
      },
      phoNoi: {
        voice: "th-TH-NiwatNeural",
        elevenlabs: { voice: "N2lVS1w4EtoT3dr4eOWO", model: "eleven_v3" },
        paxa: { voice: "larb", model: "paxa-tts-flash-v1" },
        gemini: { voice: "Fenrir", model: "gemini-3.8-flash-lite-tts" },
      },
      kaew: {
        voice: "th-TH-PremwadeeNeural",
        rate: "+2%",
        pitch: "+6Hz",
        elevenlabs: { voice: "EXAVITQu4vr4xnSDxMaL", model: "eleven_v3" },
        paxa: { voice: "chormuang", model: "paxa-tts-flash-v2" },
      },
      spirit: {
        voice: "th-TH-PremwadeeNeural",
        rate: "-18%",
        pitch: "-24Hz",
        effect: "ghost",
        elevenlabs: { voice: "pFZP5JQG7iQjIQuC4Bku", model: "eleven_v3" },
        paxa: { voice: "miangkham", model: "paxa-tts-flash-v2" },
      },
    },
    beats: [
      { start: 0.5, speaker: "narrator", text: "คืนนั้นไฟดับทั้งหมู่บ้าน" },
      { start: 5.0, speaker: "phoNoi", text: "ห้ามขานรับเสียงใครจากใต้ถุน" },
      { start: 9.0, speaker: "spirit", text: "เปิดประตูให้ยายหน่อย" },
    ],
  }

  test("resolves speaker voice, prosody, and effects across edge, elevenlabs, and paxa", () => {
    const n = resolveBeatVoice(spec, spec.beats[0], "edge")
    expect(n.engine).toBe("edge")
    expect(n.voice).toBe("th-TH-NiwatNeural")
    expect(n.pitch).toBe("-8Hz")
    expect(n.effect).toBeUndefined()

    const sEl = resolveBeatVoice(spec, spec.beats[2], "elevenlabs")
    expect(sEl.engine).toBe("elevenlabs")
    expect(sEl.voice).toBe("pFZP5JQG7iQjIQuC4Bku")
    expect(sEl.model).toBe("eleven_v3")
    expect(sEl.effect).toBe("ghost")

    const pPx = resolveBeatVoice(spec, spec.beats[1], "paxa")
    expect(pPx.engine).toBe("paxa")
    expect(pPx.voice).toBe("larb")
    expect(pPx.model).toBe("paxa-tts-flash-v1")

    const nGem = resolveBeatVoice(spec, spec.beats[0], "gemini")
    expect(nGem.engine).toBe("gemini")
    expect(nGem.voice).toBe("Charon")
    expect(nGem.model).toBe("gemini-3.8-flash-tts")
    expect(nGem.style).toBe("Low, suspenseful Thai storyteller")

    const pGem = resolveBeatVoice(spec, spec.beats[1], "gemini")
    expect(pGem.engine).toBe("gemini")
    expect(pGem.voice).toBe("Fenrir")
    expect(pGem.model).toBe("gemini-3.8-flash-lite-tts")
    expect(pGem.style).toBe("Read slowly and eerily")

    const forced = resolveBeatVoice(spec, spec.beats[2], "edge", { voice: "en-US-GuyNeural" })
    expect(forced.voice).toBe("en-US-GuyNeural")

    expect(() => resolveBeatVoice(spec, { start: 1, speaker: "unknown", text: "test" }, "edge")).toThrow(/Unknown speaker/)
  })

  test("builds ffmpeg mix filter with per-clip audio effects", () => {
    const fc = buildMixFilter(
      [
        { start: 0.5 },
        { start: 9.0, effect: "ghost" },
      ],
      60
    )
    expect(fc).toContain("[0:a]adelay=500:all=1[a0]")
    expect(fc).toContain("[1:a]highpass=f=220,lowpass=f=3200,aecho=")
    expect(fc).toContain("adelay=9000:all=1[a1]")
    expect(fc).toContain("amix=inputs=2:normalize=0,apad,atrim=0:60[out]")
  })

  test("voiceover-beats defaults to edge (free) and respects spec.engine and --engine overrides", () => {
    expect(resolveVoiceoverBeatsEngine({})).toBe("edge")
    expect(resolveVoiceoverBeatsEngine({ engine: "elevenlabs" })).toBe("elevenlabs")
    expect(resolveVoiceoverBeatsEngine({ engine: "gemini" })).toBe("gemini")
    expect(resolveVoiceoverBeatsEngine({ engine: "elevenlabs" }, "edge")).toBe("edge")
    expect(resolveVoiceoverBeatsEngine({ engine: "edge" }, "gemini")).toBe("gemini")
    expect(resolveVoiceoverBeatsEngine({}, "gcp")).toBe("gcp")
    expect(resolveVoiceoverBeatsEngine({}, "google-cloud")).toBe("gcp")
    expect(resolveVoiceoverBeatsEngine({}, "chirp3")).toBe("gcp")
    expect(resolveVoiceoverBeatsEngine({}, "openai")).toBe("openai")
    expect(resolveVoiceoverBeatsEngine({}, "paxa")).toBe("paxa")
    expect(resolveVoiceoverBeatsEngine({}, "local")).toBe("local")
    expect(resolveVoiceoverBeatsEngine({}, "self-hosted")).toBe("local")
    expect(resolveVoiceoverBeatsEngine({}, "f5-tts")).toBe("local")
    expect(resolveVoiceoverBeatsEngine({}, "mlx")).toBe("local")
    expect(() => resolveVoiceoverBeatsEngine({}, "invalid")).toThrow(/Unsupported voiceover engine/)

    expect(
      resolveVoiceoverBeatsVoice("elevenlabs", { elevenlabs: { voice: "custom-voice-id" } }, "en-US")
    ).toBe("custom-voice-id")
    expect(resolveVoiceoverBeatsVoice("gemini", { gemini: { voice: "Fenrir" } }, "th-TH")).toBe("Fenrir")
    expect(resolveVoiceoverBeatsVoice("gemini", {}, "th-TH")).toBe(DEFAULT_GEMINI_TTS_VOICE)
    expect(resolveVoiceoverBeatsVoice("gcp", {}, "th-TH")).toBe(DEFAULT_GCP_TTS_VOICE_TH)
    expect(resolveVoiceoverBeatsVoice("gcp", {}, "en-US")).toBe(DEFAULT_GCP_TTS_VOICE_EN)
    expect(resolveVoiceoverBeatsVoice("paxa", {}, "th-TH")).toBe("khanomkrok")
    expect(resolveVoiceoverBeatsVoice("paxa", { paxa: { voice: "somchai" } }, "th-TH")).toBe("somchai")
    expect(resolveVoiceoverBeatsVoice("openai", {}, "en-US")).toBe(DEFAULT_OPENAI_TTS_VOICE)
    expect(resolveVoiceoverBeatsVoice("local", {}, "th-TH")).toBe(DEFAULT_LOCAL_TTS_VOICE)
    expect(resolveVoiceoverBeatsVoice("local", { local: { voice: "narrator" } }, "th-TH")).toBe("narrator")
    expect(resolveVoiceoverBeatsVoice("edge", { voice: "th-TH-NiwatNeural" }, "th-TH")).toBe("th-TH-NiwatNeural")
    expect(resolveVoiceoverBeatsVoice("say", {}, "th-TH")).toBe("Kanya")
  })

  test("builds GCP Chirp 3 HD & OpenAI TTS requests, quota classifier, cache hash, and smart fallback chain", () => {
    // GCP Chirp 3 HD auto-selects Thai voice from Thai text and strips unsupported pitch on Chirp voices
    const gcpTh = buildGcpTtsRequest({
      text: "สวัสดีสงกรานต์",
      speakingRate: 1.1,
      pitch: -2,
    })
    expect(gcpTh.voice).toBe(DEFAULT_GCP_TTS_VOICE_TH)
    expect(gcpTh.languageCode).toBe("th-TH")
    expect(gcpTh.body.audioConfig.audioEncoding).toBe("MP3")
    expect(gcpTh.body.audioConfig.speakingRate).toBe(1.1)
    expect(gcpTh.body.audioConfig.pitch).toBeUndefined()

    const gcpNeural = buildGcpTtsRequest({
      text: "Hello world",
      voice: "en-US-Neural2-D",
      pitch: -2,
    })
    expect(gcpNeural.languageCode).toBe("en-US")
    expect(gcpNeural.body.audioConfig.pitch).toBe(-2)

    // OpenAI gpt-4o-mini-tts attaches instructions; legacy tts-1 omits instructions
    const oaMini = buildOpenAiTtsRequest({
      text: "สวัสดีครับ",
      instructions: "Warm energetic Thai narrator",
      speed: 1.05,
    })
    expect(oaMini.model).toBe(DEFAULT_OPENAI_TTS_MODEL)
    expect(oaMini.voice).toBe(DEFAULT_OPENAI_TTS_VOICE)
    expect(oaMini.body.instructions).toBe("Warm energetic Thai narrator")
    expect(oaMini.body.speed).toBe(1.05)

    const oaLegacy = buildOpenAiTtsRequest({
      text: "Hello",
      model: "tts-1",
      instructions: "Should not be sent on tts-1",
    })
    expect(oaLegacy.body.instructions).toBeUndefined()

    // Voiceover beat resolution for gcp & openai
    const beatGcp = resolveBeatVoice(spec, spec.beats[0], "gcp")
    expect(beatGcp.engine).toBe("gcp")
    expect(beatGcp.voice).toBe(DEFAULT_GCP_TTS_VOICE_TH)
    expect(beatGcp.model).toBe("chirp3-hd")
    expect(beatGcp.languageCode).toBe("th-TH")

    const beatOa = resolveBeatVoice(spec, spec.beats[0], "openai")
    expect(beatOa.engine).toBe("openai")
    expect(beatOa.model).toBe(DEFAULT_OPENAI_TTS_MODEL)
    expect(beatOa.instructions).toBe("Low, suspenseful Thai storyteller")

    // Self-hosted local TTS request builder, URL normalization, speed clamping & beat resolution
    const localReq = buildLocalTtsRequest({
      url: "http://127.0.0.1:8880",
      text: "สวัสดีปีใหม่ไทย",
      voice: "narrator",
      speed: 9.0,
      refAudio: "/tmp/narrator.wav",
      refText: "ตัวอย่างเสียง",
    })
    expect(localReq.url).toBe("http://127.0.0.1:8880/v1/audio/speech")
    expect(localReq.model).toBe(DEFAULT_LOCAL_TTS_MODEL)
    expect(localReq.body.speed).toBe(4.0)
    expect(localReq.body.ref_audio).toBe("/tmp/narrator.wav")
    expect(localReq.body.ref_text).toBe("ตัวอย่างเสียง")
    expect(buildLocalTtsRequest({ url: "http://127.0.0.1:8880/v1/", text: "hi" }).url).toBe(
      "http://127.0.0.1:8880/v1/audio/speech"
    )
    expect(buildLocalTtsRequest({ url: "http://127.0.0.1:8880/v1/audio/speech", text: "hi" }).url).toBe(
      "http://127.0.0.1:8880/v1/audio/speech"
    )

    // Engine alias normalization
    expect(normalizeTtsEngineAlias("google-cloud")).toBe("gcp")
    expect(normalizeTtsEngineAlias("Chirp3")).toBe("gcp")
    expect(normalizeTtsEngineAlias("openai-tts")).toBe("openai")
    expect(normalizeTtsEngineAlias("self-hosted")).toBe("local")
    expect(normalizeTtsEngineAlias("selfhosted")).toBe("local")
    expect(normalizeTtsEngineAlias("f5-tts")).toBe("local")
    expect(normalizeTtsEngineAlias("mlx")).toBe("local")

    const beatLocal = resolveBeatVoice(spec, spec.beats[0], "local")
    expect(beatLocal.engine).toBe("local")
    expect(beatLocal.voice).toBe("narrator")
    expect(beatLocal.model).toBe(DEFAULT_LOCAL_TTS_MODEL)

    // Quota / rate-limit error detection
    expect(isQuotaOrRateLimitError(new Error("Gemini TTS 429: RESOURCE_EXHAUSTED"))).toBe(true)
    expect(isQuotaOrRateLimitError(new Error("ElevenLabs 402 (quota/plan limit)"))).toBe(true)
    expect(isQuotaOrRateLimitError(new Error("HTTP 404 Not Found"))).toBe(false)

    // Smart fallback chain respects TTS_FALLBACK_CHAIN, aliases, and configured credentials
    const customChain = resolveTtsFallbackChain("paxa", VALID_VOICE_ENGINES, {
      TTS_FALLBACK_CHAIN: "paxa -> google-cloud -> openai-tts -> f5-tts -> elevenlabs -> edge",
      GOOGLE_CLOUD_TTS_API_KEY: "gcp-key",
      OPENAI_API_KEY: "oa-key",
      LOCAL_TTS_URL: "http://127.0.0.1:8880/v1",
      // ELEVENLABS_API_KEY intentionally omitted
    })
    expect(customChain).toEqual(["gcp", "openai", "local", "edge"])

    const defaultChain = resolveTtsFallbackChain("gemini", VALID_VOICE_ENGINES, {
      PAXALABS_API_KEY: "px-key",
      GOOGLE_CLOUD_TTS_API_KEY: "gcp-key",
      LOCAL_TTS_URL: "http://127.0.0.1:8880/v1",
    })
    expect(defaultChain).toEqual(["gcp", "paxa", "local", "edge"])

    // When primary is free self-hosted "local" with no explicit TTS_FALLBACK_CHAIN, free "edge" comes FIRST
    // so an offline local server never silently bills paid cloud APIs.
    const localPrimaryChain = resolveTtsFallbackChain("local", VALID_VOICE_ENGINES, {
      OPENAI_API_KEY: "oa-key",
      GEMINI_API_KEY: "gm-key",
      GOOGLE_CLOUD_TTS_API_KEY: "gcp-key",
    })
    expect(localPrimaryChain[0]).toBe("edge")
    expect(localPrimaryChain).toEqual(["edge", "gcp", "openai", "gemini"])

    // Explicit TTS_FALLBACK_CHAIN still overrides the local-primary default order
    const localExplicitChain = resolveTtsFallbackChain("local", VALID_VOICE_ENGINES, {
      TTS_FALLBACK_CHAIN: "openai,edge",
      OPENAI_API_KEY: "oa-key",
    })
    expect(localExplicitChain).toEqual(["openai", "edge"])

    // Deterministic SHA-256 beat cache hash independent of key order
    const h1 = buildBeatCacheHash({ engine: "gcp", voice: "th-TH-Chirp3-HD-Kore", text: "สวัสดี" })
    const h2 = buildBeatCacheHash({ text: "สวัสดี", voice: "th-TH-Chirp3-HD-Kore", engine: "gcp" })
    const h3 = buildBeatCacheHash({ engine: "gcp", voice: "th-TH-Chirp3-HD-Kore", text: "เปลี่ยนข้อความ" })
    expect(h1).toBe(h2)
    expect(h1).not.toBe(h3)
  })

  test("synthesizes GCP, OpenAI, Local TTS clips and fails fast on ElevenLabs/OpenAI quota errors", async () => {
    const tmp = mkdtempSync(join(tmpdir(), "cm-tts-engines-"))
    const origFetch = globalThis.fetch
    try {
      const seenRequests: Array<{ url: string; headers: Record<string, string>; body: any }> = []
      const fakeMp3 = Buffer.alloc(256, 0xaa)

      globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url
        const headers = (init?.headers ?? {}) as Record<string, string>
        const body = init?.body ? JSON.parse(String(init.body)) : undefined
        seenRequests.push({ url, headers, body })

        if (url.includes("texttospeech.googleapis.com")) {
          return new Response(JSON.stringify({ audioContent: fakeMp3.toString("base64") }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        }
        if (url.includes("api.openai.com")) {
          if (body?.input === "trigger-quota") {
            return new Response(JSON.stringify({ error: { code: "insufficient_quota" } }), { status: 429 })
          }
          return new Response(fakeMp3, { status: 200, headers: { "Content-Type": "audio/mpeg" } })
        }
        if (url.includes("127.0.0.1:8880")) {
          if (body?.input === "empty-audio") {
            return new Response(Buffer.from("tiny"), { status: 200, headers: { "Content-Type": "audio/mpeg" } })
          }
          return new Response(fakeMp3, { status: 200, headers: { "Content-Type": "audio/mpeg" } })
        }
        if (url.includes("api.elevenlabs.io")) {
          return new Response(JSON.stringify({ detail: { status: "quota_exceeded" } }), { status: 402 })
        }
        return new Response("Not found", { status: 404 })
      }) as unknown as typeof fetch

      // GCP TTS with API key writes decoded MP3 bytes
      const gcpOut = join(tmp, "gcp.mp3")
      await synthesizeGcpClip({ text: "สวัสดี", out: gcpOut, apiKey: "gcp-test-key" })
      expect(readFileSync(gcpOut)).toEqual(fakeMp3)
      expect(seenRequests.at(-1)?.headers["X-Goog-Api-Key"]).toBe("gcp-test-key")

      // GCP TTS with OAuth access token attaches Bearer + X-Goog-User-Project
      await synthesizeGcpClip({
        text: "Hello",
        out: gcpOut,
        accessToken: "ya29.token",
        projectId: "my-proj",
      })
      expect(seenRequests.at(-1)?.headers.Authorization).toBe("Bearer ya29.token")
      expect(seenRequests.at(-1)?.headers["X-Goog-User-Project"]).toBe("my-proj")

      // OpenAI TTS writes MP3 and fails fast on insufficient_quota (1 attempt only)
      const oaOut = join(tmp, "openai.mp3")
      await synthesizeOpenAiClip({ text: "Hello world", out: oaOut, apiKey: "sk-test" })
      expect(readFileSync(oaOut)).toEqual(fakeMp3)

      const countBeforeOaQuota = seenRequests.length
      await expect(
        synthesizeOpenAiClip({ text: "trigger-quota", out: oaOut, apiKey: "sk-test" })
      ).rejects.toThrow(/quota exceeded/i)
      expect(seenRequests.length - countBeforeOaQuota).toBe(1)

      // Local TTS writes MP3 and rejects empty <128-byte responses
      const localOut = join(tmp, "local.mp3")
      await synthesizeLocalClip({
        url: "http://127.0.0.1:8880",
        text: "ทดสอบเสียงไทย",
        out: localOut,
        voice: "narrator",
      })
      expect(readFileSync(localOut)).toEqual(fakeMp3)
      await expect(
        synthesizeLocalClip({ url: "http://127.0.0.1:8880", text: "empty-audio", out: localOut })
      ).rejects.toThrow(/empty audio/i)

      // Local TTS SSRF & credential leak protections
      expect(() => buildLocalTtsRequest({ url: "http://169.254.169.254/latest", text: "hi", env: {} })).toThrow(
        /non-loopback/i
      )
      expect(() => buildLocalTtsRequest({ url: "https://tts.example.com/v1", text: "hi", env: {} })).toThrow(
        /non-loopback/i
      )
      expect(() => buildLocalTtsRequest({ url: "file:///etc/passwd", text: "hi", env: {} })).toThrow(
        /Unsupported Local TTS URL protocol/i
      )
      expect(
        buildLocalTtsRequest({
          url: "https://tts.example.com/v1",
          text: "hi",
          env: { LOCAL_TTS_ALLOW_REMOTE: "1" },
        }).url
      ).toBe("https://tts.example.com/v1/audio/speech")

      // LOCAL_TTS_API_KEY must only be attached when opts.url is unset or matches LOCAL_TTS_URL origin
      await synthesizeLocalClip({
        url: "http://127.0.0.1:8880",
        text: "same origin",
        out: localOut,
        env: { LOCAL_TTS_URL: "http://127.0.0.1:8880/v1", LOCAL_TTS_API_KEY: "secret-local-key" },
      })
      expect(seenRequests.at(-1)?.headers.Authorization).toBe("Bearer secret-local-key")

      await synthesizeLocalClip({
        url: "http://localhost:8880",
        text: "mismatched origin",
        out: localOut,
        env: { LOCAL_TTS_URL: "http://127.0.0.1:8880/v1", LOCAL_TTS_API_KEY: "secret-local-key" },
      }).catch(() => {})
      expect(seenRequests.at(-1)?.headers.Authorization).toBe("Bearer local")

      // ElevenLabs helper fails fast on 402 quota_exceeded without sleeping/retrying
      const countBeforeEl = seenRequests.length
      await expect(
        fetchElevenLabsWithRetry("https://api.elevenlabs.io/v1/text-to-speech/abc", "el-key", { text: "hi" })
      ).rejects.toThrow(/quota\/plan limit/i)
      expect(seenRequests.length - countBeforeEl).toBe(1)
    } finally {
      globalThis.fetch = origFetch
      rmSync(tmp, { recursive: true, force: true })
    }
  })

  test("builds Gemini TTS REST request and parses PCM/quota helpers", () => {
    const req = buildGeminiTtsRequest({
      text: "คืนที่สามของงานศพยาย",
      voice: "Charon",
      style: "hushed, suspenseful Thai narrator",
      languageCode: "th-TH",
    })
    expect(req.model).toBe(DEFAULT_GEMINI_TTS_MODEL)
    expect(req.url).toContain(`/models/${DEFAULT_GEMINI_TTS_MODEL}:generateContent`)
    expect(req.body.contents[0].parts[0]).toEqual({
      text: "คืนที่สามของงานศพยาย",
      speechMetadata: { style: "hushed, suspenseful Thai narrator" },
    })
    expect(req.body.generationConfig.responseModalities).toEqual(["AUDIO"])
    expect(req.body.generationConfig.speechConfig).toEqual({
      voiceConfig: { prebuiltVoiceConfig: { voiceName: "Charon" } },
      languageCode: "th-TH",
    })

    const legacyReq = buildGeminiTtsRequest({
      model: "gemini-2.5-flash-preview-tts",
      text: "Hello world",
      voice: "Kore",
      style: "cheerful",
    })
    expect(legacyReq.body.contents[0].parts[0]).toEqual({
      text: "Say in a cheerful tone: Hello world",
    })

    expect(parsePcmSampleRate("audio/L16;codec=pcm;rate=24000")).toBe(24000)
    expect(parsePcmSampleRate("audio/L16;rate=16000")).toBe(16000)
    expect(parsePcmSampleRate("audio/wav")).toBe(24000)

    expect(parseRetryDelayMs("25", "")).toBe(25000)
    expect(parseRetryDelayMs(null, '{"details":[{"retryDelay":"18.5s"}]}')).toBe(18500)
    expect(parseRetryDelayMs(null, "{}")).toBeNull()

    expect(isDailyQuotaError("GenerateRequestsPerDayPerProjectPerModel")).toBe(true)
    expect(isDailyQuotaError("GenerateRequestsPerMinutePerProjectPerModel")).toBe(false)
  })

  test("resolveCreatorVoicePreset validates credentials, supports GCP OAuth token, and respects injected env", () => {
    // Requires ELEVENLABS_API_KEY alongside CREATOR_ELEVENLABS_VOICE_ID
    expect(() =>
      resolveCreatorVoicePreset({
        env: { CREATOR_ELEVENLABS_VOICE_ID: "voice-123" },
      })
    ).toThrow(/No creator voice preset configured/)

    expect(() =>
      resolveCreatorVoicePreset({
        env: { CREATOR_VOICE_ENGINE: "elevenlabs", CREATOR_ELEVENLABS_VOICE_ID: "voice-123" },
      })
    ).toThrow(/ELEVENLABS_API_KEY/)

    const elPreset = resolveCreatorVoicePreset({
      sampleText: "สวัสดีครับ",
      env: { CREATOR_ELEVENLABS_VOICE_ID: "voice-123", ELEVENLABS_API_KEY: "el-key" },
    })
    expect(elPreset.engine).toBe("elevenlabs")
    expect(elPreset.voice).toBe("voice-123")
    expect(elPreset.model).toBe("eleven_v3")

    // Supports GOOGLE_CLOUD_ACCESS_TOKEN and respects injected env voice overrides
    const gcpPreset = resolveCreatorVoicePreset({
      locale: "en-US",
      env: {
        GOOGLE_CLOUD_ACCESS_TOKEN: "ya29.token",
        GCP_TTS_VOICE_EN: "en-US-Chirp3-HD-Fenrir",
      },
    })
    expect(gcpPreset.engine).toBe("gcp")
    expect(gcpPreset.voice).toBe("en-US-Chirp3-HD-Fenrir")

    // Throws clear validation error on unsupported CREATOR_VOICE_ENGINE
    expect(() =>
      resolveCreatorVoicePreset({
        env: { CREATOR_VOICE_ENGINE: "edge" },
      })
    ).toThrow(/Unsupported CREATOR_VOICE_ENGINE/)

    // Built-in canonical example narration specs default to free "edge" engine
    for (const id of ["tutorial", "suez-story", "asia-gdp-map"]) {
      const spec = loadSpec(id)
      expect(spec.engine).toBe("edge")
    }
  })
})

describe("brandOverlay & social footer", () => {
  test("resolves adaptive Thai/English copyright and final-4s Subscribe/Follow CTA window", () => {
    const enEarly = resolveBrandOverlay({
      id: "tutorial",
      duration: 34,
      t: 0,
      width: 1280,
      height: 720,
      config: { copyrightOwner: "Demo Studio", copyrightYear: "2026" },
    })
    expect(enEarly.enabled).toBe(true)
    expect(enEarly.lang).toBe("en")
    expect(enEarly.showCopyright).toBe(true)
    expect(enEarly.copyrightText).toContain("©")
    expect(enEarly.ctaActive).toBe(false)
    expect(enEarly.ctaPosition).toBe("top-right")

    const demoAccounts = [
      { short: "YT", platform: "YouTube", handle: "@DemoChannel", url: "https://www.youtube.com/@DemoChannel" },
      { short: "TT", platform: "TikTok", handle: "@demo.motion", url: "https://www.tiktok.com/@demo.motion" },
      { short: "IG", platform: "Instagram", handle: "@demo.ig", url: "https://www.instagram.com/demo.ig/" },
      { short: "FB", platform: "Facebook", handle: "demo.page", url: "https://www.facebook.com/demo.page/" },
    ]
    const enLate = resolveBrandOverlay({
      id: "tutorial",
      duration: 34,
      t: 31.5,
      width: 1280,
      height: 720,
      config: {
        copyrightOwner: "Demo Studio",
        copyrightYear: "2026",
        socialHandle: "@DemoChannel",
        socialAccounts: demoAccounts,
      },
    })
    expect(enLate.ctaActive).toBe(true)
    expect(enLate.ctaEnter).toBeGreaterThan(0.9)
    expect(enLate.ctaHeadline).toContain("Subscribe")
    expect(enLate.ctaSubtext).toContain("YT @DemoChannel")
    expect(enLate.ctaSubtext).toContain("TT @demo.motion")
    expect(enLate.ctaSubtext).toContain("IG @demo.ig")
    expect(enLate.ctaSubtext).toContain("FB demo.page")
    expect(enLate.copyrightText).toContain("Demo Studio")

    // Unconfigured workspace omits personal copyright owner and handles cleanly
    const unconfigured = resolveBrandOverlay({
      id: "tutorial",
      duration: 34,
      t: 31.5,
      width: 1280,
      height: 720,
      config: {
        copyrightOwner: "",
        socialHandle: "",
        socialAccounts: [],
      },
    })
    expect(unconfigured.copyrightText).toBe("")
    expect(unconfigured.showCopyright).toBe(false)

    const thVert = resolveBrandOverlay({
      id: "isan-ghost-ep01-vertical",
      duration: 60,
      t: 58,
      width: 1080,
      height: 1920,
      config: {
        copyrightOwner: "Demo Studio",
        socialAccounts: demoAccounts,
      },
    })
    expect(thVert.lang).toBe("th")
    expect(thVert.copyrightText).toContain("สงวนลิขสิทธิ์")
    expect(thVert.ctaHeadline).toContain("กดติดตาม")
    expect(thVert.ctaHeadline).not.toContain("Subscribe")
    expect(thVert.ctaMode).toBe("clean")
    expect(thVert.socialAccounts).toHaveLength(0)
    expect(thVert.ctaActive).toBe(true)
    expect(thVert.ctaPosition).toBe("top-center")

    // Custom config.socialHandle overrides default TT socialAccounts handle in clean portrait mode
    const customClean = resolveBrandOverlay({
      id: "tutorial-vertical",
      duration: 30,
      t: 28,
      width: 1080,
      height: 1920,
      config: { socialHandle: "@customstudio" },
    })
    expect(customClean.ctaMode).toBe("clean")
    expect(customClean.handle).toBe("@customstudio")
    expect(customClean.ctaSubtext).toBe("@customstudio")

    const sqLate = resolveBrandOverlay({
      id: "suez-story-square",
      duration: 27,
      t: 25,
      width: 1080,
      height: 1080,
    })
    expect(sqLate.ctaActive).toBe(true)
    expect(sqLate.ctaPosition).toBe("top-center")

    const disabled = resolveBrandOverlay({
      id: "tutorial",
      duration: 34,
      t: 32,
      width: 1280,
      height: 720,
      brand: false,
    })
    expect(disabled.enabled).toBe(false)
    expect(disabled.showCopyright).toBe(false)
    expect(disabled.ctaActive).toBe(false)
  })

  test("drawBrandOverlay renders deterministically in 16:9 and 9:16 with copyright and CTA text", () => {
    const src = readFileSync(join(root, "src/lib/brandOverlay.ts"), "utf8")
    expect(src).not.toMatch(/Math\.random|Date\.now/)

    const drawnEarly: string[] = []
    const ctxEarly = createMockCanvas2D(1280, 720)
    ctxEarly.fillText = (text: string) => drawnEarly.push(text)
    drawBrandOverlay(ctxEarly as unknown as CanvasRenderingContext2D, {
      id: "suez-story",
      duration: 30,
      t: 2,
      width: 1280,
      height: 720,
      brand: { copyrightOwner: "Demo Studio", socialHandle: "@demo" },
    })
    expect(drawnEarly.some((s) => s.includes("©"))).toBe(true)
    expect(drawnEarly.some((s) => s.includes("Subscribe"))).toBe(false)

    const drawnLate: string[] = []
    const ctxLate = createMockCanvas2D(1080, 1920)
    ctxLate.fillText = (text: string) => drawnLate.push(text)
    drawBrandOverlay(ctxLate as unknown as CanvasRenderingContext2D, {
      id: "aiml-halloween-talk",
      lang: "th",
      duration: 60,
      t: 58,
      width: 1080,
      height: 1920,
      brand: {
        copyrightOwner: "Ngao Isan Studio",
        copyrightYear: "2026",
        socialHandle: "@ngaoisan",
      },
    })
    expect(drawnLate.some((s) => s.includes("© 2026 Ngao Isan Studio") && s.includes("สงวนลิขสิทธิ์"))).toBe(true)
    expect(drawnLate.some((s) => s.includes("กดติดตาม"))).toBe(true)
    expect(drawnLate.some((s) => s.includes("@ngaoisan"))).toBe(true)

    const drawnSquare: string[] = []
    const ctxSq = createMockCanvas2D(1080, 1080)
    ctxSq.fillText = (text: string) => drawnSquare.push(text)
    drawBrandOverlay(ctxSq as unknown as CanvasRenderingContext2D, {
      id: "suez-story-square",
      duration: 27,
      t: 25,
      width: 1080,
      height: 1080,
      brand: { copyrightOwner: "Demo Studio", attribution: "Imagery © Esri" },
    })
    expect(drawnSquare.some((s) => s.includes("©"))).toBe(true)
    expect(drawnSquare.some((s) => s.includes("Imagery © Esri"))).toBe(true)
    expect(drawnSquare.some((s) => s.includes("Subscribe"))).toBe(true)
  })

  test("appendBrandFooter adds adaptive copyright and Subscribe/Follow invite without duplication", () => {
    const envKeys = [
      "REMOTION_COPYRIGHT_OWNER",
      "REMOTION_COPYRIGHT_YEAR",
      "REMOTION_SOCIAL_HANDLE",
      "REMOTION_YOUTUBE_CHANNEL",
      "REMOTION_YOUTUBE_HANDLE",
      "REMOTION_YOUTUBE_URL",
      "REMOTION_TIKTOK_HANDLE",
      "REMOTION_TIKTOK_URL",
      "REMOTION_INSTAGRAM_HANDLE",
      "REMOTION_INSTAGRAM_URL",
      "REMOTION_FACEBOOK_HANDLE",
      "REMOTION_FACEBOOK_URL",
    ] as const
    const saved = Object.fromEntries(envKeys.map((k) => [k, process.env[k]]))
    try {
      // 1. Empty env produces clean generic footer with zero hardcoded personal data
      for (const k of envKeys) delete process.env[k]
      const cleanYt = appendBrandFooter("Clean env check.", "youtube", { aiPlatform: "none" })
      expect(cleanYt).toContain("Subscribe")
      expect(cleanYt).not.toContain("©")

      // 2. User-configured env produces their own handles & copyright
      process.env.REMOTION_COPYRIGHT_OWNER = "Demo Studio"
      process.env.REMOTION_COPYRIGHT_YEAR = "2026"
      process.env.REMOTION_YOUTUBE_HANDLE = "@DemoChannel"
      process.env.REMOTION_YOUTUBE_URL = "https://www.youtube.com/@DemoChannel"
      process.env.REMOTION_TIKTOK_HANDLE = "@demo.motion"
      process.env.REMOTION_TIKTOK_URL = "https://www.tiktok.com/@demo.motion"
      process.env.REMOTION_INSTAGRAM_HANDLE = "@demo.ig"
      process.env.REMOTION_INSTAGRAM_URL = "https://www.instagram.com/demo.ig/"
      process.env.REMOTION_FACEBOOK_HANDLE = "demo.page"
      process.env.REMOTION_FACEBOOK_URL = "https://www.facebook.com/demo.page/"

      const defaultYt = appendBrandFooter("Default accounts check.", "youtube")
      expect(defaultYt).toContain("https://www.youtube.com/@DemoChannel")
      expect(defaultYt).toContain("https://www.tiktok.com/@demo.motion")
      expect(defaultYt).toContain("https://www.instagram.com/demo.ig/")
      expect(defaultYt).toContain("https://www.facebook.com/demo.page/")
      expect(defaultYt).toContain("© 2026 Demo Studio")

      // Instagram / TikTok / Facebook footers stay platform-native (no competitor handles)
      const defaultIg = appendBrandFooter("Default accounts check.", "instagram")
      expect(defaultIg).toContain("@demo.ig")
      expect(defaultIg).not.toContain("YT: @DemoChannel")
      expect(defaultIg).not.toContain("TT: @demo.motion")
      expect(defaultIg).not.toContain("FB: demo.page")
    } finally {
      for (const k of envKeys) {
        if (saved[k] === undefined) delete process.env[k]
        else process.env[k] = saved[k]
      }
    }

    const enDesc = appendBrandFooter("A quick explainer about time zones.", "youtube", {
      copyrightOwner: "Acme Studio",
      copyrightYear: "2026",
      socialHandle: "@acmestudio",
      platforms: ["YouTube", "Instagram"],
    })
    expect(enDesc).toContain("Subscribe")
    expect(enDesc).toContain("@acmestudio")
    expect(enDesc).toContain("© 2026 Acme Studio")

    // Idempotent when called again
    expect(appendBrandFooter(enDesc, "youtube", { copyrightOwner: "Acme Studio" })).toBe(enDesc)

    const thCap = appendBrandFooter("เรื่องผีอีสาน ตอนที่ 1 สายสิญจน์ขาด", "instagram", {
      copyrightOwner: "เงาอีสาน",
      copyrightYear: "2026",
      socialHandle: "@ngaoisan",
      platforms: ["YouTube", "TikTok"],
    })
    expect(thCap).toContain("กดติดตาม")
    expect(thCap).toContain("@ngaoisan")
    expect(thCap).toContain("© 2026 เงาอีสาน. สงวนลิขสิทธิ์")
  })
})

describe("layout.js, sfx.js, variants and captions alignment", () => {
  test("layout.js computes vertical, square (1:1), and wide safe zones and wraps text", () => {
    const w = loadBrowserScripts(["src/lib/layout.js"])
    const vpV = w.LAYOUT.viewport(1080, 1920)
    expect(vpV.vertical).toBe(true)
    expect(vpV.square).toBe(false)
    expect(vpV.wide).toBe(false)
    expect(vpV.aspect).toBe("9:16")
    expect(vpV.safe.left).toBeCloseTo(1080 * 0.06, 4)
    expect(vpV.safe.right).toBeCloseTo(1080 * 0.86, 4)
    expect(vpV.captionBottom).toBeCloseTo(1920 * 0.22, 4)

    const vpSq = w.LAYOUT.viewport(1080, 1080)
    expect(vpSq.vertical).toBe(false)
    expect(vpSq.square).toBe(true)
    expect(vpSq.wide).toBe(false)
    expect(vpSq.aspect).toBe("1:1")
    expect(vpSq.scale).toBeCloseTo(1, 5)
    expect(vpSq.safe.left).toBeCloseTo(1080 * 0.06, 4)
    expect(vpSq.safe.right).toBeCloseTo(1080 * 0.94, 4)
    expect(vpSq.safe.top).toBeCloseTo(1080 * 0.07, 4)
    expect(vpSq.safe.bottom).toBeCloseTo(1080 * 0.88, 4)
    expect(vpSq.captionBottom).toBeCloseTo(1080 * 0.11, 4)

    const vpW = w.LAYOUT.viewport(1280, 720)
    expect(vpW.vertical).toBe(false)
    expect(vpW.square).toBe(false)
    expect(vpW.wide).toBe(true)
    expect(vpW.aspect).toBe("16:9")
    expect(vpW.safe.w).toBeCloseTo(1280 * 0.88, 4)

    const ctx = createMockCanvas2D(1080, 1920)
    const block = w.LAYOUT.textBlock(ctx, "Code Motion Video Engine", 100, 200, { maxW: 160, size: 48, maxLines: 3 })
    expect(block.lines.length).toBeGreaterThanOrEqual(2)
    expect(block.bottom).toBeGreaterThan(200)

    const s = w.LAYOUT.strings({ en: { title: "Hi" }, th: { title: "สวัสดี" } }, "th")
    expect(s.title).toBe("สวัสดี")
  })

  test("sfx.js schedules micro-SFX via sound.js with pad envelopes and attack aliases", () => {
    const w = loadBrowserScripts(["src/lib/sound.js", "src/lib/sfx.js"])
    let oscStarts = 0
    let noiseStarts = 0
    const makeParam = () => ({
      value: 0,
      setValueAtTime: () => {},
      linearRampToValueAtTime: () => {},
      exponentialRampToValueAtTime: () => {},
    })
    const fakeCtx = {
      currentTime: 0,
      sampleRate: 48000,
      destination: {},
      createGain: () => ({ gain: makeParam(), connect: () => {} }),
      createDynamicsCompressor: () => ({
        threshold: makeParam(),
        knee: makeParam(),
        ratio: makeParam(),
        attack: makeParam(),
        release: makeParam(),
        connect: () => {},
      }),
      createConvolver: () => ({ buffer: null, connect: () => {} }),
      createBuffer: (_ch: number, len: number) => ({ getChannelData: () => new Float32Array(len) }),
      createStereoPanner: () => ({ pan: makeParam(), connect: () => {} }),
      createBiquadFilter: () => ({ type: "lowpass", Q: makeParam(), frequency: makeParam(), connect: () => {} }),
      createOscillator: () => ({
        type: "sine",
        frequency: makeParam(),
        detune: makeParam(),
        connect: () => {},
        start: () => {
          oscStarts++
        },
        stop: () => {},
      }),
      createBufferSource: () => ({
        buffer: null,
        loop: false,
        playbackRate: makeParam(),
        connect: () => {},
        start: () => {
          noiseStarts++
        },
        stop: () => {},
      }),
    }

    const kit = w.SOUND.kit(fakeCtx, { voiceover: true })
    const sfx = w.SFX(kit)
    sfx.pop(0.5)
    sfx.click(1.0)
    sfx.whoosh(1.5, { dur: 0.3, dir: "up" })
    sfx.subDrop(2.0)
    sfx.riser(3.0, { dur: 1.0 })
    expect(oscStarts).toBeGreaterThan(4)
    expect(noiseStarts).toBeGreaterThan(4)
  })

  test("captions-lib parses Edge/ElevenLabs timings and builds beat-clamped tracks", () => {
    expect(localeOf("en-GB-RyanNeural")).toBe("en-GB")
    expect(tokenize("Hello world!", "en-US")).toEqual(["Hello", "world!"])

    const edge = parseEdgeMetadata([
      JSON.stringify({
        Metadata: [{ Type: "WordBoundary", Data: { Offset: 1_000_000, Duration: 2_500_000, text: { Text: "Code" } } }],
      }),
    ])
    expect(edge).toEqual([{ word: "Code", start: 0.1, end: 0.35 }])

    const eleven = parseElevenAlignment({
      characters: ["H", "i", " ", "y", "o"],
      character_start_times_seconds: [0.0, 0.05, 0.1, 0.2, 0.25],
      character_end_times_seconds: [0.05, 0.1, 0.15, 0.25, 0.35],
    })
    expect(eleven).toEqual([
      { word: "Hi", start: 0, end: 0.1 },
      { word: "yo", start: 0.2, end: 0.35 },
    ])

    const track = buildTrack("en-US", [
      { start: 2.0, until: 3.0, words: [{ word: "one", start: 0.2, end: 0.8 }, { word: "late", start: 1.2, end: 1.5 }] },
    ])
    expect(track.words).toEqual([{ word: "one", start: 2.2, end: 2.8 }])
  })

  test("narration & variant-args resolve built-in narration specs, aspect flags, and variant names", () => {
    expect(hasNarration("tutorial")).toBe(true)
    expect(hasNarration("tutorial-vertical")).toBe(true)
    expect(hasNarration("tutorial-square")).toBe(true)
    expect(stripAspectSuffix("demo-square")).toBe("demo")
    expect(stripAspectSuffix("demo-vertical")).toBe("demo")
    expect(parseAspectRatio("1:1")).toBe("1:1")
    expect(parseAspectRatio("square")).toBe("1:1")
    expect(ASPECT_PRESETS["1:1"]).toEqual({ width: 1080, height: 1080, suffix: "square" })

    const spec = loadSpec("tutorial")
    expect(baseLang(spec)).toBe("en")
    expect(variantName("tutorial", { lang: "en" })).toBeUndefined()
    expect(variantName("tutorial", { lang: "th", hook: "shock" })).toBe("th-shock")

    const parsed = parseVariantArgs(["tutorial", "--lang", "th", "--hook=shock", "--audio"])
    expect(parsed.positional).toEqual(["tutorial"])
    expect(parsed.flags.audio).toBe("true")
    expect(parsed.suffix).toBe("th-shock")
    expect(parsed.mediaSuffix).toBe("th-shock")
    expect(parsed.variant).toEqual({ lang: "th", hook: "shock" })

    const parsedSquare = parseVariantArgs(["tutorial", "--aspect", "1:1"])
    expect(parsedSquare.aspect).toBe("1:1")
    expect(parsedSquare.dimensions).toEqual({ width: 1080, height: 1080 })
    expect(parsedSquare.suffix).toBe("square")
    expect(parsedSquare.mediaSuffix).toBeUndefined()

    const parsedLangSquare = parseVariantArgs(["tutorial", "--lang", "th", "--square"])
    expect(parsedLangSquare.aspect).toBe("1:1")
    expect(parsedLangSquare.dimensions).toEqual({ width: 1080, height: 1080 })
    expect(parsedLangSquare.mediaSuffix).toBe("th")
    expect(parsedLangSquare.suffix).toBe("th-square")

    const parsedAlreadySquared = parseVariantArgs(["tutorial-square", "--square"])
    expect(parsedAlreadySquared.suffix).toBeUndefined()

    const parsed4k = parseVariantArgs(["tutorial", "--4k"])
    expect(parsed4k.dimensions).toEqual({ width: 3840, height: 2160 })

    const parsed1080p = parseVariantArgs(["tutorial", "--1080p"])
    expect(parsed1080p.dimensions).toEqual({ width: 1920, height: 1080 })

    const parsedCustomDims = parseVariantArgs(["tutorial", "--width", "2560", "--height", "1440"])
    expect(parsedCustomDims.dimensions).toEqual({ width: 2560, height: 1440 })

    const parsedVoiceFlags = parseFlags(["--force", "--no-fallback", "--engine", "local", "tutorial"])
    expect(parsedVoiceFlags.flags.force).toBe("true")
    expect(parsedVoiceFlags.flags["no-fallback"]).toBe("true")
    expect(parsedVoiceFlags.flags.engine).toBe("local")
    expect(parsedVoiceFlags.positional).toEqual(["tutorial"])

    expect(() => parseVariantArgs(["tutorial", "--aspect", "4:3"])).toThrow(/Unsupported --aspect/)

    // --tv Connected TV preset enforces 16:9 and rejects vertical/square conflicts
    const parsedTv = parseVariantArgs(["tutorial", "--tv"])
    expect(parsedTv.tvMode).toBe(true)
    expect(parsedTv.aspect).toBe("16:9")
    expect(parsedTv.disableCaptions).toBe(true)
    expect(parsedTv.dimensions).toEqual({ width: 1920, height: 1080 })
    expect(parsedTv.suffix).toBe("tv")

    expect(() => parseVariantArgs(["tutorial", "--tv", "--vertical"])).toThrow(/16:9 Connected TV/)
    expect(() => parseVariantArgs(["tutorial", "--tv", "--square"])).toThrow(/16:9 Connected TV/)
    expect(() => parseVariantArgs(["tutorial", "--tv", "--aspect", "9:16"])).toThrow(/16:9 Connected TV/)

    // Path traversal slug validation on id, --hook, --lang, and --suffix
    expect(() => parseVariantArgs(["../etc/passwd"])).toThrow(/Invalid video id/)
    expect(() => parseVariantArgs(["foo/bar"])).toThrow(/Invalid video id/)
    expect(() => parseVariantArgs(["tutorial", "--hook", "../evil"])).toThrow(/Invalid --hook/)
    expect(() => parseVariantArgs(["tutorial", "--lang", "../../th"])).toThrow(/Invalid --lang/)
    expect(() => parseVariantArgs(["tutorial", "--suffix", "a..b"])).toThrow(/Invalid --suffix/)

    const files = variantFiles("tutorial", "th")
    expect(files.voice).toBe("tutorial-th-voice.mp3")
    expect(files.captions).toBe("tutorial-th-captions.json")
    expect(files.score).toBe("tutorial-th.wav")
  })
})
