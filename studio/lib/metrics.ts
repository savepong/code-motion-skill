import { chmodSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import type { PlatformCode, PlatformPerformance } from "./types"
import { ALL_PLATFORMS } from "./types"

export class MetricsImportError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "MetricsImportError"
  }
}

export function loadWorkspaceEnv(repoRoot: string): void {
  const candidates = [
    join(repoRoot, "examples", "tutorial", ".env"),
    join(repoRoot, ".env"),
  ]
  for (const envPath of candidates) {
    if (!existsSync(envPath)) continue
    try {
      const content = readFileSync(envPath, "utf8")
      for (const rawLine of content.split("\n")) {
        const line = rawLine.trim()
        if (!line || line.startsWith("#")) continue
        const eq = line.indexOf("=")
        if (eq === -1) continue
        const key = line.slice(0, eq).trim()
        let val = line.slice(eq + 1).trim()
        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
          val = val.slice(1, -1)
        }
        if (key && !process.env[key]) {
          process.env[key] = val
        }
      }
    } catch {
      // Ignore unreadable env file
    }
  }
}

export function extractYouTubeVideoId(input: string): string | null {
  const trimmed = input.trim()
  if (!trimmed) return null
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed
  try {
    const u = new URL(trimmed)
    if (u.hostname.includes("youtu.be")) {
      const id = u.pathname.replace(/^\/+/, "").split("/")[0]
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null
    }
    if (u.pathname.startsWith("/shorts/")) {
      const id = u.pathname.split("/")[2]
      return id && /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null
    }
    const v = u.searchParams.get("v")
    if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v
  } catch {
    // Fall through to regex fallback
  }
  const m = trimmed.match(/(?:v=|youtu\.be\/|shorts\/)([a-zA-Z0-9_-]{11})/)
  return m?.[1] ?? null
}

/**
 * OAuth token file for the active YouTube channel profile. Mirrors the naming used by
 * examples/tutorial/scripts/youtube-meta.ts (`REMOTION_YOUTUBE_CHANNEL` → `.youtube-token.<id>.json`),
 * falling back to the legacy `.youtube-token.json` when no profile token exists yet.
 * Call after loadWorkspaceEnv so the profile variable is set.
 */
function trimDashes(s: string): string {
  let start = 0
  let end = s.length
  while (start < end && s[start] === "-") start++
  while (end > start && s[end - 1] === "-") end--
  return s.slice(start, end)
}

const LEGACY_PROFILE_ALIASES = new Set(["default", "legacy", "main", "primary"])

/**
 * Normalizes a channel profile name the same way examples/tutorial/scripts/youtube-meta.ts does.
 * Returns "default" for the legacy profile and undefined for names that cannot be a file slug.
 */
export function normalizeYouTubeProfileId(raw: string | undefined): string | undefined {
  const lowered = (raw ?? "").trim().toLowerCase().replace(/^@+/, "")
  if (!lowered || LEGACY_PROFILE_ALIASES.has(lowered)) return "default"
  if (lowered.includes("..") || lowered.includes("/") || lowered.includes("\\")) return undefined
  const slug = trimDashes(lowered.replace(/[^a-z0-9._-]+/g, "-").replace(/\.+/g, "-"))
  return slug || undefined
}

/** Profile slug of the channel uploads go to (REMOTION_YOUTUBE_CHANNEL), or "default". */
export function activeYouTubeProfileId(env: NodeJS.ProcessEnv = process.env): string {
  return normalizeYouTubeProfileId(env.REMOTION_YOUTUBE_CHANNEL) ?? "default"
}

const PROFILE_TOKEN_FILE = /^\.youtube-token\.([^/\\]+)\.json$/

/** Token file a profile owns; "default" maps to the legacy `.youtube-token.json`. */
export function youTubeTokenPathForProfile(repoRoot: string, profileId: string): string {
  const tutorialRoot = join(repoRoot, "examples", "tutorial")
  return profileId === "default"
    ? join(tutorialRoot, ".youtube-token.json")
    : join(tutorialRoot, `.youtube-token.${profileId}.json`)
}

