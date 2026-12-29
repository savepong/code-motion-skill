import { existsSync, watch, type FSWatcher } from "node:fs"
import { dirname, join } from "node:path"
import { isCloudSyncConfigured, pullCloudSync } from "./cloud-sync"
import { backfillProjectCostArtifacts } from "./cost"
import { scanAllProjects } from "./scanner"
import { syncLiveServiceCredits } from "./services-budget"
import { getAllChannelSyncStates, mergeChannelSyncResult, syncSocialChannel } from "./social-sync"
import { syncInactiveYouTubeChannels } from "./youtube-channels"
import { canSyncActiveYouTubeChannel } from "./youtube-profiles"
import {
  loadStudioData,
  recordCloudSyncRun,
  saveStudioData,
  upsertServiceBudgetItem,
  withStudioDataLock,
} from "./store"
import { importLocalAgentSessions } from "./tokens"
import type { AutoSyncStatus, SocialChannelPlatform } from "./types"
import { SOCIAL_CHANNEL_PLATFORMS } from "./types"

export type StudioLiveEventType =
  | "connected"
  | "workspace-changed"
  | "state-changed"
  | "social-synced"
  | "credits-synced"
  | "cloud-pulled"

export interface StudioLiveEvent {
  type: StudioLiveEventType
  at: string
  detail?: string
  paths?: string[]
  notify?: boolean
  originClientId?: string
}

export const DEFAULT_MAX_SSE_CLIENTS = 50

const IGNORED_WATCH_PATTERNS = [
  /(^|[\\/])\.git([\\/]|$)/i,
  /(^|[\\/])node_modules([\\/]|$)/i,
  /(^|[\\/])\.DS_Store$/i,
  /\.tmp(\.[^\\/]+)?$/i,
  /\.bak$/i,
  /\.swp$/i,
  /\.lock$/i,
  /~$/,
  /(^|[\\/])studio-data\.json\.\d+\./i,
]

export function shouldIgnoreWatchPath(filename?: string | null): boolean {
  if (!filename) return false
  const normalized = String(filename).trim()
  if (!normalized) return false
  return IGNORED_WATCH_PATTERNS.some((re) => re.test(normalized))
}

export function isSyncIntervalDue(
  lastRunMs: number,
  intervalMin: number,
  nowMs = Date.now()
): boolean {
  if (!Number.isFinite(intervalMin) || intervalMin <= 0) return false
  if (lastRunMs <= 0) return true
  return nowMs - lastRunMs >= intervalMin * 60_000
}

const textEncoder = new TextEncoder()

export class StudioEventBus {
  private clients = new Set<ReadableStreamDefaultController<Uint8Array>>()
  private readonly maxClients: number

  constructor(opts?: { maxClients?: number }) {
    this.maxClients = opts?.maxClients ?? DEFAULT_MAX_SSE_CLIENTS
  }

  get clientCount(): number {
    return this.clients.size
  }

