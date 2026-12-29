// YouTube 2025–2026 Policy Guardrails for Faceless & AI-Assisted Channels
// Covers:
//   1. Official YouTube Data API v3 `status.containsSyntheticMedia` resolution
//   2. Human-authorship provenance footer for description transparency
//   3. Cross-channel duplicate upload ledger (prevents Reused Content strikes across multiple channels)
//   4. Pre-flight Inauthentic Content policy linter (generic Edge TTS, YMYL advice, template bursts, standalone AI music)

import { createHash } from "node:crypto"
import {
  closeSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs"
import { dirname, join } from "node:path"
import { normalizeYouTubeChannelProfile } from "./youtube-meta"

export type PolicySeverity = "error" | "warn" | "info"

export interface PolicyFinding {
  code:
    | "CROSS_CHANNEL_DUPLICATE"
    | "SAME_CHANNEL_DUPLICATE"
    | "GENERIC_EDGE_TTS"
    | "LEGACY_UNTRACKED_VOICE"
    | "YMYL_SENSITIVE_ADVICE"
    | "TEMPLATE_BURST"
    | "STANDALONE_AI_MUSIC"
    | "TRADEMARK_SPEC_AD"
    | "NEAR_DUPLICATE_MOVIE_CUTS"
    | "SYNTHETIC_MEDIA_REVIEW"
  severity: PolicySeverity
  message: string
  remediation: string
}

export interface SyntheticDisclosureResult {
  containsSyntheticMedia: boolean
  source: "cli" | "config" | "inferred" | "default"
  reason: string
}

export interface YouTubeUploadLedgerEntry {
  projectId: string
  channel: string
  videoId?: string
  aspect: "9:16" | "16:9" | "1:1"
  sha256?: string
  title?: string
  series?: string
  uploadedAt: string
  publishAt?: string
}

export interface YouTubeUploadLedger {
  version: 1
  uploads: YouTubeUploadLedgerEntry[]
}

export interface CrossChannelDuplicateCheck {
  isDuplicate: boolean
  matchedBy?: "projectId" | "sha256"
  existing?: YouTubeUploadLedgerEntry
  message?: string
}

export interface PolicyAuditInput {
  projectId: string
  channel: string
  aspect?: "9:16" | "16:9" | "1:1"
  blockSameChannelDuplicate?: boolean
  title?: string
  description?: string
  style?: string
  series?: string
  lang?: string
  narration?: {
    engine?: string
    voice?: string
    beats?: Array<{ text?: string; engine?: string; voice?: string }>
    cast?: Record<string, string | { engine?: string; voice?: string }>
  } | null
  hasNarration?: boolean
  hasLegacyVoiceFile?: boolean
  hasLyrics?: boolean
  musicSource?: string
  storyboardText?: string
  multipleFullMovieVariants?: string[]
  containsSyntheticMedia?: boolean
  videoSha256?: string
  ledger?: YouTubeUploadLedger
  now?: Date
  publishAt?: string
  burstWindowHours?: number
  burstMaxSameSeries?: number
}

export interface PolicyAuditResult {
  ok: boolean
  errors: PolicyFinding[]
  warnings: PolicyFinding[]
  info: PolicyFinding[]
  findings: PolicyFinding[]
}

export const DEFAULT_UPLOAD_LEDGER_REL = join("projects", ".youtube-uploads.json")

// ----------------------------------------------------------------------------
// 1. Generic Edge TTS Detection
// ----------------------------------------------------------------------------

const EDGE_NEURAL_VOICE_RE = /^[a-z]{2,3}-[A-Z]{2}-[A-Za-z0-9]+Neural$/

export function isGenericEdgeTtsVoice(engine?: string, voice?: string): boolean {
  const normalizedEngine = (engine ?? "").trim().toLowerCase()
  if (normalizedEngine === "edge") return true
  if (normalizedEngine && normalizedEngine !== "edge") return false
  // When engine is omitted, code-motion defaults to Edge TTS; stock Microsoft *Neural names confirm it.
  if (!voice?.trim()) return true
  return EDGE_NEURAL_VOICE_RE.test(voice.trim())
}

export function detectGenericEdgeTtsInNarration(narration?: PolicyAuditInput["narration"]): {
  usesGenericEdge: boolean
  voices: string[]
} {
  if (!narration) return { usesGenericEdge: false, voices: [] }
  const found = new Set<string>()
  const rootEngine = narration.engine?.trim().toLowerCase()

  if (isGenericEdgeTtsVoice(rootEngine, narration.voice)) {
    found.add(narration.voice?.trim() || "edge-default")
  }

  if (narration.cast) {
    for (const entry of Object.values(narration.cast)) {
      const castEngine = typeof entry === "string" ? rootEngine : (entry.engine ?? rootEngine)
      const castVoice = typeof entry === "string" ? entry : entry.voice
      if (isGenericEdgeTtsVoice(castEngine, castVoice)) {
        found.add(castVoice?.trim() || "edge-default")
      }
    }
  }

  for (const beat of narration.beats ?? []) {
    const beatEngine = beat.engine ?? rootEngine
    const beatVoice = beat.voice ?? narration.voice
    if (beat.engine || beat.voice) {
      if (isGenericEdgeTtsVoice(beatEngine, beatVoice)) {
        found.add(beatVoice?.trim() || "edge-default")
      }
    }
  }

  return {
    usesGenericEdge: found.size > 0,
    voices: Array.from(found),
  }
}

// ----------------------------------------------------------------------------
// 2. Official `status.containsSyntheticMedia` Disclosure Resolver
// ----------------------------------------------------------------------------

const REALISTIC_SYNTHETIC_CUE_RE =
  /\b(photorealistic(?:\s+ai)?|ai\s+news\s+anchor|synthetic\s+footage|live-action\s+(?:music\s+video|shot|clips?)|veo\s*\d|openai\s+sora|sora\s*\d|runway\s+gen|kling\s*ai|heygen|wan\s*2(?:\.\d+)?|ltx[-_]?video|minimax\s+(?:video|hailuo)|hailuo|seedance|pika\s*\d|luma\s+dream|generated\s+(?:with|by)\s+(?:veo|sora|kling|runway|wan|luma|pika|heygen))\b/i

export function resolveSyntheticMediaDisclosure(opts: {
  cliSynthetic?: boolean
  cliNoSynthetic?: boolean
  configValue?: boolean
  description?: string
  tags?: string[]
  extraContext?: string
}): SyntheticDisclosureResult {
  if (opts.cliSynthetic) {
    return {
      containsSyntheticMedia: true,
      source: "cli",
      reason: "Explicitly enabled via --synthetic flag.",
    }
  }
  if (opts.cliNoSynthetic) {
    return {
      containsSyntheticMedia: false,
      source: "cli",
      reason: "Explicitly disabled via --no-synthetic flag.",
    }
  }
  if (typeof opts.configValue === "boolean") {
    return {
      containsSyntheticMedia: opts.configValue,
      source: "config",
      reason: `Configured in social.json (youtube.containsSyntheticMedia=${opts.configValue}).`,
    }
  }
  const haystack = `${opts.description ?? ""} ${(opts.tags ?? []).join(" ")} ${opts.extraContext ?? ""}`
  if (REALISTIC_SYNTHETIC_CUE_RE.test(haystack)) {
    return {
      containsSyntheticMedia: true,
      source: "inferred",
      reason: "Detected realistic AI video/synthetic footage cue (e.g. Wan2.2/Veo/Sora/live-action AI clips); defaulting containsSyntheticMedia=true for safety.",
    }
  }
  return {
    containsSyntheticMedia: false,
    source: "default",
    reason: "Stylized Canvas 2D / Remotion motion graphics do not require YouTube's realistic synthetic-media label.",
  }
}

// ----------------------------------------------------------------------------
// 3. Human-Authorship Provenance Footer
// ----------------------------------------------------------------------------

export function buildProvenanceLine(opts: {
  channel: string
  lang?: string
  customText?: string
  creatorName?: string
  creatorHandle?: string
}): string {
  if (opts.customText?.trim()) return opts.customText.trim()
  const isThai = (opts.lang ?? "").toLowerCase().startsWith("th")
  const creatorName =
    opts.creatorName?.trim() ||
    process.env.REMOTION_CREATOR_NAME?.trim() ||
    process.env.REMOTION_COPYRIGHT_OWNER?.trim() ||
    ""
  const creatorHandle =
    opts.creatorHandle?.trim() ||
    process.env.REMOTION_YOUTUBE_HANDLE?.trim() ||
    process.env.REMOTION_SOCIAL_HANDLE?.trim() ||
    ""
  const byPart =
    creatorName && creatorHandle
      ? `${creatorName} (${creatorHandle})`
      : creatorName || creatorHandle

  if (isThai) {
    return byPart
      ? `🎨 แอนิเมชันสร้างด้วยโค้ด Canvas 2D และ Remotion โดย ${byPart} · ขับเคลื่อนด้วย code-motion-skill`
      : "🎨 แอนิเมชันสร้างด้วยโค้ด Canvas 2D และ Remotion · ขับเคลื่อนด้วย code-motion-skill"
  }
  return byPart
    ? `🎨 Hand-coded Canvas 2D & Remotion motion graphics by ${byPart} · Built with code-motion-skill`
    : "🎨 Hand-coded Canvas 2D & Remotion motion graphics · Built with code-motion-skill"
}

export function injectProvenanceIntoDescription(
  description: string,
  opts: {
    channel: string
    lang?: string
    provenance?: boolean | string
    disabledByCli?: boolean
  }
): { description: string; injected: boolean; line?: string } {
  const normalizedChannel = normalizeYouTubeChannelProfile(opts.channel)
  if (opts.disabledByCli || opts.provenance === false) {
    return { description, injected: false }
  }

  // Enabled by default on secondary/faceless channels, opt-in on primary default channel
  const shouldEnable =
    typeof opts.provenance === "string"
      ? opts.provenance.trim().length > 0
      : typeof opts.provenance === "boolean"
        ? opts.provenance
        : normalizedChannel !== "default"

  if (!shouldEnable) {
    return { description, injected: false }
  }

  const line = buildProvenanceLine({
    channel: normalizedChannel,
    lang: opts.lang,
    customText: typeof opts.provenance === "string" ? opts.provenance : undefined,
  })

  // Idempotent: avoid duplicating if already mentioned
  const lower = description.toLowerCase()
  if (lower.includes(line.toLowerCase()) || lower.includes("code-motion-skill")) {
    return { description, injected: false, line }
  }

  const trimmed = description.trim()
  const candidate = trimmed ? `${trimmed}\n\n${line}` : line
  if (candidate.length > 5000) {
    return { description, injected: false, line }
  }

  return { description: candidate, injected: true, line }
}

// ----------------------------------------------------------------------------
// 4. Cross-Channel Duplicate Upload Ledger
// ----------------------------------------------------------------------------

export function getUploadLedgerPath(repoRoot: string): string {
  return join(repoRoot, DEFAULT_UPLOAD_LEDGER_REL)
}

export function loadYouTubeUploadLedger(ledgerPath: string): YouTubeUploadLedger {
  if (!existsSync(ledgerPath)) {
    return { version: 1, uploads: [] }
  }
  try {
    const raw = JSON.parse(readFileSync(ledgerPath, "utf8")) as Partial<YouTubeUploadLedger>
    return {
      version: 1,
      uploads: Array.isArray(raw.uploads) ? raw.uploads : [],
    }
  } catch (err) {
    const backupPath = `${ledgerPath}.corrupt.${Date.now()}.bak`
    try {
      copyFileSync(ledgerPath, backupPath)
      console.warn(
        `[youtube-policy] ⚠️ Malformed upload ledger at ${ledgerPath} (${err instanceof Error ? err.message : String(err)}); backed up to ${backupPath}.`
      )
    } catch {
      console.warn(`[youtube-policy] ⚠️ Malformed upload ledger at ${ledgerPath}; starting fresh in memory.`)
    }
    return { version: 1, uploads: [] }
  }
}

export function saveYouTubeUploadLedger(ledgerPath: string, ledger: YouTubeUploadLedger): void {
  mkdirSync(dirname(ledgerPath), { recursive: true })
  const tmpPath = `${ledgerPath}.${process.pid}.${Date.now()}.tmp`
  writeFileSync(tmpPath, JSON.stringify(ledger, null, 2) + "\n")
  renameSync(tmpPath, ledgerPath)
}

export function computeFileSha256(filePath: string): string | undefined {
  if (!existsSync(filePath)) return undefined
  const hash = createHash("sha256")
  const fd = openSync(filePath, "r")
  const chunk = Buffer.allocUnsafe(1024 * 1024)
  try {
    while (true) {
      const bytesRead = readSync(fd, chunk, 0, chunk.length, null)
      if (bytesRead <= 0) break
      hash.update(bytesRead === chunk.length ? chunk : chunk.subarray(0, bytesRead))
    }
  } finally {
    closeSync(fd)
  }
  return hash.digest("hex")
}

export function checkCrossChannelDuplicate(
  ledger: YouTubeUploadLedger,
  params: { projectId: string; channel: string; sha256?: string }
): CrossChannelDuplicateCheck {
  const targetChannel = normalizeYouTubeChannelProfile(params.channel)
  const cleanId = params.projectId.trim().toLowerCase()

  const byProject = ledger.uploads.find(
    (entry) =>
      entry.projectId.trim().toLowerCase() === cleanId &&
      normalizeYouTubeChannelProfile(entry.channel) !== targetChannel
  )
  if (byProject) {
    return {
      isDuplicate: true,
      matchedBy: "projectId",
      existing: byProject,
      message: `Project "${params.projectId}" was already uploaded to YouTube channel "${byProject.channel}"${byProject.videoId ? ` (videoId: ${byProject.videoId})` : ""} on ${byProject.uploadedAt}. Uploading the same project to "${targetChannel}" risks a Reused Content flag.`,
    }
  }

  if (params.sha256) {
    const byHash = ledger.uploads.find(
      (entry) =>
        entry.sha256 &&
        entry.sha256 === params.sha256 &&
        normalizeYouTubeChannelProfile(entry.channel) !== targetChannel
    )
    if (byHash) {
      return {
        isDuplicate: true,
        matchedBy: "sha256",
        existing: byHash,
        message: `Identical rendered MP4 (sha256 ${params.sha256.slice(0, 12)}…) was already uploaded to YouTube channel "${byHash.channel}" as "${byHash.projectId}". Re-uploading identical media across channels risks a Reused Content strike.`,
      }
    }
  }

  return { isDuplicate: false }
}

export function checkSameChannelDuplicate(
  ledger: YouTubeUploadLedger,
  params: {
    projectId: string
    channel: string
    aspect?: "9:16" | "16:9" | "1:1"
    sha256?: string
  }
): CrossChannelDuplicateCheck {
  const targetChannel = normalizeYouTubeChannelProfile(params.channel)
  const cleanId = params.projectId.trim().toLowerCase()

  const byProject = ledger.uploads.find(
    (entry) =>
      entry.projectId.trim().toLowerCase() === cleanId &&
      normalizeYouTubeChannelProfile(entry.channel) === targetChannel &&
      (!params.aspect || entry.aspect === params.aspect)
  )
  if (byProject) {
    const vidTag = byProject.videoId ? ` (videoId: ${byProject.videoId})` : ""
    const schedTag = byProject.publishAt ? `, scheduled for ${byProject.publishAt}` : ""
    return {
      isDuplicate: true,
      matchedBy: "projectId",
      existing: byProject,
      message: `Project "${params.projectId}" (${byProject.aspect}) was already uploaded to the same YouTube channel "${targetChannel}"${vidTag} on ${byProject.uploadedAt}${schedTag}. Re-uploading creates duplicate videos on the channel.`,
    }
  }

  if (params.sha256) {
    const byHash = ledger.uploads.find(
      (entry) =>
        entry.sha256 &&
        entry.sha256 === params.sha256 &&
        normalizeYouTubeChannelProfile(entry.channel) === targetChannel
    )
    if (byHash) {
      const vidTag = byHash.videoId ? ` (videoId: ${byHash.videoId})` : ""
      return {
        isDuplicate: true,
        matchedBy: "sha256",
        existing: byHash,
        message: `Identical rendered MP4 (sha256 ${params.sha256.slice(0, 12)}…) was already uploaded to YouTube channel "${targetChannel}" as "${byHash.projectId}"${vidTag}. Re-uploading creates duplicate videos on the channel.`,
      }
    }
  }

  return { isDuplicate: false }
}

function isProcessAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (err: any) {
    return err?.code === "EPERM"
  }
}

