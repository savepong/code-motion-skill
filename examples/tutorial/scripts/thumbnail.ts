// bun run thumbnail <id> [--title "<text>"] [--subtitle "<text>"] [--badge "<EP.01>"] [--at <sec>]
//   [--aspect 16:9|9:16|1:1|all] [--theme neon-cyan|bold-yellow|horror-red|editorial-gold|clean-light]
//   [--variants] [--handle "@yourhandle"] [--logo "images/logos/your-logo.png"] [--safe-grid]
// Renders dedicated high-CTR thumbnails (16:9 YouTube) and 9:16 profile-grid-safe covers (TikTok/Reels).
import { existsSync, mkdirSync } from "node:fs"
import { join } from "node:path"
import { bundle } from "@remotion/bundler"
import { ensureBrowser, openBrowser, renderStill, selectComposition } from "@remotion/renderer"
import { ASPECT_PRESETS, type AspectRatio } from "../src/config"
import { type AiPlatformOverride, detectAiPlatform } from "../src/lib/aiPlatform"
import {
  inferThumbnailTheme,
  isEntertainmentProject,
  THUMBNAIL_THEMES,
  type ThumbnailThemeName,
} from "../src/lib/thumbnailOverlay"
import { brandEnvVariables } from "./brand-env"
import { resolveProjectDir, stripAspectSuffix, syncProjectAssetsToPublic } from "./project-paths"
import { loadSocialConfig, loadSocialEnv, parseArgs } from "./social-utils"

const BOOLEAN_FLAGS = new Set(["variants", "safe-grid", "help", "h"])

