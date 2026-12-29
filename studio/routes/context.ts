import { statSync } from "node:fs"
import { extname } from "node:path"
import { buildGrowthReport } from "../lib/advisor"
import type { StudioAutoSyncController, StudioEventBus } from "../lib/auto-sync"
import { buildCloudSyncStatusPayload, buildIntegrationChecks } from "../lib/cloud-sync"
import { listJobs } from "../lib/jobs"
import { getLocalTtsStatusSync } from "../lib/local-tts"
import { getContentType } from "../lib/mime"
import { getRemotionStudioStatusSync } from "../lib/remotion-studio"
import { scanAllProjects, STYLE_LIST } from "../lib/scanner"
import { parseByteRange, VALID_WORKFLOW_STATUSES } from "../lib/server-helpers"
import { buildServiceBudgetSummary } from "../lib/services-budget"
import { getAllChannelSyncStates, mergeChannelSyncResult } from "../lib/social-sync"
import { loadStudioData } from "../lib/store"
import type { EngineActionId, WorkflowStatus } from "../lib/types"
import { normalizeYouTubeHandle } from "../lib/youtube"
import { summarizeYouTubeChannels } from "../lib/youtube-channels"

export interface StudioContext {
  studioDir: string
  repoRoot: string
  tutorialRoot: string
  publicDir: string
  fontsDir: string
  dataPath: string
  host: string
  port: number
  getClientJs: () => Promise<string>
  getTikTokRedirectUri: () => string
  getGoogleDriveRedirectUri: () => string
  getMetaRedirectUri: () => string
  eventBus: StudioEventBus
  autoSync: StudioAutoSyncController
}

export type RouteHandler = (
  req: Request,
  url: URL,
  ctx: StudioContext
) => Promise<Response | null> | Response | null

export const VALID_STYLE_IDS = new Set(STYLE_LIST.map((s) => s.id))
export const VALID_LANGS = new Set(["en", "th", "bilingual"])
export const VALID_PRIORITIES = new Set(["high", "medium", "low"])
export const VALID_STATUSES: WorkflowStatus[] = VALID_WORKFLOW_STATUSES
export const VALID_ACTIONS: EngineActionId[] = [
  "render-vertical",
  "render-landscape",
  "render-audio",
  "stills",
  "lint-stills",
  "thumbnail",
  "voiceover",
  "captions",
  "tiktok-kit",
  "tiktok-inbox",
  "schedule-dry-run",
  "generate",
]

export class BadRequestError extends Error {
  readonly status: number
  constructor(message: string, status = 400) {
    super(message)
    this.name = "BadRequestError"
    this.status = status
  }
}

export function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  })
}

export function htmlResponse(html: string, status = 200): Response {
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  })
}

export async function parseJsonBody<T = Record<string, unknown>>(
  req: Request,
  options?: { allowEmpty?: boolean }
): Promise<T> {
  const raw = await req.text()
  if (!raw.trim()) {
    if (options?.allowEmpty) return {} as T
    throw new BadRequestError("Request body must be valid JSON.")
  }
  try {
    return JSON.parse(raw) as T
  } catch {
    throw new BadRequestError("Malformed JSON request body.")
  }
}

export function safeDecodeParam(raw: string, label = "parameter"): string {
  try {
    return decodeURIComponent(raw)
  } catch {
    throw new BadRequestError(`Invalid ${label} encoding.`)
  }
}

export function streamFileWithRange(
  req: Request,
  fullPath: string,
  options?: {
    contentType?: string
    cacheControl?: string
    allowHtmlSandbox?: boolean
  }
): Response {
  const st = statSync(fullPath)
  if (!st.isFile()) return new Response("Not found", { status: 404 })

  const contentType = options?.contentType ?? getContentType(fullPath)
  const ext = extname(fullPath).toLowerCase()
  const securityHeaders: Record<string, string> = {
    "X-Content-Type-Options": "nosniff",
  }
  if (options?.allowHtmlSandbox && ext === ".html") {
    securityHeaders["Content-Security-Policy"] = "sandbox allow-scripts"
  } else if (ext === ".svg") {
    securityHeaders["Content-Security-Policy"] = "sandbox"
  }

  const size = st.size
  const cacheControl =
    options?.cacheControl ?? (contentType.startsWith("font/") ? "public, max-age=86400" : "no-store")

  if (req.method === "HEAD") {
    return new Response(null, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Accept-Ranges": "bytes",
        "Content-Length": String(size),
        "Cache-Control": cacheControl,
        ...securityHeaders,
      },
    })
  }

  const rangeHeader = req.headers.get("range")
  const file = Bun.file(fullPath)
  if (rangeHeader) {
    const parsed = parseByteRange(rangeHeader, size)
    if (parsed) {
      if (!parsed.ok) {
        return new Response(null, {
          status: 416,
          headers: { "Content-Range": `bytes */${size}` },
        })
      }
      const { start, end } = parsed
      return new Response(file.slice(start, end + 1), {
        status: 206,
        headers: {
          "Content-Type": contentType,
          "Content-Range": `bytes ${start}-${end}/${size}`,
          "Accept-Ranges": "bytes",
          "Content-Length": String(end - start + 1),
          "Cache-Control": cacheControl,
          ...securityHeaders,
        },
      })
    }
  }

  return new Response(file, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Accept-Ranges": "bytes",
      "Content-Length": String(size),
      "Cache-Control": cacheControl,
      ...securityHeaders,
    },
  })
}

export function buildStatePayload(ctx: StudioContext) {
  const studioData = loadStudioData(ctx.dataPath)
  const projects = scanAllProjects(ctx.repoRoot, studioData)
  const growth = buildGrowthReport(ctx.repoRoot, projects, studioData)
  const channels = getAllChannelSyncStates(ctx.repoRoot, studioData)
  const serviceBudget = buildServiceBudgetSummary(
    ctx.repoRoot,
    projects,
    growth.costSummary,
    studioData.costRates,
    studioData.serviceBudget
  )
  const defaultYt = normalizeYouTubeHandle(
    process.env.REMOTION_YOUTUBE_URL || process.env.REMOTION_YOUTUBE_HANDLE || ""
  )
  return {
    projects,
    growth,
    styles: STYLE_LIST,
    jobs: listJobs(),
    remotionStudio: getRemotionStudioStatusSync(),
    localTts: getLocalTtsStatusSync(ctx.repoRoot, studioData.settings.localTts.port),
    goals: studioData.channelGoals,
    settings: studioData.settings,
    cloudSync: buildCloudSyncStatusPayload(
      ctx.repoRoot,
      studioData,
      ctx.getGoogleDriveRedirectUri()
    ),
    integrations: buildIntegrationChecks(ctx.repoRoot, studioData),
    costRates: studioData.costRates,
    serviceBudget,
    channels,
    youtubeChannels: summarizeYouTubeChannels(ctx.repoRoot, studioData),
    youtubeSync: studioData.youtubeSync ?? {
      handle: defaultYt.handle,
      channelUrl: defaultYt.channelUrl,
      videos: [],
      subscriberHistory: [],
    },
    aiAdviceHistory: studioData.aiAdviceHistory.slice(0, 8),
    autoSync: ctx.autoSync.getStatus(),
  }
}

export { mergeChannelSyncResult }