export interface YouTubeUploadLockHandle {
  lockPath: string
  release: () => void
}

/**
 * Acquires an atomic exclusive lockfile alongside the upload ledger to prevent
 * concurrent duplicate uploads of the same (channel, projectId, aspect).
 */
export function acquireYouTubeUploadLock(
  ledgerPath: string,
  params: {
    channel: string
    projectId: string
    aspect: "9:16" | "16:9" | "1:1"
    ttlMs?: number
  }
): YouTubeUploadLockHandle {
  const ttlMs = params.ttlMs ?? 15 * 60 * 1000
  const safeChannel = normalizeYouTubeChannelProfile(params.channel).replace(/[^a-z0-9_-]/gi, "_")
  const safeProject = params.projectId.trim().toLowerCase().replace(/[^a-z0-9_-]/gi, "_")
  const safeAspect = params.aspect.replace(":", "x")
  const lockPath = `${ledgerPath}.${safeChannel}__${safeProject}__${safeAspect}.lock`

  mkdirSync(dirname(lockPath), { recursive: true })

  const tryCreate = (): boolean => {
    try {
      const fd = openSync(lockPath, "wx", 0o600)
      try {
        writeFileSync(
          fd,
          JSON.stringify({
            pid: process.pid,
            channel: normalizeYouTubeChannelProfile(params.channel),
            projectId: params.projectId,
            aspect: params.aspect,
            startedAt: new Date().toISOString(),
          }),
          "utf8"
        )
      } finally {
        closeSync(fd)
      }
      return true
    } catch (err: any) {
      if (err?.code === "EEXIST") return false
      throw err
    }
  }

  const inspectStale = (): { stale: boolean; existingInfo: string } => {
    try {
      const raw = readFileSync(lockPath, "utf8")
      const parsed = JSON.parse(raw) as { pid?: number; startedAt?: string }
      const ageMs = parsed.startedAt
        ? Date.now() - Date.parse(parsed.startedAt)
        : Date.now() - statSync(lockPath).mtimeMs
      const pidAlive = typeof parsed.pid === "number" ? isProcessAlive(parsed.pid) : true
      const existingInfo = parsed.pid
        ? ` (pid ${parsed.pid}, started ${parsed.startedAt ?? "unknown"})`
        : ""
      return {
        stale: !pidAlive || (Number.isFinite(ageMs) && ageMs > ttlMs),
        existingInfo,
      }
    } catch {
      try {
        const ageMs = Date.now() - statSync(lockPath).mtimeMs
        return { stale: ageMs > ttlMs, existingInfo: "" }
      } catch {
        return { stale: true, existingInfo: "" }
      }
    }
  }

  if (!tryCreate()) {
    const { stale, existingInfo } = inspectStale()

    if (stale) {
      // Serialize stale-lock reclamation so two concurrent contenders cannot unlink each other's fresh lock
      const reclaimPath = `${lockPath}.reclaim`
      let reclaimFd: number | null = null
      try {
        reclaimFd = openSync(reclaimPath, "wx", 0o600)
        // Re-verify staleness after acquiring the reclaim guard
        if (inspectStale().stale) {
          try {
            unlinkSync(lockPath)
          } catch {
            // another process already removed it
          }
        }
      } catch (err: any) {
        if (err?.code !== "EEXIST") throw err
      } finally {
        if (reclaimFd !== null) {
          try {
            closeSync(reclaimFd)
          } catch {
            // ignore
          }
          try {
            unlinkSync(reclaimPath)
          } catch {
            // ignore
          }
        }
      }
      if (!tryCreate()) {
        throw new Error(
          `Another YouTube upload for "${params.projectId}" (${params.aspect}) on channel "${params.channel}" is already in progress. Wait for it to finish before retrying.`
        )
      }
    } else {
      throw new Error(
        `Another YouTube upload for "${params.projectId}" (${params.aspect}) on channel "${params.channel}" is already in progress${existingInfo}. Wait for it to finish before retrying.`
      )
    }
  }

  let released = false
  return {
    lockPath,
    release: () => {
      if (released) return
      released = true
      try {
        unlinkSync(lockPath)
      } catch {
        // ignore if already removed
      }
    },
  }
}

