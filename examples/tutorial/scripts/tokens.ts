// bun run tokens [projectId] [--json]
// bun run tokens log <projectId> --in <n> --out <n> [--cached <n>] [--provider anthropic|gemini|openai] [--model <m>] [--stage visuals|generate|script|fix|review] [--notes "..."]
// bun run tokens import [--source all|claude-code|codex] [--dry-run] [--json]
import { resolve } from "node:path"
import {
  backfillProjectCostArtifacts,
  buildCostSummary,
  formatCurrency,
} from "../../../studio/lib/cost"
import { scanAllProjects } from "../../../studio/lib/scanner"
import { getStudioDataPath, loadStudioData } from "../../../studio/lib/store"
import {
  appendProjectTokenEvent,
  formatTokenCount,
  importLocalAgentSessions,
  inferProviderFromModel,
} from "../../../studio/lib/tokens"
import type { TokenUsageProvider, TokenUsageStage } from "../../../studio/lib/types"

const REPO_ROOT = resolve(import.meta.dir, "../../..")

function padRight(s: string, len: number): string {
  return s.length >= len ? s.slice(0, len - 1) + "…" : s.padEnd(len)
}

function padLeft(s: string, len: number): string {
  return s.length >= len ? s : s.padStart(len)
}

function parseFlags(argv: string[]) {
  const flags: Record<string, string | boolean> = {}
  const positional: string[] = []
  const boolFlags = new Set(["json", "dry-run", "help", "h"])

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a.startsWith("--")) {
      const key = a.slice(2)
      if (boolFlags.has(key)) {
        flags[key] = true
      } else if (argv[i + 1] !== undefined && !argv[i + 1].startsWith("--")) {
        flags[key] = argv[++i]
      } else {
        flags[key] = true
      }
    } else if (a === "-h") {
      flags.help = true
    } else {
      positional.push(a)
    }
  }
  return { flags, positional }
}

function printHelp() {
  console.log(`Usage:
  bun run tokens                          Show token usage across all videos
  bun run tokens <projectId>              Show token breakdown & logged sessions for one video
  bun run tokens log <projectId> [opts]   Log exact token usage for an interactive/API session
  bun run tokens import [opts]            Import token usage from local Claude Code / Codex logs

Log options:
  --in <n>             Input tokens (non-cached)
  --out <n>            Output tokens
  --cached <n>         Cached input tokens (optional)
  --cache-write <n>    Cache creation tokens (optional)
  --provider <name>    anthropic | gemini | openai | other (inferred from --model if omitted)
  --model <name>       Model identifier (e.g. claude-sonnet-4-20250514, gemini-2.5-pro, gpt-5)
  --stage <name>       generate | script | visuals | audio | review | fix | advisor | other
  --cost <usd>         Optional exact USD cost override for this log entry
  --notes "<text>"     Optional session notes

Import options:
  --source <name>      all (default) | claude-code | codex
  --dry-run            Preview matching sessions without writing usage.json
  --json               Output machine-readable JSON`)
}

