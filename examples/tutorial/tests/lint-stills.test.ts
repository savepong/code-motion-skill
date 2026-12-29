import { describe, expect, test } from "bun:test"
import {
  computeSafeBox,
  evaluateFrames,
  expandBox,
  overlapMetrics,
  shadowDedupTolerance,
  type TimedLintFrame,
} from "../scripts/lint-stills-lib"

describe("lint-stills-lib", () => {
  test("overlapMetrics computes intersection size and min-area ratio", () => {
    const a = [100, 100, 200, 140] as [number, number, number, number] // 100x40 = 4000
    const b = [150, 120, 250, 160] as [number, number, number, number] // 100x40 = 4000
    const m = overlapMetrics(a, b)
    expect(m.iw).toBe(50)
    expect(m.ih).toBe(20)
    expect(m.ratio).toBeCloseTo(0.25, 5)
  })

  test("flags severe text-vs-text overlap as error and mild overlap as warning", () => {
    const frames: TimedLintFrame[] = [
      {
        t: 1,
        frame: 60,
        captions: null,
        texts: [
          { text: "กรกฎ", box: [200, 400, 320, 440], fontSize: 32 },
          { text: "โปรดใช้วิจารณญาณ", box: [210, 408, 480, 438], fontSize: 24 },
          { text: "Line A", box: [200, 500, 400, 530], fontSize: 24 },
          { text: "Line B", box: [200, 524, 400, 554], fontSize: 24 },
        ],
      },
    ]
    const res = evaluateFrames(frames, { width: 1080, height: 1920 })
    expect(res.errors).toBe(1)
    expect(res.warnings).toBe(1)
    expect(res.issues[0]?.level).toBe("error")
    expect(res.issues[0]?.rule).toContain("overlaps text")
    expect(res.issues[1]?.level).toBe("warning")
    expect(res.issues[1]?.rule).toContain("tightly overlaps text")
  })

  test("scales same-text shadow dedup tolerance by font size", () => {
    const small = { text: "0", box: [100, 200, 114, 216] as [number, number, number, number], fontSize: 16 }
    const smallNeighbor = { text: "0", box: [108, 200, 122, 216] as [number, number, number, number], fontSize: 16 }
    expect(shadowDedupTolerance(small, smallNeighbor)).toBe(6)

    // Adjacent small identical labels 8px apart (overlap 6x16) should NOT be silently skipped as shadows
    const smallRes = evaluateFrames([{ t: 1, frame: 60, captions: null, texts: [small, smallNeighbor] }], {
      width: 1280,
      height: 720,
    })
    expect(smallRes.errors).toBe(1)

    // Large hero title with an 18px drop shadow IS skipped as an intentional shadow echo
    const hero = { text: "รหัสดาว 2570", box: [300, 200, 760, 290] as [number, number, number, number], fontSize: 84 }
    const heroShadow = { text: "รหัสดาว 2570", box: [318, 218, 778, 308] as [number, number, number, number], fontSize: 84 }
    expect(shadowDedupTolerance(hero, heroShadow)).toBeGreaterThan(18)
    const heroRes = evaluateFrames([{ t: 1, frame: 60, captions: null, texts: [hero, heroShadow] }], {
      width: 1280,
      height: 720,
    })
    expect(heroRes.errors).toBe(0)
    expect(heroRes.warnings).toBe(0)
  })

  test("groups dynamic digit changes in both text and peer overlap rule", () => {
    const frames: TimedLintFrame[] = [
      {
        t: 1,
        frame: 60,
        captions: null,
        texts: [
          { text: "Score 10%", box: [200, 200, 340, 240], fontSize: 32 },
          { text: "Timer 01s", box: [210, 205, 350, 245], fontSize: 32 },
        ],
      },
      {
        t: 2,
        frame: 120,
        captions: null,
        texts: [
          { text: "Score 95%", box: [200, 200, 340, 240], fontSize: 32 },
          { text: "Timer 02s", box: [210, 205, 350, 245], fontSize: 32 },
        ],
      },
    ]
    const res = evaluateFrames(frames, { width: 1280, height: 720 })
    expect(res.issues).toHaveLength(1)
    expect(res.issues[0]?.times).toEqual([1, 2])
  })

  test("flags direct overlay collision as error and pill-padding encroachment as warning", () => {
    const overlay = { text: "Subscribe @kmvsd", box: [820, 620, 1020, 650] as [number, number, number, number], fontSize: 20 }
    const directHit = { text: "CTA text", box: [830, 625, 960, 655] as [number, number, number, number], fontSize: 22 }
    const directRes = evaluateFrames(
      [{ t: 10, frame: 600, captions: null, texts: [directHit], overlays: [overlay] }],
      { width: 1280, height: 720 }
    )
    expect(directRes.errors).toBe(1)
    expect(directRes.issues[0]?.rule).toContain("overlaps overlay")

    // Barely misses overlay text (x1=819 vs overlay.x0=820) but cuts 11px deep into the pill background padding
    const pillHit = { text: "Near pill", box: [780, 622, 819, 646] as [number, number, number, number], fontSize: 20 }
    const padded = expandBox(overlay.box, 12, 6)
    expect(overlapMetrics(pillHit.box, padded).iw).toBe(11)
    const pillRes = evaluateFrames(
      [{ t: 10, frame: 600, captions: null, texts: [pillHit], overlays: [overlay] }],
      { width: 1280, height: 720 }
    )
    expect(pillRes.errors).toBe(0)
    expect(pillRes.warnings).toBe(1)
    expect(pillRes.issues[0]?.rule).toContain("tightly overlaps overlay")
  })

  test("surfaces emptyTextWarning when frames record zero canvas texts (offscreen-canvas blind spot)", () => {
    const res = evaluateFrames(
      [
        { t: 0.5, frame: 30, captions: null, texts: [] },
        { t: 3.5, frame: 210, captions: null, texts: [] },
      ],
      { width: 1280, height: 720 }
    )
    expect(res.totalTexts).toBe(0)
    expect(res.emptyTextWarning).toBe(true)
    expect(res.errors).toBe(0)
  })

  test("computeSafeBox returns organic and ad safe bounds for landscape, vertical, and square", () => {
    const expectBoxClose = (actual: number[], expected: number[]) => {
      expect(actual).toHaveLength(4)
      actual.forEach((v, i) => expect(v).toBeCloseTo(expected[i]!, 5))
    }
    expectBoxClose(computeSafeBox(1280, 720, "organic"), [76.8, 43.2, 1203.2, 648])
    expectBoxClose(computeSafeBox(1080, 1920, "ad"), [64.8, 230.4, 918, 1344])
    expectBoxClose(computeSafeBox(1080, 1080, "organic"), [64.8, 75.6, 1015.2, 950.4])
  })

  test("film-noir evidenceCard shrinks font instead of collapsing lineH on compact cards", async () => {
    const { readFileSync } = await import("node:fs")
    const { join } = await import("node:path")
    const { runInNewContext } = await import("node:vm")
    const code = readFileSync(join(import.meta.dir, "../src/style/film-noir.js"), "utf8")
    const H = {
      clamp: (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v)),
      lerp: (a: number, b: number, t: number) => a + (b - a) * t,
      ease: { out: (t: number) => t, back: (t: number) => t },
    }
    const sandbox: Record<string, any> = { window: { H }, H, Math }
    runInNewContext(code, sandbox)

    const drawn: Array<{ text: string; y: number; font: string }> = []
    const ctx: Record<string, any> = {
      font: '400 22px "IBM Plex Mono", monospace',
      fillStyle: "#000",
      strokeStyle: "#000",
      lineWidth: 1,
      globalAlpha: 1,
      textAlign: "left",
      textBaseline: "top",
      shadowColor: "transparent",
      shadowBlur: 0,
      shadowOffsetY: 0,
      save() {},
      restore() {},
      translate() {},
      rotate() {},
      scale() {},
      fillRect() {},
      strokeRect() {},
      measureText: (t: string) => ({ width: String(t).length * 10 }),
      fillText(text: string, _x: number, y: number) {
        drawn.push({ text, y, font: this.font })
      },
    }

    // Compact card: h=120 with 4 body lines (h - 76 = 44 -> naive maxLineH = 11px)
    sandbox.window.NOIR.evidenceCard(ctx, 400, 300, 420, 120, "CASE", ["L1", "L2", "L3", "L4"], 1)
    const body = drawn.slice(1)
    expect(body).toHaveLength(4)
    const dy = body[1]!.y - body[0]!.y
    const szMatch = /(^|\s)(\d+(?:\.\d+)?)px\b/i.exec(body[0]!.font)
    const renderedSz = Number(szMatch![2])
    expect(renderedSz).toBeLessThanOrEqual(14)
    expect(dy).toBeGreaterThanOrEqual(Math.ceil(renderedSz * 1.15))
  })
})