export function recordYouTubeUpload(
  ledger: YouTubeUploadLedger,
  entry: Omit<YouTubeUploadLedgerEntry, "channel" | "uploadedAt"> & {
    channel: string
    uploadedAt?: string
  }
): YouTubeUploadLedger {
  const normalized: YouTubeUploadLedgerEntry = {
    ...entry,
    channel: normalizeYouTubeChannelProfile(entry.channel),
    uploadedAt: entry.uploadedAt ?? new Date().toISOString(),
  }
  const cleanId = normalized.projectId.trim().toLowerCase()
  const filtered = ledger.uploads.filter(
    (u) =>
      !(
        u.projectId.trim().toLowerCase() === cleanId &&
        normalizeYouTubeChannelProfile(u.channel) === normalized.channel &&
        u.aspect === normalized.aspect
      )
  )
  return {
    version: 1,
    uploads: [...filtered, normalized],
  }
}

export function getUploadedChannelsForProject(ledger: YouTubeUploadLedger, projectId: string): string[] {
  const cleanId = projectId.trim().toLowerCase()
  const channels = new Set<string>()
  for (const entry of ledger.uploads) {
    if (entry.projectId.trim().toLowerCase() === cleanId) {
      channels.add(normalizeYouTubeChannelProfile(entry.channel))
    }
  }
  return Array.from(channels)
}