/** Named profiles that have a token file (`.youtube-token.<profile>.json`). Excludes "default". */
export function listYouTubeProfileTokenIds(repoRoot: string): string[] {
  const tutorialRoot = join(repoRoot, "examples", "tutorial")
  if (!existsSync(tutorialRoot)) return []
  return readdirSync(tutorialRoot)
    .map((name) => PROFILE_TOKEN_FILE.exec(name)?.[1])
    .map((raw) => (raw ? normalizeYouTubeProfileId(raw) : undefined))
    .filter((id): id is string => !!id && id !== "default")
}

/**
 * Token file for the active channel. Falls back to the legacy token while the active profile
 * has none of its own (how Studio worked before channel profiles).
 */
export function resolveYouTubeTokenPath(repoRoot: string, env: NodeJS.ProcessEnv = process.env): string {
  const legacy = youTubeTokenPathForProfile(repoRoot, "default")
  const active = activeYouTubeProfileId(env)
  if (active === "default") return legacy
  const profilePath = youTubeTokenPathForProfile(repoRoot, active)
  return existsSync(profilePath) ? profilePath : legacy
}

/**
 * Token file a sync of this profile should use: the active channel keeps the legacy fallback,
 * any other channel only its own token, because the legacy token may belong to another channel.
 */
export function youTubeTokenPathForSync(
  repoRoot: string,
  profileId: string,
  env: NodeJS.ProcessEnv = process.env
): string {
  return profileId === activeYouTubeProfileId(env)
    ? resolveYouTubeTokenPath(repoRoot, env)
    : youTubeTokenPathForProfile(repoRoot, profileId)
}

export interface YouTubeApiAuth {
  apiKey?: string
  bearer?: string
  /** Why a saved OAuth token could not be used; private data (Analytics, retention) is unavailable. */
  authWarning?: string
}

export const YOUTUBE_REAUTH_HINT =
  "Run `bun run upload:yt --auth-only` in examples/tutorial to re-authorize YouTube."

interface StoredYouTubeToken {
  access_token?: string
  refresh_token?: string
  expiry_date?: number
}

function readOAuthClient(tutorialRoot: string): { clientId?: string; clientSecret?: string } {
  const clientId = process.env.YOUTUBE_CLIENT_ID
  const clientSecret = process.env.YOUTUBE_CLIENT_SECRET
  const secretsPath = join(tutorialRoot, "client_secrets.json")
  if ((clientId && clientSecret) || !existsSync(secretsPath)) return { clientId, clientSecret }
  const raw = JSON.parse(readFileSync(secretsPath, "utf8"))
  const creds = raw.installed || raw.web || raw
  return { clientId: creds.client_id, clientSecret: creds.client_secret }
}

/** Refreshes and saves the token; returns a bearer, or a warning saying why it could not. */
async function refreshStoredToken(
  tokenPath: string,
  tokenData: StoredYouTubeToken,
  client: { clientId?: string; clientSecret?: string }
): Promise<{ bearer?: string; authWarning?: string }> {
  if (!tokenData.refresh_token) {
    return { authWarning: `YouTube OAuth token expired and has no refresh token. ${YOUTUBE_REAUTH_HINT}` }
  }
  if (!client.clientId || !client.clientSecret) {
    return {
      authWarning: `YouTube OAuth client credentials missing (YOUTUBE_CLIENT_ID / client_secrets.json). ${YOUTUBE_REAUTH_HINT}`,
    }
  }
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: client.clientId,
      client_secret: client.clientSecret,
      refresh_token: tokenData.refresh_token,
      grant_type: "refresh_token",
    }).toString(),
  })
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string; error_description?: string }
    const reason = (body.error_description || body.error || `HTTP ${res.status}`).replace(/\.$/, "")
    return { authWarning: `YouTube OAuth token refresh failed (${reason}). ${YOUTUBE_REAUTH_HINT}` }
  }
  const fresh = (await res.json()) as { access_token: string; expires_in: number }
  tokenData.access_token = fresh.access_token
  tokenData.expiry_date = Date.now() + fresh.expires_in * 1000
  writeFileSync(tokenPath, JSON.stringify(tokenData, null, 2), { mode: 0o600 })
  try {
    chmodSync(tokenPath, 0o600)
  } catch {}
  return { bearer: fresh.access_token }
}

