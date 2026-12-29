import { buildGrowthReport, runAiGrowthAdvisor } from "../lib/advisor"
import { startEngineJob } from "../lib/jobs"
import { scanAllProjects, slugifyProjectId } from "../lib/scanner"
import { sanitizeIdeaSuggestion } from "../lib/server-helpers"
import {
  loadStudioData,
  saveOrUpdateIdea,
  saveStudioData,
  upsertProjectOverride,
  withStudioDataLock,
} from "../lib/store"
import { ALL_PLATFORMS } from "../lib/types"
import {
  buildStatePayload,
  jsonResponse,
  parseJsonBody,
  VALID_LANGS,
  VALID_STYLE_IDS,
  type RouteHandler,
} from "./context"

export const handleGrowthRoutes: RouteHandler = async (req, url, ctx) => {
  const { pathname } = url

  if (pathname === "/api/ideas/save" && req.method === "POST") {
    const body = await parseJsonBody(req)
    const validated = sanitizeIdeaSuggestion(body)
    if (!validated.ok) return jsonResponse({ error: validated.error }, 400)
    await withStudioDataLock(ctx.dataPath, () => {
      const studioData = loadStudioData(ctx.dataPath)
      saveOrUpdateIdea(studioData, validated.idea)
      saveStudioData(ctx.dataPath, studioData)
    })
    return jsonResponse({ state: buildStatePayload(ctx) })
  }

  if (pathname === "/api/ideas/promote" && req.method === "POST") {
    const body = await parseJsonBody<{ idea?: unknown; scaffold?: boolean }>(req)
    const validated = sanitizeIdeaSuggestion(body.idea)
    if (!validated.ok) return jsonResponse({ error: validated.error }, 400)
    const idea = validated.idea
    const id = slugifyProjectId(idea.title) || `idea-${Date.now()}`
    const safeStyle = idea.style && VALID_STYLE_IDS.has(idea.style) ? idea.style : "tech-glow"
    const safeLang = idea.lang && VALID_LANGS.has(idea.lang) ? idea.lang : "en"

    await withStudioDataLock(ctx.dataPath, () => {
      const studioData = loadStudioData(ctx.dataPath)
      upsertProjectOverride(studioData, id, {
        title: idea.title,
        topic: idea.title,
        status: body.scaffold ? "in-progress" : "draft",
        style: safeStyle,
        lang: safeLang,
        series: idea.series,
        hookText: idea.hook,
        notes: [
          idea.rationale ? `Rationale: ${idea.rationale}` : "",
          idea.followerAngle ? `Follower angle: ${idea.followerAngle}` : "",
          idea.pollPrompt ? `Poll prompt: ${idea.pollPrompt}` : "",
        ]
          .filter(Boolean)
          .join("\n"),
        priority: "high",
        targetPlatforms: idea.platforms?.length
          ? idea.platforms.filter((p) => ALL_PLATFORMS.includes(p))
          : ["yt", "tt", "ig"],
        isDraftOnly: !body.scaffold,
      })
      saveOrUpdateIdea(studioData, { ...idea, promotedProjectId: id })
      saveStudioData(ctx.dataPath, studioData)
    })

    let job = null
    if (body.scaffold) {
      job = startEngineJob({
        repoRoot: ctx.repoRoot,
        projectId: id,
        action: "generate",
        topic: idea.title,
        style: safeStyle,
        lang: safeLang === "th" ? "th" : "en",
        series: idea.series,
      })
    }

    return jsonResponse({ id, job, state: buildStatePayload(ctx) }, 201)
  }

  if (pathname === "/api/advisor/ai" && req.method === "POST") {
    const body = await parseJsonBody<{ focus?: string }>(req, { allowEmpty: true })
    const snapshot = loadStudioData(ctx.dataPath)
    const projects = scanAllProjects(ctx.repoRoot, snapshot)
    const report = buildGrowthReport(ctx.repoRoot, projects, snapshot)
    const result = await runAiGrowthAdvisor(
      ctx.repoRoot,
      projects,
      report,
      body.focus?.trim() || "Grow followers fastest across YouTube Shorts, TikTok, and Instagram Reels"
    )
    await withStudioDataLock(ctx.dataPath, () => {
      const studioData = loadStudioData(ctx.dataPath)
      studioData.aiAdviceHistory.unshift({
        at: new Date().toISOString(),
        provider: result.provider,
        focus: body.focus?.trim() || "Follower Growth",
        summary: result.summary,
        ideas: result.ideas,
        followerTactics: result.followerTactics,
      })
      studioData.aiAdviceHistory = studioData.aiAdviceHistory.slice(0, 12)
      for (const idea of result.ideas) {
        saveOrUpdateIdea(studioData, idea)
      }
      saveStudioData(ctx.dataPath, studioData)
    })
    return jsonResponse({ result, state: buildStatePayload(ctx) })
  }

  return null
}