/**
 * Infers which YouTube channel profile a recorded Studio upload belongs to
 * using explicit `@handle` in notes, oEmbed `author_url`, or fallback handle.
 */
export function inferChannelProfileFromUploadMeta(meta: {
  notes?: string
  authorUrl?: string
  authorName?: string
  fallbackHandle?: string
  primaryHandle?: string
}): string {
  const primaryNorm = (meta.primaryHandle ?? process.env.REMOTION_YOUTUBE_HANDLE ?? "")
    .trim()
    .toLowerCase()
    .replace(/^@+/, "")

  const resolveMatchedHandle = (rawHandle: string): string => {
    const clean = rawHandle.trim().toLowerCase().replace(/^@+/, "")
    if (!clean) return "default"
    if (primaryNorm && clean === primaryNorm) return "default"
    return normalizeYouTubeChannelProfile(clean)
  }

  const urlMatch = (meta.authorUrl ?? "").match(/youtube\.com\/(@[a-zA-Z0-9._-]+)/i)
  if (urlMatch?.[1]) {
    return resolveMatchedHandle(urlMatch[1])
  }

  const noteMatch = (meta.notes ?? "").match(/(?:^|[\s([{"'])(@[a-zA-Z0-9._-]{2,})/)
  if (noteMatch?.[1]) {
    return resolveMatchedHandle(noteMatch[1])
  }

  if (meta.authorName?.trim()) {
    return resolveMatchedHandle(meta.authorName)
  }

  if (meta.fallbackHandle?.trim()) {
    return resolveMatchedHandle(meta.fallbackHandle)
  }
  return "default"
}

// ----------------------------------------------------------------------------
// 5. Pre-Flight YouTube Inauthentic Content Policy Linter
// ----------------------------------------------------------------------------

const YMYL_ADVICE_PATTERNS: Array<{ category: string; regex: RegExp }> = [
  {
    category: "medical/health advice",
    regex:
      /\b(cure\s+(?:your|this|cancer|disease|diabetes|illness|insomnia|anxiety)|treat\s+(?:cancer|disease|diabetes|illness|symptoms?|infection)|dosage|prescription|medical\s+advice|medical\s+diagnos(?:e|is)|diagnose\s+(?:your|yourself|disease|illness)|doctor\s+recommends|miracle\s+remedy)\b|รักษาโรค|สูตรยา|หมอแนะนำ|วิธีรักษา/i,
  },
  {
    category: "financial/investment advice",
    regex:
      /\b(buy\s+this\s+stock|guaranteed\s+returns?|financial\s+advice|crypto\s+signals?|get\s+rich\s+quick|100x\s+coin|investment\s+recommendation)\b|แนะนำหุ้น|รวยเร็ว|การันตีกำไร|ลงทุนแล้วรวย/i,
  },
  {
    category: "legal advice",
    regex: /\b(legal\s+advice|how\s+to\s+sue|lawyer\s+explains\s+your\s+rights)\b|คำปรึกษากฎหมาย|ฟ้องร้องอย่างไร/i,
  },
]

const HIGH_TEMPLATE_RISK_SERIES_RE = /(?:horoscope|zodiac|tarot|ดวง|ราศี|ดูดวง|top-\d+|facts-\d+)/i
export const TRADEMARK_BRAND_SPEC_RE =
  /\b(coca[- ]?cola|pepsi|starbucks|mcdonald'?s|nike|adidas|louis\s+vuitton|rolex|ferrari|disney)\b/i
export const COMMERCIAL_SPEC_CONTEXT_RE = /\b(commercial|ad\b|refresh|campaign|promo|spot|sensory\s+commercial)\b|โฆษณา/i

export function inferSeriesKey(projectId: string, explicitSeries?: string): string | undefined {
  if (explicitSeries?.trim()) return explicitSeries.trim().toLowerCase()
  const stripped = projectId
    .trim()
    .toLowerCase()
    .replace(/[-_](?:s\d+[-_]?)?ep\d+[a-z0-9-]*$/i, "")
    .replace(/[-_](?:part|pt|vol|v)\d+$/i, "")
  return stripped !== projectId.trim().toLowerCase() ? stripped : undefined
}

export function auditYouTubePolicy(input: PolicyAuditInput): PolicyAuditResult {
  const findings: PolicyFinding[] = []
  const channel = normalizeYouTubeChannelProfile(input.channel)
  const targetTimeMs =
    input.publishAt && !Number.isNaN(Date.parse(input.publishAt))
      ? Date.parse(input.publishAt)
      : (input.now ?? new Date()).getTime()
  const burstWindowHours = input.burstWindowHours ?? 48
  const burstMaxSameSeries = input.burstMaxSameSeries ?? 2

  // Check 1: Cross-channel duplicate upload (blocking error)
  if (input.ledger) {
    const dup = checkCrossChannelDuplicate(input.ledger, {
      projectId: input.projectId,
      channel,
      sha256: input.videoSha256,
    })
    if (dup.isDuplicate && dup.message) {
      findings.push({
        code: "CROSS_CHANNEL_DUPLICATE",
        severity: "error",
        message: dup.message,
        remediation:
          "Keep each channel's uploads unique, or create a substantively different cut with original human commentary before uploading (override with --allow-duplicate only if intentional).",
      })
    }

    // Check 1b: Same-channel duplicate upload (enabled during upload pre-flight)
    if (input.blockSameChannelDuplicate) {
      const sameDup = checkSameChannelDuplicate(input.ledger, {
        projectId: input.projectId,
        channel,
        aspect: input.aspect,
        sha256: input.videoSha256,
      })
      if (sameDup.isDuplicate && sameDup.message) {
        findings.push({
          code: "SAME_CHANNEL_DUPLICATE",
          severity: "error",
          message: sameDup.message,
          remediation:
            "Delete the existing duplicate in YouTube Studio first, update metadata via `--update-localizations <videoId>`, or pass `--allow-duplicate` only if intentionally re-uploading.",
        })
      }
    }
  }

  // Check 2: Generic stock Edge TTS voice warning
  const edgeCheck = detectGenericEdgeTtsInNarration(input.narration)
  if (edgeCheck.usesGenericEdge) {
    findings.push({
      code: "GENERIC_EDGE_TTS",
      severity: "warn",
      message: `Narration uses stock Microsoft Edge TTS (${edgeCheck.voices.join(", ")}). Stock neural voices are a common trigger for YouTube's Inauthentic Content review on faceless channels.`,
      remediation:
        "Re-generate voiceover with your own voice or creator voice clone: `bun run voiceover-beats " +
        input.projectId +
        " --preset creator` (or configure CREATOR_VOICE_REF_AUDIO / CREATOR_ELEVENLABS_VOICE_ID in .env).",
    })
  }

  // Check 2b: Legacy pre-baked voice MP3 with no narration.json (e.g. v0.2.0 Edge TTS exports)
  if (input.hasLegacyVoiceFile && !input.hasNarration) {
    findings.push({
      code: "LEGACY_UNTRACKED_VOICE",
      severity: "warn",
      message: `Project "${input.projectId}" has a pre-baked voice MP3 but no narration.json (likely legacy v0.2.0 Edge TTS).`,
      remediation:
        "Migrate to narration.json and re-generate voiceover with local/Paxa/ElevenLabs or creator voice before uploading to a monetized channel.",
    })
  }

  // Check 3: YMYL / Sensitive advice check
  const scriptText = (input.narration?.beats ?? []).map((b) => b.text ?? "").join(" ")
  const combinedText = `${input.title ?? ""} ${input.description ?? ""} ${scriptText}`
  for (const { category, regex } of YMYL_ADVICE_PATTERNS) {
    if (regex.test(combinedText)) {
      findings.push({
        code: "YMYL_SENSITIVE_ADVICE",
        severity: "warn",
        message: `Content matches sensitive ${category} keywords. YouTube heavily restricts AI/faceless personas giving regulated advice.`,
        remediation:
          "Frame clearly as educational/observational commentary (not professional advice), add a clear disclaimer, or record this topic on-camera on your primary personal channel.",
      })
      break
    }
  }

  // Check 4: Template burst / high-repetition series check
  const seriesKey = inferSeriesKey(input.projectId, input.series)
  if (HIGH_TEMPLATE_RISK_SERIES_RE.test(`${input.projectId} ${seriesKey ?? ""} ${input.title ?? ""}`)) {
    findings.push({
      code: "TEMPLATE_BURST",
      severity: "warn",
      message: `Project "${input.projectId}" matches a high-template-scrutiny format (horoscope/zodiac/listicle). Repeated templated uploads can trigger Inauthentic Content demonetization.`,
      remediation:
        "Ensure each episode has distinct visuals, pacing, and narrative structure rather than swapping text into an identical template, and space uploads apart.",
    })
  } else if (input.ledger && seriesKey) {
    const windowMs = burstWindowHours * 3600 * 1000
    const recentSameSeries = input.ledger.uploads.filter((u) => {
      if (normalizeYouTubeChannelProfile(u.channel) !== channel) return false
      const uSeries = inferSeriesKey(u.projectId, u.series)
      if (uSeries !== seriesKey) return false
      if (u.projectId.trim().toLowerCase() === input.projectId.trim().toLowerCase()) return false
      const ts = Date.parse(u.publishAt ?? u.uploadedAt)
      return !Number.isNaN(ts) && Math.abs(targetTimeMs - ts) <= windowMs
    })
    if (recentSameSeries.length >= burstMaxSameSeries) {
      findings.push({
        code: "TEMPLATE_BURST",
        severity: "warn",
        message: `Series "${seriesKey}" already has ${recentSameSeries.length} uploads on "${channel}" within ${burstWindowHours}h. Rapid back-to-back template uploads can look mass-produced.`,
        remediation: `Space episodes at least ${burstWindowHours}h apart using --schedule and vary episode hooks/visual staging.`,
      })
    }
  }

  // Check 5: Standalone AI music video check (2026 YouTube Gen-AI music rules)
  const isMusicVideo =
    (input.style ?? "").toLowerCase().includes("music-video") ||
    (Boolean(input.hasLyrics) && !input.hasNarration)
  const isAiMusic = /(?:suno|acestep|ace-step|lyria|elevenlabs)/i.test(input.musicSource ?? "")
  if (isMusicVideo && (isAiMusic || !input.hasNarration)) {
    findings.push({
      code: "STANDALONE_AI_MUSIC",
      severity: "warn",
      message: `Standalone music video detected without human narration${isAiMusic ? ` (${input.musicSource})` : ""}. Under YouTube's 2026 rules, fully Gen-AI music is excluded from YouTube Music/Premium royalty pools and faces stricter monetization scrutiny.`,
      remediation:
        "Use AI/procedural tracks as background beds under narrated explainers/stories rather than uploading standalone AI lyric videos to a monetized channel.",
    })
  }

  // Check 5b: Third-party trademark spec-ad risk (e.g. unofficial Coca-Cola commercial)
  const brandHaystack = `${input.projectId} ${input.title ?? ""} ${input.description ?? ""} ${input.storyboardText ?? ""}`
  const tmMatch = brandHaystack.match(TRADEMARK_BRAND_SPEC_RE)
  if (tmMatch && COMMERCIAL_SPEC_CONTEXT_RE.test(brandHaystack)) {
    findings.push({
      code: "TRADEMARK_SPEC_AD",
      severity: "warn",
      message: `Detected third-party trademark ("${tmMatch[1]}") in a commercial/spec-ad context. Unlicensed brand ads risk trademark takedowns or impersonation flags.`,
      remediation:
        "Do not monetize as a commercial ad. If shared as a technical/portfolio demo, label clearly as an unofficial spec study with no brand affiliation.",
    })
  }

  // Check 5c: Multiple full-length alternate-ending movie cuts sharing ~90% footage
  if (input.multipleFullMovieVariants && input.multipleFullMovieVariants.length > 1) {
    findings.push({
      code: "NEAR_DUPLICATE_MOVIE_CUTS",
      severity: "warn",
      message: `Found ${input.multipleFullMovieVariants.length} full-length movie cuts (${input.multipleFullMovieVariants.join(", ")}). Uploading near-identical long-form cuts risks a Reused/Repetitious Content flag.`,
      remediation:
        "Upload only ONE primary full movie cut to YouTube, and publish the alternate ending as a separate short bonus clip or linked end-screen video.",
    })
  }

  // Info: confirm synthetic disclosure status
  if (input.containsSyntheticMedia) {
    findings.push({
      code: "SYNTHETIC_MEDIA_REVIEW",
      severity: "info",
      message: "YouTube disclosure flag status.containsSyntheticMedia=true will be sent with this upload.",
      remediation: "Verify this matches realistic altered/synthetic visuals or voices in your video.",
    })
  }

  const errors = findings.filter((f) => f.severity === "error")
  const warnings = findings.filter((f) => f.severity === "warn")
  const info = findings.filter((f) => f.severity === "info")

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    info,
    findings,
  }
}

export function formatPolicyAuditReport(result: PolicyAuditResult, projectId: string, channel: string): string {
  const lines: string[] = []
  lines.push(`🛡️ YouTube Policy Guardrails (${projectId} -> ${channel}):`)
  if (result.findings.length === 0) {
    lines.push(`   ✅ Passed all checks (no policy warnings or blockers).`)
    return lines.join("\n")
  }
  for (const f of result.findings) {
    const icon = f.severity === "error" ? "❌" : f.severity === "warn" ? "⚠️" : "ℹ️"
    lines.push(`   ${icon} [${f.code}] ${f.message}`)
    lines.push(`      ↳ Fix: ${f.remediation}`)
  }
  return lines.join("\n")
}

// ----------------------------------------------------------------------------
// 6. Connected TV & Global Long-Form Readiness Audit (Rules #2, #3, #6, #8)
// ----------------------------------------------------------------------------

export interface TvReadinessFinding {
  code:
    | "TV_MASTER_MISSING"
    | "TV_RESOLUTION_LOW"
    | "MIDROLL_UNDER_8MIN"
    | "OPENING_SPOKEN_KEYWORDS"
    | "GLOBAL_LOCALIZATIONS_MISSING"
    | "NATIVE_CC_MISSING"
  severity: "warn" | "info"
  message: string
  remediation: string
}

export interface TvReadinessInput {
  projectId: string
  width?: number
  height?: number
  durationSec?: number
  title?: string
  narration?: {
    duration?: number
    beats?: Array<{ start?: number; text?: string }>
  } | null
  localizationCount?: number
  captionTrackCount?: number
}

export interface TvReadinessResult {
  tvReady: boolean
  midrollEligible: boolean
  findings: TvReadinessFinding[]
}

const STOPWORDS = new Set([
  "this",
  "that",
  "with",
  "from",
  "have",
  "will",
  "your",
  "what",
  "when",
  "where",
  "which",
  "their",
  "there",
  "about",
  "into",
  "over",
  "just",
  "than",
  "then",
  "they",
  "them",
  "shorts",
  "short",
  "episode",
  "part",
  "video",
])

export function extractTopicKeywords(title: string): string[] {
  const cleaned = title
    .replace(/#\S+/g, " ")
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ")
    .toLowerCase()
  const rawTokens = cleaned.split(/\s+/).filter(Boolean)
  const keywords: string[] = []
  const thaiSegmenter =
    typeof Intl !== "undefined" && typeof Intl.Segmenter === "function"
      ? new Intl.Segmenter("th", { granularity: "word" })
      : null

  const pushIfValid = (tok: string) => {
    const clean = tok.trim()
    if (!clean) return
    const isThai = /[\u0E00-\u0E7F]/.test(clean)
    if (isThai ? clean.length >= 3 : clean.length >= 4 && !STOPWORDS.has(clean)) {
      if (!keywords.includes(clean)) keywords.push(clean)
    }
  }

  for (const tok of rawTokens) {
    if (/[\u0E00-\u0E7F]/.test(tok) && thaiSegmenter) {
      for (const seg of thaiSegmenter.segment(tok)) {
        if (seg.isWordLike) pushIfValid(seg.segment)
      }
    } else {
      pushIfValid(tok)
    }
  }
  return keywords
}

export function auditTvGlobalReadiness(input: TvReadinessInput): TvReadinessResult {
  const findings: TvReadinessFinding[] = []
  const durationSec = input.durationSec ?? input.narration?.duration

  // 1. Connected TV 1080p / 4K Resolution Check (Rule #2)
  if (typeof input.width !== "number" || input.width <= 0) {
    findings.push({
      code: "TV_MASTER_MISSING",
      severity: "warn",
      message: `No rendered TV/landscape MP4 dimensions found for "${input.projectId}".`,
      remediation: `Render a 1080p or 4K TV master first: \`bun run render ${input.projectId} --tv\` (or \`--tv --4k\`).`,
    })
  } else if (input.width < 1920) {
    findings.push({
      code: "TV_RESOLUTION_LOW",
      severity: "warn",
      message: `Video width is ${input.width}px (${input.width}x${input.height ?? "?"}), which looks soft on 55–75" Connected TVs.`,
      remediation: `Render a 1080p or 4K TV master: \`bun run render ${input.projectId} --tv\` (or \`--tv --4k\`).`,
    })
  }

  // 2. 8-Minute Mid-Roll Ads Eligibility Check (Rule #3)
  const midrollEligible = typeof durationSec === "number" ? durationSec >= 480 : false
  if (typeof durationSec === "number" && durationSec > 0 && durationSec < 480) {
    const curMin = (durationSec / 60).toFixed(1)
    const remainingMin = ((480 - durationSec) / 60).toFixed(1)
    findings.push({
      code: "MIDROLL_UNDER_8MIN",
      severity: "warn",
      message: `Duration is ${curMin} min (${Math.round(durationSec)}s) — ${remainingMin} min short of YouTube's 8:00 (480s) mid-roll ad threshold.`,
      remediation:
        "Expand into an 8–12 min show episode or compile multiple season episodes into a Full Movie, and use Shorts as trailers linked via Related Video.",
    })
  }

  // 3. Opening 15s Spoken Keyword Check (Rule #8: YouTube listens to speech)
  if (input.title && input.narration?.beats && input.narration.beats.length > 0) {
    const openingSpeech = input.narration.beats
      .filter((b) => (b.start ?? 0) <= 15)
      .map((b) => b.text ?? "")
      .join(" ")
      .toLowerCase()
    const keywords = extractTopicKeywords(input.title)
    if (keywords.length > 0 && openingSpeech.trim().length > 0) {
      const matched = keywords.some((kw) => openingSpeech.includes(kw))
      if (!matched) {
        findings.push({
          code: "OPENING_SPOKEN_KEYWORDS",
          severity: "info",
          message: `None of the main title keywords (${keywords.slice(0, 4).join(", ")}) appear in the first 15s of narration.`,
          remediation:
            "YouTube indexes spoken audio rather than tags — speak your core topic phrase naturally in the opening 0–15s hook.",
        })
      }
    }
  }

  // 4. Global Multi-Language Localizations Check (Rule #6)
  if (typeof input.localizationCount === "number" && input.localizationCount === 0) {
    findings.push({
      code: "GLOBAL_LOCALIZATIONS_MISSING",
      severity: "warn",
      message: "No multi-language YouTube title/description localizations configured yet.",
      remediation: `Run \`bun run localize:yt ${input.projectId} --with-srt\` to unlock global YouTube Search & CTR.`,
    })
  }

  // 5. Native Closed Captions (.srt) Check (Rules #6 & #8)
  if (typeof input.captionTrackCount === "number" && input.captionTrackCount === 0) {
    findings.push({
      code: "NATIVE_CC_MISSING",
      severity: "warn",
      message: "No native .srt Closed Caption tracks found for global TV & auto-dub viewers.",
      remediation: `Run \`bun run captions ${input.projectId}\` and \`bun run localize:yt ${input.projectId} --with-srt\`.`,
    })
  }

  return {
    tvReady: !findings.some((f) => f.severity === "warn"),
    midrollEligible,
    findings,
  }
}

export function formatTvReadinessReport(result: TvReadinessResult, projectId: string): string {
  const lines: string[] = []
  lines.push(
    `📺 Connected TV & Global Long-Form Readiness (${projectId}) — Mid-roll 8m+: ${result.midrollEligible ? "✅ YES" : "⚠️ NO"}:`
  )
  if (result.findings.length === 0) {
    lines.push(`   ✅ TV-ready (1080p+/4K, 8m+ mid-roll eligible, opening keywords, localizations & CC ready).`)
    return lines.join("\n")
  }
  for (const f of result.findings) {
    const icon = f.severity === "warn" ? "⚠️" : "ℹ️"
    lines.push(`   ${icon} [${f.code}] ${f.message}`)
    lines.push(`      ↳ Tip: ${f.remediation}`)
  }
  return lines.join("\n")
}