function main() {
  const { flags, positional } = parseFlags(process.argv.slice(2))
  if (flags.help) {
    printHelp()
    return
  }

  const dataPath = getStudioDataPath(REPO_ROOT)
  const studioData = loadStudioData(dataPath)
  const rates = studioData.costRates
  const money = (usd: number) => formatCurrency(usd, rates)
  const cmd = positional[0]

  // Subcommand: bun run tokens log <projectId> --in ... --out ...
  if (cmd === "log") {
    const projectId = positional[1]
    if (!projectId) {
      console.error("Missing <projectId>. Example: bun run tokens log isan-ghost-ep01 --in 45000 --out 12000 --model claude-sonnet-4")
      process.exit(1)
    }
    const projects = scanAllProjects(REPO_ROOT, studioData)
    const proj = projects.find((p) => p.id === projectId)
    if (!proj || !proj.dirPath || proj.source === "draft-only") {
      console.error(`Disk project "${projectId}" not found.`)
      process.exit(1)
    }

    const inputTokens = Math.max(0, Math.round(Number(flags.in ?? 0)))
    const outputTokens = Math.max(0, Math.round(Number(flags.out ?? 0)))
    const cachedInputTokens = Math.max(0, Math.round(Number(flags.cached ?? 0)))
    const cacheCreationTokens = flags["cache-write"]
      ? Math.max(0, Math.round(Number(flags["cache-write"])))
      : undefined
    if (inputTokens === 0 && outputTokens === 0 && cachedInputTokens === 0) {
      console.error("Provide at least one non-zero count via --in, --out, or --cached.")
      process.exit(1)
    }

    const model = typeof flags.model === "string" ? flags.model : "claude-sonnet-4-20250514"
    const provider = (
      typeof flags.provider === "string" ? flags.provider : inferProviderFromModel(model)
    ) as TokenUsageProvider
    const stage = (typeof flags.stage === "string" ? flags.stage : "visuals") as TokenUsageStage
    const costUsd = typeof flags.cost === "string" ? Number(flags.cost) : undefined

    const { event } = appendProjectTokenEvent(resolve(REPO_ROOT, proj.dirPath), projectId, {
      source: "manual",
      stage,
      provider,
      model,
      inputTokens,
      outputTokens,
      cachedInputTokens,
      cacheCreationTokens,
      costUsd: Number.isFinite(costUsd) ? costUsd : undefined,
      notes: typeof flags.notes === "string" ? flags.notes : undefined,
    })

    const rescanned = scanAllProjects(REPO_ROOT, studioData).filter((p) => p.id === projectId)
    backfillProjectCostArtifacts(REPO_ROOT, rescanned, rates)
    const updated = rescanned[0]!

    if (flags.json) {
      console.log(JSON.stringify({ event, cost: updated.cost }, null, 2))
      return
    }
    console.log(
      `\nLogged token session for ${projectId} → ${proj.dirPath}/usage.json (and refreshed cost.json)`
    )
    console.log(
      `  Session: ${formatTokenCount(event.inputTokens)} in / ${formatTokenCount(event.outputTokens)} out${event.cachedInputTokens ? ` / ${formatTokenCount(event.cachedInputTokens)} cached` : ""} (${event.model})`
    )
    console.log(
      `  Video Total: ${formatTokenCount(updated.cost.totalTokens)} exact tokens · AI Cost ${money(updated.cost.aiUsd)} · Total Video Cost ${money(updated.cost.totalUsd)}\n`
    )
    return
  }

  // Subcommand: bun run tokens import [--source all|claude-code|codex] [--dry-run]
  if (cmd === "import") {
    const srcFlag = typeof flags.source === "string" ? flags.source.toLowerCase() : "all"
    const sources: Array<"claude-code" | "codex"> =
      srcFlag === "claude-code"
        ? ["claude-code"]
        : srcFlag === "codex"
          ? ["codex"]
          : ["claude-code", "codex"]
    const projects = scanAllProjects(REPO_ROOT, studioData)
    const res = importLocalAgentSessions(REPO_ROOT, projects, {
      sources,
      dryRun: Boolean(flags["dry-run"]),
    })
    if (!flags["dry-run"] && res.affectedProjects.length > 0) {
      const refreshed = scanAllProjects(REPO_ROOT, studioData).filter((p) =>
        res.affectedProjects.includes(p.id)
      )
      backfillProjectCostArtifacts(REPO_ROOT, refreshed, rates)
    }

    if (flags.json) {
      console.log(JSON.stringify(res, null, 2))
      return
    }
    console.log(
      `\nScanned ${res.scannedFiles} local session file(s) (${sources.join(", ")})${flags["dry-run"] ? " [DRY RUN]" : ""}`
    )
    console.log(
      `Imported ${res.importedEvents} new token event(s) across ${res.affectedProjects.length} video(s) (skipped ${res.skippedDuplicates} duplicates).`
    )
    for (const [pid, info] of Object.entries(res.byProject)) {
      console.log(
        `  - ${pid.padEnd(24)} ${info.events} ev · ${formatTokenCount(info.inputTokens)} in / ${formatTokenCount(info.outputTokens)} out / ${formatTokenCount(info.cachedInputTokens)} cached`
      )
    }
    console.log("")
    return
  }

  const allProjects = scanAllProjects(REPO_ROOT, studioData)

  // Single video detail: bun run tokens <projectId>
  if (cmd) {
    const proj = allProjects.find((p) => p.id === cmd)
    if (!proj) {
      console.error(`Project "${cmd}" not found.`)
      process.exit(1)
    }
    if (flags.json) {
      console.log(
        JSON.stringify(
          {
            id: proj.id,
            title: proj.title,
            tokenSource: proj.cost.tokenSource,
            inputTokens: proj.cost.inputTokens,
            outputTokens: proj.cost.outputTokens,
            cachedInputTokens: proj.cost.cachedInputTokens,
            totalTokens: proj.cost.totalTokens,
            aiUsd: proj.cost.aiUsd,
            events: proj.cost.tokenEvents,
          },
          null,
          2
        )
      )
      return
    }
    const c = proj.cost
    console.log(`\nToken Usage · ${proj.id} (${proj.title})`)
    console.log(
      `Source: ${c.tokenSource.toUpperCase()} · Input: ${c.inputTokens.toLocaleString()} · Output: ${c.outputTokens.toLocaleString()} · Cached: ${c.cachedInputTokens.toLocaleString()} · Total: ${c.totalTokens.toLocaleString()} · AI Cost: ${money(c.aiUsd)}`
    )
    if (c.tokenEvents.length > 0) {
      console.log("─".repeat(96))
      for (const ev of c.tokenEvents) {
        console.log(
          `${ev.at.slice(0, 16).replace("T", " ")}  ${padRight(ev.stage, 9)} ${padRight(ev.source, 11)} ${padRight(ev.model, 24)} ${padLeft(formatTokenCount(ev.inputTokens), 7)} in / ${padLeft(formatTokenCount(ev.outputTokens), 7)} out  ${padLeft(money(ev.costUsd ?? 0), 8)}`
        )
      }
      console.log("─".repeat(96))
    } else {
      console.log(
        `No usage.json logs yet — showing artifact-based estimate. Log exact sessions via:\n  bun run tokens log ${proj.id} --in <input> --out <output> --model claude-sonnet-4-20250514`
      )
    }
    console.log("")
    return
  }

  // Catalog table: bun run tokens
  const summary = buildCostSummary(allProjects)
  const sorted = [...allProjects].sort(
    (a, b) => b.cost.totalTokens - a.cost.totalTokens || a.id.localeCompare(b.id)
  )

  if (flags.json) {
    console.log(
      JSON.stringify(
        {
          summary: {
            totalTokens: summary.totalTokens,
            totalInputTokens: summary.totalInputTokens,
            totalOutputTokens: summary.totalOutputTokens,
            totalCachedTokens: summary.totalCachedTokens,
            trackedTokenVideos: summary.trackedTokenVideos,
            estimatedTokenVideos: summary.estimatedTokenVideos,
            totalAiUsd: summary.totalAiUsd,
          },
          projects: sorted.map((p) => ({
            id: p.id,
            tokenSource: p.cost.tokenSource,
            inputTokens: p.cost.inputTokens,
            outputTokens: p.cost.outputTokens,
            cachedInputTokens: p.cost.cachedInputTokens,
            totalTokens: p.cost.totalTokens,
            aiUsd: p.cost.aiUsd,
            eventsCount: p.cost.tokenEvents.length,
          })),
        },
        null,
        2
      )
    )
    return
  }

  console.log(
    `\nCode-Motion Per-Video Token Usage · ${sorted.length} videos (${summary.trackedTokenVideos} exact / ${summary.estimatedTokenVideos} estimated)`
  )
  console.log("─".repeat(102))
  console.log(
    `${padRight("VIDEO ID", 26)} ${padRight("SOURCE", 10)} ${padLeft("INPUT", 10)} ${padLeft("OUTPUT", 10)} ${padLeft("CACHED", 10)} ${padLeft("TOTAL", 11)} ${padLeft("AI COST", 10)} ${padLeft("LOGS", 6)}`
  )
  console.log("─".repeat(102))
  for (const p of sorted) {
    const c = p.cost
    console.log(
      `${padRight(p.id, 26)} ${padRight(c.tokenSource === "tracked" ? "EXACT" : c.tokenSource === "estimated" ? "est" : "—", 10)} ${padLeft(formatTokenCount(c.inputTokens), 10)} ${padLeft(formatTokenCount(c.outputTokens), 10)} ${padLeft(formatTokenCount(c.cachedInputTokens), 10)} ${padLeft(formatTokenCount(c.totalTokens), 11)} ${padLeft(money(c.aiUsd), 10)} ${padLeft(String(c.tokenEvents.length), 6)}`
    )
  }
  console.log("─".repeat(102))
  console.log(
    `${padRight("TOTAL", 26)} ${padRight(`${summary.trackedTokenVideos}e/${summary.estimatedTokenVideos}est`, 10)} ${padLeft(formatTokenCount(summary.totalInputTokens), 10)} ${padLeft(formatTokenCount(summary.totalOutputTokens), 10)} ${padLeft(formatTokenCount(summary.totalCachedTokens), 10)} ${padLeft(formatTokenCount(summary.totalTokens), 11)} ${padLeft(money(summary.totalAiUsd), 10)} ${padLeft("", 6)}\n`
  )
}

main()