async function bearerFromStoredToken(
  repoRoot: string,
  tokenPath: string
): Promise<{ bearer?: string; authWarning?: string }> {
  if (!existsSync(tokenPath)) return {}
  try {
    const tokenData = JSON.parse(readFileSync(tokenPath, "utf8")) as StoredYouTubeToken
    if (tokenData.access_token && tokenData.expiry_date && tokenData.expiry_date > Date.now() + 60_000) {
      return { bearer: tokenData.access_token }
    }
    const client = readOAuthClient(join(repoRoot, "examples", "tutorial"))
    return await refreshStoredToken(tokenPath, tokenData, client)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return { authWarning: `YouTube OAuth token unusable (${msg}). ${YOUTUBE_REAUTH_HINT}` }
  }
}

/**
 * API credentials for YouTube: the bearer from a token file, else YOUTUBE_API_KEY.
 * `tokenPath` defaults to the active channel's token (see youTubeTokenPathForSync for others).
 */
export async function getYouTubeApiAuth(repoRoot: string, tokenPath?: string): Promise<YouTubeApiAuth> {
  loadWorkspaceEnv(repoRoot)
  const { bearer, authWarning } = await bearerFromStoredToken(
    repoRoot,
    tokenPath ?? resolveYouTubeTokenPath(repoRoot)
  )
  if (bearer) return { bearer }
  const apiKey = process.env.YOUTUBE_API_KEY
  if (apiKey) return { apiKey, authWarning }
  return { authWarning }
}

export async function fetchYouTubeVideoStats(
  repoRoot: string,
  urlOrId: string
): Promise<{
  videoId: string
  url: string
  title?: string
  publishedAt?: string
  views: number
  likes: number
  comments: number
}> {
  const videoId = extractYouTubeVideoId(urlOrId)
  if (!videoId) {
    throw new Error("Could not extract a valid 11-character YouTube video ID from the URL or ID.")
  }

  const auth = await getYouTubeApiAuth(repoRoot)
  if (!auth.bearer && !auth.apiKey) {
    throw new Error(
      "YouTube sync requires either YOUTUBE_API_KEY in examples/tutorial/.env or an authenticated .youtube-token.json (run `bun run upload:yt <id> --auth-only`)."
    )
  }

  const endpoint = new URL("https://www.googleapis.com/youtube/v3/videos")
  endpoint.searchParams.set("part", "statistics,snippet")
  endpoint.searchParams.set("id", videoId)
  if (auth.apiKey && !auth.bearer) {
    endpoint.searchParams.set("key", auth.apiKey)
  }

  const headers: Record<string, string> = {}
  if (auth.bearer) {
    headers.Authorization = `Bearer ${auth.bearer}`
  }

  const res = await fetch(endpoint.toString(), { headers })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`YouTube API error (${res.status}): ${text.slice(0, 200)}`)
  }

  const data = (await res.json()) as {
    items?: Array<{
      id: string
      snippet?: { title?: string; publishedAt?: string }
      statistics?: { viewCount?: string; likeCount?: string; commentCount?: string }
    }>
  }

  const item = data.items?.[0]
  if (!item) {
    throw new Error(`No YouTube video found for ID "${videoId}".`)
  }

  return {
    videoId,
    url: `https://www.youtube.com/watch?v=${videoId}`,
    title: item.snippet?.title,
    publishedAt: item.snippet?.publishedAt,
    views: Number(item.statistics?.viewCount ?? 0),
    likes: Number(item.statistics?.likeCount ?? 0),
    comments: Number(item.statistics?.commentCount ?? 0),
  }
}

export interface ImportedMetricRow {
  projectId: string
  platform: PlatformCode
  metrics: Omit<PlatformPerformance, "platform">
}

function normalizePlatform(raw: string): PlatformCode | null {
  const s = raw.trim().toLowerCase()
  if (s === "yt" || s === "youtube" || s === "shorts") return "yt"
  if (s === "tt" || s === "tiktok") return "tt"
  if (s === "ig" || s === "instagram" || s === "reels") return "ig"
  if (s === "fb" || s === "facebook") return "fb"
  if (s === "x" || s === "twitter") return "x"
  if (s === "li" || s === "linkedin") return "li"
  return ALL_PLATFORMS.includes(s as PlatformCode) ? (s as PlatformCode) : null
}

function parseCsvLine(line: string): string[] {
  const out: string[] = []
  let cur = ""
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"'
        i++
      } else {
        inQuotes = !inQuotes
      }
    } else if (ch === "," && !inQuotes) {
      out.push(cur.trim())
      cur = ""
    } else {
      cur += ch
    }
  }
  out.push(cur.trim())
  return out
}

