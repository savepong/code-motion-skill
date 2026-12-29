import { describe, expect, test } from "bun:test"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { runInNewContext } from "node:vm"
import {
  estimateTokens,
  exportProjectToVideoMd,
  formatFrontMatter,
  formatWebVtt,
  importVideoMdToProject,
  parseFrontMatter,
  parseTimelineBlock,
  parseWebVtt,
  readVideoMdPackage,
  sanitizePackageName,
  serializeYaml,
  validateVideoMdPackage,
} from "../scripts/videomd-lib"

const tutorialRoot = join(import.meta.dir, "..")

function createMockCanvas2D(w = 1280, h = 720) {
  const grad = { addColorStop: () => {} }
  const ctx: Record<string, unknown> = {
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
    save: () => {},
    restore: () => {},
    translate: () => {},
    rotate: () => {},
    scale: () => {},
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
    fill: () => {},
    stroke: () => {},
    clip: () => {},
    fillText: () => {},
    strokeText: () => {},
    measureText: (txt: string) => ({ width: txt.length * 10 }),
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    roundRect: () => {},
  }
  return ctx
}

describe("VIDEO.md v1 interop (videomd-lib)", () => {
  test("primitives: token estimation, name sanitization, YAML round-trip, timeline & WebVTT", () => {
    expect(estimateTokens("hello world")).toBe(3)
    expect(estimateTokens("สวัสดีครับ")).toBeGreaterThan(5)

    expect(sanitizePackageName("My Cool Video!! (2026)")).toBe("my-cool-video-2026")
    expect(sanitizePackageName("---")).toBe("video")

    const yaml = serializeYaml({
      videomd: 1,
      name: "demo-short",
      source: {
        file: "demo.mp4",
        duration: 12.5,
        aspect: "9:16",
      },
      readers: ["tools", "agent"],
    })
    const md = formatFrontMatter(
      {
        videomd: 1,
        name: "demo-short",
        source: { file: "demo.mp4", duration: 12.5, aspect: "9:16" },
      },
      "Body text"
    )
    expect(yaml).toContain('"9:16"')
    const parsed = parseFrontMatter(md)
    expect(parsed.meta.videomd).toBe(1)
    expect((parsed.meta.source as Record<string, unknown>).aspect).toBe("9:16")
    expect(parsed.body.trim()).toBe("Body text")

    const timeline = parseTimelineBlock(`
\`\`\`videomd-timeline
#01 0.0-3.5 | story Hook reveal | seen dark desk / neon | made~ code render 95% | flag low_confidence
#02 3.5-8.0 | story Price card | made~ live action 80%
\`\`\`
`)
    expect(timeline.length).toBe(2)
    expect(timeline[0]!.shot).toBe(1)
    expect(timeline[0]!.fields.made).toBe("code render 95%")
    expect(timeline[0]!.inferredKeys).toEqual(["made"])

    const vtt = formatWebVtt([
      { start: 0.2, end: 2.5, text: "Welcome to Code Motion.", speaker: "Narrator" },
      { start: 2.8, end: 5.0, text: "Render deterministic MP4s." },
    ])
    const cues = parseWebVtt(vtt)
    expect(cues).toEqual([
      { start: 0.2, end: 2.5, text: "Welcome to Code Motion.", speaker: "Narrator" },
      { start: 2.8, end: 5.0, text: "Render deterministic MP4s." },
    ])
  })

  test("exports built-in tutorial project to valid VIDEO.md v1 package", () => {
    const tmp = mkdtempSync(join(tmpdir(), "cm-vmd-exp-"))
    try {
      const res = exportProjectToVideoMd({ tutorialRoot, id: "tutorial", outDir: tmp })
      expect(res.shots).toBe(6)
      expect(existsSync(join(tmp, "VIDEO.md"))).toBe(true)
      expect(existsSync(join(tmp, "video", "timeline.md"))).toBe(true)
      expect(existsSync(join(tmp, "video", "rhythm.md"))).toBe(true)
      expect(existsSync(join(tmp, "video", "sound.md"))).toBe(true)
      expect(existsSync(join(tmp, "video", "content.md"))).toBe(true)
      expect(existsSync(join(tmp, "video", "remake.md"))).toBe(true)
      expect(existsSync(join(tmp, "video", "transcript.vtt"))).toBe(true)
      for (let i = 1; i <= 6; i++) {
        expect(existsSync(join(tmp, "video", "shots", `0${i}.md`))).toBe(true)
      }

      const errors = validateVideoMdPackage(tmp)
      expect(errors).toEqual([])

      const pkg = readVideoMdPackage(tmp)
      expect(pkg.card.name).toBe("tutorial")
      expect(pkg.card.shots).toBe(6)
      expect(pkg.timeline.length).toBe(6)
      expect(pkg.transcript.length).toBe(4)
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })

  test("exports beats-style project and writes @frame cues in rhythm.md", () => {
    const tmpRepo = mkdtempSync(join(tmpdir(), "cm-vmd-beats-"))
    try {
      const fakeTutorial = join(tmpRepo, "examples", "tutorial")
      const projDir = join(tmpRepo, "projects", "beats-demo")
      const outPkg = join(tmpRepo, "pkg")
      mkdirSync(fakeTutorial, { recursive: true })
      mkdirSync(projDir, { recursive: true })

      writeFileSync(
        join(projDir, "timing.js"),
        `window.TIMING = window.TIMING || {}; window.TIMING["beats-demo"] = { beats: [
          { id: "hook", start: 0, end: 3.5, dur: 3.5, at: [0, 1.2] },
          { id: "proof", start: 3.5, end: 8.0, dur: 4.5, at: [3.5, 5.0] }
        ], duration: 8.0 };`
      )
      writeFileSync(
        join(projDir, "narration.json"),
        JSON.stringify({
          engine: "edge",
          voice: "en-US-GuyNeural",
          duration: 8.0,
          beats: [
            { start: 0.2, chapter: "Hook", text: "First beat headline." },
            { start: 3.7, chapter: "Proof", text: "Second beat proves 99% accuracy." },
          ],
        })
      )
      writeFileSync(
        join(projDir, "score.js"),
        `window.VIDEOS = window.VIDEOS || {}; window.VIDEOS["beats-demo"] = { score: (k) => { k.sfx.whoosh(0.1); k.sfx.pop(3.55); } };`
      )
      writeFileSync(join(projDir, "visuals.js"), `const FPS = 60; const WIDTH = 1080; const HEIGHT = 1920;`)

      const res = exportProjectToVideoMd({ tutorialRoot: fakeTutorial, id: "beats-demo", outDir: outPkg })
      expect(res.shots).toBe(2)
      expect(validateVideoMdPackage(outPkg)).toEqual([])

      const rhythm = readFileSync(join(outPkg, "video", "rhythm.md"), "utf8")
      expect(rhythm).toContain("@210")
      expect(rhythm).toContain("@480")
      const sound = readFileSync(join(outPkg, "video", "sound.md"), "utf8")
      expect(sound).toContain("whoosh")
      expect(sound).toContain("pop")
    } finally {
      rmSync(tmpRepo, { recursive: true, force: true })
    }
  })

  test("imports rea-video style VIDEO.md package into runnable explainer and ad projects", () => {
    const tmp = mkdtempSync(join(tmpdir(), "cm-vmd-imp-"))
    try {
      const pkgDir = join(tmp, "rea-fixture")
      mkdirSync(join(pkgDir, "video", "shots"), { recursive: true })

      writeFileSync(
        join(pkgDir, "video", "transcript.vtt"),
        formatWebVtt([
          { start: 0.2, end: 2.8, text: "Stop wasting hours cutting product reels by hand.", speaker: "Host" },
          { start: 3.2, end: 6.8, text: "Save 40% render time with deterministic Canvas keyframes." },
          { start: 7.2, end: 10.5, text: "Compare 60 FPS code motion versus manual timelines." },
          { start: 10.8, end: 13.8, text: "Grab the starter kit today for $49." },
        ])
      )

      const timelineBody = [
        "# Timeline",
        "",
        "```videomd-timeline",
        "#01 0.0-3.0 | story Hook problem | seen dark studio shot with bold headline | camera static | made~ live action 85% | remake code-motion flat-science",
        "#02 3.0-7.0 | story Speed stat | seen animated bar metric 40% faster | camera planar_zoom_pan | made~ code render 96%",
        "#03 7.0-10.6 | story Before vs after | seen split comparison chart at 60fps | made~ code render 98%",
        "#04 10.6-14.0 | story Pricing CTA | seen $49 launch offer card | made~ code render 99%",
        "```",
      ].join("\n")
      writeFileSync(
        join(pkgDir, "video", "timeline.md"),
        formatFrontMatter({ videomd: 1, part: "timeline", shots: 4, tokens: estimateTokens(timelineBody) }, timelineBody)
      )

      const shotData = [
        [1, 0.0, 3.0, "Hook problem"],
        [2, 3.0, 7.0, "Speed stat"],
        [3, 7.0, 10.6, "Before vs after"],
        [4, 10.6, 14.0, "Pricing CTA"],
      ] as const
      for (const [n, a, b, title] of shotData) {
        const body = `## Seen\n${title}\n`
        writeFileSync(
          join(pkgDir, "video", "shots", `0${n}.md`),
          formatFrontMatter(
            {
              videomd: 1,
              part: "shot",
              shot: n,
              time: [a, b],
              inferred: { made: n === 1 ? "live_action" : "code_render", p: 0.9, decided_by: "model" },
              tokens: estimateTokens(body),
            },
            body
          )
        )
      }

      const cardBody = [
        "# Product Reel Breakdown",
        "",
        "```videomd-map",
        "video/timeline.md | 120 | Timeline",
        "video/shots/*.md | 30 | Shot files",
        "video/transcript.vtt | 50 | Transcript",
        "```",
      ].join("\n")
      writeFileSync(
        join(pkgDir, "VIDEO.md"),
        formatFrontMatter(
          {
            videomd: 1,
            name: "rea-coffee-reel",
            description: "A 14-second hybrid coffee product reel mixing live action and code motion.",
            source: { file: "coffee.mp4", duration: 14.0, fps: 30, aspect: "9:16" },
            shots: 4,
            lang: "en",
            made_mix: { live_action: 0.21, code_render: 0.79 },
            tracks: { transcript: "video/transcript.vtt" },
          },
          cardBody
        )
      )

      expect(validateVideoMdPackage(pkgDir)).toEqual([])

      const outExplainer = join(tmp, "out-explainer")
      const imp = importVideoMdToProject({
        repoRoot: tmp,
        pkgDir,
        id: "coffee-explainer",
        style: "flat-science",
        outDir: outExplainer,
        register: false,
      })

      expect(imp.id).toBe("coffee-explainer")
      expect(imp.registered).toBe(false)
      expect(imp.blueprint.beats.length).toBe(4)
      expect(existsSync(join(outExplainer, "videomd-source.json"))).toBe(true)

      const nar = JSON.parse(readFileSync(join(outExplainer, "narration.json"), "utf8"))
      expect(nar.beats[0].text).toContain("Stop wasting hours")

      // Execute generated timing.js + visuals.js + score.js inside node:vm
      const harnessSrc = readFileSync(join(tutorialRoot, "src/lib/harness.js"), "utf8")
      const sandbox: Record<string, any> = { window: {} }
      runInNewContext(harnessSrc, sandbox)
      runInNewContext(readFileSync(join(outExplainer, "timing.js"), "utf8"), sandbox)
      runInNewContext(readFileSync(join(outExplainer, "visuals.js"), "utf8"), sandbox)
      runInNewContext(readFileSync(join(outExplainer, "score.js"), "utf8"), sandbox)

      expect(sandbox.window.TIMING["coffee-explainer"].beats.length).toBe(4)
      expect(sandbox.window.TIMING["coffee-explainer"].duration).toBe(14)
      const videoEntry = sandbox.window.VIDEOS["coffee-explainer"]
      expect(typeof videoEntry.draw).toBe("function")
      expect(typeof videoEntry.score).toBe("function")
      expect(() => videoEntry.draw(createMockCanvas2D(1280, 720), 1280, 720, 4.2)).not.toThrow()

      // Commercial --format ad import
      const outAd = join(tmp, "out-ad")
      const impAd = importVideoMdToProject({
        repoRoot: tmp,
        pkgDir,
        id: "coffee-ad",
        format: "ad",
        outDir: outAd,
        register: false,
      })
      expect(impAd.blueprint.format).toBe("ad")
      expect(impAd.blueprint.beats.map((b) => b.diagram)).toContain("offer")
      expect(impAd.blueprint.beats.some((b) => ["beforeAfter", "price", "packshot", "review"].includes(b.diagram))).toBe(true)
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })

  test("round-trip: export tutorial -> import preserves all 6 beats and timing", () => {
    const tmp = mkdtempSync(join(tmpdir(), "cm-vmd-rt-"))
    try {
      const pkgDir = join(tmp, "exported")
      const projDir = join(tmp, "imported")
      exportProjectToVideoMd({ tutorialRoot, id: "tutorial", outDir: pkgDir })
      const imp = importVideoMdToProject({
        repoRoot: tmp,
        pkgDir,
        id: "tutorial-remake",
        outDir: projDir,
        register: false,
      })
      expect(imp.blueprint.beats.length).toBe(6)
      expect(imp.blueprint.beats[0]!.dur).toBe(1)

      const nar = JSON.parse(readFileSync(join(projDir, "narration.json"), "utf8"))
      expect(nar.beats.length).toBe(6)
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })

  test("validateVideoMdPackage catches spec violations", () => {
    const tmp = mkdtempSync(join(tmpdir(), "cm-vmd-err-"))
    try {
      exportProjectToVideoMd({ tutorialRoot, id: "tutorial", outDir: tmp })
      expect(validateVideoMdPackage(tmp)).toEqual([])

      // Corrupt VIDEO.md with .. traversal, wrong version, and wrong shots count
      const brokenVideoMd = formatFrontMatter(
        {
          videomd: 2,
          name: "Bad_Name",
          description: "",
          source: { file: "/abs.mp4", duration: -1 },
          shots: 99,
          lang: "en",
        },
        "```videomd-map\n../escape.md | 10 | bad\n```"
      )
      writeFileSync(join(tmp, "VIDEO.md"), brokenVideoMd)
      rmSync(join(tmp, "video", "shots", "03.md"))

      const errs = validateVideoMdPackage(tmp)
      expect(errs.some((e) => e.includes("videomd: 1"))).toBe(true)
      expect(errs.some((e) => e.includes("unsafe path"))).toBe(true)
      expect(errs.some((e) => e.includes("does not match VIDEO.md shots"))).toBe(true)
      expect(errs.some((e) => e.includes("Missing shot file for #3"))).toBe(true)
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })
})
