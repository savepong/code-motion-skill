import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { runInNewContext } from "node:vm"
import { computeInkBounds } from "../scripts/inkbox"
import { parseArgs } from "../scripts/social-utils"

const root = join(import.meta.dir, "..")

function loadBrowserScripts(paths: string[], extra: Record<string, unknown> = {}) {
  const ctx: Record<string, any> = {
    window: {},
    console,
    Math,
    Uint8Array,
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
      createElement: () => ({
        width: 100,
        height: 100,
        getContext: () => null,
      }),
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
  test("manga, voxel, blueprint, and music-video modules register cleanly", () => {
    const w = loadBrowserScripts([
      "src/lib/harness.js",
      "src/style/manga.js",
      "src/style/voxel.js",
      "src/style/blueprint.js",
      "src/style/music-video.js",
    ])
    expect(typeof w.MANGA.focusLines).toBe("function")
    expect(w.MANGA.rrPts(0, 0, 100, 60, 10).length).toBeGreaterThan(8)
    expect(w.VOXEL.makeProj(0, 0, 10)(1, 2, 3).length).toBe(2)
    expect(w.BP.camAt([[0, 0, 0, 1], [2, 100, 200, 2]], 1)[0]).toBeCloseTo(50, 5)
    expect(w.MV.beat(0, 120).isDownbeat).toBe(true)
  })
})

describe("social-utils parseArgs", () => {
  test("does not eat positional project id after boolean flags", () => {
    const res = parseArgs(["--dry-run", "time-zones", "--schedule=2026-11-01T12:00:00Z"])
    expect(res.flags["dry-run"]).toBe(true)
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