  broadcast(event: StudioLiveEvent): void {
    if (this.clients.size === 0) return
    const payload = textEncoder.encode(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`)
    for (const controller of [...this.clients]) {
      try {
        controller.enqueue(payload)
      } catch {
        this.clients.delete(controller)
      }
    }
  }

  createSseResponse(req: Request): Response {
    if (this.clients.size >= this.maxClients) {
      return new Response(
        JSON.stringify({ error: "Too many live Studio event streams open." }),
        {
          status: 429,
          headers: { "Content-Type": "application/json; charset=utf-8" },
        }
      )
    }

    let controllerRef: ReadableStreamDefaultController<Uint8Array> | null = null
    let keepalive: ReturnType<typeof setInterval> | null = null

    const cleanup = () => {
      if (keepalive) {
        clearInterval(keepalive)
        keepalive = null
      }
      if (controllerRef) {
        this.clients.delete(controllerRef)
        controllerRef = null
      }
    }

    const stream = new ReadableStream<Uint8Array>({
      start: (controller) => {
        controllerRef = controller
        this.clients.add(controller)

        const hello: StudioLiveEvent = {
          type: "connected",
          at: new Date().toISOString(),
        }
        try {
          controller.enqueue(
            textEncoder.encode(`retry: 3000\nevent: connected\ndata: ${JSON.stringify(hello)}\n\n`)
          )
        } catch {
          cleanup()
          return
        }

        keepalive = setInterval(() => {
          if (!controllerRef) return
          try {
            controllerRef.enqueue(textEncoder.encode(`: ping ${Date.now()}\n\n`))
          } catch {
            cleanup()
          }
        }, 15_000)

        req.signal.addEventListener("abort", cleanup, { once: true })
      },
      cancel: () => {
        cleanup()
      },
    })

    return new Response(stream, {
      status: 200,
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    })
  }

  closeAll(): void {
    for (const controller of [...this.clients]) {
      try {
        controller.close()
      } catch {
        // Ignore already closed streams
      }
    }
    this.clients.clear()
  }
}

export interface AutoSyncControllerOptions {
  repoRoot: string
  dataPath: string
  eventBus: StudioEventBus
  debounceMs?: number
  tickMs?: number
}

export class StudioAutoSyncController {
  private readonly repoRoot: string
  private readonly dataPath: string
  private readonly eventBus: StudioEventBus
  private readonly debounceMs: number
  private readonly tickMs: number

  private watchers = new Map<string, FSWatcher>()
  private watchDebounce: ReturnType<typeof setTimeout> | null = null
  private pendingPaths = new Set<string>()
  private tickTimer: ReturnType<typeof setInterval> | null = null
  private suppressWatchUntil = 0
  private stopped = false

  private running = {
    social: false,
    credits: false,
    cloud: false,
  }

  private lastRunMs = {
    social: 0,
    credits: 0,
    cloud: 0,
  }

  private statusMeta: {
    workspace: { lastRunAt?: string; lastSuccessAt?: string; lastDetail?: string; lastError?: string }
    social: { lastRunAt?: string; lastSuccessAt?: string; lastDetail?: string; lastError?: string }
    credits: { lastRunAt?: string; lastSuccessAt?: string; lastDetail?: string; lastError?: string }
    cloud: { lastRunAt?: string; lastSuccessAt?: string; lastDetail?: string; lastError?: string }
  } = {
    workspace: {},
    social: {},
    credits: {},
    cloud: {},
  }

  constructor(opts: AutoSyncControllerOptions) {
    this.repoRoot = opts.repoRoot
    this.dataPath = opts.dataPath
    this.eventBus = opts.eventBus
    this.debounceMs = opts.debounceMs ?? 450
    this.tickMs = opts.tickMs ?? 60_000
  }

  suppressSelfWatch(ms = 1200): void {
    this.suppressWatchUntil = Math.max(this.suppressWatchUntil, Date.now() + ms)
  }

  notifyStateChanged(detail?: string, originClientId?: string): void {
    this.suppressSelfWatch(900)
    this.eventBus.broadcast({
      type: "state-changed",
      at: new Date().toISOString(),
      detail,
      ...(originClientId ? { originClientId } : {}),
    })
  }

  getStatus(): AutoSyncStatus {
    const data = loadStudioData(this.dataPath)
    const gen = data.settings.general
    const cloud = data.settings.cloudSync
    return {
      sseClients: this.eventBus.clientCount,
      workspaceWatch: {
        enabled: gen.autoWatchWorkspace,
        running: this.watchers.size > 0,
        watchedDirs: this.watchers.size,
        ...this.statusMeta.workspace,
      },
      socialSync: {
        enabled: gen.socialSyncIntervalMin > 0 || gen.autoSyncSocialOnStartup,
        running: this.running.social,
        intervalMin: gen.socialSyncIntervalMin,
        ...this.statusMeta.social,
      },
      creditsTokensSync: {
        enabled: gen.creditsSyncIntervalMin > 0,
        running: this.running.credits,
        intervalMin: gen.creditsSyncIntervalMin,
        ...this.statusMeta.credits,
      },
      cloudPull: {
        enabled:
          cloud.enabled &&
          cloud.autoPullIntervalMin > 0 &&
          isCloudSyncConfigured(this.repoRoot, cloud),
        running: this.running.cloud,
        intervalMin: cloud.autoPullIntervalMin,
        ...this.statusMeta.cloud,
      },
    }
  }

  private getWatchTargets(): Array<{ label: string; dir: string }> {
    return [
      { label: "projects", dir: join(this.repoRoot, "projects") },
      { label: "tutorial-videos", dir: join(this.repoRoot, "examples", "tutorial", "src", "videos") },
      { label: "tutorial-out", dir: join(this.repoRoot, "examples", "tutorial", "out") },
      { label: "studio-data", dir: dirname(this.dataPath) },
    ]
  }

  reconcileWatchers(): void {
    if (this.stopped) return
    const data = loadStudioData(this.dataPath)
    const shouldWatch = data.settings.general.autoWatchWorkspace

    if (!shouldWatch) {
      this.stopWatchers()
      return
    }

    for (const target of this.getWatchTargets()) {
      if (!existsSync(target.dir)) {
        const stale = this.watchers.get(target.label)
        if (stale) {
          try {
            stale.close()
          } catch {
            // Ignore close error
          }
          this.watchers.delete(target.label)
        }
        continue
      }
      if (this.watchers.has(target.label)) continue

      try {
        const w = watch(target.dir, { recursive: true }, (_eventType, filename) => {
          const name = typeof filename === "string" ? filename : ""
          if (shouldIgnoreWatchPath(name)) return
          if (target.label === "studio-data" && Date.now() < this.suppressWatchUntil) {
            return
          }
          const rel = name ? `${target.label}/${name}` : target.label
          this.pendingPaths.add(rel)
          if (this.watchDebounce) clearTimeout(this.watchDebounce)
          this.watchDebounce = setTimeout(() => {
            this.watchDebounce = null
            const changed = [...this.pendingPaths].slice(0, 8)
            this.pendingPaths.clear()
            if (changed.length === 0) return
            const nowIso = new Date().toISOString()
            this.statusMeta.workspace = {
              lastRunAt: nowIso,
              lastSuccessAt: nowIso,
              lastDetail: `Detected ${changed.length} file change${changed.length === 1 ? "" : "s"}`,
            }
            this.eventBus.broadcast({
              type: "workspace-changed",
              at: nowIso,
              paths: changed,
              detail: this.statusMeta.workspace.lastDetail,
            })
          }, this.debounceMs)
        })
        w.on("error", (err) => {
          this.statusMeta.workspace.lastError = err instanceof Error ? err.message : String(err)
        })
        this.watchers.set(target.label, w)
      } catch (err) {
        console.warn(
          `[auto-sync] Watcher skipped for ${target.label}: ${err instanceof Error ? err.message : err}`
        )
      }
    }
  }

  private stopWatchers(): void {
    if (this.watchDebounce) {
      clearTimeout(this.watchDebounce)
      this.watchDebounce = null
    }
    this.pendingPaths.clear()
    for (const w of this.watchers.values()) {
      try {
        w.close()
      } catch {
        // Ignore close error
      }
    }
    this.watchers.clear()
  }

  async runSocialSync(opts?: { startup?: boolean }): Promise<{ syncedPlatforms: string[] }> {
    if (this.running.social || this.stopped) return { syncedPlatforms: [] }
    this.running.social = true
    const startedAt = new Date().toISOString()
    this.statusMeta.social.lastRunAt = startedAt
    this.lastRunMs.social = Date.now()

    try {
      const scratchData = loadStudioData(this.dataPath)
      const gen = scratchData.settings.general
      if (opts?.startup && !gen.autoSyncSocialOnStartup) {
        return { syncedPlatforms: [] }
      }

      const channels = getAllChannelSyncStates(this.repoRoot, scratchData)
      const projects = scanAllProjects(this.repoRoot, scratchData)
      const minStaleMs = opts?.startup
        ? 10 * 60_000
        : Math.max(4, (gen.socialSyncIntervalMin || 15) - 1) * 60_000

      const synced: Array<{
        platform: SocialChannelPlatform
        youtubeProfileId?: string
        updatedProjects: string[]
        summary: string
      }> = []

      for (const p of SOCIAL_CHANNEL_PLATFORMS) {
        if (p === "yt" && !canSyncActiveYouTubeChannel(this.repoRoot, scratchData)) continue
        if (p !== "yt" && !channels[p].apiConfigured) continue
        const last = channels[p].lastSyncedAt ? Date.parse(channels[p].lastSyncedAt!) : 0
        if (Date.now() - last <= minStaleMs) continue
        try {
          const res = await syncSocialChannel(this.repoRoot, p, projects, scratchData)
          const summary = `${p.toUpperCase()} (${res.channel.posts.length} posts)`
          synced.push({ platform: p, updatedProjects: res.updatedProjects, summary })
          console.log(
            `[${p.toUpperCase()} Auto-Sync] ${res.channel.handle} (${res.channel.followerLabel ?? "followers n/a"}) · ${res.channel.posts.length} posts · ${res.matchedCount} auto-matched`
          )
        } catch (err) {
          console.warn(
            `[${p.toUpperCase()} Auto-Sync] Skipped: ${err instanceof Error ? err.message : String(err)}`
          )
        }
      }

      const inactiveYouTube = await syncInactiveYouTubeChannels(this.repoRoot, projects, scratchData, {
        skipIfSyncedWithinMs: minStaleMs,
      })
      for (const r of inactiveYouTube) {
        if (!r.ok) {
          console.warn(`[YT Auto-Sync] ${r.profileId} skipped: ${r.detail}`)
          continue
        }
        synced.push({
          platform: "yt",
          youtubeProfileId: r.profileId,
          updatedProjects: r.updatedProjects,
          summary: `YT:${r.profileId}`,
        })
        console.log(`[YT Auto-Sync] ${r.profileId} · ${r.detail}`)
      }

      if (synced.length > 0) {
        this.suppressSelfWatch(1400)
        await withStudioDataLock(this.dataPath, () => {
          const latest = loadStudioData(this.dataPath)
          for (const { platform: p, updatedProjects, youtubeProfileId } of synced) {
            mergeChannelSyncResult(latest, scratchData, p, updatedProjects, youtubeProfileId)
          }
          saveStudioData(this.dataPath, latest)
        })
        const nowIso = new Date().toISOString()
        const detail = `Auto-synced ${synced.map((s) => s.summary).join(" · ")}`
        this.statusMeta.social = {
          lastRunAt: startedAt,
          lastSuccessAt: nowIso,
          lastDetail: detail,
        }
        this.eventBus.broadcast({
          type: "social-synced",
          at: nowIso,
          detail,
          notify: !opts?.startup,
        })
      }
      return { syncedPlatforms: synced.map((s) => s.platform) }
    } catch (err) {
      this.statusMeta.social.lastError = err instanceof Error ? err.message : String(err)
      console.warn(`[Channel Auto-Sync] Skipped: ${this.statusMeta.social.lastError}`)
      return { syncedPlatforms: [] }
    } finally {
      this.running.social = false
    }
  }

  async runCreditsAndTokensSync(opts?: {
    startup?: boolean
  }): Promise<{ creditsUpdated: number; tokenEventsAdded: number }> {
    if (this.running.credits || this.stopped) return { creditsUpdated: 0, tokenEventsAdded: 0 }
    this.running.credits = true
    const startedAt = new Date().toISOString()
    this.statusMeta.credits.lastRunAt = startedAt
    this.lastRunMs.credits = Date.now()

    let creditsUpdated = 0
    let tokenEventsAdded = 0
    try {
      const creditResults = await syncLiveServiceCredits(this.repoRoot)
      const okCredits = creditResults.filter((r) => r.ok && r.patch)

      this.suppressSelfWatch(1400)
      await withStudioDataLock(this.dataPath, () => {
        const studioData = loadStudioData(this.dataPath)
        let dataChanged = false

        for (const r of okCredits) {
          if (r.patch) {
            upsertServiceBudgetItem(studioData, r.serviceId, r.patch)
            creditsUpdated += 1
            dataChanged = true
          }
        }

        const projects = scanAllProjects(this.repoRoot, studioData)
        const tokenRes = importLocalAgentSessions(this.repoRoot, projects, { dryRun: false })
        tokenEventsAdded = tokenRes.importedEvents
        if (tokenRes.affectedProjects.length > 0) {
          const refreshed = scanAllProjects(this.repoRoot, studioData).filter((p) =>
            tokenRes.affectedProjects.includes(p.id)
          )
          backfillProjectCostArtifacts(this.repoRoot, refreshed, studioData.costRates)
        }

        if (dataChanged) {
          saveStudioData(this.dataPath, studioData)
        }
      })

      const nowIso = new Date().toISOString()
      const parts: string[] = []
      if (creditsUpdated > 0) parts.push(`${creditsUpdated} live credit${creditsUpdated === 1 ? "" : "s"}`)
      if (tokenEventsAdded > 0) {
        parts.push(`${tokenEventsAdded} new AI token session${tokenEventsAdded === 1 ? "" : "s"}`)
      }
      const detail = parts.length > 0 ? `Auto-synced ${parts.join(" & ")}` : "Up to date"
      this.statusMeta.credits = {
        lastRunAt: startedAt,
        lastSuccessAt: nowIso,
        lastDetail: detail,
      }

      if (creditsUpdated > 0 || tokenEventsAdded > 0) {
        console.log(`[Credits/Tokens Auto-Sync] ${detail}`)
        this.eventBus.broadcast({
          type: "credits-synced",
          at: nowIso,
          detail,
          notify: !opts?.startup && tokenEventsAdded > 0,
        })
      }
      return { creditsUpdated, tokenEventsAdded }
    } catch (err) {
      this.statusMeta.credits.lastError = err instanceof Error ? err.message : String(err)
      console.warn(`[Credits/Tokens Auto-Sync] Skipped: ${this.statusMeta.credits.lastError}`)
      return { creditsUpdated, tokenEventsAdded }
    } finally {
      this.running.credits = false
    }
  }

  async runCloudAutoPull(opts?: { startup?: boolean }): Promise<{ downloaded: number }> {
    if (this.running.cloud || this.stopped) return { downloaded: 0 }
    const snapshot = loadStudioData(this.dataPath)
    const cloudCfg = snapshot.settings.cloudSync
    if (
      !cloudCfg.enabled ||
      cloudCfg.autoPullIntervalMin <= 0 ||
      !isCloudSyncConfigured(this.repoRoot, cloudCfg)
    ) {
      return { downloaded: 0 }
    }

    this.running.cloud = true
    const startedAt = new Date().toISOString()
    this.statusMeta.cloud.lastRunAt = startedAt
    this.lastRunMs.cloud = Date.now()

    try {
      // Perform network transfers outside withStudioDataLock so interactive Studio writes stay responsive.
      const pullRes = await pullCloudSync(this.repoRoot, cloudCfg, { dryRun: false })

      if (pullRes.entry.downloaded > 0 || !pullRes.entry.ok) {
        this.suppressSelfWatch(1800)
        await withStudioDataLock(this.dataPath, () => {
          const reloaded = loadStudioData(this.dataPath)
          reloaded.settings.cloudSync = cloudCfg
          recordCloudSyncRun(reloaded, pullRes.entry)
          saveStudioData(this.dataPath, reloaded)
        })
      }

      const nowIso = new Date().toISOString()
      const downloaded = pullRes.entry.downloaded
      const detail =
        downloaded > 0
          ? `Cloud auto-pull downloaded ${downloaded} file${downloaded === 1 ? "" : "s"}`
          : `Cloud in sync (${pullRes.entry.skipped} unchanged)`
      this.statusMeta.cloud = {
        lastRunAt: startedAt,
        lastSuccessAt: nowIso,
        lastDetail: detail,
        lastError: pullRes.entry.ok ? undefined : pullRes.entry.error,
      }

      if (downloaded > 0) {
        console.log(`[Cloud Auto-Pull] ${detail}`)
        this.eventBus.broadcast({
          type: "cloud-pulled",
          at: nowIso,
          detail,
          notify: !opts?.startup,
        })
      }
      return { downloaded }
    } catch (err) {
      this.statusMeta.cloud.lastError = err instanceof Error ? err.message : String(err)
      console.warn(`[Cloud Auto-Pull] Skipped: ${this.statusMeta.cloud.lastError}`)
      return { downloaded: 0 }
    } finally {
      this.running.cloud = false
    }
  }

  runTick(now = Date.now()): void {
    if (this.stopped) return
    this.reconcileWatchers()

    const data = loadStudioData(this.dataPath)
    const { general, cloudSync } = data.settings

    if (isSyncIntervalDue(this.lastRunMs.social, general.socialSyncIntervalMin, now)) {
      void this.runSocialSync({ startup: false })
    }
    if (isSyncIntervalDue(this.lastRunMs.credits, general.creditsSyncIntervalMin, now)) {
      void this.runCreditsAndTokensSync({ startup: false })
    }
    if (
      cloudSync.enabled &&
      isSyncIntervalDue(this.lastRunMs.cloud, cloudSync.autoPullIntervalMin, now) &&
      isCloudSyncConfigured(this.repoRoot, cloudSync)
    ) {
      void this.runCloudAutoPull({ startup: false })
    }
  }

  start(): void {
    if (this.stopped) return
    this.reconcileWatchers()

    const bootNow = Date.now()
    const initial = loadStudioData(this.dataPath)
    // Respect autoSyncSocialOnStartup=false by deferring the first periodic tick a full interval
    if (!initial.settings.general.autoSyncSocialOnStartup) {
      this.lastRunMs.social = bootNow
    }

    // Initial startup sweeps (staggered slightly so Studio boots instantaneously)
    void (async () => {
      const data = loadStudioData(this.dataPath)
      if (data.settings.general.autoSyncSocialOnStartup) {
        await this.runSocialSync({ startup: true })
      }
      if (data.settings.general.creditsSyncIntervalMin > 0) {
        await this.runCreditsAndTokensSync({ startup: true })
      }
      if (
        data.settings.cloudSync.enabled &&
        data.settings.cloudSync.autoPullIntervalMin > 0 &&
        isCloudSyncConfigured(this.repoRoot, data.settings.cloudSync)
      ) {
        await this.runCloudAutoPull({ startup: true })
      }
    })()

    this.tickTimer = setInterval(() => {
      this.runTick()
    }, this.tickMs)
  }

  stop(): void {
    this.stopped = true
    if (this.tickTimer) {
      clearInterval(this.tickTimer)
      this.tickTimer = null
    }
    this.stopWatchers()
    this.eventBus.closeAll()
  }
}
