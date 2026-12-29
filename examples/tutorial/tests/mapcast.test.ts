import { describe, expect, test } from "bun:test"
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  buildMapcastCommand,
  extractAttribution,
  hashMapcastRequest,
  parseMapcastManifest,
  resolveMapcastScene,
  resolveMapsSpecPath,
  sanitizeClipName,
} from "../scripts/mapcast"
import { syncProjectAssetsToPublic } from "../scripts/project-paths"
import { drawBrandOverlay, resolveBrandOverlay } from "../src/lib/brandOverlay"
import { computeClipFrames, resolveClipOpacity } from "../src/lib/clips"

function createMockCtx() {
  const texts: string[] = []
  const ctx = {
    font: "",
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    lineCap: "butt",
    textAlign: "left",
    textBaseline: "alphabetic",
    globalAlpha: 1,
    globalCompositeOperation: "source-over",
    filter: "none",
    shadowColor: "",
    shadowBlur: 0,
    shadowOffsetY: 0,
    save() {},
    restore() {},
    setTransform() {},
    translate() {},
    scale() {},
    rotate() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    arc() {},
    fill() {},
    stroke() {},
    measureText(text: string) {
      return { width: text.length * 8 }
    },
    fillText(text: string) {
      texts.push(text)
    },
  }
  return { ctx: ctx as unknown as CanvasRenderingContext2D, texts }
}

