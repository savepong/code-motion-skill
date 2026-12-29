import { describe, expect, test } from "bun:test"
import {
  buildStudioPath,
  getStudioViewLabel,
  isSpaRoutePath,
  matchStudioRoute,
  parseStudioRoute,
} from "../lib/router"

describe("Studio URL router", () => {
  test("parses top-level view routes and root", () => {
    expect(matchStudioRoute("/")).toEqual({ kind: "view", view: "pipeline" })
    expect(matchStudioRoute("/index.html")).toEqual({ kind: "view", view: "pipeline" })
    expect(matchStudioRoute("/pipeline")).toEqual({ kind: "view", view: "pipeline" })
    expect(matchStudioRoute("/calendar/")).toEqual({ kind: "view", view: "calendar" })
    expect(matchStudioRoute("/performance")).toEqual({ kind: "view", view: "performance" })
    expect(matchStudioRoute("/growth")).toEqual({ kind: "view", view: "growth" })
    expect(matchStudioRoute("/budget")).toEqual({ kind: "view", view: "budget" })
    expect(matchStudioRoute("/styles")).toEqual({ kind: "view", view: "styles" })
    expect(matchStudioRoute("/styles/")).toEqual({ kind: "view", view: "styles" })
  })

  test("parses project full-page routes and sub-tabs (including aliases)", () => {
    expect(matchStudioRoute("/projects/horoscope-2027-ep01")).toEqual({
      kind: "project",
      projectId: "horoscope-2027-ep01",
      tab: "review",
    })
    expect(matchStudioRoute("/projects/horoscope-2027-ep01/")).toEqual({
      kind: "project",
      projectId: "horoscope-2027-ep01",
      tab: "review",
    })
    expect(matchStudioRoute("/projects/horoscope-2027-ep01/workflow")).toEqual({
      kind: "project",
      projectId: "horoscope-2027-ep01",
      tab: "workflow",
    })
    expect(matchStudioRoute("/projects/horoscope-2027-ep01/engine")).toEqual({
      kind: "project",
      projectId: "horoscope-2027-ep01",
      tab: "workflow",
    })
    expect(matchStudioRoute("/projects/horoscope-2027-ep01/performance")).toEqual({
      kind: "project",
      projectId: "horoscope-2027-ep01",
      tab: "performance",
    })
    expect(matchStudioRoute("/projects/horoscope-2027-ep01/cost")).toEqual({
      kind: "project",
      projectId: "horoscope-2027-ep01",
      tab: "cost",
    })
    expect(matchStudioRoute("/projects/horoscope-2027-ep01/media")).toEqual({
      kind: "project",
      projectId: "horoscope-2027-ep01",
      tab: "review",
    })
  })

  test("rejects API, asset, traversal, and invalid paths from SPA fallback", () => {
    expect(isSpaRoutePath("/api/state")).toBe(false)
    expect(isSpaRoutePath("/media/projects/foo/out/bar.mp4")).toBe(false)
    expect(isSpaRoutePath("/tutorial-captions.json")).toBe(false)
    expect(isSpaRoutePath("/fonts/kanit-800-latin.woff2")).toBe(false)
    expect(isSpaRoutePath("/style-gallery")).toBe(false)
    expect(isSpaRoutePath("/style-gallery/src/style/manga.js")).toBe(false)
    expect(isSpaRoutePath("/projects/..%2Fsecret")).toBe(false)
    expect(isSpaRoutePath("/projects/foo.mp4")).toBe(false)
    expect(isSpaRoutePath("/projects/foo/unknown-tab")).toBe(false)
    expect(isSpaRoutePath("/projects")).toBe(false)
    expect(isSpaRoutePath("/does-not-exist")).toBe(false)
  })

  test("falls back safely to pipeline on unknown client paths", () => {
    expect(parseStudioRoute("/does-not-exist")).toEqual({ kind: "view", view: "pipeline" })
  })

  test("builds canonical paths and human-readable view labels", () => {
    expect(buildStudioPath({ kind: "view", view: "pipeline" })).toBe("/pipeline")
    expect(buildStudioPath({ kind: "view", view: "calendar" })).toBe("/calendar")
    expect(buildStudioPath({ kind: "view", view: "budget" })).toBe("/budget")
    expect(buildStudioPath({ kind: "view", view: "styles" })).toBe("/styles")
    expect(getStudioViewLabel("styles")).toBe("Style Gallery")
    expect(
      buildStudioPath({ kind: "project", projectId: "horoscope-2027-ep01", tab: "review" })
    ).toBe("/projects/horoscope-2027-ep01")
    expect(
      buildStudioPath({ kind: "project", projectId: "horoscope-2027-ep01", tab: "workflow" })
    ).toBe("/projects/horoscope-2027-ep01/workflow")
    expect(getStudioViewLabel("growth")).toBe("Growth & Ideas")
  })
})
