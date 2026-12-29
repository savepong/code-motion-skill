// bun run pipeline [options]
// End-to-end autonomous video generation & multi-platform social submission pipeline with persistent state tracking.
// Stages: Topic Queue -> Generate Project -> Voiceover & Captions -> Lint Stills -> Render -> Thumbnail -> Social Manifest -> Auto-Submit (YT, IG, TT, X, LI, FB)
import { spawn } from "node:child_process"
import { existsSync } from "node:fs"
import { join } from "node:path"
import { type GeneratorProvider, generateProject, slugifyTopic } from "./generate-project"
import {
  type AudienceRegion,
  formatSchedulePlanTable,
  parseAudienceRegion,
  resolveSchedulePlan,
} from "./optimal-schedule"
import {
  type AspectMode,
  aspectTargets,
  auditPipelineEnv,
  computeStaggeredSchedule,
  getOrCreateProjectState,
  loadPipelineState,
  loadQueueFile,
  type QueueItem,
  recordStep,
  recordUpload,
  runLintGate,
  savePipelineState,
  shouldRunStep,
  shouldUploadPlatform,
} from "./pipeline-lib"
import { resolveProjectDir } from "./project-paths"
import {
  buildPlatformArgs,
  detectProjectLanguage,
  PLATFORM_META,
  type PlatformCode,
  resolveTargetPlatforms,
  runChildUploader,
} from "./schedule-social"
import { loadSocialEnv, parseArgs } from "./social-utils"

const tutorialRoot = join(import.meta.dir, "..")
const repoRoot = join(tutorialRoot, "..", "..")
loadSocialEnv(tutorialRoot)

const DEFAULT_QUEUE_PATH = join(repoRoot, "projects", "queue.json")
const DEFAULT_STATE_PATH = join(repoRoot, "projects", ".pipeline-state.json")

async function runBunScript(scriptRelPath: string, args: string[]): Promise<{ ok: boolean; code: number }> {
  return new Promise((resolve) => {
    const fullPath = join(tutorialRoot, "scripts", scriptRelPath)
    console.log(`\n▶️ [Pipeline] bun run ${scriptRelPath} ${args.join(" ")}`)
    const child = spawn("bun", ["run", fullPath, ...args], {
      cwd: tutorialRoot,
      stdio: "inherit",
    })
    child.on("close", (code) => resolve({ ok: code === 0, code: code ?? 1 }))
  })
}

function printHelp() {
  console.log(`
Usage: bun run pipeline [options]

Input Modes (pick one):
  --topic "<topic>"            Generate & run pipeline for a single ad-hoc topic
  --project <projectId>        Run build/verify/submit pipeline for an existing project
  --queue <path>               Process a JSON topic queue (default: projects/queue.json)
  --status                     Show current pipeline state & per-platform upload dashboard
  --check-env                  Audit all platform API credentials, AI keys, and TTS setup

Pipeline Controls:
  --platforms <list>           yt,ig,tt,x,li,fb or all (default: yt,ig,tt,x,li + fb if configured)
  --aspect <mode>              9:16 | 16:9 | both (default: both)
  --style <name>               Visual style for --topic (tech-glow, wireframe, flat-science, etc.)
  --lang <en|th>               Narration & social copy language
  --voice-engine <name>        TTS engine override (edge | local | creator | paxa | elevenlabs | gemini | gcp | openai | say)
  --provider <name>            auto | aipass | gemini | anthropic | openai | template (default: auto)
  --schedule <ISO|auto|daily>  Base ISO schedule time (e.g. "2026-12-10T15:00:00Z"), "auto" to pick
                               each platform's optimal global/regional peak UTC slot automatically,
                               OR "daily" to release item N on day N at one fixed time on all platforms
  --at <HH:MM>                 Local time for --schedule daily (default: 19:30)
  --tz <zone>                  Fixed zone for --schedule daily: ICT | UTC | +07:00 (default: ICT)
  --audience <region>          Target audience for --schedule auto: auto | global | th | us | eu
                               (default: auto -> Thai slots for Thai content, Global slots for English)
  --stagger-hours <N>          Hours between queued items when --schedule is set (default: 24)
  --limit <N>                  Max queue items to process in this run
  --state <path>               Custom state file path (default: projects/.pipeline-state.json)

Safety & Resume Flags:
  --dry-run                    Validate everything & preview uploads with zero network writes
  --publish                    Publish LIVE on target platforms (default is SAFE MODE: private/scheduled/draft)
  --force                      Re-run completed build steps and re-submit already-uploaded platforms
  --retry-failed               Retry any previously failed steps/uploads
  --continue-on-error          Keep processing remaining queue items/platforms if one fails
  --skip-generate              Skip project code generation step
  --skip-voice                 Skip voiceover & captions step
  --skip-lint                  Skip lint-stills verification gate
  --skip-render                Skip video rendering step
  --skip-thumbnail             Skip thumbnail/cover generation step
  --skip-upload                Stop after build/render/social manifest (do not submit)

Examples:
  bun run pipeline --check-env
  bun run pipeline --status
  bun run pipeline --topic "Why GPS Needs Einstein's Relativity" --style flat-science --schedule auto --dry-run
  bun run pipeline --project knight-capital-bug-v2 --platforms yt,ig,tt,x,li --schedule auto --audience global --dry-run
  bun run pipeline --queue projects/queue.json --limit 2 --schedule auto --stagger-hours 24
  bun run pipeline --queue projects/queue.json --schedule daily --at 19:30 --tz ICT --dry-run
`)
}

