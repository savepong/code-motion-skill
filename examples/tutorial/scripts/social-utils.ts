import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { type AiPlatformOverride, detectAiPlatform, ensureBuildWithHashtag } from "../src/lib/aiPlatform"
import { resolveProjectDir, stripAspectSuffix } from "./project-paths"
import {
  looksLikeLanguageCode,
  normalizeCaptionLanguage,
  resolveYouTubeChannelProfile,
  type YouTubeCaptionInput,
  type YouTubeSectionInput,
} from "./youtube-meta"

export interface SocialConfig {
  youtube?: {
    /** Optional YouTube channel profile (e.g. "default" or a custom secondary channel slug) */
    channel?: string
    /** Set false to suppress subscriber feed notifications on off-niche tests (YouTube API notifySubscribers=false) */
    notifySubscribers?: boolean
    /** Override AI platform badge/hashtag ("none" / false hides #buildwith<platform> on non-tech entertainment) */
    aiPlatform?: AiPlatformOverride
    title: string
    /** Dedicated 2-4 word high-CTR cover headline for `bun run thumbnail` (separate from full video title) */
    thumbnailTitle?: string
    /** Optional thumbnail sub-kicker */
    thumbnailSubtitle?: string
    /** Optional thumbnail episode/topic pill (e.g. "เงาอีสาน EP.01") */
    thumbnailBadge?: string
    /** Optional thumbnail theme ("neon-cyan" | "bold-yellow" | "horror-red" | "editorial-gold" | "clean-light") */
    thumbnailTheme?: string
    /** Optional timestamp in seconds for the thumbnail background frame */
    thumbnailAt?: number
    description: string
    tags?: string[]
    categoryId?: string
    defaultLanguage?: string
    privacyStatus?: "public" | "private" | "unlisted"
    publishAt?: string // ISO 8601 string
    selfDeclaredMadeForKids?: boolean
    /** Official YouTube Data API v3 `status.containsSyntheticMedia` disclosure boolean (true for realistic altered/synthetic media) */
    containsSyntheticMedia?: boolean
    /** Human-authorship provenance footer in description (true/false or custom line; defaults to true on secondary channels) */
    provenance?: boolean | string
    /** Optional automatic first/pinned engagement comment posted right after YouTube upload */
    pinnedComment?: string
    /** Optional YouTube video sections / chapters (auto-formatted and injected into description) */
    sections?: YouTubeSectionInput[]
    /** Alias for `sections` */
    chapters?: YouTubeSectionInput[]
    /** Optional heading placed above the sections timestamp block (e.g. "Chapters:") */
    sectionsHeading?: string
    /** Multi-language Closed Captions (CC) tracks to upload (.srt, .vtt, or -captions.json) */
    captions?: YouTubeCaptionInput[]
    /** Multi-language localized titles & descriptions pushed via YouTube Data API v3 `localizations` (e.g. { es: { title, description }, ja: { ... } }) */
    localizations?: Record<string, { title: string; description: string }>
  }
  instagram?: {
    caption: string
    scheduledPublishTime?: string // ISO 8601 string
    thumbOffsetMs?: number
    /** True when video contains realistic AI-generated visuals/voices requiring Meta "AI Info" label */
    containsSyntheticMedia?: boolean
    /** True when promoting a brand/sponsor/product requiring Paid Partnership disclosure */
    isCommercial?: boolean
  }
  facebook?: {
    description: string
    scheduledPublishTime?: string // ISO 8601 string
    /** True when video contains realistic AI-generated visuals/voices requiring Meta "AI Info" label */
    containsSyntheticMedia?: boolean
    /** True when promoting a brand/sponsor/product requiring Branded Content disclosure */
    isCommercial?: boolean
  }
  tiktok?: {
    caption: string
    privacyLevel?: "PUBLIC_TO_EVERYONE" | "MUTUAL_FOLLOW_FRIENDS" | "FOLLOWER_OF_CREATOR" | "SELF_ONLY"
    disableComment?: boolean
    disableDuet?: boolean
    disableStitch?: boolean
    /** TikTok Content Posting API v2 `post_info.is_aigc` flag for realistic AI-generated content */
    isAigc?: boolean
    /** TikTok Content Posting API v2 `post_info.brand_organic_toggle` (promoting your own product/brand) */
    brandOrganicToggle?: boolean
    /** TikTok Content Posting API v2 `post_info.brand_content_toggle` (paid partnership with a third party) */
    brandContentToggle?: boolean
  }
  x?: {
    text: string
    replyText?: string
  }
  linkedin?: {
    commentary: string
    title?: string
    visibility?: "PUBLIC" | "CONNECTIONS"
  }
  files?: {
    verticalVideo?: string
    landscapeVideo?: string
    squareVideo?: string
    thumbnail?: string
    thumbnailAlt?: string
    coverVertical?: string
    srt?: string
    /** Map of BCP-47 language code -> subtitle file path (.srt / .vtt / -captions.json) */
    captions?: Record<string, string>
  }
}

