import { join, resolve } from "node:path"
import { StudioAutoSyncController, StudioEventBus } from "./lib/auto-sync"
import { buildStudioClientBundle } from "./lib/bundler"
import {
  getLocalTtsStatus,
  isLocalTtsInstalled,
  startLocalTtsServer,
  stopLocalTtsServer,
  stopLocalTtsServerAsync,
} from "./lib/local-tts"
import { loadWorkspaceEnv } from "./lib/metrics"
import { stopRemotionStudio } from "./lib/remotion-studio"
import { isAllowedHostHeader, validateMutatingRequest } from "./lib/server-helpers"
import { getStudioDataPath, loadStudioData } from "./lib/store"
import { handleBudgetAndCostRoutes } from "./routes/budget-costs"
import { handleChannelRoutes } from "./routes/channels"
import {
  BadRequestError,
  jsonResponse,
  type RouteHandler,
  type StudioContext,
} from "./routes/context"
import { handleGrowthRoutes } from "./routes/growth"
import { handleLocalTtsRoutes } from "./routes/local-tts"
import { handleOAuthRoutes } from "./routes/oauth"
import { handleProjectRoutes } from "./routes/projects"
import { handleRuntimeRoutes } from "./routes/runtime"
import { handleSettingsAndCloudRoutes } from "./routes/settings-cloud"
import { handlePublicFallbackRoute, handleStaticRoutes } from "./routes/static"

const STUDIO_DIR = import.meta.dir
const REPO_ROOT = resolve(STUDIO_DIR, "..")
const TUTORIAL_ROOT = join(REPO_ROOT, "examples", "tutorial")
const PUBLIC_DIR = join(TUTORIAL_ROOT, "public")
const FONTS_DIR = join(PUBLIC_DIR, "fonts")
const DATA_PATH = getStudioDataPath(REPO_ROOT)

loadWorkspaceEnv(REPO_ROOT)

const PORT = Number(process.env.STUDIO_PORT || process.env.PORT || 4310)
const HOST = process.env.STUDIO_HOST || "127.0.0.1"

let cachedClientJs = await buildStudioClientBundle(STUDIO_DIR, REPO_ROOT)
const eventBus = new StudioEventBus()
const autoSync = new StudioAutoSyncController({
  repoRoot: REPO_ROOT,
  dataPath: DATA_PATH,
  eventBus,
})

const ctx: StudioContext = {
  studioDir: STUDIO_DIR,
  repoRoot: REPO_ROOT,
  tutorialRoot: TUTORIAL_ROOT,
  publicDir: PUBLIC_DIR,
  fontsDir: FONTS_DIR,
  dataPath: DATA_PATH,
  host: HOST,
  port: PORT,
  eventBus,
  autoSync,
  async getClientJs() {
    if (process.env.STUDIO_DEV === "1") {
      cachedClientJs = await buildStudioClientBundle(STUDIO_DIR, REPO_ROOT)
    }
    return cachedClientJs
  },
  getTikTokRedirectUri() {
    const host = HOST === "0.0.0.0" ? "127.0.0.1" : HOST
    return `http://${host}:${PORT}/api/tiktok/callback/`
  },
  getGoogleDriveRedirectUri() {
    const host = HOST === "0.0.0.0" ? "127.0.0.1" : HOST
    return `http://${host}:${PORT}/api/gdrive/callback`
  },
  getMetaRedirectUri() {
    const host = HOST === "0.0.0.0" ? "127.0.0.1" : HOST
    return `http://${host}:${PORT}/api/meta/callback`
  },
}

const apiRouteHandlers: RouteHandler[] = [
  handleRuntimeRoutes,
  handleLocalTtsRoutes,
  handleSettingsAndCloudRoutes,
  handleBudgetAndCostRoutes,
  handleProjectRoutes,
  handleOAuthRoutes,
  handleChannelRoutes,
  handleGrowthRoutes,
]