function printEnvAudit() {
  const rows = auditPipelineEnv(tutorialRoot)
  console.log(`\n====================================================================`)
  console.log(`🔑 CODE-MOTION AUTOMATION PIPELINE — ENVIRONMENT READINESS`)
  console.log(`====================================================================`)
  for (const row of rows) {
    const icon = row.configured ? "✅" : "⚠️"
    console.log(`${icon} ${row.service.padEnd(32)} ${row.detail}`)
  }
  console.log(`====================================================================\n`)
}

function printStatusDashboard(statePath: string) {
  const state = loadPipelineState(statePath)
  const entries = Object.values(state.projects)
  console.log(`\n====================================================================`)
  console.log(`📊 PIPELINE STATE DASHBOARD (${statePath})`)
  console.log(`====================================================================`)
  if (entries.length === 0) {
    console.log(`No pipeline runs recorded yet.`)
    console.log(`Run: bun run pipeline --topic "Your Topic" --dry-run`)
    console.log(`====================================================================\n`)
    return
  }

  for (const proj of entries) {
    const stepSummary = (["generate", "voiceover", "captions", "lint", "render", "thumbnail", "social"] as const)
      .map((s) => {
        const st = proj.steps[s]?.status
        const mark = st === "done" ? "✓" : st === "failed" ? "✗" : st === "skipped" ? "–" : "·"
        return `${s}:${mark}`
      })
      .join(" ")

    const uploadSummary = (["yt", "ig", "tt", "x", "li", "fb"] as PlatformCode[])
      .filter((p) => proj.uploads[p])
      .map((p) => `${p.toUpperCase()}=${proj.uploads[p]!.status}`)
      .join(" | ")

    console.log(`\n• ${proj.id}${proj.topic ? ` — "${proj.topic}"` : ""}`)
    console.log(`  Steps:   ${stepSummary}`)
    console.log(`  Uploads: ${uploadSummary || "(none yet)"}`)
    console.log(`  Updated: ${proj.updatedAt}`)
  }
  console.log(`\n====================================================================\n`)
}

