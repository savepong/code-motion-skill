// bun run cost [projectId] [--backfill] [--api-only] [--currency USD|THB] [--sort cost|name|views] [--json]
// Calculates itemized production & direct API cost for each video project (Voiceover TTS, Music,
// AI scripting/coding tokens, local Remotion render compute, and custom/ad spend from .studio-data.json).
import { resolve } from "node:path"
import {
  backfillProjectCostArtifacts,
  buildCostSummary,
  formatCurrency,
  sanitizeCostRates,
} from "../../../studio/lib/cost"
import { scanAllProjects } from "../../../studio/lib/scanner"
import {
  getStudioDataPath,
  loadStudioData,
  saveStudioData,
  upsertProjectCost,
} from "../../../studio/lib/store"
import { formatTokenCount } from "../../../studio/lib/tokens"
import type { CostCurrency, CostMode, ProjectRecord } from "../../../studio/lib/types"

const REPO_ROOT = resolve(import.meta.dir, "../../..")

function parseCliArgs(argv: string[]) {
  let targetId: string | undefined
  let backfill = false
  let apiOnly = false
  let fullMode = false
  let currency: CostCurrency | undefined
  let sort: "cost" | "name" | "views" = "cost"
  let json = false
  let help = false

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === "--help" || a === "-h") help = true
    else if (a === "--backfill") backfill = true
    else if (a === "--json") json = true
    else if (a === "--api-only") apiOnly = true
    else if (a === "--full") fullMode = true
    else if (a === "--currency" && argv[i + 1]) {
      const c = argv[++i].toUpperCase()
      if (c === "USD" || c === "THB") currency = c
    } else if (a === "--sort" && argv[i + 1]) {
      const s = argv[++i].toLowerCase()
      if (s === "cost" || s === "name" || s === "views") sort = s
    } else if (!a.startsWith("-") && !targetId) {
      targetId = a
    }
  }

  return { targetId, backfill, apiOnly, fullMode, currency, sort, json, help }
}

function padRight(s: string, len: number): string {
  return s.length >= len ? s.slice(0, len - 1) + "…" : s.padEnd(len)
}

function padLeft(s: string, len: number): string {
  return s.length >= len ? s : s.padStart(len)
}