export function loadSocialEnv(tutorialRoot: string) {
  const envCandidates = [
    join(tutorialRoot, ".env"),
    join(tutorialRoot, "../../.env"),
  ]

  for (const envPath of envCandidates) {
    if (!existsSync(envPath)) continue
    try {
      const content = readFileSync(envPath, "utf8")
      for (const line of content.split("\n")) {
        const trimmed = line.trim()
        if (!trimmed || trimmed.startsWith("#")) continue
        const eqIdx = trimmed.indexOf("=")
        if (eqIdx === -1) continue
        const key = trimmed.slice(0, eqIdx).trim()
        let val = trimmed.slice(eqIdx + 1).trim()
        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
          val = val.slice(1, -1)
        }
        if (key && !process.env[key]) {
          process.env[key] = val
        }
      }
    } catch {
      // Ignore unreadable .env files
    }
  }
}

export function getProjectPaths(tutorialRoot: string, id: string) {
  const cleanId = stripAspectSuffix(id)
  const resolvedLocal = resolveProjectDir(tutorialRoot, id)
  const candidateBuiltin = join(tutorialRoot, "src/videos", cleanId)

  const projectDir = resolvedLocal ?? (existsSync(candidateBuiltin) ? candidateBuiltin : null)

  if (!projectDir) {
    throw new Error(`Project directory not found for id: "${id}". Checked projects/${cleanId} and src/videos/${cleanId}`)
  }

  const socialJsonPath = join(projectDir, "social.json")
  return {
    projectDir,
    socialJsonPath,
    cleanId,
  }
}

export interface SocialAccountInfo {
  short: string
  platform: string
  handle: string
  url: string
}

export interface SocialBrandOptions {
  copyrightOwner?: string
  copyrightYear?: string
  socialHandle?: string
  platforms?: string[]
  socialAccounts?: SocialAccountInfo[]
  lang?: "en" | "th" | "auto"
  aiPlatform?: AiPlatformOverride
  youtubeChannel?: string
}

const THAI_SCRIPT_RE = /[\u0E00-\u0E7F]/
const HAS_COPYRIGHT_RE = /(?:©|copyright|สงวนลิขสิทธิ์)/i
const HAS_CTA_RE = /(?:subscribe|follow\s+(?:us|me|for|on)|กดติดตาม|ติดตามช่อง)/i