async function processQueueItem(
  item: QueueItem,
  itemIndex: number,
  scheduleOpts: { staggerDays: number; at?: string; tz?: string },
  statePath: string,
  state: ReturnType<typeof loadPipelineState>,
  opts: {
    dryRun: boolean
    publish: boolean
    force: boolean
    retryFailed: boolean
    continueOnError: boolean
    skipGenerate: boolean
    skipVoice: boolean
    skipLint: boolean
    skipRender: boolean
    skipThumbnail: boolean
    skipUpload: boolean
    exportKit: boolean
    inbox: boolean
  }
): Promise<boolean> {
  const id = item.id
  getOrCreateProjectState(state, id, item.topic)

  const inferredLang: "en" | "th" =
    item.lang ??
    (item.topic && /[\u0E00-\u0E7F]/.test(item.topic) ? "th" : detectProjectLanguage(tutorialRoot, id))
  const resolvedPlan = resolveSchedulePlan(item.scheduleAt, item.platforms, {
    audience: item.audience,
    contentLang: inferredLang,
    at: scheduleOpts.at,
    tz: scheduleOpts.tz,
    dayOffset: itemIndex * scheduleOpts.staggerDays,
  })
  const autoPlan = resolvedPlan?.plan ?? null

  console.log(`\n====================================================================`)
  console.log(`🎬 PIPELINE ITEM: ${id}`)
  if (item.topic) console.log(`   Topic:     ${item.topic}`)
  console.log(`   Aspect:    ${item.aspect}`)
  console.log(`   Platforms: ${item.platforms.map((p) => PLATFORM_META[p].label).join(", ")}`)
  console.log(`   Mode:      ${opts.dryRun ? "DRY RUN" : opts.publish ? "LIVE PUBLISH (--publish)" : "SAFE MODE (private/scheduled/draft)"}`)
  if (resolvedPlan) {
    console.log(`   Schedule:  ${resolvedPlan.title}`)
  } else if (item.scheduleAt) {
    console.log(`   Schedule:  ${item.scheduleAt}`)
  }
  console.log(`====================================================================`)
  if (resolvedPlan) {
    console.log(formatSchedulePlanTable(resolvedPlan.plan, PLATFORM_META, resolvedPlan.title))
  }

  // 1. Generate project code if needed
  const existingDir = resolveProjectDir(tutorialRoot, id)
  if (!opts.skipGenerate && item.topic && (!existingDir || opts.force)) {
    if (shouldRunStep(state, id, "generate", { force: opts.force })) {
      if (opts.dryRun && !existingDir) {
        console.log(`🔍 [DRY RUN] Would generate projects/${id}/ (style=${item.style}, provider=${item.provider})`)
        recordStep(state, id, "generate", "skipped", "dry-run")
      } else {
        try {
          const res = await generateProject(
            repoRoot,
            {
              topic: item.topic,
              id,
              style: item.style,
              lang: item.lang,
              voiceEngine: item.voiceEngine,
              facts: item.facts,
              tags: item.tags,
              series: item.series,
              episode: item.episode,
              nextTitle: item.nextTitle,
              pollQuestion: item.pollQuestion,
              pollOptions: item.pollOptions,
              provider: item.provider,
            },
            { force: opts.force }
          )
          recordStep(state, id, "generate", "done", `provider=${res.providerUsed}, style=${res.blueprint.style}`)
          savePipelineState(statePath, state)
          console.log(`✅ [Generate] Created projects/${res.id}/ via ${res.providerUsed}`)
        } catch (err) {
          recordStep(state, id, "generate", "failed", err instanceof Error ? err.message : String(err))
          savePipelineState(statePath, state)
          throw err
        }
      }
    }
  } else {
    console.log(`⏭️ [Generate] Using existing project ${id}`)
  }

  // If dry-run for a brand-new ungenerated topic, stop after previewing planned steps
  const projectDir = resolveProjectDir(tutorialRoot, id)
  if (!projectDir && opts.dryRun) {
    console.log(`🔍 [DRY RUN] Planned stages for "${id}":`)
    console.log(`   1. generate-project (${item.style}, ${item.provider})`)
    console.log(`   2. voiceover-beats + captions (.srt)`)
    console.log(`   3. lint-stills (${item.aspect})`)
    console.log(`   4. render (${item.aspect}, -14 LUFS loudness polish)`)
    console.log(`   5. thumbnail (16:9 thumb + 9:16 cover)`)
    console.log(`   6. social manifest`)
    console.log(`   7. submit -> ${item.platforms.map((p) => PLATFORM_META[p].label).join(", ")}`)
    return true
  }

  // 2. Voiceover + Captions
  if (!opts.skipVoice) {
    const narrationExists = Boolean(projectDir && existsSync(join(projectDir, "narration.json")))
    if (narrationExists && shouldRunStep(state, id, "voiceover", { force: opts.force })) {
      if (opts.dryRun) {
        console.log(`🔍 [DRY RUN] Would run voiceover-beats + captions for ${id}`)
      } else {
        const voArgs = [id, ...(item.voiceEngine ? ["--engine", item.voiceEngine] : [])]
        const vo = await runBunScript("voiceover-beats.ts", voArgs)
        recordStep(state, id, "voiceover", vo.ok ? "done" : "failed")
        savePipelineState(statePath, state)
        if (!vo.ok) return false

        const cap = await runBunScript("captions.ts", [id])
        recordStep(state, id, "captions", cap.ok ? "done" : "failed")
        savePipelineState(statePath, state)
        if (!cap.ok) return false
      }
    }
  }

  // 3. Lint Stills Gate
  if (!opts.skipLint && shouldRunStep(state, id, "lint", { force: opts.force })) {
    if (opts.dryRun) {
      console.log(`🔍 [DRY RUN] Would run lint-stills ${aspectTargets(id, item.aspect).join(", ")}`)
    } else {
      const lint = await runLintGate(id, item.aspect, (target) => runBunScript("lint-stills.ts", [target]))
      recordStep(
        state,
        id,
        "lint",
        lint.ok ? "done" : "failed",
        lint.ok ? `targets=${lint.targets.join(",")}` : `failed=${lint.failed.join(",")}`
      )
      savePipelineState(statePath, state)
      if (!lint.ok) {
        console.error(`❌ [Lint] Visual lint gate failed for ${lint.failed.join(", ")}. Fix layout errors before rendering.`)
        return false
      }
    }
  }

  // 4. Render MP4(s)
  if (!opts.skipRender && shouldRunStep(state, id, "render", { force: opts.force })) {
    const renderTargets = aspectTargets(id, item.aspect)
    if (opts.dryRun) {
      console.log(`🔍 [DRY RUN] Would render: ${renderTargets.join(", ")}`)
    } else {
      for (const target of renderTargets) {
        const ren = await runBunScript("render.ts", [target])
        if (!ren.ok) {
          recordStep(state, id, "render", "failed", `failed=${target}`)
          savePipelineState(statePath, state)
          return false
        }
      }
      recordStep(state, id, "render", "done", `targets=${renderTargets.join(",")}`)
      savePipelineState(statePath, state)
    }
  }

  // 5. Thumbnail + 9:16 Cover
  if (!opts.skipThumbnail && shouldRunStep(state, id, "thumbnail", { force: opts.force })) {
    if (opts.dryRun) {
      console.log(`🔍 [DRY RUN] Would render 16:9 thumbnail + 9:16 cover for ${id}`)
    } else {
      const thumbArgs = [id, ...(item.episode ? ["--badge", `EP.${String(item.episode).padStart(2, "0")}`] : [])]
      const th = await runBunScript("thumbnail.ts", thumbArgs)
      recordStep(state, id, "thumbnail", th.ok ? "done" : "failed")
      savePipelineState(statePath, state)
      if (!th.ok) return false
    }
  }

  // 6. Social Manifest (.social.json)
  if (!opts.skipVoice && projectDir && existsSync(join(projectDir, "narration.json"))) {
    if (shouldRunStep(state, id, "social", { force: opts.force }) && !opts.dryRun) {
      const soc = await runBunScript("social.ts", [id])
      recordStep(state, id, "social", soc.ok ? "done" : "failed")
      savePipelineState(statePath, state)
    }
  }

  // 6b. Pre-flight Platform Policy Guardrails (non-blocking for warnings; blocks on cross-channel duplicates / errors)
  const policyPlatforms = item.platforms.filter((p) => p === "yt" || p === "tt" || p === "ig" || p === "fb")
  if (policyPlatforms.length > 0 && projectDir) {
    const policyArgs = [
      id,
      "--platforms",
      policyPlatforms.join(","),
      ...(item.aspect === "16:9" ? ["--landscape"] : []),
    ]
    const pol = await runBunScript("lint-policy.ts", policyArgs)
    if (!pol.ok && !opts.dryRun && !opts.force) {
      console.error(
        `❌ [Policy] Platform policy guardrails (${policyPlatforms.join(",")}) blocked "${id}". Fix or re-run with --force.`
      )
      return false
    }
  }

  // 7. Auto-Submit to Each Target Platform (idempotent, state-tracked per platform)
  if (opts.skipUpload) {
    console.log(`⏭️ [Upload] Skipped (--skip-upload).`)
    return true
  }

  let allUploadsOk = true
  for (const platform of item.platforms) {
    const check = shouldUploadPlatform(state, id, platform, {
      force: opts.force,
      publish: opts.publish,
      dryRun: opts.dryRun,
      retryFailed: opts.retryFailed,
    })
    const label = PLATFORM_META[platform].label
    if (!check.run) {
      console.log(`⏭️ [${label}] Skipping (${check.reason}). Pass --force to re-submit.`)
      continue
    }

    const platformSchedule = autoPlan ? autoPlan[platform]?.iso : item.scheduleAt
    const args = buildPlatformArgs(platform, {
      dryRun: opts.dryRun,
      publish: opts.publish,
      schedule: platformSchedule,
      landscape: item.aspect === "16:9",
      exportKit: opts.exportKit,
      inbox: opts.inbox,
    })

    const ok = await runChildUploader(tutorialRoot, id, platform, args)
    if (!opts.dryRun) {
      const mode: "safe" | "publish" = opts.publish ? "publish" : "safe"
      const status = !ok
        ? "failed"
        : opts.publish
          ? "published"
          : platformSchedule && (platform === "yt" || platform === "ig" || platform === "fb")
            ? "scheduled"
            : "draft"
      recordUpload(state, id, platform, {
        status,
        mode,
        ...(platformSchedule ? { scheduleAt: platformSchedule } : {}),
        ...(!ok ? { error: `${label} uploader exited non-zero` } : {}),
      })
      savePipelineState(statePath, state)
    }
    if (!ok) {
      allUploadsOk = false
      if (!opts.continueOnError) {
        console.error(`❌ [${label}] Submission failed. Pass --continue-on-error to continue with remaining platforms.`)
        return false
      }
    }
  }

  return allUploadsOk
}

