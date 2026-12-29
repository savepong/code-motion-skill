import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { basename, join, relative } from "node:path"
import {
  calculateProjectCost,
  extractProjectCostSignals,
  sanitizeCostRates,
} from "./cost"
import type {
  CostRates,
  MediaMp4,
  PlatformCode,
  PlatformPerformance,
  ProjectBeat,
  ProjectCapabilities,
  ProjectMedia,
  ProjectOverride,
  ProjectRecord,
  ProjectTotals,
  ReviewChecklist,
  StudioDataFile,
  WorkflowStatus,
} from "./types"
import { ALL_PLATFORMS } from "./types"

export interface StyleMeta {
  id: string
  name: string
  family: string
  global: string
}

export const STYLE_LIST: StyleMeta[] = [
  { id: "manga", name: "Manga Page", family: "Hand-Drawn & Print", global: "MANGA" },
  { id: "blueprint", name: "Engineering Blueprint", family: "Technical", global: "BP" },
  { id: "voxel", name: "Voxel Diorama", family: "Dimensional", global: "VOXEL" },
  { id: "music-video", name: "Kinetic Music Video", family: "Cinema & Social", global: "MV" },
  { id: "product-launch", name: "Product Launch Reveal", family: "Explainer", global: "LAUNCH_STYLE" },
  { id: "vintage-lithograph", name: "Vintage Lithograph", family: "Print & Archival", global: "LITHO" },
  { id: "wireframe", name: "Hidden-Line Wireframe", family: "Dimensional", global: "WIREFRAME" },
  { id: "low-poly", name: "Low-Poly Faceted", family: "Dimensional", global: "LOWPOLY" },
  { id: "flat-science", name: "Flat-Vector Science", family: "Explainer", global: "FLAT_SCI" },
  { id: "tech-glow", name: "Tech Glow HUD", family: "Explainer", global: "TECH_GLOW" },
  { id: "chalkboard-math", name: "Chalkboard Math", family: "Technical", global: "CHALK_MATH" },
  { id: "risograph", name: "Paper Cutout / Risograph", family: "Print & Editorial", global: "RISO" },
  { id: "retro-crt", name: "Retro CRT / Terminal", family: "Retro Digital", global: "CRT" },
  { id: "synthwave", name: "Synthwave Neon", family: "Retro Digital", global: "SYNTHWAVE" },
  { id: "film-noir", name: "Film Noir Documentary", family: "Cinema & Archival", global: "NOIR" },
  { id: "whiteboard", name: "Whiteboard Marker", family: "Hand-Crafted", global: "WHITEBOARD" },
  { id: "watercolor", name: "Watercolor Wash", family: "Hand-Crafted", global: "WATERCOLOR" },
  { id: "clay-iso", name: "Claymation Pastel", family: "Dimensional", global: "CLAY" },
  { id: "editorial-map", name: "Editorial Documentary Map", family: "Print & Editorial", global: "DOC_MAP" },
  { id: "swiss-bauhaus", name: "Swiss Grid / Bauhaus Kinetic", family: "Design & Editorial", global: "SWISS" },
  { id: "news-journal", name: "Financial Data Journal", family: "Design & Editorial", global: "JOURNAL" },
  { id: "brutalist", name: "Neo-Brutalist Social Reels", family: "Design & Editorial", global: "BRUTAL" },
  { id: "circuit-pcb", name: "Circuit PCB / Hardware Schematic", family: "Tech & Science", global: "PCB" },
  { id: "xray-scan", name: "Medical X-Ray / Thermal Scan", family: "Tech & Science", global: "XRAY" },
  { id: "pixel-rpg", name: "Pixel Art / 16-Bit RPG", family: "Tech & Science", global: "PIXEL" },
  { id: "ukiyoe", name: "Ukiyo-e Woodblock Print", family: "Art & Craft", global: "UKIYOE" },
  { id: "art-deco", name: "Art Deco / Golden Luxury", family: "Art & Craft", global: "DECO" },
  { id: "origami", name: "Origami / Layered Papercraft", family: "Art & Craft", global: "ORIGAMI" },
  { id: "custom", name: "Custom Canvas Engine", family: "Custom", global: "CUSTOM" },
]

export function getStyleName(styleId: string): string {
  const found = STYLE_LIST.find((s) => s.id === styleId)
  return found ? found.name : styleId
}

interface RawNarration {
  engine?: string
  voice?: string
  duration?: number
  cast?: Record<string, string | { engine?: string; voice?: string }>
  beats?: Array<{ start?: number; chapter?: string; text?: string; engine?: string; voice?: string }>
  social?: { title?: string; description?: string; tags?: string[]; containsSyntheticMedia?: boolean }
}