export function resolveSocialBrandFromEnv(opts?: {
  youtubeChannel?: string
}): Required<Omit<SocialBrandOptions, "aiPlatform" | "youtubeChannel">> & {
  aiPlatform?: AiPlatformOverride
} {
  const ytProfile = resolveYouTubeChannelProfile(opts?.youtubeChannel, process.env)
  const owner = process.env.REMOTION_COPYRIGHT_OWNER?.trim() || ""
  const year = process.env.REMOTION_COPYRIGHT_YEAR?.trim() || String(new Date().getFullYear())
  const ttHandle = process.env.REMOTION_TIKTOK_HANDLE?.trim() || ""
  const ttUrl =
    process.env.REMOTION_TIKTOK_URL?.trim() ||
    (ttHandle ? `https://www.tiktok.com/${ttHandle.startsWith("@") ? ttHandle : `@${ttHandle}`}` : "")
  const igHandle = process.env.REMOTION_INSTAGRAM_HANDLE?.trim() || ""
  const igUrl =
    process.env.REMOTION_INSTAGRAM_URL?.trim() ||
    (igHandle ? `https://www.instagram.com/${igHandle.replace(/^@+/, "")}/` : "")
  const fbHandle = process.env.REMOTION_FACEBOOK_HANDLE?.trim() || ""
  const fbUrl =
    process.env.REMOTION_FACEBOOK_URL?.trim() ||
    (fbHandle ? `https://www.facebook.com/${fbHandle.replace(/^@+/, "")}/` : "")

  const handle =
    process.env.REMOTION_SOCIAL_HANDLE?.trim() ||
    ytProfile.handle ||
    ttHandle ||
    ""
  const rawPlatforms = process.env.REMOTION_SOCIAL_PLATFORMS?.trim() || "YouTube,TikTok,Instagram,Facebook"
  const platforms = rawPlatforms
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
  const socialAccounts: SocialAccountInfo[] = [
    ...(ytProfile.handle || ytProfile.url
      ? [
          {
            short: "YT",
            platform: "YouTube",
            handle: ytProfile.handle,
            url: ytProfile.url,
          },
        ]
      : []),
    ...(ttHandle || ttUrl
      ? [
          {
            short: "TT",
            platform: "TikTok",
            handle: ttHandle,
            url: ttUrl,
          },
        ]
      : []),
    ...(igHandle || igUrl
      ? [
          {
            short: "IG",
            platform: "Instagram",
            handle: igHandle,
            url: igUrl,
          },
        ]
      : []),
    ...(fbHandle || fbUrl
      ? [
          {
            short: "FB",
            platform: "Facebook",
            handle: fbHandle,
            url: fbUrl,
          },
        ]
      : []),
    ...(process.env.REMOTION_X_HANDLE?.trim() || process.env.REMOTION_X_URL?.trim()
      ? [
          {
            short: "X",
            platform: "X",
            handle: process.env.REMOTION_X_HANDLE?.trim() || "",
            url: process.env.REMOTION_X_URL?.trim() || "",
          },
        ]
      : []),
    ...(process.env.REMOTION_LINKEDIN_HANDLE?.trim() || process.env.REMOTION_LINKEDIN_URL?.trim()
      ? [
          {
            short: "LI",
            platform: "LinkedIn",
            handle: process.env.REMOTION_LINKEDIN_HANDLE?.trim() || "",
            url: process.env.REMOTION_LINKEDIN_URL?.trim() || "",
          },
        ]
      : []),
  ].filter((a) => a.handle.length > 0 || a.url.length > 0)
  const rawLang = process.env.REMOTION_BRAND_LANG?.trim().toLowerCase()
  const lang: "en" | "th" | "auto" = rawLang === "th" || rawLang === "en" ? rawLang : "auto"
  const aiPlatform = process.env.REMOTION_AI_PLATFORM?.trim() || "auto"
  return { copyrightOwner: owner, copyrightYear: year, socialHandle: handle, platforms, socialAccounts, lang, aiPlatform }
}

export type SocialPlatformTarget = "youtube" | "instagram" | "facebook" | "tiktok" | "x" | "linkedin"

export function detectContentLanguage(text: string, explicit?: string): "en" | "th" {
  const norm = explicit?.trim().toLowerCase()
  if (norm?.startsWith("th")) return "th"
  if (norm?.startsWith("en")) return "en"
  return THAI_SCRIPT_RE.test(text) ? "th" : "en"
}

