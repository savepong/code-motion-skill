import { join } from "node:path"
import { spawn } from "node:child_process"
import {
  type AudienceRegion,
  DEFAULT_DAILY_TIME,
  DEFAULT_DAILY_TZ,
  formatSchedulePlanTable,
  parseAudienceRegion,
  resolveSchedulePlan,
} from "./optimal-schedule"
import { detectContentLanguage, loadSocialConfig, loadSocialEnv, parseArgs } from "./social-utils"

export type PlatformCode = "yt" | "ig" | "fb" | "tt" | "x" | "li"

export const PLATFORM_META: Record<PlatformCode, { label: string; script: string }> = {
  yt: { label: "YouTube", script: "upload-youtube.ts" },
  ig: { label: "Instagram", script: "upload-instagram.ts" },
  fb: { label: "Facebook", script: "upload-facebook.ts" },
  tt: { label: "TikTok", script: "upload-tiktok.ts" },
  x: { label: "X", script: "upload-x.ts" },
  li: { label: "LinkedIn", script: "upload-linkedin.ts" },
}

const PLATFORM_ALIAS: Record<string, PlatformCode> = {
  yt: "yt",
  youtube: "yt",
  ig: "ig",
  instagram: "ig",
  fb: "fb",
  facebook: "fb",
  tt: "tt",
  tiktok: "tt",
  x: "x",
  twitter: "x",
  li: "li",
  linkedin: "li",
}

export function resolveTargetPlatforms(
  rawPlatform: string,
  env: NodeJS.ProcessEnv = process.env,
  opts: { exportKit?: boolean } = {}
): PlatformCode[] {
  const norm = rawPlatform.trim().toLowerCase()
  if (!norm || norm === "all") {
    const list: PlatformCode[] = ["yt", "ig", "tt", "x", "li"]
    if (env.FACEBOOK_PAGE_ID?.trim()) list.push("fb")
    if (opts.exportKit && !list.includes("tt")) list.push("tt")
    return list
  }

  const out: PlatformCode[] = []
  for (const token of norm.split(",").map((s) => s.trim()).filter(Boolean)) {
    const mapped = PLATFORM_ALIAS[token]
    if (!mapped) {
      throw new Error(
        `Unknown platform "${token}". Supported: all, yt (youtube), ig (instagram), fb (facebook), tt (tiktok), x (twitter), li (linkedin).`
      )
    }
    if (!out.includes(mapped)) out.push(mapped)
  }
  return out
}

export function buildPlatformArgs(
  platform: PlatformCode,
  opts: {
    dryRun?: boolean
    publish?: boolean
    schedule?: string
    channel?: string
    noNotify?: boolean
    square?: boolean
    landscape?: boolean
    exportKit?: boolean
    inbox?: boolean
    sections?: string
    noSections?: boolean
    ccSpecs?: string[]
    ccLangs?: string
    noCc?: boolean
    tv?: boolean
    synthetic?: boolean
    noSynthetic?: boolean
    noProvenance?: boolean
    allowDuplicate?: boolean
    skipPolicy?: boolean
    locales?: string
    localizeFile?: string
    noLocalizations?: boolean
    aigc?: boolean
    noAigc?: boolean
    brandOrganic?: boolean
    brandContent?: boolean
  }
): string[] {
  const args: string[] = []
  if (opts.dryRun) args.push("--dry-run")
  if (opts.publish) args.push("--publish")

  if (platform === "yt") {
    if (opts.channel) args.push("--channel", opts.channel)
    if (opts.noNotify) args.push("--no-notify")
    if (opts.schedule) args.push("--schedule", opts.schedule)
    if (opts.tv) args.push("--tv")
    else if (opts.square) args.push("--square")
    else if (opts.landscape) args.push("--landscape")
    if (opts.sections) args.push("--sections", opts.sections)
    if (opts.noSections) args.push("--no-sections")
    if (opts.ccSpecs?.length) {
      for (const spec of opts.ccSpecs) args.push("--cc", spec)
    }
    if (opts.ccLangs) args.push("--cc-langs", opts.ccLangs)
    if (opts.noCc) args.push("--no-cc")
    if (opts.synthetic) args.push("--synthetic")
    if (opts.noSynthetic) args.push("--no-synthetic")
    if (opts.noProvenance) args.push("--no-provenance")
    if (opts.allowDuplicate) args.push("--allow-duplicate")
    if (opts.skipPolicy) args.push("--skip-policy")
    if (opts.locales) args.push("--locales", opts.locales)
    if (opts.localizeFile) args.push("--localize-file", opts.localizeFile)
    if (opts.noLocalizations) args.push("--no-localizations")
  } else if (platform === "ig") {
    if (opts.schedule) args.push("--schedule", opts.schedule)
    if (opts.square) args.push("--square")
    if (opts.synthetic) args.push("--synthetic")
    if (opts.noSynthetic) args.push("--no-synthetic")
    if (opts.skipPolicy) args.push("--skip-policy")
  } else if (platform === "fb") {
    if (opts.schedule) args.push("--schedule", opts.schedule)
    if (opts.synthetic) args.push("--synthetic")
    if (opts.noSynthetic) args.push("--no-synthetic")
    if (opts.skipPolicy) args.push("--skip-policy")
  } else if (platform === "tt") {
    if (opts.schedule) args.push("--schedule", opts.schedule)
    if (opts.exportKit) args.push("--export-kit")
    if (opts.inbox) args.push("--inbox")
    if (opts.aigc) args.push("--aigc")
    if (opts.noAigc) args.push("--no-aigc")
    if (opts.brandOrganic) args.push("--brand-organic")
    if (opts.brandContent) args.push("--brand-content")
    if (opts.skipPolicy) args.push("--skip-policy")
  } else if (platform === "x") {
    if (opts.schedule) args.push("--schedule", opts.schedule)
    if (opts.square) args.push("--square")
    else if (opts.landscape) args.push("--landscape")
  } else if (platform === "li") {
    if (opts.schedule) args.push("--schedule", opts.schedule)
    if (opts.square) args.push("--square")
    else if (opts.landscape) args.push("--landscape")
  }

  return args
}

