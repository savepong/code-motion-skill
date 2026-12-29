import { existsSync, statSync } from "node:fs"
import { resolve } from "node:path"
import {
  resolveProjectDir,
  syncProjectAssetsToPublic,
} from "../../examples/tutorial/scripts/project-paths"
import { isCloudSyncConfigured, pushCloudSync } from "../lib/cloud-sync"
import { backfillProjectCostArtifacts } from "../lib/cost"
import { listJobs, startEngineJob } from "../lib/jobs"
import { fetchYouTubeVideoStats } from "../lib/metrics"
import { validateStatusTransition } from "../lib/quality-gate"
import { isSafeProjectId, scanAllProjects, slugifyProjectId } from "../lib/scanner"
import {
  isAllowedPublicAssetPath,
  isSafeHttpUrl,
  sanitizeProjectPatch,
} from "../lib/server-helpers"
import {
  deleteDraftProject,
  loadStudioData,
  recordCloudSyncRun,
  saveStudioData,
  upsertPlatformPerformance,
  upsertProjectCost,
  upsertProjectOverride,
  withStudioDataLock,
} from "../lib/store"
import {
  appendProjectTokenEvent,
  removeProjectTokenEvent,
  sanitizeTokenEvent,
} from "../lib/tokens"
import type {
  EngineActionId,
  PlatformCode,
  ProjectCostOverride,
  ReviewChecklist,
  TokenUsageEvent,
  WorkflowStatus,
} from "../lib/types"
import { ALL_PLATFORMS } from "../lib/types"
import {
  buildStatePayload,
  jsonResponse,
  parseJsonBody,
  safeDecodeParam,
  VALID_ACTIONS,
  VALID_LANGS,
  VALID_PRIORITIES,
  VALID_STATUSES,
  VALID_STYLE_IDS,
  type RouteHandler,
} from "./context"

