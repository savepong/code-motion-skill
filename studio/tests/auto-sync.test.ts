import { describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  isSyncIntervalDue,
  shouldIgnoreWatchPath,
  StudioAutoSyncController,
  StudioEventBus,
} from "../lib/auto-sync"
import {
  DEFAULT_STUDIO_SETTINGS,
  sanitizeAutoSyncInterval,
  sanitizeCloudSyncConfig,
  sanitizeStudioSettings,
  saveStudioData,
  loadStudioData,
} from "../lib/store"

describe("Studio 4-layer auto-sync & live SSE hub", () => {
  test("sanitizes auto-sync settings and intervals safely", () => {
    expect(sanitizeAutoSyncInterval(undefined, 15)).toBe(15)
    expect(sanitizeAutoSyncInterval(0, 15)).toBe(0)
    expect(sanitizeAutoSyncInterval(-10, 15)).toBe(0)
    expect(sanitizeAutoSyncInterval(2, 15)).toBe(5)
    expect(sanitizeAutoSyncInterval(9999, 15)).toBe(1440)
    expect(sanitizeAutoSyncInterval(30, 15)).toBe(30)

    const sanitized = sanitizeStudioSettings({
      general: {
        autoWatchWorkspace: false,
        socialSyncIntervalMin: 10,
        creditsSyncIntervalMin: 0,
      },
      cloudSync: {
        autoPullIntervalMin: 45,
      },
    })
    expect(sanitized.general.autoWatchWorkspace).toBe(false)
    expect(sanitized.general.socialSyncIntervalMin).toBe(10)
    expect(sanitized.general.creditsSyncIntervalMin).toBe(0)
    expect(sanitized.cloudSync.autoPullIntervalMin).toBe(45)

    const defaults = sanitizeStudioSettings({})
    expect(defaults.general.autoWatchWorkspace).toBe(
      DEFAULT_STUDIO_SETTINGS.general.autoWatchWorkspace
    )
    expect(defaults.general.socialSyncIntervalMin).toBe(15)
    expect(defaults.general.creditsSyncIntervalMin).toBe(30)
    expect(sanitizeCloudSyncConfig({}).autoPullIntervalMin).toBe(15)
  })

  test("filters noisy watch paths while allowing real workspace artifacts", () => {
    expect(shouldIgnoreWatchPath(".DS_Store")).toBe(true)
    expect(shouldIgnoreWatchPath("foo/.git/index")).toBe(true)
    expect(shouldIgnoreWatchPath("node_modules/pkg/index.js")).toBe(true)
    expect(shouldIgnoreWatchPath("studio-data.json.12345.abcd.tmp")).toBe(true)
    expect(shouldIgnoreWatchPath("draft.swp")).toBe(true)

    expect(shouldIgnoreWatchPath("demo-video/narration.json")).toBe(false)
    expect(shouldIgnoreWatchPath("demo-video/out/demo-video.mp4")).toBe(false)
    expect(shouldIgnoreWatchPath("studio-data.json")).toBe(false)
  })

  test("evaluates interval due state accurately", () => {
    const now = 1_700_000_000_000
    expect(isSyncIntervalDue(0, 0, now)).toBe(false)
    expect(isSyncIntervalDue(0, 15, now)).toBe(true)
    expect(isSyncIntervalDue(now - 5 * 60_000, 15, now)).toBe(false)
    expect(isSyncIntervalDue(now - 15 * 60_000, 15, now)).toBe(true)
  })

  test("StudioEventBus streams SSE events and cleans up on abort", async () => {
    const bus = new StudioEventBus()
    const ac = new AbortController()
    const req = new Request("http://127.0.0.1:4310/api/events", { signal: ac.signal })
    const res = bus.createSseResponse(req)

    expect(res.status).toBe(200)
    expect(res.headers.get("content-type")).toContain("text/event-stream")
    expect(bus.clientCount).toBe(1)

    const reader = res.body!.getReader()
    const decoder = new TextDecoder()

    const first = await reader.read()
    const helloText = decoder.decode(first.value)
    expect(helloText).toContain("event: connected")

    bus.broadcast({
      type: "social-synced",
      at: "2026-12-08T00:00:00.000Z",
      detail: "Auto-synced YT (10 posts)",
      notify: true,
    })

    const second = await reader.read()
    const eventText = decoder.decode(second.value)
    expect(eventText).toContain("event: social-synced")
    expect(eventText).toContain("Auto-synced YT (10 posts)")

    ac.abort()
    await reader.cancel()
    expect(bus.clientCount).toBe(0)
    bus.closeAll()
  })

  test("workspace watcher detects real file changes and broadcasts workspace-changed over SSE", async () => {
    const tmp = mkdtempSync(join(tmpdir(), "cm-autosync-"))
    try {
      const projectsDir = join(tmp, "projects")
      const dataDir = join(tmp, "studio", "data")
      mkdirSync(projectsDir, { recursive: true })
      mkdirSync(dataDir, { recursive: true })
      const dataPath = join(dataDir, "studio-data.json")
      const data = loadStudioData(dataPath)
      saveStudioData(dataPath, data)

      const bus = new StudioEventBus()
      const controller = new StudioAutoSyncController({
        repoRoot: tmp,
        dataPath,
        eventBus: bus,
        debounceMs: 60,
        tickMs: 60_000,
      })

      const ac = new AbortController()
      const sseRes = bus.createSseResponse(
        new Request("http://127.0.0.1:4310/api/events", { signal: ac.signal })
      )
      const reader = sseRes.body!.getReader()
      const decoder = new TextDecoder()
      await reader.read() // consume connected

      controller.reconcileWatchers()
      const status = controller.getStatus()
      expect(status.workspaceWatch.enabled).toBe(true)
      expect(status.workspaceWatch.watchedDirs).toBeGreaterThanOrEqual(2)

      // Trigger a file write inside projects/
      mkdirSync(join(projectsDir, "live-demo"), { recursive: true })
      writeFileSync(join(projectsDir, "live-demo", "narration.json"), "[]\n", "utf8")

      const nextChunk = await Promise.race([
        reader.read(),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("Timed out waiting for workspace-changed SSE")), 2000)
        ),
      ])
      const payload = decoder.decode(nextChunk.value)
      expect(payload).toContain("event: workspace-changed")
      expect(payload).toContain("live-demo")

      ac.abort()
      await reader.cancel()
      controller.stop()
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })

  test("enforces max SSE client cap with HTTP 429 and includes originClientId on state-changed", async () => {
    const bus = new StudioEventBus({ maxClients: 2 })
    const ac1 = new AbortController()
    const ac2 = new AbortController()
    const r1 = bus.createSseResponse(new Request("http://127.0.0.1:4310/api/events", { signal: ac1.signal }))
    const r2 = bus.createSseResponse(new Request("http://127.0.0.1:4310/api/events", { signal: ac2.signal }))
    const r3 = bus.createSseResponse(new Request("http://127.0.0.1:4310/api/events"))

    expect(r1.status).toBe(200)
    expect(r2.status).toBe(200)
    expect(r3.status).toBe(429)

    const reader = r1.body!.getReader()
    const decoder = new TextDecoder()
    await reader.read() // connected

    const tmp = mkdtempSync(join(tmpdir(), "cm-origin-"))
    try {
      const dataPath = join(tmp, "studio", "data", "studio-data.json")
      mkdirSync(join(tmp, "studio", "data"), { recursive: true })
      saveStudioData(dataPath, loadStudioData(dataPath))
      const ctrl = new StudioAutoSyncController({ repoRoot: tmp, dataPath, eventBus: bus })
      ctrl.notifyStateChanged("/api/projects/demo", "tab_abc123")

      const msg = decoder.decode((await reader.read()).value)
      expect(msg).toContain("event: state-changed")
      expect(msg).toContain('"originClientId":"tab_abc123"')
      ctrl.stop()
    } finally {
      ac1.abort()
      ac2.abort()
      await reader.cancel()
      rmSync(tmp, { recursive: true, force: true })
    }
  })

  test("reconcileWatchers attaches to directories created after startup", () => {
    const tmp = mkdtempSync(join(tmpdir(), "cm-late-dir-"))
    try {
      const dataDir = join(tmp, "studio", "data")
      mkdirSync(dataDir, { recursive: true })
      const dataPath = join(dataDir, "studio-data.json")
      saveStudioData(dataPath, loadStudioData(dataPath))

      const bus = new StudioEventBus()
      const ctrl = new StudioAutoSyncController({ repoRoot: tmp, dataPath, eventBus: bus })
      ctrl.reconcileWatchers()
      expect(ctrl.getStatus().workspaceWatch.watchedDirs).toBe(1)

      // Create projects/ AFTER startup and re-reconcile
      mkdirSync(join(tmp, "projects"), { recursive: true })
      ctrl.reconcileWatchers()
      expect(ctrl.getStatus().workspaceWatch.watchedDirs).toBe(2)

      ctrl.stop()
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })

  test("respects autoSyncSocialOnStartup=false by deferring the first periodic tick", () => {
    const tmp = mkdtempSync(join(tmpdir(), "cm-defer-social-"))
    try {
      const dataDir = join(tmp, "studio", "data")
      mkdirSync(dataDir, { recursive: true })
      const dataPath = join(dataDir, "studio-data.json")
      const data = loadStudioData(dataPath)
      data.settings.general.autoSyncSocialOnStartup = false
      data.settings.general.socialSyncIntervalMin = 15
      data.settings.general.creditsSyncIntervalMin = 0
      saveStudioData(dataPath, data)

      const bus = new StudioEventBus()
      const ctrl = new StudioAutoSyncController({
        repoRoot: tmp,
        dataPath,
        eventBus: bus,
        tickMs: 60_000,
      })
      ctrl.start()
      // 60 seconds after boot: social sync should still NOT have run
      ctrl.runTick(Date.now() + 60_000)
      expect(ctrl.getStatus().socialSync.lastRunAt).toBeUndefined()
      ctrl.stop()
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })
})