describe("mapcast integration & video clips", () => {
  test("sanitizeClipName accepts safe names and rejects path traversal or empty values", () => {
    expect(sanitizeClipName("globe-india_01")).toBe("globe-india_01")
    expect(() => sanitizeClipName("")).toThrow()
    expect(() => sanitizeClipName("../escape")).toThrow()
    expect(() => sanitizeClipName("bad/name")).toThrow()
    expect(() => sanitizeClipName("-leading-dash")).toThrow()
  })

  test("parseMapcastManifest parses object and array forms and validates duplicates/formats", () => {
    const obj = parseMapcastManifest({
      defaults: { basemap: "satellite", fps: 60 },
      clips: [
        { name: "intro", duration: 6, scene: { camera: "globe", highlights: [{ country: "India" }] } },
        { name: "gdp", format: "png", at: 4.5, scene: { data: { values: { India: 3.9 } } } },
      ],
    })
    expect(obj.defaults.basemap).toBe("satellite")
    expect(obj.clips).toHaveLength(2)
    expect(obj.clips[0]!.format).toBe("mp4")
    expect(obj.clips[1]!.format).toBe("png")

    const arr = parseMapcastManifest([
      { name: "tour", scene: { camera: "fly", highlights: [{ country: "Japan" }] } },
    ])
    expect(arr.defaults).toEqual({})
    expect(arr.clips).toHaveLength(1)

    expect(() =>
      parseMapcastManifest({
        clips: [
          { name: "dup", scene: {} },
          { name: "dup", scene: {} },
        ],
      })
    ).toThrow(/duplicate/i)

    expect(() =>
      parseMapcastManifest({
        clips: [{ name: "bad", format: "avi", scene: {} }],
      })
    ).toThrow(/unsupported format/i)
  })

  test("resolveMapcastScene merges defaults/effects, sets 60fps, and adapts landscape, vertical, and square (1:1) dimensions", () => {
    const defaults = {
      basemap: "satellite",
      effects: { vignette: 0.45, grid: true },
    }
    const landscape = resolveMapcastScene(
      {
        name: "intro",
        duration: 7,
        scene: { camera: "globe", effects: { blur: 0.4 }, highlights: [{ country: "Brazil" }] },
      },
      defaults,
      "brazil-story"
    )
    expect(landscape.fps).toBe(60)
    expect(landscape.width).toBe(1280)
    expect(landscape.height).toBe(720)
    expect(landscape.duration).toBe(7)
    expect(landscape.effects).toEqual({ vignette: 0.45, grid: true, blur: 0.4 })

    const vertical = resolveMapcastScene(
      { name: "intro", scene: { camera: "push-in", highlights: [{ country: "Japan" }] } },
      {},
      "japan-story-vertical"
    )
    expect(vertical.width).toBe(1080)
    expect(vertical.height).toBe(1920)
    expect(vertical.fps).toBe(60)

    const flippedAspect = resolveMapcastScene(
      { name: "intro", scene: { highlights: [{ country: "Italy" }] } },
      { aspect: "16:9" },
      "italy-story-vertical"
    )
    expect(flippedAspect.aspect).toBe("9:16")

    const square = resolveMapcastScene(
      { name: "intro", scene: { camera: "globe", highlights: [{ country: "Thailand" }] } },
      {},
      "thailand-story-square"
    )
    expect(square.width).toBe(1080)
    expect(square.height).toBe(1080)
    expect(square.fps).toBe(60)

    const flippedSquare = resolveMapcastScene(
      { name: "intro", scene: { highlights: [{ country: "France" }] } },
      { aspect: "16:9" },
      "france-story-square"
    )
    expect(flippedSquare.aspect).toBe("1:1")
  })

  test("hashMapcastRequest is stable across object key ordering and changes on scene/format/at edits", () => {
    const h1 = hashMapcastRequest({ camera: "globe", fps: 60, effects: { grid: true, blur: 0.5 } }, "mp4")
    const h2 = hashMapcastRequest({ effects: { blur: 0.5, grid: true }, fps: 60, camera: "globe" }, "mp4")
    const h3 = hashMapcastRequest({ camera: "globe", fps: 30, effects: { grid: true, blur: 0.5 } }, "mp4")
    const h4 = hashMapcastRequest({ camera: "globe", fps: 60, effects: { grid: true, blur: 0.5 } }, "png", 2.5)
    expect(h1).toBe(h2)
    expect(h1).not.toBe(h3)
    expect(h1).not.toBe(h4)
  })

  test("extractAttribution and buildMapcastCommand handle CLI output and custom bins", () => {
    const sampleStdout = [
      "wrote public/maps/demo/india.mp4 (1280x720, 6s, 2.4 MB) in 12.1s",
      "credit: Imagery © Esri, Maxar, Earthstar Geographics",
    ].join("\n")
    expect(extractAttribution(sampleStdout)).toBe("Imagery © Esri, Maxar, Earthstar Geographics")
    expect(extractAttribution("wrote out.png (1280x720)")).toBeNull()

    expect(buildMapcastCommand("/tmp/out.mp4")).toEqual({
      cmd: "npx",
      args: ["-y", "mapcast", "render", "-", "-o", "/tmp/out.mp4"],
    })
    expect(buildMapcastCommand("/tmp/out.png", { at: 3.2, bin: "/opt/mapcast/bin/mapcast.js" })).toEqual({
      cmd: "node",
      args: ["/opt/mapcast/bin/mapcast.js", "render", "-", "-o", "/tmp/out.png", "--at", "3.2"],
    })
    expect(buildMapcastCommand("/tmp/out.mp4", { bin: "mapcast" })).toEqual({
      cmd: "mapcast",
      args: ["render", "-", "-o", "/tmp/out.mp4"],
    })
  })

  test("resolveMapsSpecPath prioritizes vertical/square overrides and syncProjectAssetsToPublic copies maps & clips excluding dotfiles", () => {
    const temp = mkdtempSync(join(tmpdir(), "code-motion-mapcast-"))
    try {
      const tutorialRoot = join(temp, "examples/tutorial")
      const projectDir = join(temp, "projects/demo-geo")
      mkdirSync(join(tutorialRoot, "public"), { recursive: true })
      mkdirSync(join(projectDir, "maps/demo-geo"), { recursive: true })
      mkdirSync(join(projectDir, "clips/demo-geo"), { recursive: true })

      writeFileSync(join(projectDir, "maps.json"), JSON.stringify({ clips: [{ name: "a", scene: {} }] }))
      writeFileSync(join(projectDir, "maps-vertical.json"), JSON.stringify({ clips: [{ name: "b", scene: {} }] }))
      writeFileSync(join(projectDir, "maps-square.json"), JSON.stringify({ clips: [{ name: "c", scene: {} }] }))
      writeFileSync(join(projectDir, "maps/demo-geo/intro.mp4"), "fake-mp4")
      writeFileSync(join(projectDir, "maps/demo-geo/.mapcast-cache.json"), "{}")
      writeFileSync(join(projectDir, "clips/demo-geo/shot-01.mp4"), "fake-clip-mp4")
      writeFileSync(join(projectDir, "clips/demo-geo/.hidden-clip"), "skip-me")

      expect(resolveMapsSpecPath(tutorialRoot, "demo-geo", projectDir)).toBe(join(projectDir, "maps.json"))
      expect(resolveMapsSpecPath(tutorialRoot, "demo-geo-vertical", projectDir)).toBe(
        join(projectDir, "maps-vertical.json")
      )
      expect(resolveMapsSpecPath(tutorialRoot, "demo-geo-square", projectDir)).toBe(
        join(projectDir, "maps-square.json")
      )

      syncProjectAssetsToPublic(tutorialRoot, projectDir)
      expect(Bun.file(join(tutorialRoot, "public/maps/demo-geo/intro.mp4")).size).toBeGreaterThan(0)
      expect(Bun.file(join(tutorialRoot, "public/maps/demo-geo/.mapcast-cache.json")).size).toBe(0)
      expect(Bun.file(join(tutorialRoot, "public/clips/demo-geo/shot-01.mp4")).size).toBeGreaterThan(0)
      expect(Bun.file(join(tutorialRoot, "public/clips/demo-geo/.hidden-clip")).size).toBe(0)
    } finally {
      rmSync(temp, { recursive: true, force: true })
    }
  })

  test("computeClipFrames and resolveClipOpacity compute deterministic frame ranges and fades", () => {
    const clip = {
      src: "maps/demo/globe.mp4",
      from: 2.5,
      duration: 6.0,
      startFrom: 0.5,
      opacity: 0.8,
      fadeIn: 0.5,
      fadeOut: 1.0,
    }
    expect(computeClipFrames(clip, 60)).toEqual({
      fromFrame: 150,
      durationInFrames: 360,
      startFromFrame: 30,
    })

    expect(resolveClipOpacity(clip, 2.0)).toBe(0)
    expect(resolveClipOpacity(clip, 2.75)).toBeCloseTo(0.4, 5)
    expect(resolveClipOpacity(clip, 5.0)).toBeCloseTo(0.8, 5)
    expect(resolveClipOpacity(clip, 8.0)).toBeCloseTo(0.4, 5)
    expect(resolveClipOpacity(clip, 8.6)).toBe(0)
  })

  test("brandOverlay renders optional satellite attribution pill without affecting default videos", () => {
    const withoutAttr = resolveBrandOverlay({
      id: "demo",
      duration: 20,
      t: 3,
      width: 1280,
      height: 720,
    })
    expect(withoutAttr.showAttribution).toBe(false)

    const { ctx, texts } = createMockCtx()
    const withAttr = drawBrandOverlay(ctx, {
      id: "demo",
      duration: 20,
      t: 3,
      width: 1280,
      height: 720,
      brand: {
        attribution: "Imagery © Esri, Maxar",
      },
    })
    expect(withAttr.showAttribution).toBe(true)
    expect(texts.some((t) => t.includes("Imagery © Esri, Maxar"))).toBe(true)
  })
})