export const handleProjectRoutes: RouteHandler = async (req, url, ctx) => {
  const { pathname } = url

  if (pathname === "/api/projects" && req.method === "POST") {
    const body = await parseJsonBody<{
      id?: string
      title?: string
      topic?: string
      style?: string
      lang?: "en" | "th" | "bilingual"
      series?: string
      episode?: number
      hookText?: string
      notes?: string
      priority?: "high" | "medium" | "low"
      targetDate?: string
      scheduledAt?: string
      scheduledPlatforms?: PlatformCode[]
      scheduleNotes?: string
      targetPlatforms?: PlatformCode[]
      tags?: string[]
      status?: WorkflowStatus
      scaffold?: boolean
    }>(req)

    const title = (body.title || body.topic || "").trim()
    if (!title) {
      return jsonResponse({ error: "Title or topic is required." }, 400)
    }
    const id = body.id?.trim() || slugifyProjectId(title) || `idea-${Date.now()}`
    if (!isSafeProjectId(id)) {
      return jsonResponse(
        { error: `Invalid project id "${id}". Use lowercase letters, numbers, and hyphens.` },
        400
      )
    }
    const style =
      typeof body.style === "string" && body.style.trim() ? body.style.trim() : "tech-glow"
    if (!VALID_STYLE_IDS.has(style)) {
      return jsonResponse({ error: `Unsupported style "${style}".` }, 400)
    }
    const lang = body.lang ?? "en"
    if (!VALID_LANGS.has(lang)) {
      return jsonResponse({ error: "Invalid language (expected en, th, or bilingual)." }, 400)
    }
    const priority = body.priority ?? "medium"
    if (!VALID_PRIORITIES.has(priority)) {
      return jsonResponse({ error: "Invalid priority (expected high, medium, or low)." }, 400)
    }
    let episode: number | undefined
    if (body.episode !== undefined && body.episode !== null && String(body.episode) !== "") {
      const ep = Number(body.episode)
      if (!Number.isFinite(ep) || ep < 0) {
        return jsonResponse({ error: "Invalid episode number." }, 400)
      }
      episode = Math.round(ep)
    }

    const status: WorkflowStatus =
      body.status && VALID_STATUSES.includes(body.status)
        ? body.status
        : body.scaffold
          ? "in-progress"
          : "draft"

    const targetDate =
      typeof body.targetDate === "string" && body.targetDate.trim()
        ? body.targetDate.trim().slice(0, 10)
        : undefined
    if (targetDate && !/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
      return jsonResponse({ error: "Invalid targetDate (expected YYYY-MM-DD)." }, 400)
    }
    const scheduledAt =
      typeof body.scheduledAt === "string" && body.scheduledAt.trim()
        ? body.scheduledAt.trim()
        : undefined
    if (scheduledAt && Number.isNaN(Date.parse(scheduledAt))) {
      return jsonResponse({ error: "Invalid scheduledAt timestamp." }, 400)
    }
    const scheduledPlatforms = Array.isArray(body.scheduledPlatforms)
      ? Array.from(new Set(body.scheduledPlatforms.filter((p) => ALL_PLATFORMS.includes(p))))
      : undefined
    const scheduleNotes =
      typeof body.scheduleNotes === "string" && body.scheduleNotes.trim()
        ? body.scheduleNotes.trim().slice(0, 500)
        : undefined

    await withStudioDataLock(ctx.dataPath, () => {
      const studioData = loadStudioData(ctx.dataPath)
      upsertProjectOverride(studioData, id, {
        title,
        topic: body.topic?.trim() || title,
        status,
        style,
        lang,
        series: body.series?.trim() || undefined,
        episode,
        hookText: body.hookText?.trim() || undefined,
        notes: body.notes?.trim() || "",
        priority,
        targetDate: targetDate ?? (scheduledAt ? scheduledAt.slice(0, 10) : undefined),
        scheduledAt,
        scheduledPlatforms: scheduledPlatforms?.length ? scheduledPlatforms : undefined,
        scheduleNotes,
        targetPlatforms:
          Array.isArray(body.targetPlatforms) && body.targetPlatforms.length > 0
            ? body.targetPlatforms.filter((p) => ALL_PLATFORMS.includes(p))
            : ["yt", "tt", "ig"],
        tags: Array.isArray(body.tags)
          ? body.tags
              .filter((t): t is string => typeof t === "string")
              .map((t) => t.trim())
              .filter(Boolean)
          : [],
        isDraftOnly: !body.scaffold,
      })
      saveStudioData(ctx.dataPath, studioData)
    })

    let job = null
    if (body.scaffold) {
      job = startEngineJob({
        repoRoot: ctx.repoRoot,
        projectId: id,
        action: "generate",
        topic: body.topic?.trim() || title,
        style,
        lang: lang === "th" ? "th" : "en",
        series: body.series?.trim() || undefined,
        episode,
      })
    }

    return jsonResponse({ id, job, state: buildStatePayload(ctx) }, 201)
  }

  const projMatch = pathname.match(/^\/api\/projects\/([^/]+)(?:\/(.+))?$/)
  if (!projMatch) return null

  const projectId = safeDecodeParam(projMatch[1], "project id")
  const sub = projMatch[2]
  if (!isSafeProjectId(projectId)) {
    return jsonResponse({ error: "Invalid project id" }, 400)
  }

  if (!sub && req.method === "PATCH") {
    const body = await parseJsonBody<Record<string, unknown>>(req)
    const validated = sanitizeProjectPatch(body)
    if (!validated.ok) {
      return jsonResponse({ error: validated.error }, 400)
    }
    const gateError = await withStudioDataLock(ctx.dataPath, () => {
      const studioData = loadStudioData(ctx.dataPath)
      if (validated.patch.status === "scheduled") {
        const current = scanAllProjects(ctx.repoRoot, studioData).find((p) => p.id === projectId)
        if (current && current.status === "ready-to-review") {
          const effectiveChecklist: ReviewChecklist = {
            ...current.checklist,
            ...(validated.patch.checklist ?? {}),
          }
          const gateCheck = validateStatusTransition(
            current.status,
            validated.patch.status,
            effectiveChecklist
          )
          if (!gateCheck.ok) {
            return gateCheck
          }
        }
      }
      upsertProjectOverride(studioData, projectId, validated.patch)
      saveStudioData(ctx.dataPath, studioData)
      return null
    })
    if (gateError) {
      return jsonResponse({ error: gateError.error, qualityGate: gateError.gate }, 400)
    }
    return jsonResponse({ state: buildStatePayload(ctx) })
  }

  if (!sub && req.method === "DELETE") {
    const deleted = await withStudioDataLock(ctx.dataPath, () => {
      const studioData = loadStudioData(ctx.dataPath)
      const ok = deleteDraftProject(studioData, projectId)
      if (ok) saveStudioData(ctx.dataPath, studioData)
      return ok
    })
    if (!deleted) {
      return jsonResponse(
        { error: "Only draft-only ideas can be deleted from the UI. Disk projects are protected." },
        400
      )
    }
    return jsonResponse({ state: buildStatePayload(ctx) })
  }

  if (sub === "cost" && req.method === "PATCH") {
    const body = await parseJsonBody<Partial<ProjectCostOverride> & { reset?: boolean }>(req)
    const { reset, ...patch } = body
    await withStudioDataLock(ctx.dataPath, () => {
      const studioData = loadStudioData(ctx.dataPath)
      upsertProjectCost(studioData, projectId, patch, Boolean(reset))
      saveStudioData(ctx.dataPath, studioData)
      const refreshed = scanAllProjects(ctx.repoRoot, studioData).filter((p) => p.id === projectId)
      if (refreshed.length > 0) {
        backfillProjectCostArtifacts(ctx.repoRoot, refreshed, studioData.costRates)
      }
    })
    return jsonResponse({ state: buildStatePayload(ctx) })
  }

  if (sub === "tokens" && req.method === "POST") {
    const body = await parseJsonBody<Partial<TokenUsageEvent>>(req)
    const ev = sanitizeTokenEvent({ ...body, source: body.source ?? "manual" })
    if (ev.inputTokens === 0 && ev.outputTokens === 0 && ev.cachedInputTokens === 0) {
      return jsonResponse({ error: "Enter at least one non-zero token count." }, 400)
    }
    await withStudioDataLock(ctx.dataPath, () => {
      const studioData = loadStudioData(ctx.dataPath)
      const projects = scanAllProjects(ctx.repoRoot, studioData)
      const proj = projects.find((p) => p.id === projectId)
      if (proj?.dirPath && proj.source !== "draft-only") {
        appendProjectTokenEvent(resolve(ctx.repoRoot, proj.dirPath), projectId, ev)
        const refreshed = scanAllProjects(ctx.repoRoot, studioData).filter(
          (p) => p.id === projectId
        )
        if (refreshed.length > 0) {
          backfillProjectCostArtifacts(ctx.repoRoot, refreshed, studioData.costRates)
        }
      } else {
        const existing = studioData.overrides[projectId]?.cost?.tokenEvents ?? []
        upsertProjectCost(studioData, projectId, { tokenEvents: [ev, ...existing] })
        saveStudioData(ctx.dataPath, studioData)
      }
    })
    return jsonResponse({ event: ev, state: buildStatePayload(ctx) }, 201)
  }

  if (sub && sub.startsWith("tokens/") && req.method === "DELETE") {
    const eventId = safeDecodeParam(sub.slice("tokens/".length), "token event id")
    await withStudioDataLock(ctx.dataPath, () => {
      const studioData = loadStudioData(ctx.dataPath)
      const projects = scanAllProjects(ctx.repoRoot, studioData)
      const proj = projects.find((p) => p.id === projectId)
      if (proj?.dirPath && proj.source !== "draft-only") {
        removeProjectTokenEvent(resolve(ctx.repoRoot, proj.dirPath), projectId, eventId)
      }
      const existingOv = studioData.overrides[projectId]?.cost?.tokenEvents
      if (existingOv?.some((e) => e.id === eventId)) {
        upsertProjectCost(studioData, projectId, {
          tokenEvents: existingOv.filter((e) => e.id !== eventId),
        })
        saveStudioData(ctx.dataPath, studioData)
      }
      if (proj?.dirPath && proj.source !== "draft-only") {
        const refreshed = scanAllProjects(ctx.repoRoot, studioData).filter(
          (p) => p.id === projectId
        )
        if (refreshed.length > 0) {
          backfillProjectCostArtifacts(ctx.repoRoot, refreshed, studioData.costRates)
        }
      }
    })
    return jsonResponse({ state: buildStatePayload(ctx) })
  }

  if (sub === "performance" && req.method === "POST") {
    const body = await parseJsonBody<{
      platform: PlatformCode
      url?: string
      externalId?: string
      publishedAt?: string
      views?: number
      likes?: number
      comments?: number
      shares?: number
      saves?: number
      followersGained?: number
      avgWatchPercent?: number
      ctrPercent?: number
      notes?: string
      markPublished?: boolean
    }>(req)
    if (!body.platform || !ALL_PLATFORMS.includes(body.platform)) {
      return jsonResponse({ error: "Valid platform (yt, tt, ig, fb, x, li) is required." }, 400)
    }
    const cleanUrl = body.url?.trim() || undefined
    if (cleanUrl && !isSafeHttpUrl(cleanUrl)) {
      return jsonResponse({ error: "URL must start with http:// or https://." }, 400)
    }
    await withStudioDataLock(ctx.dataPath, () => {
      const studioData = loadStudioData(ctx.dataPath)
      upsertPlatformPerformance(studioData, projectId, body.platform, {
        url: cleanUrl,
        externalId: body.externalId?.trim() || undefined,
        publishedAt: body.publishedAt?.trim() || undefined,
        views: Number(body.views ?? 0),
        likes: Number(body.likes ?? 0),
        comments: Number(body.comments ?? 0),
        shares: Number(body.shares ?? 0),
        saves: Number(body.saves ?? 0),
        followersGained: Number(body.followersGained ?? 0),
        avgWatchPercent:
          body.avgWatchPercent !== undefined && String(body.avgWatchPercent) !== ""
            ? Number(body.avgWatchPercent)
            : undefined,
        ctrPercent:
          body.ctrPercent !== undefined && String(body.ctrPercent) !== ""
            ? Number(body.ctrPercent)
            : undefined,
        notes: body.notes?.trim() || undefined,
        source: "manual",
      })
      if (body.markPublished) {
        upsertProjectOverride(studioData, projectId, { status: "published" })
      }
      saveStudioData(ctx.dataPath, studioData)
    })
    return jsonResponse({ state: buildStatePayload(ctx) })
  }

  if (sub === "sync-youtube" && req.method === "POST") {
    const body = await parseJsonBody<{ urlOrId?: string }>(req, { allowEmpty: true })
    const snapshot = loadStudioData(ctx.dataPath)
    const existingYt = snapshot.overrides[projectId]?.performance?.yt
    const target = body.urlOrId?.trim() || existingYt?.externalId || existingYt?.url
    if (!target) {
      return jsonResponse({ error: "Provide a YouTube URL or 11-character video ID to sync." }, 400)
    }
    const stats = await fetchYouTubeVideoStats(ctx.repoRoot, target)
    await withStudioDataLock(ctx.dataPath, () => {
      const studioData = loadStudioData(ctx.dataPath)
      const latestYt = studioData.overrides[projectId]?.performance?.yt
      upsertPlatformPerformance(studioData, projectId, "yt", {
        url: stats.url,
        externalId: stats.videoId,
        publishedAt: stats.publishedAt ?? latestYt?.publishedAt,
        views: stats.views,
        likes: stats.likes,
        comments: stats.comments,
        shares: latestYt?.shares ?? 0,
        saves: latestYt?.saves ?? 0,
        followersGained: latestYt?.followersGained ?? 0,
        avgWatchPercent: latestYt?.avgWatchPercent,
        ctrPercent: latestYt?.ctrPercent,
        notes: latestYt?.notes,
        source: "youtube-api",
      })
      upsertProjectOverride(studioData, projectId, { status: "published" })
      saveStudioData(ctx.dataPath, studioData)
    })
    return jsonResponse({ synced: stats, state: buildStatePayload(ctx) })
  }

  // POST syncs project assets to examples/tutorial/public/; GET is strictly read-only.
  if (sub === "preview-assets" && (req.method === "GET" || req.method === "POST")) {
    let synced = false
    let bodyFiles: string[] = []
    if (req.method === "POST") {
      const body = await parseJsonBody<{ files?: unknown }>(req, { allowEmpty: true })
      if (Array.isArray(body.files)) {
        bodyFiles = body.files
          .filter((v): v is string => typeof v === "string")
          .map((v) => v.trim())
          .filter(Boolean)
      }
      const projectDir = resolveProjectDir(ctx.tutorialRoot, projectId)
      if (projectDir) {
        syncProjectAssetsToPublic(ctx.tutorialRoot, projectDir)
        synced = true
      }
    }
    const queryFiles = url.searchParams
      .getAll("file")
      .flatMap((v) => v.split(","))
      .map((v) => v.trim())
      .filter(Boolean)
    const defaults = [
      `${projectId}.wav`,
      `${projectId}-vertical.wav`,
      `${projectId}-square.wav`,
      `${projectId}-voice.mp3`,
      `${projectId}-captions.json`,
    ]
    const filesToCheck = Array.from(new Set([...defaults, ...queryFiles, ...bodyFiles]))
    const publicFiles: Record<string, boolean> = {}
    for (const rel of filesToCheck) {
      const clean = rel.replace(/^\/+/, "")
      const full = resolve(ctx.publicDir, clean)
      publicFiles[clean] =
        isAllowedPublicAssetPath(ctx.publicDir, full) &&
        existsSync(full) &&
        statSync(full).isFile()
    }
    return jsonResponse({ projectId, synced, publicFiles })
  }

  if (sub === "actions" && req.method === "POST") {
    const body = await parseJsonBody<{
      action: EngineActionId
      topic?: string
      style?: string
      lang?: string
      series?: string
      episode?: number
    }>(req)
    if (!VALID_ACTIONS.includes(body.action)) {
      return jsonResponse({ error: `Unsupported action: ${body.action}` }, 400)
    }
    let safeStyle: string | undefined
    if (body.style !== undefined) {
      if (typeof body.style !== "string" || !VALID_STYLE_IDS.has(body.style.trim())) {
        return jsonResponse({ error: `Unsupported style: ${String(body.style)}` }, 400)
      }
      safeStyle = body.style.trim()
    }
    let safeEpisode: number | undefined
    if (body.episode !== undefined && body.episode !== null && String(body.episode) !== "") {
      const ep = Number(body.episode)
      if (!Number.isFinite(ep) || ep < 0) {
        return jsonResponse({ error: "Invalid episode number." }, 400)
      }
      safeEpisode = Math.round(ep)
    }
    const studioSnapshot = loadStudioData(ctx.dataPath)
    const remCfg = studioSnapshot.settings.remotion
    const job = startEngineJob({
      repoRoot: ctx.repoRoot,
      projectId,
      action: body.action,
      topic: typeof body.topic === "string" ? body.topic.trim() : undefined,
      style: safeStyle,
      lang: body.lang === "th" ? "th" : body.lang === "en" ? "en" : undefined,
      series: typeof body.series === "string" ? body.series.trim() : undefined,
      episode: safeEpisode,
      normalizeAudio: remCfg.normalizeAudio,
      targetLufs: remCfg.targetLufs,
      onFinished: async (finishedJob) => {
        if (
          finishedJob.exitCode === 0 &&
          (finishedJob.action === "render-vertical" || finishedJob.action === "render-landscape")
        ) {
          const latest = loadStudioData(ctx.dataPath)
          const cloudCfg = latest.settings.cloudSync
          if (cloudCfg.autoSyncAfterRender && isCloudSyncConfigured(ctx.repoRoot, cloudCfg)) {
            finishedJob.logs.push(
              `[Cloud Sync] Auto-pushing "${projectId}" to ${cloudCfg.provider.toUpperCase()}...`
            )
            const syncRes = await pushCloudSync(ctx.repoRoot, cloudCfg, { projectId })
            await withStudioDataLock(ctx.dataPath, () => {
              const fresh = loadStudioData(ctx.dataPath)
              recordCloudSyncRun(fresh, syncRes.entry, syncRes.projectUpdates)
              saveStudioData(ctx.dataPath, fresh)
            })
            finishedJob.logs.push(
              `[Cloud Sync] Uploaded ${syncRes.entry.uploaded} file(s), skipped ${syncRes.entry.skipped}.`
            )
          }
        }
        ctx.autoSync.notifyStateChanged(`job:${finishedJob.action}`)
      },
    })
    return jsonResponse({ job, jobs: listJobs() }, 202)
  }

  return null
}