export function parseMetricsImport(content: string): ImportedMetricRow[] {
  const trimmed = content.trim()
  if (!trimmed) return []

  // JSON array support
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    let parsed: unknown
    try {
      parsed = JSON.parse(trimmed)
    } catch {
      throw new MetricsImportError("Invalid JSON syntax in metrics import payload.")
    }
    const items = Array.isArray(parsed) ? parsed : [parsed]
    const rows: ImportedMetricRow[] = []
    for (const item of items) {
      if (!item || typeof item !== "object") continue
      const rec = item as Record<string, unknown>
      const projectId = String(rec.projectId ?? rec.id ?? "").trim()
      const platform = normalizePlatform(String(rec.platform ?? "yt"))
      if (!projectId || !platform) continue
      rows.push({
        projectId,
        platform,
        metrics: {
          url: rec.url ? String(rec.url) : undefined,
          publishedAt: rec.publishedAt ? String(rec.publishedAt) : undefined,
          views: Number(rec.views ?? 0),
          likes: Number(rec.likes ?? 0),
          comments: Number(rec.comments ?? 0),
          shares: Number(rec.shares ?? 0),
          saves: Number(rec.saves ?? 0),
          followersGained: Number(rec.followersGained ?? rec.followers ?? 0),
          avgWatchPercent:
            rec.avgWatchPercent !== undefined ? Number(rec.avgWatchPercent) : undefined,
          ctrPercent: rec.ctrPercent !== undefined ? Number(rec.ctrPercent) : undefined,
          notes: rec.notes ? String(rec.notes) : undefined,
          source: "csv",
        },
      })
    }
    return rows
  }

  // CSV support
  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0)
  if (lines.length < 2) return []
  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ""))
  const idx = (names: string[]) => headers.findIndex((h) => names.includes(h))

  const iProj = idx(["projectid", "id", "video", "videoid", "slug"])
  const iPlat = idx(["platform", "channel"])
  const iViews = idx(["views", "viewcount"])
  const iLikes = idx(["likes", "likecount"])
  const iComments = idx(["comments", "commentcount"])
  const iShares = idx(["shares", "sharecount"])
  const iSaves = idx(["saves", "bookmarks"])
  const iFollowers = idx(["followersgained", "followers", "subs", "subscribers"])
  const iWatch = idx(["avgwatchpercent", "retention", "watchpercent", "avgwatch"])
  const iCtr = idx(["ctrpercent", "ctr"])
  const iUrl = idx(["url", "link"])
  const iDate = idx(["publishedat", "date"])

  const rows: ImportedMetricRow[] = []
  for (let r = 1; r < lines.length; r++) {
    const cols = parseCsvLine(lines[r])
    const projectId = iProj >= 0 ? cols[iProj]?.trim() : ""
    const platform = normalizePlatform(iPlat >= 0 ? cols[iPlat] ?? "yt" : "yt")
    if (!projectId || !platform) continue
    const num = (i: number) => (i >= 0 && cols[i] ? Number(cols[i].replace(/[,%]/g, "")) : 0)
    const optNum = (i: number) =>
      i >= 0 && cols[i] && cols[i].trim() !== "" ? Number(cols[i].replace(/[,%]/g, "")) : undefined

    rows.push({
      projectId,
      platform,
      metrics: {
        views: Number.isFinite(num(iViews)) ? num(iViews) : 0,
        likes: Number.isFinite(num(iLikes)) ? num(iLikes) : 0,
        comments: Number.isFinite(num(iComments)) ? num(iComments) : 0,
        shares: Number.isFinite(num(iShares)) ? num(iShares) : 0,
        saves: Number.isFinite(num(iSaves)) ? num(iSaves) : 0,
        followersGained: Number.isFinite(num(iFollowers)) ? num(iFollowers) : 0,
        avgWatchPercent: optNum(iWatch),
        ctrPercent: optNum(iCtr),
        url: iUrl >= 0 && cols[iUrl] ? cols[iUrl] : undefined,
        publishedAt: iDate >= 0 && cols[iDate] ? cols[iDate] : undefined,
        source: "csv",
      },
    })
  }
  return rows
}