/**
 * Resolves a BCP-47 content language, preserving explicit non-en/th tags (e.g. "ja", "es", "ko", "zh-Hans")
 * while falling back to automatic Thai/English detection when no explicit language is provided.
 */
export function resolveContentLanguage(text: string, explicit?: string): string {
  const trimmed = explicit?.trim()
  if (trimmed) {
    const normalized = normalizeCaptionLanguage(trimmed)
    const primary = normalized.toLowerCase().split("-")[0]!
    if (looksLikeLanguageCode(normalized) || looksLikeLanguageCode(primary)) {
      return normalized
    }
  }
  return detectContentLanguage(text)
}

export function formatSocialFooter(
  lang: "en" | "th",
  opts: Omit<Required<Omit<SocialBrandOptions, "aiPlatform" | "youtubeChannel">>, "lang">,
  platform: SocialPlatformTarget
): { ctaLine: string; copyrightLine: string } {
  const useStructured = opts.socialAccounts.length > 0
  let ctaLine: string

  if (platform === "x") {
    const xAcc = opts.socialAccounts.find((a) => a.short === "X")
    const primaryHandle = xAcc?.handle || opts.socialHandle || ""
    ctaLine = primaryHandle
      ? lang === "th"
        ? `ติดตาม ${primaryHandle}`
        : `Follow ${primaryHandle}`
      : lang === "th"
        ? "ติดตามเพื่อไม่พลาดคลิปใหม่"
        : "Follow for more videos"
  } else if (useStructured && (platform === "youtube" || platform === "linkedin")) {
    const header =
      lang === "th"
        ? "🔔 กดติดตาม (Subscribe) และติดตามเราบนโซเชียลมีเดีย:"
        : "🔔 Subscribe & follow on social media for more videos:"
    const links = opts.socialAccounts.map((a) => `• ${a.platform}: ${a.url || a.handle}`)
    ctaLine = [header, ...links].join("\n")
  } else if (useStructured && (platform === "tiktok" || platform === "instagram" || platform === "facebook")) {
    // Platform-native footer only: omit competitor platform names/handles to avoid Meta/TikTok cross-platform demotion
    const targetShort = platform === "tiktok" ? "TT" : platform === "instagram" ? "IG" : "FB"
    const nativeAcc = opts.socialAccounts.find((a) => a.short.toUpperCase() === targetShort)
    const nativeHandle = nativeAcc?.handle || opts.socialHandle || ""
    ctaLine = nativeHandle
      ? lang === "th"
        ? `🔔 กดติดตาม ${nativeHandle} เพื่อไม่พลาดคลิปใหม่ทุกตอน`
        : `🔔 Follow ${nativeHandle} for more videos`
      : lang === "th"
        ? "🔔 กดติดตามเพื่อไม่พลาดคลิปใหม่ทุกตอน"
        : "🔔 Follow for more videos"
  } else {
    const isShortFeed = platform === "tiktok" || platform === "instagram" || platform === "facebook"
    const channels = isShortFeed ? "" : opts.platforms.join(" · ")
    const handleAndChannels = [opts.socialHandle, channels].filter(Boolean).join(" | ")
    ctaLine = handleAndChannels
      ? lang === "th"
        ? platform === "youtube"
          ? `🔔 กดติดตาม (Subscribe) และติดตามเราบนโซเชียลมีเดียเพื่อไม่พลาดวิดีโอใหม่: ${handleAndChannels}`
          : `🔔 กดติดตาม ${handleAndChannels} เพื่อไม่พลาดคลิปใหม่ทุกตอน`
        : platform === "youtube"
          ? `🔔 Subscribe & follow on social media for more videos: ${handleAndChannels}`
          : `🔔 Follow ${handleAndChannels} for more videos`
      : lang === "th"
        ? platform === "youtube"
          ? "🔔 กดติดตาม (Subscribe) เพื่อไม่พลาดวิดีโอใหม่"
          : "🔔 กดติดตามเพื่อไม่พลาดคลิปใหม่ทุกตอน"
        : platform === "youtube"
          ? "🔔 Subscribe for more videos"
          : "🔔 Follow for more videos"
  }

  const owner = opts.copyrightOwner.trim()
  const copyrightLine = owner
    ? lang === "th"
      ? `© ${opts.copyrightYear} ${owner}. สงวนลิขสิทธิ์`
      : `© ${opts.copyrightYear} ${owner}. All Rights Reserved.`
    : ""

  return { ctaLine, copyrightLine }
}