const server = Bun.serve({
  hostname: HOST,
  port: PORT,
  idleTimeout: 255,
  async fetch(req, srv) {
    const url = new URL(req.url)
    const { pathname } = url

    // Global DNS-rebinding guard across all static, media, and API routes
    if (!isAllowedHostHeader(req.headers.get("host"), HOST, PORT)) {
      return jsonResponse({ error: "Forbidden host header." }, 403)
    }

    // Disable idle socket timeout only after Host validation for long-lived SSE streams
    if (pathname === "/api/events" && req.method === "GET") {
      srv.timeout(req, 0)
    }

    try {
      const staticRes = await handleStaticRoutes(req, url, ctx)
      if (staticRes) return staticRes

      if (pathname.startsWith("/api/")) {
        const isMutating = req.method !== "GET" && req.method !== "HEAD"
        if (isMutating) {
          const check = validateMutatingRequest(req, HOST, PORT)
          if (!check.ok) {
            return jsonResponse({ error: check.error }, check.status)
          }
          autoSync.suppressSelfWatch(1200)
        }
        const rawClientId = req.headers.get("x-studio-client-id")?.trim()
        const originClientId =
          rawClientId && /^[a-z0-9_-]{4,64}$/i.test(rawClientId) ? rawClientId : undefined
        for (const handler of apiRouteHandlers) {
          const res = await handler(req, url, ctx)
          if (res) {
            if (isMutating && res.status >= 200 && res.status < 300) {
              if (pathname === "/api/settings") {
                autoSync.reconcileWatchers()
              }
              autoSync.notifyStateChanged(pathname, originClientId)
            }
            return res
          }
        }
        return jsonResponse({ error: "Not found" }, 404)
      }

      const fallbackRes = await handlePublicFallbackRoute(req, url, ctx)
      if (fallbackRes) return fallbackRes

      return jsonResponse({ error: "Not found" }, 404)
    } catch (err) {
      if (err instanceof BadRequestError) {
        return jsonResponse({ error: err.message }, err.status)
      }
      const message = err instanceof Error ? err.message : String(err)
      console.error(`[studio] Unhandled error on ${req.method} ${pathname}:`, err)
      return jsonResponse({ error: message }, 500)
    }
  },
})

let shuttingDownStudio = false
const shutdownStudio = () => {
  if (shuttingDownStudio) return
  shuttingDownStudio = true
  autoSync.stop()
  stopRemotionStudio()
  void stopLocalTtsServerAsync(2000).finally(() => {
    process.exit(0)
  })
}
process.on("SIGINT", shutdownStudio)
process.on("SIGTERM", shutdownStudio)
process.on("exit", () => {
  autoSync.stop()
  stopRemotionStudio()
  stopLocalTtsServer(true)
})

console.log(`
┌─────────────────────────────────────────────────────────────┐
│  CODE-MOTION STUDIO  ·  Broadcast Pipeline & Growth Deck   │
│  http://${server.hostname}:${server.port}                                       │
│  Workspace: ${REPO_ROOT}
└─────────────────────────────────────────────────────────────┘
`)

// Auto-start self-hosted Local TTS with Studio when installed & enabled in Settings
void (async () => {
  try {
    if (process.env.STUDIO_DISABLE_AUTO_LOCAL_TTS === "1") return
    const studioData = loadStudioData(DATA_PATH)
    const { autoStartWithStudio, port } = studioData.settings.localTts
    if (!autoStartWithStudio || !isLocalTtsInstalled(REPO_ROOT)) {
      await getLocalTtsStatus(REPO_ROOT, port)
      return
    }
    const status = await startLocalTtsServer(REPO_ROOT, { port })
    if (status.status === "running") {
      const voicesInfo = status.voices?.length ? ` · voices: ${status.voices.join(", ")}` : ""
      console.log(
        `[local-tts] Ready at ${status.url}${status.external ? " (external)" : " (managed by Studio)"}${voicesInfo}`
      )
    } else if (status.status === "error") {
      console.warn(`[local-tts] Auto-start failed: ${status.error}`)
    }
  } catch (err) {
    console.warn(`[local-tts] Startup check skipped: ${err instanceof Error ? err.message : err}`)
  }
})()

// Start 4-layer background auto-sync (workspace fs.watch + social + credits/tokens + cloud pull)
if (process.env.STUDIO_DISABLE_AUTO_SYNC !== "1") {
  autoSync.start()
}
