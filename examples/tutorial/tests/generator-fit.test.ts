import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import vm from "node:vm"
import { buildTemplateBlueprint, compileTimingJs, compileVisualsJs } from "../scripts/generate-project"
import { aspectTargets, runLintGate } from "../scripts/pipeline-lib"
import { templateHookNarration, truncateWords } from "../scripts/text-fit"

const ROOT = join(import.meta.dir, "..")

describe("truncateWords", () => {
  test("returns text that fits unchanged (trimmed, whitespace collapsed)", () => {
    expect(truncateWords("  Hello   world  ", 40)).toBe("Hello world")
    expect(truncateWords("exactly ten", 11)).toBe("exactly ten")
  })

  test("never cuts mid-word", () => {
    // Regressions from the December 2026 queue
    expect(truncateWords("Rewrite Any App in Rust Without Breaking Prod", 21)).toBe("Rewrite Any App")
    const bullet = "Netflix uses Open Connect to pre-position popular holiday titles"
    const out = truncateWords(bullet, 56)
    expect(out.length).toBeLessThanOrEqual(56)
    expect(bullet.startsWith(out)).toBe(true)
    expect(bullet.charAt(out.length)).toBe(" ")
    expect(out).toBe("Netflix uses Open Connect to pre-position popular")
  })

  test("keeps hyphenated words whole and strips dangling separators / spaces", () => {
    expect(truncateWords("Cache warm-up runs pre-position jobs nightly", 30)).toBe("Cache warm-up runs")
    expect(truncateWords("Fast path — slow path fallback explained", 12)).toBe("Fast path")
    expect(truncateWords("Alpha, beta, gamma, delta", 13)).toBe("Alpha, beta")
    expect(truncateWords("one two three", 8)).not.toMatch(/\s$/)
  })

  test("breaks unspaced Thai at dictionary word boundaries", () => {
    const th = "เบื้องหลังที่คนส่วนใหญ่มองข้ามเกี่ยวกับระบบแนะนำวิดีโอ"
    const out = truncateWords(th, 20)
    expect(out.length).toBeGreaterThan(0)
    expect(out.length).toBeLessThanOrEqual(20)
    expect(th.startsWith(out)).toBe(true)
    const words = [...new Intl.Segmenter("th", { granularity: "word" }).segment(th)]
    const boundaries = new Set(words.map((s) => s.index))
    expect(boundaries.has(out.length)).toBe(true)
  })

  test("hard-cuts only a single word longer than the limit", () => {
    expect(truncateWords("Supercalifragilistic", 5)).toBe("Super")
    expect(truncateWords("anything", 0)).toBe("")
  })
})

describe("templateHookNarration", () => {
  test("does not double the question word", () => {
    const n = templateHookNarration("How Netflix and Cloud CDNs Survive Christmas")
    expect(n).not.toMatch(/how how/i)
    expect(n.startsWith("How Netflix and Cloud CDNs Survive Christmas?")).toBe(true)
  })
  test("keeps the classic phrasing for noun topics", () => {
    expect(templateHookNarration("Postgres Vector Search")).toBe(
      "Here is how Postgres Vector Search actually works under the hood in thirty seconds."
    )
  })
})