function main() {
  const args = parseCliArgs(process.argv.slice(2))
  if (args.help) {
    console.log(`Usage: bun run cost [projectId] [options]

Options:
  --backfill            Persist costRates in projects/.studio-data.json & write cost.json for every video
  --api-only            Only count direct metered API & custom spend (exclude AI token est & local render)
  --full                Include full production estimate (TTS + Music + AI tokens + Render + Custom)
  --currency USD|THB    Display amounts in USD ($) or THB (฿)
  --sort cost|name|views Sort table rows (default: cost)
  --json                Output machine-readable JSON
  --help                Show this help`)
    return
  }

  const dataPath = getStudioDataPath(REPO_ROOT)
  const studioData = loadStudioData(dataPath)
  const mode: CostMode = args.apiOnly ? "api-only" : args.fullMode ? "full" : studioData.costRates.mode
  const rates = sanitizeCostRates({
    ...studioData.costRates,
    mode,
    ...(args.currency ? { currency: args.currency } : {}),
  })
  studioData.costRates = rates

  const allProjects = scanAllProjects(REPO_ROOT, studioData)
  const money = (usd: number | null | undefined) =>
    usd === null || usd === undefined ? "—" : formatCurrency(usd, rates)

  if (args.backfill) {
    const targets = args.targetId
      ? allProjects.filter((p) => p.id === args.targetId)
      : allProjects
    if (args.targetId && targets.length === 0) {
      console.error(`Project "${args.targetId}" not found.`)
      process.exit(1)
    }

    // Backfill legacy voice-only projects whose voiceover MP3s are Edge TTS (no narration.json)
    for (const p of targets) {
      if (p.cost.voiceEngine === "legacy" && !studioData.overrides[p.id]?.cost?.voiceEngine) {
        upsertProjectCost(studioData, p.id, { voiceEngine: "edge" })
      }
    }

    saveStudioData(dataPath, studioData)
    const rescanned = scanAllProjects(REPO_ROOT, studioData)
    const filtered = args.targetId
      ? rescanned.filter((p) => p.id === args.targetId)
      : rescanned
    const { written, skipped } = backfillProjectCostArtifacts(REPO_ROOT, filtered, rates)
    const summary = buildCostSummary(filtered)

    if (args.json) {
      console.log(JSON.stringify({ written, skipped, rates, summary }, null, 2))
      return
    }

    console.log(
      `\nBackfilled cost.json for ${written.length} video${written.length === 1 ? "" : "s"} (skipped ${skipped.length} draft-only) and synced projects/.studio-data.json.`
    )
    console.log(
      `Summary: Full=${money(summary.totalFullCostUsd)} · Direct API=${money(summary.totalApiOnlyUsd)} · Avg/Video=${money(summary.avgCostPerVideoUsd)} · Avg/Min=${money(summary.avgCostPerMinuteUsd)}\n`
    )
    return
  }

  if (args.targetId) {
    const proj = allProjects.find((p) => p.id === args.targetId)
    if (!proj) {
      console.error(`Project "${args.targetId}" not found. Available: ${allProjects.map((p) => p.id).join(", ")}`)
      process.exit(1)
    }
    if (args.json) {
      console.log(JSON.stringify({ id: proj.id, title: proj.title, rates, cost: proj.cost }, null, 2))
      return
    }
    const c = proj.cost
    console.log(`\nVideo Cost Breakdown · ${proj.id} (${proj.title})`)
    console.log(`Mode: ${rates.mode} · Currency: ${rates.currency} · Duration: ${proj.durationSec ?? "—"}s · MP4s: ${proj.media.mp4s.length}`)
    console.log("─".repeat(86))
    for (const item of c.items) {
      console.log(
        `${padRight(item.label, 20)} ${padRight(item.provider, 15)} ${padLeft(money(item.amountUsd), 10)}   ${item.detail}`
      )
    }
    console.log("─".repeat(86))
    console.log(`Total (${rates.mode}):      ${money(c.totalUsd)}`)
    console.log(`Full Production:   ${money(c.fullTotalUsd)}   |   Direct API Only: ${money(c.apiOnlyUsd)}`)
    console.log(
      `Cost / Min:        ${money(c.costPerMinuteUsd)}   |   Cost / 1K Views: ${money(c.costPer1kViewsUsd)}   |   Cost / Follower: ${money(c.costPerFollowerUsd)}`
    )
    console.log("")
    return
  }

  const summary = buildCostSummary(allProjects)
  const sorted: ProjectRecord[] = [...allProjects].sort((a, b) => {
    if (args.sort === "name") return a.id.localeCompare(b.id)
    if (args.sort === "views") return b.totals.views - a.totals.views || b.cost.totalUsd - a.cost.totalUsd
    return b.cost.totalUsd - a.cost.totalUsd || a.id.localeCompare(b.id)
  })

  if (args.json) {
    console.log(
      JSON.stringify(
        {
          rates,
          summary,
          projects: sorted.map((p) => ({
            id: p.id,
            title: p.title,
            status: p.status,
            durationSec: p.durationSec,
            views: p.totals.views,
            followersGained: p.totals.followersGained,
            cost: p.cost,
          })),
        },
        null,
        2
      )
    )
    return
  }

  console.log(`\nCode-Motion Video Cost Report · ${sorted.length} videos (${rates.mode} · ${rates.currency})`)
  console.log("─".repeat(118))
  console.log(
    `${padRight("VIDEO ID", 26)} ${padRight("TTS", 12)} ${padLeft("TOKENS", 11)} ${padLeft("VOICE", 9)} ${padLeft("MUSIC", 9)} ${padLeft("AI", 9)} ${padLeft("RENDER", 9)} ${padLeft("CUSTOM", 9)} ${padLeft("TOTAL", 10)}`
  )
  console.log("─".repeat(118))

  for (const p of sorted) {
    const c = p.cost
    const tokLabel =
      c.totalTokens > 0
        ? `${formatTokenCount(c.totalTokens)}${c.tokenSource === "tracked" ? "*" : ""}`
        : "—"
    console.log(
      `${padRight(p.id, 26)} ${padRight(c.voiceEngine, 12)} ${padLeft(tokLabel, 11)} ${padLeft(money(c.voiceoverUsd), 9)} ${padLeft(money(c.musicUsd), 9)} ${padLeft(money(c.aiUsd), 9)} ${padLeft(money(c.renderUsd), 9)} ${padLeft(money(c.customUsd), 9)} ${padLeft(money(c.totalUsd), 10)}`
    )
  }

  console.log("─".repeat(118))
  console.log(
    `${padRight("TOTAL", 26)} ${padRight(`${summary.paidVideosCount}p/${summary.freeVideosCount}f`, 12)} ${padLeft(formatTokenCount(summary.totalTokens), 11)} ${padLeft(money(summary.totalVoiceoverUsd), 9)} ${padLeft(money(summary.totalMusicUsd), 9)} ${padLeft(money(summary.totalAiUsd), 9)} ${padLeft(money(summary.totalRenderUsd), 9)} ${padLeft(money(summary.totalCustomUsd), 9)} ${padLeft(money(summary.totalCostUsd), 10)}`
  )
  console.log(
    `\nSummary: Full=${money(summary.totalFullCostUsd)} · Direct API=${money(summary.totalApiOnlyUsd)} · Avg/Video=${money(summary.avgCostPerVideoUsd)} · Tokens=${formatTokenCount(summary.totalTokens)} (${summary.trackedTokenVideos} exact / ${summary.estimatedTokenVideos} est)\n`
  )
}

main()