export function appendBrandFooter(
  text: string,
  platform: SocialPlatformTarget,
  opts?: SocialBrandOptions
): string {
  const envBrand = resolveSocialBrandFromEnv({ youtubeChannel: opts?.youtubeChannel })
  const useCustomHandleOnly = Boolean(opts?.socialHandle && !opts?.socialAccounts)
  const merged = {
    copyrightOwner: opts?.copyrightOwner?.trim() || envBrand.copyrightOwner,
    copyrightYear: opts?.copyrightYear?.trim() || envBrand.copyrightYear,
    socialHandle: opts?.socialHandle?.trim() || envBrand.socialHandle,
    platforms: opts?.platforms ?? envBrand.platforms,
    socialAccounts: useCustomHandleOnly ? [] : (opts?.socialAccounts ?? envBrand.socialAccounts),
    lang: opts?.lang ?? envBrand.lang,
  }

  const effectiveLang: "en" | "th" =
    merged.lang === "th" || merged.lang === "en"
      ? merged.lang
      : THAI_SCRIPT_RE.test(text)
        ? "th"
        : "en"

  const { ctaLine, copyrightLine } = formatSocialFooter(effectiveLang, merged, platform)
  const linesToAdd: string[] = []
  if (ctaLine && !HAS_CTA_RE.test(text)) {
    linesToAdd.push(ctaLine)
  }
  if (copyrightLine && !HAS_COPYRIGHT_RE.test(text)) {
    linesToAdd.push(copyrightLine)
  }

  const ai = detectAiPlatform({
    override: opts?.aiPlatform !== undefined ? opts.aiPlatform : envBrand.aiPlatform,
    cwd: process.cwd(),
  })

  const base = text.trimEnd()
  let combined =
    linesToAdd.length === 0 ? text : base ? `${base}\n\n${linesToAdd.join("\n")}` : linesToAdd.join("\n")

  if (platform === "x") {
    if (combined.length > 280) {
      combined = truncateForX(base || combined, 280)
    }
    return ensureBuildWithHashtag(combined, ai, { maxLength: 280 })
  }

  return ensureBuildWithHashtag(combined, ai)
}

export function truncateForX(text: string, maxLen = 280): string {
  const cleaned = text.trim()
  if (cleaned.length <= maxLen) return cleaned
  const sliced = cleaned.slice(0, Math.max(1, maxLen - 1)).trimEnd()
  const lastSpace = sliced.lastIndexOf(" ")
  const cut = lastSpace > maxLen * 0.65 ? sliced.slice(0, lastSpace) : sliced
  return `${cut.trimEnd()}…`
}