export async function runChildUploader(
  root: string,
  id: string,
  platform: PlatformCode,
  extraArgs: string[] = []
): Promise<boolean> {
  const { script } = PLATFORM_META[platform]
  return new Promise((resolve) => {
    const scriptPath = join(root, "scripts", script)
    const procArgs = ["run", scriptPath, id, ...extraArgs]

    console.log(`\n▶️ Executing: bun ${procArgs.join(" ")}`)
    const child = spawn("bun", procArgs, {
      cwd: root,
      stdio: "inherit",
    })

    child.on("close", (code) => {
      resolve(code === 0)
    })
  })
}

export function detectProjectLanguage(root: string, id: string): "en" | "th" {
  try {
    const { config } = loadSocialConfig(root, id)
    const sample = [config.youtube?.title, config.youtube?.description, config.instagram?.caption].filter(Boolean).join(" ")
    return detectContentLanguage(sample, config.youtube?.defaultLanguage)
  } catch {
    return "en"
  }
}

async function main() {
  const root = join(import.meta.dir, "..")
  loadSocialEnv(root)

  const { flags, positional } = parseArgs(process.argv.slice(2))
  const id = positional[0]

  if (!id || flags.help || flags.h) {
    console.log(`
Usage: bun run schedule <projectId> [options]

Options:
  --platform <targets>     Target platform(s): all | yt | ig | fb | tt | x | li
                           or comma-separated (e.g. yt,ig,tt,x,li)
                           (default: all -> YouTube, Instagram, TikTok, X, LinkedIn + Facebook if configured)
  --schedule <time|auto|daily>
                           ISO 8601 timestamp (e.g. 2026-12-10T15:30:00Z), "auto" to assign each
                           platform its own optimal global/regional peak UTC slot, OR "daily" to
                           post on every platform at one fixed local time (no skipped weekdays)
  --at <HH:MM>             Local time for --schedule daily (default: ${DEFAULT_DAILY_TIME})
  --tz <zone>              Fixed zone for --schedule daily: ICT | UTC | +07:00 (default: ${DEFAULT_DAILY_TZ})
  --audience <region>      Target audience for --schedule auto: auto | global | th | us | eu
                           (default: auto -> Thai slots for Thai content, Global slots for English)
  --day-offset <N>         Shift --schedule auto|daily forward by N days (default: 0);
                           with daily, pass N = episode - 1 to land episode N on day N
  --publish                Publish live immediately on all targets (default is safe mode: private/scheduled/draft)
  --channel <profile>      YouTube channel profile (default: default; or custom channel slug)
  --no-notify              Disable YouTube subscriber notifications (notifySubscribers=false)
  --landscape              Prefer 16:9 landscape video where supported (YT / X / LinkedIn)
  --square                 Prefer 1:1 square video where supported (YT / IG / X / LinkedIn)
  --export-kit             For TikTok, export ready-to-post Creator Kit instead of calling TikTok API
  --inbox                  For TikTok, upload to Creator Inbox as a draft
  --dry-run                Validate configurations and preview payloads without uploading

Examples:
  bun run schedule knight-capital-bug-v2 --schedule auto --audience global --dry-run
  bun run schedule isan-ghost-ep01 --schedule auto --audience auto --dry-run
  bun run schedule isan-s3-ep03 --schedule daily --at 19:30 --tz ICT --day-offset 2 --dry-run
  bun run schedule knight-capital-bug-v2 --platform yt,ig,tt,x,li --schedule "2026-12-10T15:30:00Z"
  bun run schedule knight-capital-bug-v2 --platform yt,x,li --publish
`)
    process.exit(0)
  }

  const rawPlatform = (typeof flags.platform === "string" ? flags.platform : "all").toLowerCase()
  const isDryRun = Boolean(flags["dry-run"])
  const isPublish = Boolean(flags.publish)
  const rawSchedule = typeof flags.schedule === "string" ? flags.schedule.trim() : undefined
  const audience: AudienceRegion = parseAudienceRegion(typeof flags.audience === "string" ? flags.audience : "auto")
  const dayOffset = typeof flags["day-offset"] === "string" ? Number(flags["day-offset"]) : 0
  const targets = resolveTargetPlatforms(rawPlatform, process.env, { exportKit: Boolean(flags["export-kit"]) })

  const resolvedPlan = resolveSchedulePlan(rawSchedule, targets, {
    audience,
    contentLang: detectProjectLanguage(root, id),
    at: typeof flags.at === "string" ? flags.at : undefined,
    tz: typeof flags.tz === "string" ? flags.tz : undefined,
    dayOffset: Number.isFinite(dayOffset) ? dayOffset : 0,
  })
  const autoPlan = resolvedPlan?.plan ?? null

  console.log(`\n======================================================`)
  console.log(`🚀 CODE-MOTION SOCIAL SYNDICATION: ${id}`)
  console.log(`======================================================`)
  console.log(`Targets: ${targets.map((t) => PLATFORM_META[t].label).join(", ")}`)
  console.log(
    `Mode:    ${isDryRun ? "DRY RUN (no network mutations)" : isPublish ? "LIVE PUBLISH (--publish)" : "SAFE MODE (private / scheduled / draft)"}`
  )
  if (resolvedPlan) {
    console.log(`Schedule: --schedule ${resolvedPlan.mode}`)
    console.log(`\n${formatSchedulePlanTable(resolvedPlan.plan, PLATFORM_META, resolvedPlan.title)}`)
  } else if (rawSchedule) {
    console.log(`Schedule: ${rawSchedule}`)
  }

  const results: Record<string, boolean> = {}

  const rawCcSpecs: string[] = []
  const rawArgv = process.argv.slice(2)
  for (let i = 0; i < rawArgv.length; i++) {
    const a = rawArgv[i]!
    if (a === "--cc" && i + 1 < rawArgv.length) {
      rawCcSpecs.push(rawArgv[i + 1]!)
      i++
    } else if (a.startsWith("--cc=")) {
      rawCcSpecs.push(a.slice(5))
    }
  }

  for (const platform of targets) {
    const meta = PLATFORM_META[platform]
    const platformSchedule = autoPlan ? autoPlan[platform]?.iso : rawSchedule
    console.log(`\n[${meta.label}] Processing ${meta.label} Submission...`)
    const args = buildPlatformArgs(platform, {
      dryRun: isDryRun,
      publish: isPublish,
      schedule: platformSchedule,
      channel: typeof flags.channel === "string" ? flags.channel : undefined,
      noNotify: Boolean(flags["no-notify"]),
      square: Boolean(flags.square),
      landscape: Boolean(flags.landscape),
      exportKit: Boolean(flags["export-kit"]),
      inbox: Boolean(flags.inbox),
      sections: typeof flags.sections === "string" ? flags.sections : undefined,
      noSections: Boolean(flags["no-sections"]),
      ccSpecs: rawCcSpecs,
      ccLangs: typeof flags["cc-langs"] === "string" ? flags["cc-langs"] : undefined,
      noCc: Boolean(flags["no-cc"] || flags["no-srt"]),
      tv: Boolean(flags.tv),
      synthetic: Boolean(flags.synthetic),
      noSynthetic: Boolean(flags["no-synthetic"]),
      noProvenance: Boolean(flags["no-provenance"]),
      allowDuplicate: Boolean(flags["allow-duplicate"]),
      skipPolicy: Boolean(flags["skip-policy"]),
      locales: typeof flags.locales === "string" ? flags.locales : undefined,
      localizeFile: typeof flags["localize-file"] === "string" ? flags["localize-file"] : undefined,
      noLocalizations: Boolean(flags["no-localizations"]),
      aigc: Boolean(flags.aigc),
      noAigc: Boolean(flags["no-aigc"]),
      brandOrganic: Boolean(flags["brand-organic"]),
      brandContent: Boolean(flags["brand-content"]),
    })
    results[meta.label] = await runChildUploader(root, id, platform, args)
  }

  console.log(`\n======================================================`)
  console.log(`📊 EXECUTION SUMMARY`)
  console.log(`======================================================`)
  for (const [name, ok] of Object.entries(results)) {
    console.log(`- ${name.padEnd(12)} ${ok ? "✅ Succeeded" : "❌ Failed"}`)
  }
  console.log(`======================================================\n`)

  if (Object.values(results).some((ok) => !ok)) {
    process.exit(1)
  }
}

if (import.meta.main) {
  main().catch((err) => {
    console.error("Fatal error:", err)
    process.exit(1)
  })
}