function defaultHeadlineFromId(id: string): string {
  return stripAspectSuffix(id)
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

const EPISODE_BADGE_RE = /(?:EP\.?\s*\d+|ตอนที่\s*\d+|PART\s*\d+)/i

export function inferBadgeFromTitle(raw: string): string | undefined {
  const m = raw.match(EPISODE_BADGE_RE)
  if (!m) return undefined
  return m[0].replace(/\s+/g, " ").trim().toUpperCase()
}

/**
 * Extracts a short, high-CTR cover headline (target <= 28 chars, 2-4 punchy words)
 * instead of echoing the full YouTube title word-for-word on the thumbnail.
 */
export function cleanTitleForCover(raw: string, maxChars = 28): string {
  let cleaned = raw
    .replace(/#\S+/g, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\([^)]*\)/g, "")
    .replace(/\|.*$/, "") // strip trailing series/bilingual subtitle after "|"
    .replace(/\s+/g, " ")
    .trim()

  // If title has "<Series EP.01>: <Hook>" or "<Hook> — <Detail>", keep the punchier hook side
  const colonIdx = cleaned.indexOf(":")
  if (colonIdx !== -1 && colonIdx < cleaned.length - 4) {
    const left = cleaned.slice(0, colonIdx).trim()
    const right = cleaned.slice(colonIdx + 1).trim()
    if (EPISODE_BADGE_RE.test(left) || left.length <= 18) {
      cleaned = right
    }
  }
  const dashSplit = cleaned.split(/\s*[—–-]\s+/)
  if (dashSplit.length > 1 && dashSplit[0]!.trim().length >= 6) {
    cleaned = dashSplit[0]!.trim()
  }

  cleaned = cleaned.replace(EPISODE_BADGE_RE, "").replace(/^[:\-—–\s]+|[:\-—–\s]+$/g, "").trim()
  if (cleaned.length <= maxChars) return cleaned

  const sliced = cleaned.slice(0, maxChars).trimEnd()
  const lastSpace = sliced.lastIndexOf(" ")
  return lastSpace >= Math.floor(maxChars * 0.55) ? sliced.slice(0, lastSpace).trimEnd() : sliced
}

export function resolveThumbnailAiPlatform(params: {
  id: string
  cliFlag?: string
  configAiPlatform?: AiPlatformOverride
  cwd?: string
}): string | undefined {
  const raw = params.cliFlag ?? (params.configAiPlatform === false ? "none" : params.configAiPlatform)
  if (typeof raw === "string") {
    const norm = raw.trim().toLowerCase()
    if (["none", "false", "off", "0", "disabled"].includes(norm)) return "none"
    const explicit = detectAiPlatform({ override: raw, cwd: params.cwd })
    return explicit?.id ?? "none"
  }
  if (raw && typeof raw === "object") {
    const explicit = detectAiPlatform({ override: raw, cwd: params.cwd })
    return explicit?.id ?? "none"
  }
  // Hide #buildwith<platform> badge automatically on narrative/entertainment genres (horror, folklore, horoscope, etc.)
  if (isEntertainmentProject(params.id)) return "none"
  const detected = detectAiPlatform({ cwd: params.cwd })
  return detected?.id
}

async function main() {
  const { flags, positional } = parseArgs(process.argv.slice(2), BOOLEAN_FLAGS)
  const id = positional[0]

  if (!id || flags.help || flags.h) {
    console.log(`
Usage: bun run thumbnail <id> [options]

Options:
  --title "<text>"      Main bold headline (2-5 punchy words; defaults to social.json title)
  --subtitle "<text>"   Optional sub-kicker under the title
  --badge "<text>"      Top episode/topic pill (e.g. "EP. 01", "TECH", "PART 1")
  --at <sec>            Background frame timestamp in seconds (default: 4)
  --aspect <mode>       16:9 | 9:16 | 1:1 | all (default: all -> 16:9 thumb + 9:16 cover)
  --theme <name>        ${Object.keys(THUMBNAIL_THEMES).join(" | ")}
  --variants            Render A/B test variants (-a.png and -b.png) with contrasting themes
  --handle "<handle>"   Creator handle badge (default: REMOTION_TIKTOK_HANDLE or REMOTION_SOCIAL_HANDLE)
  --logo "<path>"       Logo relative to public/ (default: REMOTION_LOGO_PATH if set and present)
  --ai-platform <id>    Override AI platform badge (gemini|claude|codex|cursor|...|auto|none)
  --safe-grid           Draw 1:1 profile-grid safe crop guides on 9:16 covers

Examples:
  bun run thumbnail tutorial --title "CODE YOUR VIDEOS" --badge "60 FPS"
  bun run thumbnail isan-ghost-ep01 --badge "EP. 01" --theme horror-red --variants
`)
    process.exit(id ? 0 : 1)
  }

  const root = join(import.meta.dir, "..")
  loadSocialEnv(root)

  const baseId = stripAspectSuffix(id)
  const projectDir = resolveProjectDir(root, id)
  if (projectDir) {
    syncProjectAssetsToPublic(root, projectDir)
  }
  const outDir = projectDir ? join(projectDir, "out") : join(root, "out")
  mkdirSync(outDir, { recursive: true })

  // Resolve high-CTR thumbnail defaults from social.json if present
  let defaultTitle = defaultHeadlineFromId(baseId)
  let defaultSubtitle: string | undefined
  let defaultBadge: string | undefined
  let defaultTheme: ThumbnailThemeName | undefined
  let defaultAtSec = 4
  let configAiPlatform: AiPlatformOverride | undefined
  try {
    const { config } = loadSocialConfig(root, baseId)
    const yt = config.youtube
    if (yt?.thumbnailTitle?.trim()) {
      defaultTitle = yt.thumbnailTitle.trim()
    } else if (yt?.title) {
      const cleaned = cleanTitleForCover(yt.title)
      if (cleaned) defaultTitle = cleaned
    }
    if (yt?.thumbnailSubtitle?.trim()) defaultSubtitle = yt.thumbnailSubtitle.trim()
    if (yt?.thumbnailBadge?.trim()) {
      defaultBadge = yt.thumbnailBadge.trim()
    } else if (yt?.title) {
      defaultBadge = inferBadgeFromTitle(yt.title)
    }
    if (yt?.thumbnailTheme && yt.thumbnailTheme in THUMBNAIL_THEMES) {
      defaultTheme = yt.thumbnailTheme as ThumbnailThemeName
    }
    if (typeof yt?.thumbnailAt === "number" && Number.isFinite(yt.thumbnailAt) && yt.thumbnailAt >= 0) {
      defaultAtSec = yt.thumbnailAt
    }
    if (yt?.aiPlatform !== undefined) {
      configAiPlatform = yt.aiPlatform
    }
  } catch {
    // Non-fatal: built-in or fresh project without social.json
  }

  const title = (typeof flags.title === "string" && flags.title.trim()) || defaultTitle
  const subtitle = (typeof flags.subtitle === "string" ? flags.subtitle.trim() : undefined) ?? defaultSubtitle
  const badge = (typeof flags.badge === "string" ? flags.badge.trim() : undefined) ?? defaultBadge
  const atSec = flags.at !== undefined ? Number(flags.at) : defaultAtSec
  if (Number.isNaN(atSec) || atSec < 0) {
    throw new Error(`Invalid --at value "${flags.at}": expected a non-negative number of seconds`)
  }

  const handle =
    (typeof flags.handle === "string" && flags.handle.trim()) ||
    process.env.REMOTION_TIKTOK_HANDLE?.trim() ||
    process.env.REMOTION_SOCIAL_HANDLE?.trim() ||
    process.env.REMOTION_YOUTUBE_HANDLE?.trim() ||
    ""

  const envLogoRel = process.env.REMOTION_LOGO_PATH?.trim() || ""
  const logoPath =
    typeof flags.logo === "string"
      ? flags.logo.trim()
      : envLogoRel && existsSync(join(root, "public", envLogoRel))
        ? envLogoRel
        : ""

  const requestedTheme = typeof flags.theme === "string" ? (flags.theme as ThumbnailThemeName) : undefined
  if (requestedTheme && !(requestedTheme in THUMBNAIL_THEMES)) {
    throw new Error(`Unknown --theme "${requestedTheme}". Expected: ${Object.keys(THUMBNAIL_THEMES).join(", ")}`)
  }
  const primaryTheme = requestedTheme ?? defaultTheme ?? inferThumbnailTheme(baseId)
  const secondaryTheme: ThumbnailThemeName = primaryTheme === "neon-cyan" ? "bold-yellow" : "neon-cyan"
  const themes: { suffix: string; theme: ThumbnailThemeName }[] = flags.variants
    ? [
        { suffix: "-a", theme: primaryTheme },
        { suffix: "-b", theme: secondaryTheme },
      ]
    : [{ suffix: "", theme: primaryTheme }]

  const rawAspect = typeof flags.aspect === "string" ? flags.aspect.trim().toLowerCase() : "all"
  const aspects: AspectRatio[] =
    rawAspect === "all"
      ? ["16:9", "9:16"]
      : rawAspect === "16:9" || rawAspect === "landscape"
        ? ["16:9"]
        : rawAspect === "9:16" || rawAspect === "vertical"
          ? ["9:16"]
          : rawAspect === "1:1" || rawAspect === "square"
            ? ["1:1"]
            : (() => {
                throw new Error(`Unsupported --aspect "${rawAspect}". Expected 16:9, 9:16, 1:1, or all.`)
              })()

  const showSafeGrid = Boolean(flags["safe-grid"])
  const rawAiFlag = typeof flags["ai-platform"] === "string" ? flags["ai-platform"] : undefined
  const aiPlatformProp = resolveThumbnailAiPlatform({
    id: baseId,
    cliFlag: rawAiFlag,
    configAiPlatform,
    cwd: process.cwd(),
  })
  if (aiPlatformProp && aiPlatformProp !== "none") {
    const detectedAi = detectAiPlatform({ override: aiPlatformProp, cwd: process.cwd() })
    if (detectedAi) {
      console.log(`[brand] Thumbnail AI platform badge: ${detectedAi.name} (${detectedAi.hashtag})`)
    }
  } else if (isEntertainmentProject(baseId) && !rawAiFlag) {
    console.log(`[brand] Thumbnail AI platform badge hidden automatically for entertainment project "${baseId}"`)
  }
  const timeoutInMilliseconds = 10 * 60 * 1000
  const envVariables = brandEnvVariables()
  const serveUrl = await bundle({ entryPoint: join(root, "src/index.ts"), symlinkPublicDir: true })

  await ensureBrowser()
  const puppeteerInstance = await openBrowser("chrome")
  try {
    for (const aspect of aspects) {
      const dims = ASPECT_PRESETS[aspect]
      const videoId = aspect === "9:16" && existsSync(join(root, "src/videos", baseId, "vertical.js")) ? `${baseId}-vertical` : id
      const aspectLabel = aspect === "16:9" ? "thumb" : aspect === "9:16" ? "cover-vertical" : "cover-square"

      for (const variantItem of themes) {
        const inputProps = {
          videoId,
          atSec,
          title,
          subtitle,
          badge,
          handle,
          theme: variantItem.theme,
          logoPath,
          showSafeGrid,
          ...(aiPlatformProp ? { aiPlatform: aiPlatformProp } : {}),
          width: dims.width,
          height: dims.height,
        }
        const composition = await selectComposition({
          serveUrl,
          id: "thumbnail",
          inputProps,
          puppeteerInstance,
          envVariables,
          timeoutInMilliseconds,
        })
        const outPath = join(outDir, `${baseId}-${aspectLabel}${variantItem.suffix}.png`)
        await renderStill({
          serveUrl,
          composition,
          frame: 0,
          output: outPath,
          inputProps,
          puppeteerInstance,
          envVariables,
          timeoutInMilliseconds,
        })
        console.log(`Rendered (${aspect}, ${variantItem.theme}): ${outPath}`)
      }
    }
  } finally {
    await puppeteerInstance.close({ silent: false })
  }
}

if (import.meta.main) {
  main().catch((err) => {
    console.error(`\n❌ [ERROR] ${err.message}`)
    process.exit(1)
  })
}
