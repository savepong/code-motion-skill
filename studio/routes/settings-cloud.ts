import {
  buildCloudSyncStatusPayload,
  buildIntegrationChecks,
  pullCloudSync,
  pushCloudSync,
  saveCloudSecrets,
  saveGoogleDriveClientCredentials,
  testCloudStorageConnection,
} from "../lib/cloud-sync"
import { isSafeProjectId } from "../lib/scanner"
import { sanitizeGoalsPatch } from "../lib/server-helpers"
import {
  loadStudioData,
  recordCloudSyncRun,
  sanitizeCloudSyncConfig,
  saveStudioData,
  updateStudioSettings,
  withStudioDataLock,
} from "../lib/store"
import type { CloudSyncConfig, StudioSettings } from "../lib/types"
import { buildStatePayload, jsonResponse, parseJsonBody, type RouteHandler } from "./context"

export const handleSettingsAndCloudRoutes: RouteHandler = async (req, url, ctx) => {
  const { pathname } = url

  if (pathname === "/api/settings" && req.method === "GET") {
    const studioData = loadStudioData(ctx.dataPath)
    return jsonResponse({
      settings: studioData.settings,
      goals: studioData.channelGoals,
      cloudSync: buildCloudSyncStatusPayload(
        ctx.repoRoot,
        studioData,
        ctx.getGoogleDriveRedirectUri()
      ),
      integrations: buildIntegrationChecks(ctx.repoRoot, studioData),
    })
  }

  if (pathname === "/api/settings" && req.method === "PATCH") {
    const body = await parseJsonBody<{
      general?: Partial<StudioSettings["general"]>
      remotion?: Partial<StudioSettings["remotion"]>
      localTts?: Partial<StudioSettings["localTts"]>
      cloudSync?: Partial<CloudSyncConfig>
      goals?: Record<string, unknown>
      cloudCredentials?: { accessKeyId?: string; secretAccessKey?: string; clear?: boolean }
      googleDriveCredentials?: { clientId?: string; clientSecret?: string; clear?: boolean }
      reset?: boolean
    }>(req, { allowEmpty: true })

    let validatedGoals: Partial<typeof body.goals> | undefined
    if (body.goals) {
      const check = sanitizeGoalsPatch(body.goals)
      if (!check.ok) {
        return jsonResponse({ error: check.error }, 400)
      }
      validatedGoals = check.patch
    }

    await withStudioDataLock(ctx.dataPath, () => {
      if (body.cloudCredentials) {
        saveCloudSecrets(ctx.repoRoot, body.cloudCredentials)
      }
      if (body.googleDriveCredentials) {
        saveGoogleDriveClientCredentials(ctx.repoRoot, body.googleDriveCredentials)
      }
      const studioData = loadStudioData(ctx.dataPath)
      if (body.reset || body.general || body.remotion || body.localTts || body.cloudSync) {
        updateStudioSettings(
          studioData,
          {
            general: body.general,
            remotion: body.remotion,
            localTts: body.localTts,
            cloudSync: body.cloudSync,
          },
          Boolean(body.reset)
        )
      }
      if (validatedGoals) {
        studioData.channelGoals = {
          ...studioData.channelGoals,
          ...validatedGoals,
        }
      }
      saveStudioData(ctx.dataPath, studioData)
    })

    const nextState = buildStatePayload(ctx)
    return jsonResponse({
      settings: nextState.settings,
      goals: nextState.goals,
      cloudSync: nextState.cloudSync,
      integrations: nextState.integrations,
      state: nextState,
    })
  }

  if (pathname === "/api/goals" && req.method === "PATCH") {
    const body = await parseJsonBody(req)
    const validated = sanitizeGoalsPatch(body)
    if (!validated.ok) {
      return jsonResponse({ error: validated.error }, 400)
    }
    const goals = await withStudioDataLock(ctx.dataPath, () => {
      const studioData = loadStudioData(ctx.dataPath)
      studioData.channelGoals = {
        ...studioData.channelGoals,
        ...validated.patch,
      }
      saveStudioData(ctx.dataPath, studioData)
      return studioData.channelGoals
    })
    return jsonResponse({ goals })
  }

  if (pathname === "/api/cloud-sync/status" && req.method === "GET") {
    const studioData = loadStudioData(ctx.dataPath)
    return jsonResponse({
      cloudSync: buildCloudSyncStatusPayload(
        ctx.repoRoot,
        studioData,
        ctx.getGoogleDriveRedirectUri()
      ),
      config: studioData.settings.cloudSync,
    })
  }

  if (pathname === "/api/cloud-sync/test" && req.method === "POST") {
    const body = await parseJsonBody<{ config?: Partial<CloudSyncConfig> }>(req, {
      allowEmpty: true,
    })
    const studioData = loadStudioData(ctx.dataPath)
    const savedConfig = studioData.settings.cloudSync
    const testConfig = body.config
      ? sanitizeCloudSyncConfig({ ...savedConfig, ...body.config })
      : savedConfig
    const result = await testCloudStorageConnection(ctx.repoRoot, testConfig, {
      savedConfig,
    })
    return jsonResponse({ result })
  }

  if (pathname === "/api/cloud-sync/push" && req.method === "POST") {
    const body = await parseJsonBody<{ projectId?: string; dryRun?: boolean }>(req, {
      allowEmpty: true,
    })
    let targetProjectId: string | undefined
    if (body.projectId !== undefined && body.projectId !== null && String(body.projectId).trim()) {
      const id = String(body.projectId).trim()
      if (!isSafeProjectId(id)) {
        return jsonResponse({ error: "Invalid project id for cloud sync." }, 400)
      }
      targetProjectId = id
    }
    const snapshot = loadStudioData(ctx.dataPath)
    const result = await pushCloudSync(ctx.repoRoot, snapshot.settings.cloudSync, {
      projectId: targetProjectId,
      dryRun: Boolean(body.dryRun),
    })
    if (!body.dryRun) {
      await withStudioDataLock(ctx.dataPath, () => {
        const latest = loadStudioData(ctx.dataPath)
        recordCloudSyncRun(latest, result.entry, result.projectUpdates)
        saveStudioData(ctx.dataPath, latest)
      })
    }
    return jsonResponse({ result, state: buildStatePayload(ctx) })
  }

  if (pathname === "/api/cloud-sync/pull" && req.method === "POST") {
    const body = await parseJsonBody<{ projectId?: string; dryRun?: boolean }>(req, {
      allowEmpty: true,
    })
    let targetProjectId: string | undefined
    if (body.projectId !== undefined && body.projectId !== null && String(body.projectId).trim()) {
      const id = String(body.projectId).trim()
      if (!isSafeProjectId(id)) {
        return jsonResponse({ error: "Invalid project id for cloud sync." }, 400)
      }
      targetProjectId = id
    }
    const result = await withStudioDataLock(ctx.dataPath, async () => {
      const snapshot = loadStudioData(ctx.dataPath)
      const res = await pullCloudSync(ctx.repoRoot, snapshot.settings.cloudSync, {
        projectId: targetProjectId,
        dryRun: Boolean(body.dryRun),
      })
      if (!body.dryRun) {
        const reloaded = loadStudioData(ctx.dataPath)
        reloaded.settings.cloudSync = snapshot.settings.cloudSync
        recordCloudSyncRun(reloaded, res.entry)
        saveStudioData(ctx.dataPath, reloaded)
      }
      return res
    })
    return jsonResponse({ result, state: buildStatePayload(ctx) })
  }

  return null
}
