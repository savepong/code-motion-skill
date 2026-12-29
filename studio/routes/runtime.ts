import { listJobs } from "../lib/jobs"
import {
  getRemotionStudioStatus,
  startRemotionStudio,
  stopRemotionStudio,
} from "../lib/remotion-studio"
import { loadStudioData } from "../lib/store"
import { buildStatePayload, jsonResponse, parseJsonBody, type RouteHandler } from "./context"

export const handleRuntimeRoutes: RouteHandler = async (req, url, ctx) => {
  const { pathname } = url

  if (pathname === "/api/state" && req.method === "GET") {
    return jsonResponse(buildStatePayload(ctx))
  }

  if (pathname === "/api/events" && req.method === "GET") {
    return ctx.eventBus.createSseResponse(req)
  }

  if (pathname === "/api/auto-sync/status" && req.method === "GET") {
    return jsonResponse({ autoSync: ctx.autoSync.getStatus() })
  }

  if (pathname === "/api/jobs" && req.method === "GET") {
    return jsonResponse({ jobs: listJobs() })
  }

  if (pathname === "/api/remotion-studio" && req.method === "GET") {
    return jsonResponse({ remotionStudio: await getRemotionStudioStatus() })
  }

  if (pathname === "/api/remotion-studio/start" && req.method === "POST") {
    const body = await parseJsonBody<{ port?: number }>(req, { allowEmpty: true })
    const studioData = loadStudioData(ctx.dataPath)
    const remotionStudio = await startRemotionStudio(ctx.repoRoot, {
      port: typeof body.port === "number" ? body.port : studioData.settings.remotion.studioPort,
    })
    return jsonResponse({ remotionStudio })
  }

  if (pathname === "/api/remotion-studio/stop" && req.method === "POST") {
    const remotionStudio = stopRemotionStudio()
    return jsonResponse({ remotionStudio })
  }

  return null
}