interface RawSocial {
  youtube?: {
    title?: string
    description?: string
    tags?: string[]
    defaultLanguage?: string
    containsSyntheticMedia?: boolean
  }
  instagram?: { caption?: string }
  tiktok?: { caption?: string }
  facebook?: { description?: string }
  x?: { text?: string }
  linkedin?: { title?: string; commentary?: string }
}

interface RawYouTubeUploadLedger {
  uploads?: unknown
}

interface RawPipelineState {
  projects?: Record<
    string,
    {
      topic?: string
      updatedAt?: string
      steps?: Record<string, { status: string; at: string }>
      uploads?: Record<
        string,
        { status: string; at: string; mode: string; scheduleAt?: string; error?: string }
      >
    }
  >
}

function safeReadJson<T>(filePath: string): T | null {
  if (!existsSync(filePath)) return null
  try {
    return JSON.parse(readFileSync(filePath, "utf8")) as T
  } catch {
    return null
  }
}

function safeReadText(filePath: string, maxChars = 48_000): string {
  if (!existsSync(filePath)) return ""
  try {
    const content = readFileSync(filePath, "utf8")
    return content.length > maxChars ? content.slice(0, maxChars) : content
  } catch {
    return ""
  }
}

function humanizeSlug(id: string): string {
  return id
    .split(/[-_]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ")
}

function detectStyle(id: string, visualsCode: string, storyboardCode: string): string {
  const combined = `${visualsCode}\n${storyboardCode.slice(0, 6000)}`
  const checks: Array<[string, RegExp]> = [
    ["wireframe", /\b(?:window\.)?WIREFRAME\b|wireframe/i],
    ["film-noir", /\b(?:window\.)?NOIR\b|film-noir/i],
    ["tech-glow", /\b(?:window\.)?TECH_GLOW\b|tech-glow/i],
    ["flat-science", /\b(?:window\.)?FLAT_SCI\b|flat-science|Flat-Vector Science/i],
    ["editorial-map", /\b(?:window\.)?DOC_MAP\b|\bwindow\.MAP\b|editorial-map/i],
    ["manga", /\b(?:window\.)?MANGA\b/],
    ["blueprint", /\b(?:window\.)?BP\b|blueprint/i],
    ["voxel", /\b(?:window\.)?VOXEL\b|voxel/i],
    ["music-video", /\b(?:window\.)?MV\b|music-video/i],
    ["vintage-lithograph", /\b(?:window\.)?LITHO\b|lithograph/i],
    ["low-poly", /\b(?:window\.)?LOWPOLY\b|low-poly/i],
    ["product-launch", /\b(?:window\.)?LAUNCH_STYLE\b|product-launch/i],
    ["chalkboard-math", /\b(?:window\.)?CHALK_MATH\b/],
    ["risograph", /\b(?:window\.)?RISO\b/],
    ["retro-crt", /\b(?:window\.)?CRT\b/],
    ["synthwave", /\b(?:window\.)?SYNTHWAVE\b/],
    ["whiteboard", /\b(?:window\.)?WHITEBOARD\b/],
    ["watercolor", /\b(?:window\.)?WATERCOLOR\b|watercolor/i],
    ["clay-iso", /\b(?:window\.)?CLAY\b/],
    ["swiss-bauhaus", /\b(?:window\.)?SWISS\b|swiss-bauhaus/i],
    ["news-journal", /\b(?:window\.)?JOURNAL\b|news-journal/i],
    ["brutalist", /\b(?:window\.)?BRUTAL\b|brutalist/i],
    ["circuit-pcb", /\b(?:window\.)?PCB\b|circuit-pcb/i],
    ["xray-scan", /\b(?:window\.)?XRAY\b|xray-scan/i],
    ["pixel-rpg", /\b(?:window\.)?PIXEL\b|pixel-rpg/i],
    ["ukiyoe", /\b(?:window\.)?UKIYOE\b|ukiyoe/i],
    ["art-deco", /\b(?:window\.)?DECO\b|art-deco/i],
    ["origami", /\b(?:window\.)?ORIGAMI\b|origami/i],
  ]
  for (const [styleId, re] of checks) {
    if (re.test(combined)) return styleId
  }
  if (/devil-tree/i.test(id)) return "watercolor"
  if (/knight-capital/i.test(id)) return "wireframe"
  if (/password-entropy/i.test(id)) return "low-poly"
  if (/time-zones/i.test(id)) return "vintage-lithograph"
  if (/launch/i.test(id)) return "product-launch"
  return "custom"
}

function detectLanguage(
  narration: RawNarration | null,
  social: RawSocial | null,
  visualsCode: string,
  dirFiles: string[]
): "en" | "th" | "bilingual" {
  const hasThNarrationFile = dirFiles.some((f) => /narration-th\.json/i.test(f))
  if (hasThNarrationFile) return "bilingual"

  const langMatch = visualsCode.match(/\blang\s*:\s*["'](th|en)["']/i)
  const voice = narration?.voice ?? ""
  if (/^th-TH/i.test(voice) || langMatch?.[1]?.toLowerCase() === "th") return "th"

  const sample = [
    narration?.beats?.[0]?.text ?? "",
    social?.youtube?.title ?? "",
    visualsCode.slice(0, 800),
  ].join(" ")

  const thaiChars = (sample.match(/[\u0E00-\u0E7F]/g) ?? []).length
  if (thaiChars > 8) return "th"
  return "en"
}

function extractTitleFromCode(visualsCode: string, storyboardCode: string): string | null {
  const firstComment = visualsCode.match(/^\/\/\s*(.+)$/m)?.[1]?.trim()
  if (firstComment && firstComment.length >= 6 && firstComment.length <= 120) {
    const cleaned = firstComment
      .replace(/\s*·\s*Built on.*$/i, "")
      .replace(/\s*\(Aug \d+, \d{4}\)$/i, "")
      .trim()
    if (!/^(local|plain|generated|auto)/i.test(cleaned)) {
      return cleaned
    }
  }
  const htmlTitle = storyboardCode.match(/<title>([^<]+)<\/title>/i)?.[1]?.trim()
  if (htmlTitle) {
    return htmlTitle.replace(/\s*[-–—|]\s*Storyboard.*$/i, "").trim()
  }
  return null
}

function extractSeries(id: string, visualsCode: string): { series?: string; episode?: number } {
  const seriesBlock = visualsCode.match(/series\s*:\s*\{[\s\S]{0,280}?\}/)
  if (seriesBlock) {
    const name = seriesBlock[0].match(/name\s*:\s*["']([^"']+)["']/)?.[1]
    const epRaw = seriesBlock[0].match(/episode\s*:\s*(\d+)/)?.[1]
    if (name) {
      return { series: name, episode: epRaw ? Number(epRaw) : undefined }
    }
  }
  const epMatch = id.match(/^([a-z0-9-]+?)[-_](?:s(\d+)[-_])?ep(\d+)/i)
  if (epMatch) {
    const rawPrefix = epMatch[1].replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
    const season = epMatch[2] ? ` S${epMatch[2]}` : ""
    return { series: `${rawPrefix}${season}`, episode: Number(epMatch[3]) }
  }
  return {}
}

function extractDurationAndFps(
  narration: RawNarration | null,
  timingCode: string,
  visualsCode: string
): { durationSec?: number; fps?: number } {
  let durationSec: number | undefined
  if (typeof narration?.duration === "number" && narration.duration > 0) {
    durationSec = Math.round(narration.duration * 10) / 10
  } else {
    const timingDur = timingCode.match(/duration\s*[:=]\s*([\d.]+)/)?.[1]
    const visualsDur = visualsCode.match(/duration\s*:\s*([\d.]+)/)?.[1]
    const raw = timingDur ?? visualsDur
    if (raw && Number(raw) > 0) durationSec = Math.round(Number(raw) * 10) / 10
  }

  let fps: number | undefined
  const fpsMatch = visualsCode.match(/\bfps\s*:\s*(\d{2})\b/)?.[1]
  if (fpsMatch) {
    fps = Number(fpsMatch)
  } else if (visualsCode.includes("window.TIMING") || visualsCode.includes("window.H")) {
    fps = 60
  } else if (visualsCode.length > 0) {
    fps = 30
  }

  return { durationSec, fps }
}

function inferWave(caps: ProjectCapabilities, visualsCode: string, fps?: number): string {
  if (!caps.hasVisuals && !caps.hasStoryboard) return "Draft"
  if (caps.hasCreatorOverlay || caps.hasTiktokKit || (caps.hasThumb && caps.hasVerticalCover)) {
    return "Wave E"
  }
  if (caps.hasCaptions || caps.hasLayoutZones || caps.hasSfx) {
    return "Wave D"
  }
  if (visualsCode.includes("clips:") || visualsCode.includes("mapcast")) {
    return "Wave B"
  }
  if (
    caps.hasTiming &&
    (/NOIR|TECH_GLOW|FLAT_SCI|DOC_MAP/.test(visualsCode) || caps.hasStoryboard)
  ) {
    return "Wave C"
  }
  if (visualsCode.includes("DOC_MAP") || visualsCode.includes("window.MAP")) {
    return "Wave A"
  }
  if (visualsCode.includes("window.H") || fps === 60) {
    return "v0.5.0"
  }
  return "v0.2.0"
}

export function computeTotals(
  performance: Partial<Record<PlatformCode, PlatformPerformance>>
): ProjectTotals {
  let views = 0
  let likes = 0
  let comments = 0
  let shares = 0
  let saves = 0
  let followersGained = 0
  let watchSum = 0
  let watchWeight = 0
  let ctrSum = 0
  let ctrCount = 0
  const platformsPublished: PlatformCode[] = []

  for (const p of ALL_PLATFORMS) {
    const m = performance[p]
    if (!m) continue
    if (m.views > 0 || m.url || m.publishedAt) {
      platformsPublished.push(p)
    }
    views += m.views || 0
    likes += m.likes || 0
    comments += m.comments || 0
    shares += m.shares || 0
    saves += m.saves || 0
    followersGained += m.followersGained || 0
    if (typeof m.avgWatchPercent === "number" && Number.isFinite(m.avgWatchPercent)) {
      const w = Math.max(1, m.views || 1)
      watchSum += m.avgWatchPercent * w
      watchWeight += w
    }
    if (typeof m.ctrPercent === "number" && Number.isFinite(m.ctrPercent)) {
      ctrSum += m.ctrPercent
      ctrCount += 1
    }
  }

  const engagements = likes + comments + shares + saves
  const engagementRate = views > 0 ? Math.round((engagements / views) * 10000) / 100 : 0
  const followersPer1k = views > 0 ? Math.round((followersGained / views) * 1000 * 100) / 100 : 0
  const avgWatchPercent = watchWeight > 0 ? Math.round((watchSum / watchWeight) * 10) / 10 : null
  const avgCtrPercent = ctrCount > 0 ? Math.round((ctrSum / ctrCount) * 10) / 10 : null

  return {
    views,
    likes,
    comments,
    shares,
    saves,
    followersGained,
    engagementRate,
    followersPer1k,
    avgWatchPercent,
    avgCtrPercent,
    platformsPublished,
  }
}

function scanMediaAndLint(
  repoRoot: string,
  projectDir: string,
  outDir: string,
  id: string
): {
  media: ProjectMedia
  hasThumb: boolean
  hasVerticalCover: boolean
  hasTiktokKit: boolean
  hasSrt: boolean
  lintStatus: "pass" | "issues" | "none"
  lintIssueCount: number
  latestMtimeMs: number
} {
  const mp4s: MediaMp4[] = []
  const stills: Array<{ name: string; relPath: string }> = []
  let thumbnail: string | undefined
  let coverVertical: string | undefined
  let lintSheet: string | undefined
  let hasTiktokKit = false
  let hasSrt = false
  let lintStatus: "pass" | "issues" | "none" = "none"
  let lintIssueCount = 0
  let latestMtimeMs = 0

  const trackMtime = (full: string) => {
    try {
      const st = statSync(full)
      if (st.mtimeMs > latestMtimeMs) latestMtimeMs = st.mtimeMs
      return st
    } catch {
      return null
    }
  }

  const storyboardPath = join(projectDir, "storyboard.html")
  const explainerPath = join(projectDir, "explainer.html")
  const storyboard = existsSync(storyboardPath) ? relative(repoRoot, storyboardPath) : undefined
  const explainer = existsSync(explainerPath) ? relative(repoRoot, explainerPath) : undefined

  if (existsSync(outDir)) {
    const entries = readdirSync(outDir, { withFileTypes: true })
    for (const entry of entries) {
      const full = join(outDir, entry.name)
      const rel = relative(repoRoot, full)

      if (entry.isDirectory()) {
        if (/tiktok-kit/i.test(entry.name)) {
          hasTiktokKit = true
        }
        if (entry.name.startsWith("lint-")) {
          const belongsToId =
            outDir.startsWith(projectDir) ||
            entry.name === `lint-${id}` ||
            entry.name.startsWith(`lint-${id}-`)
          if (!belongsToId) continue
          const reportPath = join(full, "report.json")
          const report = safeReadJson<{ issues?: unknown[] }>(reportPath)
          if (report) {
            const count = Array.isArray(report.issues) ? report.issues.length : 0
            lintIssueCount += count
            if (lintStatus !== "issues") {
              lintStatus = count === 0 ? "pass" : "issues"
            }
          }
          const sheetPath = join(full, "sheet.png")
          if (!lintSheet && existsSync(sheetPath)) {
            lintSheet = relative(repoRoot, sheetPath)
          }
        }
        if (entry.name === "preview") {
          try {
            const previewFiles = readdirSync(full)
              .filter((f) => /\.png$/i.test(f))
              .sort()
            for (const pf of previewFiles.slice(0, 12)) {
              const pFull = join(full, pf)
              trackMtime(pFull)
              stills.push({ name: pf, relPath: relative(repoRoot, pFull) })
            }
          } catch {}
        }
        continue
      }

      if (/\.mp4$/i.test(entry.name)) {
        // For canonical examples living in shared examples/tutorial/out/, filter by project id prefix
        const belongsToId =
          outDir.startsWith(projectDir) ||
          entry.name === `${id}.mp4` ||
          entry.name.startsWith(`${id}-`)
        if (!belongsToId) continue
        const st = trackMtime(full)
        const aspect: MediaMp4["aspect"] = /-vertical\.mp4$/i.test(entry.name)
          ? "9:16"
          : /-square\.mp4$/i.test(entry.name)
            ? "1:1"
            : "16:9"
        mp4s.push({
          name: entry.name,
          relPath: rel,
          aspect,
          sizeMB: st ? Math.round((st.size / (1024 * 1024)) * 10) / 10 : 0,
          updatedAt: st ? st.mtime.toISOString() : new Date().toISOString(),
        })
      } else if (/\.srt$/i.test(entry.name)) {
        if (outDir.startsWith(projectDir) || entry.name.startsWith(id)) {
          hasSrt = true
        }
      } else if (/\.png$/i.test(entry.name)) {
        const belongsToId =
          outDir.startsWith(projectDir) ||
          entry.name.startsWith(`${id}-`) ||
          entry.name === `${id}.png`
        if (!belongsToId) continue
        trackMtime(full)
        if (/cover-vertical\.png$/i.test(entry.name)) {
          coverVertical = rel
        } else if (/thumb\.png$/i.test(entry.name)) {
          thumbnail = rel
        } else {
          stills.push({ name: entry.name, relPath: rel })
        }
      }
    }
  }

  // Sort MP4s so 9:16 comes first for short-form creators, then 16:9, then 1:1
  const order = { "9:16": 0, "16:9": 1, "1:1": 2 }
  mp4s.sort((a, b) => order[a.aspect] - order[b.aspect] || a.name.localeCompare(b.name))
  stills.sort((a, b) => a.name.localeCompare(b.name))

  return {
    media: {
      mp4s,
      thumbnail,
      coverVertical,
      stills: stills.slice(0, 16),
      storyboard,
      explainer,
      lintSheet,
    },
    hasThumb: Boolean(thumbnail),
    hasVerticalCover: Boolean(coverVertical),
    hasTiktokKit,
    hasSrt,
    lintStatus,
    lintIssueCount,
    latestMtimeMs,
  }
}

const EDGE_NEURAL_VOICE_RE = /^[a-z]{2,3}-[A-Z]{2}-[A-Za-z0-9]+Neural$/

function isGenericEdgeVoice(engine?: string, voice?: string): boolean {
  const normalizedEngine = typeof engine === "string" ? engine.trim().toLowerCase() : ""
  if (normalizedEngine === "edge") return true
  if (normalizedEngine && normalizedEngine !== "edge") return false
  const trimmedVoice = typeof voice === "string" ? voice.trim() : ""
  if (!trimmedVoice) return true
  return EDGE_NEURAL_VOICE_RE.test(trimmedVoice)
}

function usesGenericEdgeTts(narration: RawNarration | null): boolean {
  if (!narration) return false
  const rootEngine =
    typeof narration.engine === "string" ? narration.engine.trim().toLowerCase() : undefined
  if (isGenericEdgeVoice(rootEngine, narration.voice)) return true

  if (narration.cast && typeof narration.cast === "object" && !Array.isArray(narration.cast)) {
    for (const entry of Object.values(narration.cast)) {
      if (typeof entry === "string") {
        if (isGenericEdgeVoice(rootEngine, entry)) return true
      } else if (entry && typeof entry === "object") {
        const castEngine = entry.engine ?? rootEngine
        if (isGenericEdgeVoice(castEngine, entry.voice)) return true
      }
    }
  }

  if (Array.isArray(narration.beats)) {
    for (const beat of narration.beats) {
      if (!beat || typeof beat !== "object") continue
      if (beat.engine || beat.voice) {
        const beatEngine = beat.engine ?? rootEngine
        const beatVoice = beat.voice ?? narration.voice
        if (isGenericEdgeVoice(beatEngine, beatVoice)) return true
      }
    }
  }

  return false
}

function normalizeLedgerChannel(raw?: unknown): string {
  const cleaned = typeof raw === "string" ? raw.trim().toLowerCase().replace(/^@+/, "") : ""
  if (!cleaned || ["default", "legacy", "main", "primary"].includes(cleaned)) {
    return "default"
  }
  const slug = cleaned
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/\.+/g, "-")
    .replace(/^-+|-+$/g, "")
  return slug || "default"
}

function countUploadedYouTubeChannels(
  youtubeLedger: RawYouTubeUploadLedger | null | undefined,
  projectId: string
): number {
  const uploads = Array.isArray(youtubeLedger?.uploads) ? youtubeLedger.uploads : []
  const targetId = projectId.trim().toLowerCase()
  const channels = new Set<string>()
  for (const entry of uploads) {
    if (!entry || typeof entry !== "object") continue
    const rec = entry as { projectId?: unknown; channel?: unknown }
    if (typeof rec.projectId !== "string") continue
    if (rec.projectId.trim().toLowerCase() === targetId) {
      channels.add(normalizeLedgerChannel(rec.channel))
    }
  }
  return channels.size
}

function buildChecklist(
  caps: ProjectCapabilities,
  hookText: string | undefined,
  overrideChecklist?: Partial<ReviewChecklist>,
  policyCtx?: {
    narration: RawNarration | null
    social: RawSocial | null
    uploadedYouTubeChannels: number
  }
): ReviewChecklist {
  const hasExplicitDisclosure =
    typeof policyCtx?.social?.youtube?.containsSyntheticMedia === "boolean" ||
    typeof policyCtx?.narration?.social?.containsSyntheticMedia === "boolean"
  const originalVoiceDefault =
    caps.hasNarration && caps.hasVoice && !usesGenericEdgeTts(policyCtx?.narration ?? null)
  const channelUniqueDefault = (policyCtx?.uploadedYouTubeChannels ?? 0) <= 1

  return {
    hook3s: overrideChecklist?.hook3s ?? Boolean(hookText && hookText.length >= 12),
    lintClean: overrideChecklist?.lintClean ?? caps.lintStatus === "pass",
    audioNormalized: overrideChecklist?.audioNormalized ?? (caps.hasVoice && caps.hasScore),
    captionsSynced: overrideChecklist?.captionsSynced ?? (caps.hasCaptions || caps.hasSrt),
    thumbnailReady: overrideChecklist?.thumbnailReady ?? (caps.hasThumb || caps.hasVerticalCover),
    ctaAndSeries: overrideChecklist?.ctaAndSeries ?? caps.hasCreatorOverlay,
    syntheticDisclosureReviewed: overrideChecklist?.syntheticDisclosureReviewed ?? hasExplicitDisclosure,
    originalVoiceAndScript: overrideChecklist?.originalVoiceAndScript ?? originalVoiceDefault,
    channelUnique: overrideChecklist?.channelUnique ?? channelUniqueDefault,
  }
}

function inferStatus(
  mp4Count: number,
  caps: ProjectCapabilities,
  pipelineUploads: Record<string, { status: string; scheduleAt?: string }>,
  totals: ProjectTotals
): WorkflowStatus {
  const hasLiveUpload = Object.values(pipelineUploads).some((u) => u.status === "published")
  if (hasLiveUpload || totals.views > 0 || totals.platformsPublished.length > 0) {
    return "published"
  }
  const hasScheduledUpload = Object.values(pipelineUploads).some(
    (u) => u.status === "scheduled" || Boolean(u.scheduleAt)
  )
  if (hasScheduledUpload) {
    return "scheduled"
  }
  if (mp4Count > 0) {
    return "ready-to-review"
  }
  if (caps.hasVisuals || caps.hasStoryboard || caps.hasNarration || caps.hasScore) {
    return "in-progress"
  }
  return "draft"
}

function scanSingleProjectDir(
  repoRoot: string,
  id: string,
  projectDir: string,
  outDir: string,
  source: "local" | "canonical",
  pipelineState: RawPipelineState | null,
  costRates: CostRates,
  override?: ProjectOverride,
  youtubeLedger?: RawYouTubeUploadLedger | null
): ProjectRecord {
  const dirFiles = existsSync(projectDir) ? readdirSync(projectDir) : []
  const narration = safeReadJson<RawNarration>(join(projectDir, "narration.json"))
  const socialRaw = safeReadText(join(projectDir, "social.json"), 16_000)
  const social = safeReadJson<RawSocial>(join(projectDir, "social.json"))
  const visualsCode = safeReadText(join(projectDir, "visuals.js"))
  const scoreCode = safeReadText(join(projectDir, "score.js"), 12_000)
  const timingCode = safeReadText(join(projectDir, "timing.js"), 12_000)
  const storyboardCode = safeReadText(join(projectDir, "storyboard.html"), 8_000)

  const {
    media,
    hasThumb,
    hasVerticalCover,
    hasTiktokKit,
    hasSrt,
    lintStatus,
    lintIssueCount,
    latestMtimeMs,
  } = scanMediaAndLint(repoRoot, projectDir, outDir, id)

  const tutorialPublic = join(repoRoot, "examples", "tutorial", "public")
  const hasVoice =
    dirFiles.some((f) => /-voice\.mp3$/i.test(f)) ||
    existsSync(join(tutorialPublic, `${id}-voice.mp3`))
  const hasCaptions =
    dirFiles.some((f) => /-captions\.json$/i.test(f)) ||
    existsSync(join(tutorialPublic, `${id}-captions.json`))
  const hasCreatorOverlay =
    /\b(?:presenter|engagementPrompts|progressBar|series)\s*:/i.test(visualsCode)
  const hasLayoutZones = /\bLAYOUT\b/.test(visualsCode)
  const hasSfx = /\bk\.sfx\b/.test(scoreCode)

  const capabilities: ProjectCapabilities = {
    hasVisuals: visualsCode.length > 0,
    hasScore: scoreCode.length > 0,
    hasTiming: timingCode.length > 0,
    hasNarration: Boolean(narration),
    hasVoice,
    hasCaptions,
    hasSrt,
    hasSocial: Boolean(social),
    hasStoryboard: Boolean(media.storyboard),
    hasExplainer: Boolean(media.explainer),
    hasThumb,
    hasVerticalCover,
    hasTiktokKit,
    hasCreatorOverlay,
    hasLayoutZones,
    hasSfx,
    lintStatus,
    lintIssueCount,
  }

  const detectedStyle = detectStyle(id, visualsCode, storyboardCode)
  const style = override?.style || detectedStyle
  const lang = override?.lang || detectLanguage(narration, social, visualsCode, dirFiles)
  const { durationSec, fps } = extractDurationAndFps(narration, timingCode, visualsCode)
  const wave = inferWave(capabilities, visualsCode, fps)
  const extractedSeries = extractSeries(id, visualsCode)

  const beats: ProjectBeat[] = (Array.isArray(narration?.beats) ? narration.beats : []).map((b) => ({
    start: b?.start,
    chapter: b?.chapter,
    text: typeof b?.text === "string" ? b.text.trim() : "",
  }))

  const discoveredTitle =
    social?.youtube?.title?.replace(/\s*#shorts\b/gi, "").trim() ||
    narration?.social?.title?.replace(/\s*#shorts\b/gi, "").trim() ||
    extractTitleFromCode(visualsCode, storyboardCode) ||
    humanizeSlug(id)

  const pipelineProj = pipelineState?.projects?.[id]
  const pipelineUploads = pipelineProj?.uploads ?? {}
  const pipelineScheduledAt = Object.values(pipelineUploads)
    .map((u) => u.scheduleAt)
    .filter((v): v is string => typeof v === "string" && !Number.isNaN(Date.parse(v)))
    .sort((a, b) => Date.parse(a) - Date.parse(b))[0]
  const performance = override?.performance ?? {}
  const totals = computeTotals(performance)
  const inferred = inferStatus(media.mp4s.length, capabilities, pipelineUploads, totals)
  const status: WorkflowStatus = override?.status ?? inferred
  const statusSource = override?.status ? "manual" : "inferred"

  const hookText = override?.hookText ?? beats[0]?.text
  const tags = Array.from(
    new Set([
      ...(override?.tags ?? []),
      ...(social?.youtube?.tags ?? narration?.social?.tags ?? []).slice(0, 8),
    ])
  )

  let mtimeMs = latestMtimeMs
  try {
    const dirStat = statSync(projectDir)
    if (dirStat.mtimeMs > mtimeMs) mtimeMs = dirStat.mtimeMs
  } catch {}
  const overrideTs = override?.updatedAt ? Date.parse(override.updatedAt) : 0
  const updatedAt = new Date(Math.max(mtimeMs, overrideTs, 0) || Date.now()).toISOString()

  const costSignals = extractProjectCostSignals(
    projectDir,
    dirFiles,
    visualsCode,
    socialRaw,
    hasVoice,
    capabilities.hasScore
  )
  const cost = calculateProjectCost({
    signals: costSignals,
    durationSec,
    fps,
    mp4s: media.mp4s,
    totals,
    rates: costRates,
    override: override?.cost,
  })

  return {
    id,
    title: override?.title?.trim() || discoveredTitle,
    topic: override?.topic?.trim() || pipelineProj?.topic || discoveredTitle,
    source,
    dirPath: relative(repoRoot, projectDir),
    status,
    statusSource,
    style,
    styleName: getStyleName(style),
    wave,
    lang,
    series: override?.series ?? extractedSeries.series,
    episode: override?.episode ?? extractedSeries.episode,
    durationSec,
    fps,
    beatCount: beats.length,
    hookText,
    beats,
    tags,
    notes: override?.notes ?? "",
    priority: override?.priority ?? "medium",
    targetDate: override?.targetDate,
    scheduledAt: override?.scheduledAt ?? pipelineScheduledAt,
    scheduledPlatforms: override?.scheduledPlatforms,
    scheduleNotes: override?.scheduleNotes,
    targetPlatforms: override?.targetPlatforms ?? ["yt", "tt", "ig", "fb"],
    checklist: buildChecklist(capabilities, hookText, override?.checklist, {
      narration,
      social,
      uploadedYouTubeChannels: countUploadedYouTubeChannels(youtubeLedger, id),
    }),
    capabilities,
    media,
    pipelineUploads,
    performance,
    snapshots: override?.snapshots ?? [],
    totals,
    cost,
    updatedAt,
  }
}

export function scanAllProjects(repoRoot: string, studioData: StudioDataFile): ProjectRecord[] {
  const projectsRoot = join(repoRoot, "projects")
  const tutorialRoot = join(repoRoot, "examples", "tutorial")
  const canonicalRoot = join(tutorialRoot, "src", "videos")
  const tutorialOut = join(tutorialRoot, "out")
  const pipelineState = safeReadJson<RawPipelineState>(join(projectsRoot, ".pipeline-state.json"))
  const youtubeLedger = safeReadJson<RawYouTubeUploadLedger>(join(projectsRoot, ".youtube-uploads.json"))
  const costRates = sanitizeCostRates(studioData.costRates)

  const recordsById = new Map<string, ProjectRecord>()

  // 1. Scan local projects/
  if (existsSync(projectsRoot)) {
    for (const entry of readdirSync(projectsRoot, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      if (entry.name.startsWith(".") || /-shared$/i.test(entry.name)) continue
      const dir = join(projectsRoot, entry.name)
      const rec = scanSingleProjectDir(
        repoRoot,
        entry.name,
        dir,
        join(dir, "out"),
        "local",
        pipelineState,
        costRates,
        studioData.overrides[entry.name],
        youtubeLedger
      )
      recordsById.set(entry.name, rec)
    }
  }

  // 2. Scan canonical examples/tutorial/src/videos/
  if (existsSync(canonicalRoot)) {
    for (const entry of readdirSync(canonicalRoot, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      if (entry.name.startsWith(".") || recordsById.has(entry.name)) continue
      const dir = join(canonicalRoot, entry.name)
      const rec = scanSingleProjectDir(
        repoRoot,
        entry.name,
        dir,
        tutorialOut,
        "canonical",
        pipelineState,
        costRates,
        studioData.overrides[entry.name],
        youtubeLedger
      )
      recordsById.set(entry.name, rec)
    }
  }

  // 3. Add draft-only projects stored in studioData.overrides
  for (const [id, ov] of Object.entries(studioData.overrides)) {
    if (recordsById.has(id)) continue
    const performance = ov.performance ?? {}
    const totals = computeTotals(performance)
    const emptyCaps: ProjectCapabilities = {
      hasVisuals: false,
      hasScore: false,
      hasTiming: false,
      hasNarration: false,
      hasVoice: false,
      hasCaptions: false,
      hasSrt: false,
      hasSocial: false,
      hasStoryboard: false,
      hasExplainer: false,
      hasThumb: false,
      hasVerticalCover: false,
      hasTiktokKit: false,
      hasCreatorOverlay: false,
      hasLayoutZones: false,
      hasSfx: false,
      lintStatus: "none",
      lintIssueCount: 0,
    }
    const style = ov.style || "tech-glow"
    const draftCost = calculateProjectCost({
      signals: {
        narrationSpecs: [],
        hasVoice: false,
        hasScore: false,
        hasMusicMp3: false,
        hasLyrics: false,
        authoredChars: 0,
      },
      mp4s: [],
      totals,
      rates: costRates,
      override: ov.cost,
    })
    recordsById.set(id, {
      id,
      title: ov.title?.trim() || humanizeSlug(id),
      topic: ov.topic?.trim() || ov.title?.trim() || humanizeSlug(id),
      source: "draft-only",
      status: ov.status ?? "draft",
      statusSource: "manual",
      style,
      styleName: getStyleName(style),
      wave: "Draft",
      lang: ov.lang ?? "en",
      series: ov.series,
      episode: ov.episode,
      beatCount: 0,
      hookText: ov.hookText,
      beats: [],
      tags: ov.tags ?? [],
      notes: ov.notes ?? "",
      priority: ov.priority ?? "medium",
      targetDate: ov.targetDate,
      scheduledAt: ov.scheduledAt,
      scheduledPlatforms: ov.scheduledPlatforms,
      scheduleNotes: ov.scheduleNotes,
      targetPlatforms: ov.targetPlatforms ?? ["yt", "tt", "ig"],
      checklist: buildChecklist(emptyCaps, ov.hookText, ov.checklist),
      capabilities: emptyCaps,
      media: { mp4s: [], stills: [] },
      pipelineUploads: {},
      performance,
      snapshots: ov.snapshots ?? [],
      totals,
      cost: draftCost,
      updatedAt: ov.updatedAt ?? ov.createdAt ?? new Date().toISOString(),
    })
  }

  return Array.from(recordsById.values()).sort(
    (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || a.id.localeCompare(b.id)
  )
}

export function slugifyProjectId(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
}

export function isSafeProjectId(id: string): boolean {
  return /^[a-z0-9][a-z0-9-_]{0,64}$/i.test(id)
}

export function getBestPreviewRelPath(project: ProjectRecord): string | undefined {
  return (
    project.media.coverVertical ||
    project.media.thumbnail ||
    project.media.stills[0]?.relPath ||
    project.media.lintSheet
  )
}

export function describeFileName(relPath: string): string {
  return basename(relPath)
}
