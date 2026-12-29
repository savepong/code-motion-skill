import { backfillProjectCostArtifacts, buildCostSummary } from "../lib/cost"
import { scanAllProjects } from "../lib/scanner"
import { slugifyServiceId, syncLiveServiceCredits } from "../lib/services-budget"
import {
  deleteCustomServiceBudget,
  loadStudioData,
  saveStudioData,
  updateCostRates,
  updateServiceBudgetSettings,
  upsertServiceBudgetItem,
  withStudioDataLock,
} from "../lib/store"
import { importLocalAgentSessions } from "../lib/tokens"
import type { CostRates, ServiceBudgetConfig, ServiceBudgetSettings } from "../lib/types"
import {
  buildStatePayload,
  jsonResponse,
  parseJsonBody,
  safeDecodeParam,
  type RouteHandler,
} from "./context"

export const handleBudgetAndCostRoutes: RouteHandler = async (req, url, ctx) => {
  const { pathname } = url

  if (pathname === "/api/cost-rates" && req.method === "PATCH") {
    const body = await parseJsonBody<Partial<CostRates> & { reset?: boolean }>(req)
    const { reset, ...patch } = body
    const nextRates = await withStudioDataLock(ctx.dataPath, () => {
      const studioData = loadStudioData(ctx.dataPath)
      const updated = updateCostRates(studioData, patch, Boolean(reset))
      saveStudioData(ctx.dataPath, studioData)
      return updated
    })
    return jsonResponse({ costRates: nextRates, state: buildStatePayload(ctx) })
  }

  if (pathname === "/api/services/budget" && req.method === "GET") {
    const state = buildStatePayload(ctx)
    return jsonResponse({ serviceBudget: state.serviceBudget })
  }

  if (pathname === "/api/services/budget" && req.method === "PATCH") {
    const body = await parseJsonBody<Partial<ServiceBudgetSettings> & { reset?: boolean }>(req)
    const { reset, ...patch } = body
    await withStudioDataLock(ctx.dataPath, () => {
      const studioData = loadStudioData(ctx.dataPath)
      updateServiceBudgetSettings(studioData, patch, Boolean(reset))
      saveStudioData(ctx.dataPath, studioData)
    })
    const nextState = buildStatePayload(ctx)
    return jsonResponse({ serviceBudget: nextState.serviceBudget, state: nextState })
  }

  if (pathname === "/api/services/budget/service" && req.method === "POST") {
    const body = await parseJsonBody<
      Partial<ServiceBudgetConfig> & {
        topUpCredits?: number
        topUpBudgetUsd?: number
        clearLiveSnapshot?: boolean
      }
    >(req)
    const id = slugifyServiceId(body.id || body.name || "")
    if (!id) {
      return jsonResponse({ error: "Service name or id is required." }, 400)
    }
    const { topUpCredits, topUpBudgetUsd, clearLiveSnapshot, ...rest } = body
    const service = await withStudioDataLock(ctx.dataPath, () => {
      const studioData = loadStudioData(ctx.dataPath)
      const existing = studioData.serviceBudget?.services?.[id]
      const nextPatch: Partial<ServiceBudgetConfig> = { ...rest, id }
      if (typeof topUpCredits === "number" && Number.isFinite(topUpCredits) && topUpCredits !== 0) {
        nextPatch.totalCredits = Math.max(0, (existing?.totalCredits ?? 0) + topUpCredits)
        if (typeof existing?.liveTotalCredits === "number") {
          nextPatch.liveTotalCredits = Math.max(0, existing.liveTotalCredits + topUpCredits)
          nextPatch.liveRemainingCredits = Math.max(
            0,
            (existing.liveRemainingCredits ?? 0) + topUpCredits
          )
        }
      }
      if (
        typeof topUpBudgetUsd === "number" &&
        Number.isFinite(topUpBudgetUsd) &&
        topUpBudgetUsd !== 0
      ) {
        nextPatch.monthlyBudgetUsd = Math.max(0, (existing?.monthlyBudgetUsd ?? 0) + topUpBudgetUsd)
      }
      if (clearLiveSnapshot) {
        nextPatch.liveRemainingCredits = null
        nextPatch.liveUsedCredits = null
        nextPatch.liveTotalCredits = null
      }
      const saved = upsertServiceBudgetItem(studioData, id, nextPatch)
      saveStudioData(ctx.dataPath, studioData)
      return saved
    })
    const nextState = buildStatePayload(ctx)
    return jsonResponse({ service, serviceBudget: nextState.serviceBudget, state: nextState })
  }

  const svcDelMatch = pathname.match(/^\/api\/services\/budget\/service\/([^/]+)$/)
  if (svcDelMatch && req.method === "DELETE") {
    const id = slugifyServiceId(safeDecodeParam(svcDelMatch[1], "service id"))
    const deleted = await withStudioDataLock(ctx.dataPath, () => {
      const studioData = loadStudioData(ctx.dataPath)
      const ok = deleteCustomServiceBudget(studioData, id)
      if (ok) saveStudioData(ctx.dataPath, studioData)
      return ok
    })
    if (!deleted) {
      return jsonResponse(
        { error: "Built-in services cannot be deleted (you can disable or zero them instead)." },
        400
      )
    }
    const nextState = buildStatePayload(ctx)
    return jsonResponse({ serviceBudget: nextState.serviceBudget, state: nextState })
  }

  if (pathname === "/api/services/budget/sync" && req.method === "POST") {
    const results = await syncLiveServiceCredits(ctx.repoRoot)
    await withStudioDataLock(ctx.dataPath, () => {
      const studioData = loadStudioData(ctx.dataPath)
      let changed = false
      for (const r of results) {
        if (r.ok && r.patch) {
          upsertServiceBudgetItem(studioData, r.serviceId, r.patch)
          changed = true
        }
      }
      if (changed) saveStudioData(ctx.dataPath, studioData)
    })
    const nextState = buildStatePayload(ctx)
    return jsonResponse({ results, serviceBudget: nextState.serviceBudget, state: nextState })
  }

  if (pathname === "/api/costs/backfill" && req.method === "POST") {
    const { written, skipped, summary } = await withStudioDataLock(ctx.dataPath, () => {
      const studioData = loadStudioData(ctx.dataPath)
      const projects = scanAllProjects(ctx.repoRoot, studioData)
      const res = backfillProjectCostArtifacts(ctx.repoRoot, projects, studioData.costRates)
      saveStudioData(ctx.dataPath, studioData)
      return { ...res, summary: buildCostSummary(projects) }
    })
    return jsonResponse({
      written,
      skipped,
      summary,
      state: buildStatePayload(ctx),
    })
  }

  if (pathname === "/api/tokens/import" && req.method === "POST") {
    const body = await parseJsonBody<{
      sources?: Array<"claude-code" | "codex">
      dryRun?: boolean
    }>(req, { allowEmpty: true })
    const result = await withStudioDataLock(ctx.dataPath, () => {
      const studioData = loadStudioData(ctx.dataPath)
      const projects = scanAllProjects(ctx.repoRoot, studioData)
      const res = importLocalAgentSessions(ctx.repoRoot, projects, {
        sources: Array.isArray(body.sources) && body.sources.length > 0 ? body.sources : undefined,
        dryRun: Boolean(body.dryRun),
      })
      if (!body.dryRun && res.affectedProjects.length > 0) {
        const refreshed = scanAllProjects(ctx.repoRoot, studioData).filter((p) =>
          res.affectedProjects.includes(p.id)
        )
        backfillProjectCostArtifacts(ctx.repoRoot, refreshed, studioData.costRates)
      }
      return res
    })
    return jsonResponse({ ...result, state: buildStatePayload(ctx) })
  }

  return null
}