export function loadSocialConfig(tutorialRoot: string, id: string): { config: SocialConfig; projectDir: string } {
  const { projectDir, socialJsonPath, cleanId } = getProjectPaths(tutorialRoot, id)

  let config: SocialConfig = {}
  if (existsSync(socialJsonPath)) {
    try {
      config = JSON.parse(readFileSync(socialJsonPath, "utf8"))
    } catch (err) {
      console.warn(`[WARN] Failed to parse ${socialJsonPath}:`, err)
    }
  }

  // Merge optional manifest generated by `bun run social <id>` (with YouTube chapters & hook text)
  const generatedManifestPath = join(projectDir, "out", `${cleanId}.social.json`)
  if (existsSync(generatedManifestPath)) {
    try {
      const gen = JSON.parse(readFileSync(generatedManifestPath, "utf8")) as {
        title?: string
        description?: string
        tags?: string[]
        locale?: string
        containsSyntheticMedia?: boolean
      }
      if (!config.youtube) {
        config.youtube = {
          title: gen.title || `${cleanId.replace(/-/g, " ")} #shorts`,
          description: gen.description || `Exploring ${cleanId.replace(/-/g, " ")}.\n\n#shorts #code #animation`,
          tags: gen.tags?.length ? gen.tags : [cleanId, "shorts", "educational", "animation"],
          categoryId: "27",
          privacyStatus: "private",
          defaultLanguage: gen.locale ? resolveContentLanguage("", gen.locale) : undefined,
          ...(typeof gen.containsSyntheticMedia === "boolean"
            ? { containsSyntheticMedia: gen.containsSyntheticMedia }
            : {}),
        }
      } else {
        if (!config.youtube.title && gen.title) config.youtube.title = gen.title
        if (!config.youtube.description && gen.description) config.youtube.description = gen.description
        if ((!config.youtube.tags || config.youtube.tags.length === 0) && gen.tags?.length) {
          config.youtube.tags = gen.tags
        }
        if (!config.youtube.defaultLanguage && gen.locale) {
          config.youtube.defaultLanguage = resolveContentLanguage("", gen.locale)
        }
        if (
          typeof config.youtube.containsSyntheticMedia !== "boolean" &&
          typeof gen.containsSyntheticMedia === "boolean"
        ) {
          config.youtube.containsSyntheticMedia = gen.containsSyntheticMedia
        }
      }
    } catch (err) {
      console.warn(`[WARN] Failed to parse generated manifest ${generatedManifestPath}:`, err)
    }
  }

  // Provide defaults if missing
  if (!config.youtube) {
    config.youtube = {
      title: `${cleanId.replace(/-/g, " ")} #shorts`,
      description: `Exploring ${cleanId.replace(/-/g, " ")}.\n\n#shorts #code #animation`,
      tags: [cleanId, "shorts", "educational", "animation"],
      categoryId: "27",
      privacyStatus: "private",
    }
  }

  if (!config.instagram) {
    config.instagram = {
      caption: `Discover ${cleanId.replace(/-/g, " ")}! 🎬✨\n\n#reels #animation #creative`,
    }
  }

  if (!config.facebook) {
    config.facebook = {
      description: config.instagram.caption,
      scheduledPublishTime: config.instagram.scheduledPublishTime,
    }
  }

  if (!config.tiktok) {
    config.tiktok = {
      caption: config.instagram.caption,
      privacyLevel: "PUBLIC_TO_EVERYONE",
    }
  }

  if (!config.x) {
    const cleanTitle = (config.youtube.title || cleanId.replace(/-/g, " ")).replace(/#shorts/gi, "").trim()
    const tags = (config.youtube.tags || [])
      .filter((t) => !/^shorts$/i.test(t))
      .slice(0, 3)
      .map((t) => `#${t.replace(/[^\p{L}\p{M}\p{N}]/gu, "")}`)
      .filter((t) => t.length > 1)
      .join(" ")
    config.x = {
      text: truncateForX([cleanTitle, tags].filter(Boolean).join("\n\n"), 240),
    }
  }

  if (!config.linkedin) {
    const cleanTitle = (config.youtube.title || cleanId.replace(/-/g, " ")).replace(/#shorts/gi, "").trim()
    config.linkedin = {
      title: cleanTitle.slice(0, 200),
      commentary: config.youtube.description || config.instagram.caption,
      visibility: "PUBLIC",
    }
  }

  // Ensure every published description and caption includes a Subscribe/Follow invite, copyright line, and AI platform hashtag
  const brandOpts: SocialBrandOptions = {
    youtubeChannel: config.youtube.channel,
    ...(config.youtube.aiPlatform !== undefined ? { aiPlatform: config.youtube.aiPlatform } : {}),
  }
  const detectedAi = detectAiPlatform({
    override: config.youtube.aiPlatform !== undefined ? config.youtube.aiPlatform : undefined,
    cwd: process.cwd(),
  })
  if (detectedAi && config.youtube) {
    const existingTags = config.youtube.tags ?? []
    if (!existingTags.some((t) => t.toLowerCase() === detectedAi.tag)) {
      config.youtube.tags = [...existingTags, detectedAi.tag]
    }
  }
  config.youtube.description = appendBrandFooter(config.youtube.description || "", "youtube", brandOpts)
  config.instagram.caption = appendBrandFooter(config.instagram.caption || "", "instagram", brandOpts)
  config.facebook.description = appendBrandFooter(config.facebook.description || "", "facebook", brandOpts)
  config.tiktok.caption = appendBrandFooter(config.tiktok.caption || "", "tiktok", brandOpts)
  config.x.text = appendBrandFooter(config.x.text || "", "x", brandOpts)
  config.linkedin.commentary = appendBrandFooter(config.linkedin.commentary || "", "linkedin", brandOpts)

  return { config, projectDir }
}

const DEFAULT_BOOLEAN_FLAGS = new Set([
  "dry-run",
  "publish",
  "draft",
  "auth-only",
  "vertical",
  "landscape",
  "square",
  "force",
  "audio",
  "captions",
  "export-kit",
  "inbox",
  "non-interactive",
  "aigc",
  "no-aigc",
  "brand-organic",
  "brand-content",
  "synthetic",
  "no-synthetic",
  "no-provenance",
  "no-localizations",
  "allow-duplicate",
  "backfill-ledger",
  "no-oembed",
  "with-srt",
  "no-fallback",
  "skip-policy",
  "strict",
  "all",
  "tv",
  "4k",
  "no-srt",
  "no-cc",
  "no-sections",
  "no-comment",
  "no-notify",
  "skip-generate",
  "skip-voice",
  "skip-lint",
  "skip-render",
  "skip-thumbnail",
  "skip-upload",
  "retry-failed",
  "continue-on-error",
  "status",
  "check-env",
  "audit",
  "apply",
  "thumbnails-only",
  "metadata-only",
  "skip-playlists",
  "skip-comments",
  "json",
  "help",
  "h",
])

export function parseArgs(rawArgs: string[], booleanFlags: Set<string> = DEFAULT_BOOLEAN_FLAGS) {
  const flags: Record<string, string | boolean> = {}
  const positional: string[] = []

  for (let i = 0; i < rawArgs.length; i++) {
    const arg = rawArgs[i]!
    if (arg.startsWith("--")) {
      const rawKey = arg.slice(2)
      const eqIdx = rawKey.indexOf("=")
      if (eqIdx !== -1) {
        flags[rawKey.slice(0, eqIdx)] = rawKey.slice(eqIdx + 1)
      } else if (booleanFlags.has(rawKey)) {
        flags[rawKey] = true
      } else if (i + 1 < rawArgs.length && !rawArgs[i + 1]!.startsWith("-")) {
        flags[rawKey] = rawArgs[i + 1]!
        i++
      } else {
        flags[rawKey] = true
      }
    } else if (arg.startsWith("-") && arg.length > 1) {
      const rawKey = arg.slice(1)
      const eqIdx = rawKey.indexOf("=")
      if (eqIdx !== -1) {
        flags[rawKey.slice(0, eqIdx)] = rawKey.slice(eqIdx + 1)
      } else if (booleanFlags.has(rawKey)) {
        flags[rawKey] = true
      } else if (i + 1 < rawArgs.length && !rawArgs[i + 1]!.startsWith("-")) {
        flags[rawKey] = rawArgs[i + 1]!
        i++
      } else {
        flags[rawKey] = true
      }
    } else {
      positional.push(arg)
    }
  }

  return { flags, positional }
}