describe("template blueprint text + poll scene", () => {
  const topic = "How Netflix and Cloud CDNs Survive Christmas Traffic Spikes Every Year"
  const bp = buildTemplateBlueprint({
    topic,
    style: "tech-glow",
    facts: [
      "Netflix uses Open Connect to pre-position popular holiday titles inside local ISPs",
      "Graceful degradation drops personalization rows before it ever drops video streams",
      "Edge caches absorb 99.99% of requests during the Christmas evening peak window",
    ],
    nextTitle: "rust-anything: Rewrite Any App in Rust Without Breaking Prod",
    pollQuestion: "What should drop first during a massive traffic surge?",
    pollOptions: ["A: Personalization rows", "B: Video resolution"],
  })

  test("headlines and bullets are whole-word prefixes of their sources", () => {
    const sources = [topic, ...bp.beats.flatMap((b) => b.bullets)]
    for (const b of bp.beats) {
      for (const text of [b.headline, ...b.bullets]) {
        expect(text).toBe(text.trim())
        // The character after the cut in any source that starts with it must be a space (or end)
        const src = [topic, "Rewrite Any App in Rust Without Breaking Prod", ...sources].find(
          (s) => s.startsWith(text.replace(/^Next: /, ""))
        )
        if (src) {
          const rest = src.slice(text.replace(/^Next: /, "").length)
          expect(rest === "" || rest.startsWith(" ")).toBe(true)
        }
      }
    }
    expect(bp.beats[0]!.narration).not.toMatch(/how how/i)
  })

  test("poll scene has no headline, bullets match the card, portrait card sits in the bottom slot", () => {
    const sandbox: Record<string, unknown> = {}
    sandbox.window = sandbox
    vm.runInNewContext(readFileSync(join(ROOT, "src/lib/harness.js"), "utf8"), sandbox)
    vm.runInNewContext(readFileSync(join(ROOT, "src/lib/layout.js"), "utf8"), sandbox)
    vm.runInNewContext(compileTimingJs(bp), sandbox)
    const visuals = compileVisualsJs(bp)
    vm.runInNewContext(visuals, sandbox)

    const pollIdx = bp.beats.findIndex((b) => b.diagram === "poll")
    expect(pollIdx).toBeGreaterThanOrEqual(0)
    const scenesJson = visuals.match(/const SCENES = (\[[\s\S]*?\n\])/)![1]!
    const scenes = JSON.parse(scenesJson) as { headline: string; bullets: string[] }[]
    expect(scenes[pollIdx]!.headline).toBe("")
    expect(scenes[pollIdx]!.bullets).toEqual(["A: Personalization rows", "B: Video resolution"])

    type Prompt = { type: string; position: string; text: string; options: string[] }
    const videos = sandbox.VIDEOS as Record<string, { engagementPrompts?: Prompt[] }>
    const land = videos[bp.id]!.engagementPrompts!
    const port = videos[`${bp.id}-vertical`]!.engagementPrompts!
    expect(land).toHaveLength(1)
    expect(port).toHaveLength(1)
    expect(land[0]!.position).toBe("top")
    expect(port[0]!.position).toBe("bottom")
    expect(port[0]!.options).toEqual(scenes[pollIdx]!.bullets)
    expect(port[0]!.text).toBe("What should drop first during a massive traffic surge?")
  })
})

describe("pipeline lint gate covers every rendered aspect", () => {
  test("aspectTargets", () => {
    expect(aspectTargets("x", "both")).toEqual(["x-vertical", "x"])
    expect(aspectTargets("x", "9:16")).toEqual(["x-vertical"])
    expect(aspectTargets("x", "16:9")).toEqual(["x"])
  })

  test("aspect both lints 16:9 and 9:16, and fails if only landscape has errors", async () => {
    const seen: string[] = []
    const res = await runLintGate("demo", "both", async (target) => {
      seen.push(target)
      return { ok: target !== "demo" }
    })
    expect(seen).toEqual(["demo-vertical", "demo"])
    expect(res.ok).toBe(false)
    expect(res.failed).toEqual(["demo"])
  })

  test("reports every failing aspect and passes when all are clean", async () => {
    const bad = await runLintGate("demo", "both", async () => ({ ok: false }))
    expect(bad.failed).toEqual(["demo-vertical", "demo"])
    const good = await runLintGate("demo", "both", async () => ({ ok: true }))
    expect(good).toEqual({ ok: true, targets: ["demo-vertical", "demo"], failed: [] })
  })
})

describe("truncateWords trailing filler", () => {
  test("drops dangling function words after a cut", () => {
    expect(truncateWords("One architectural constraint decides whether it scales or fails.", 60)).toBe(
      "One architectural constraint decides whether it scales"
    )
    expect(truncateWords("Real-world systems handle millions of events using this exact pattern.", 60)).toBe(
      "Real-world systems handle millions of events"
    )
    // Text that fits is never altered, even if it ends in a function word
    expect(truncateWords("Turn it on", 20)).toBe("Turn it on")
  })
})