async function main() {
  const { flags } = parseArgs(process.argv.slice(2))

  if (flags.help || flags.h) {
    printHelp()
    process.exit(0)
  }

  const statePath = typeof flags.state === "string" ? flags.state : DEFAULT_STATE_PATH

  if (flags["check-env"]) {
    printEnvAudit()
    process.exit(0)
  }

  if (flags.status) {
    printStatusDashboard(statePath)
    process.exit(0)
  }

  const rawPlatforms = typeof flags.platforms === "string" ? flags.platforms : typeof flags.platform === "string" ? flags.platform : "all"
  const cliPlatforms = resolveTargetPlatforms(rawPlatforms, process.env, { exportKit: Boolean(flags["export-kit"]) })
  const rawAspect = typeof flags.aspect === "string" ? flags.aspect : "both"
  const cliAspect: AspectMode = rawAspect === "9:16" || rawAspect === "16:9" || rawAspect === "both" ? rawAspect : "both"
  const cliAudience: AudienceRegion = parseAudienceRegion(typeof flags.audience === "string" ? flags.audience : "auto")
  const baseSchedule = typeof flags.schedule === "string" ? flags.schedule : undefined
  const staggerHours = typeof flags["stagger-hours"] === "string" ? Number(flags["stagger-hours"]) : 24
  const staggerDays = Math.max(1, Math.round(staggerHours / 24))
  const scheduleOpts = {
    staggerDays,
    at: typeof flags.at === "string" ? flags.at : undefined,
    tz: typeof flags.tz === "string" ? flags.tz : undefined,
  }
  const limit = typeof flags.limit === "string" ? Number(flags.limit) : undefined

  let items: QueueItem[] = []
  if (typeof flags.topic === "string" && flags.topic.trim()) {
    const topic = flags.topic.trim()
    const id = typeof flags.id === "string" && flags.id.trim() ? slugifyTopic(flags.id) : slugifyTopic(topic)
    items = [
      {
        id,
        topic,
        style: typeof flags.style === "string" ? flags.style : "tech-glow",
        lang: flags.lang === "th" || flags.lang === "en" ? flags.lang : undefined,
        voiceEngine:
          typeof flags["voice-engine"] === "string"
            ? flags["voice-engine"]
            : process.env.LOCAL_TTS_URL?.trim()
              ? "local"
              : "edge",
        aspect: cliAspect,
        platforms: cliPlatforms,
        audience: cliAudience,
        scheduleAt: baseSchedule,
        facts: typeof flags.facts === "string" ? flags.facts.split("|").map((s) => s.trim()).filter(Boolean) : undefined,
        tags: typeof flags.tags === "string" ? flags.tags.split(",").map((s) => s.trim()).filter(Boolean) : undefined,
        series: typeof flags.series === "string" ? flags.series : undefined,
        episode: typeof flags.episode === "string" ? Number(flags.episode) : undefined,
        nextTitle: typeof flags["next-title"] === "string" ? flags["next-title"] : undefined,
        provider: (typeof flags.provider === "string" ? flags.provider : "auto") as GeneratorProvider,
        enabled: true,
      },
    ]
  } else if (typeof flags.project === "string" && flags.project.trim()) {
    const projectId = flags.project.trim()
    items = [
      {
        id: projectId,
        projectId,
        voiceEngine: typeof flags["voice-engine"] === "string" ? flags["voice-engine"] : undefined,
        aspect: cliAspect,
        platforms: cliPlatforms,
        audience: cliAudience,
        scheduleAt: baseSchedule,
        enabled: true,
      },
    ]
  } else {
    const queuePath = typeof flags.queue === "string" ? flags.queue : DEFAULT_QUEUE_PATH
    if (!existsSync(queuePath)) {
      console.error(`❌ No --topic, --project, or existing queue file found at ${queuePath}.`)
      console.error(`   Copy examples/tutorial/pipeline.queue.example.json -> projects/queue.json, or pass --topic / --project.`)
      printHelp()
      process.exit(1)
    }
    items = loadQueueFile(queuePath, process.env).filter((it) => it.enabled)
    if (typeof flags.platforms === "string" || typeof flags.platform === "string") {
      items = items.map((it) => ({ ...it, platforms: cliPlatforms }))
    }
    if (typeof flags.audience === "string") {
      items = items.map((it) => ({ ...it, audience: cliAudience }))
    }
    if (typeof flags["voice-engine"] === "string") {
      const cliVoiceEngine = flags["voice-engine"].trim()
      items = items.map((it) => ({ ...it, voiceEngine: cliVoiceEngine }))
    }
  }

  if (limit && Number.isFinite(limit) && limit > 0) {
    items = items.slice(0, limit)
  }

  // Apply staggered schedules if a base --schedule was supplied and an item has no explicit scheduleAt
  items = items.map((it, idx) => ({
    ...it,
    scheduleAt: it.scheduleAt ?? computeStaggeredSchedule(baseSchedule, idx, staggerHours),
  }))

  const state = loadPipelineState(statePath)
  const runOpts = {
    dryRun: Boolean(flags["dry-run"]),
    publish: Boolean(flags.publish),
    force: Boolean(flags.force),
    retryFailed: Boolean(flags["retry-failed"]),
    continueOnError: Boolean(flags["continue-on-error"]),
    skipGenerate: Boolean(flags["skip-generate"]),
    skipVoice: Boolean(flags["skip-voice"]),
    skipLint: Boolean(flags["skip-lint"]),
    skipRender: Boolean(flags["skip-render"]),
    skipThumbnail: Boolean(flags["skip-thumbnail"]),
    skipUpload: Boolean(flags["skip-upload"]),
    exportKit: Boolean(flags["export-kit"]),
    inbox: Boolean(flags.inbox),
  }

  const summary: { id: string; ok: boolean }[] = []
  for (let idx = 0; idx < items.length; idx++) {
    const item = items[idx]!
    try {
      const ok = await processQueueItem(item, idx, scheduleOpts, statePath, state, runOpts)
      summary.push({ id: item.id, ok })
      if (!ok && !runOpts.continueOnError) break
    } catch (err) {
      console.error(`❌ [Pipeline] Error processing ${item.id}:`, err instanceof Error ? err.message : err)
      summary.push({ id: item.id, ok: false })
      if (!runOpts.continueOnError) break
    }
  }

  console.log(`\n====================================================================`)
  console.log(`🏁 PIPELINE RUN SUMMARY`)
  console.log(`====================================================================`)
  for (const row of summary) {
    console.log(`- ${row.id.padEnd(32)} ${row.ok ? "✅ Succeeded" : "❌ Failed"}`)
  }
  console.log(`====================================================================\n`)

  if (summary.some((s) => !s.ok)) {
    process.exit(1)
  }
}

if (import.meta.main) {
  main().catch((err) => {
    console.error(`\n❌ [FATAL] ${err.message}`)
    process.exit(1)
  })
}
