// bun run track:yt [--channel default|<profile>|all] [--watch-hours <hours>] [--json] [--no-save]
// Tracks YouTube subscriber count, 90-day public uploads, 90-day Shorts views, and
// YouTube Partner Program (YPP) Tier 1 (Fan Funding) & Tier 2 (Ad Revenue) eligibility.
// Persists history to projects/youtube-growth-log.json and renders projects/YOUTUBE-MONETIZATION-TRACKER.md.
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { loadSocialEnv, parseArgs } from "./social-utils"
import { resolveYouTubeChannelProfile, resolveYouTubeTokenPath } from "./youtube-meta"

export const YPP_TIERS = {
  fanFunding: {
    label: "Tier 1 — Fan Funding (Memberships, Super Thanks, Shopping)",
    subscribers: 500,
    uploads90d: 3,
    watchHours365d: 3_000,
    shortsViews90d: 3_000_000,
  },
  adRevenue: {
    label: "Tier 2 — Full Monetization (Watch Page & Shorts Feed Ads)",
    subscribers: 1_000,
    uploads90d: 3,
    watchHours365d: 4_000,
    shortsViews90d: 10_000_000,
  },
} as const

export interface TrackedVideoSummary {
  id: string
  title: string
  publishedAt: string
  durationSec: number
  isShort: boolean
  views: number
  likes: number
  comments: number
}

export interface MonetizationTierProgress {
  subscribersPct: number
  subscribersRemaining: number
  uploads90dPct: number
  uploads90dRemaining: number
  shortsViews90dPct: number
  shortsViews90dRemaining: number
  watchHours365dPct: number
  watchHours365dRemaining: number
  eligible: boolean
}

export interface ChannelSnapshot {
  timestamp: string
  channelProfile: string
  channelId: string
  title: string
  handle: string
  subscribers: number
  totalViews: number
  totalPublicVideos: number
  scheduledVideos: number
  publicUploads90d: number
  publicShortsViews90d: number
  publicLongFormViews90d: number
  publicWatchHours365d: number | null
  watchHoursSource: "manual" | "unavailable"
  tier1: MonetizationTierProgress
  tier2: MonetizationTierProgress
  topRecentVideos: TrackedVideoSummary[]
}

export interface GrowthLogFile {
  updatedAt: string
  channels: Record<string, ChannelSnapshot[]>
}

/**
 * Parses an ISO-8601 YouTube duration (e.g. "PT1M45S", "PT36S", "PT1H2M3S") into seconds.
 */
export function parseIsoDurationSec(iso: string | undefined): number {
  if (!iso) return 0
  const m = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i)
  if (!m) return 0
  const hrs = Number(m[1] || 0)
  const mins = Number(m[2] || 0)
  const secs = Number(m[3] || 0)
  return hrs * 3600 + mins * 60 + secs
}

export function pctOf(current: number, target: number): number {
  if (target <= 0) return 100
  return Math.min(100, Number(((Math.max(0, current) / target) * 100).toFixed(2)))
}

export function computeTierProgress(
  metrics: {
    subscribers: number
    publicUploads90d: number
    publicShortsViews90d: number
    publicWatchHours365d: number | null
  },
  tier: {
    subscribers: number
    uploads90d: number
    watchHours365d: number
    shortsViews90d: number
  }
): MonetizationTierProgress {
  const watchHours = metrics.publicWatchHours365d ?? 0
  const subsMet = metrics.subscribers >= tier.subscribers
  const uploadsMet = metrics.publicUploads90d >= tier.uploads90d
  const engagementMet = metrics.publicShortsViews90d >= tier.shortsViews90d || watchHours >= tier.watchHours365d
  return {
    subscribersPct: pctOf(metrics.subscribers, tier.subscribers),
    subscribersRemaining: Math.max(0, tier.subscribers - metrics.subscribers),
    uploads90dPct: pctOf(metrics.publicUploads90d, tier.uploads90d),
    uploads90dRemaining: Math.max(0, tier.uploads90d - metrics.publicUploads90d),
    shortsViews90dPct: pctOf(metrics.publicShortsViews90d, tier.shortsViews90d),
    shortsViews90dRemaining: Math.max(0, tier.shortsViews90d - metrics.publicShortsViews90d),
    watchHours365dPct: pctOf(watchHours, tier.watchHours365d),
    watchHours365dRemaining: Math.max(0, Number((tier.watchHours365d - watchHours).toFixed(1))),
    eligible: subsMet && uploadsMet && engagementMet,
  }
}

export function renderProgressBar(pct: number, width = 20): string {
  const clamped = Math.max(0, Math.min(100, pct))
  const filled = Math.round((clamped / 100) * width)
  return `[${"█".repeat(filled)}${"░".repeat(width - filled)}] ${clamped.toFixed(1)}%`
}

export function formatDelta(current: number, previous?: number): string {
  if (previous === undefined) return "baseline"
  const diff = current - previous
  if (diff === 0) return "+0"
  return diff > 0 ? `+${diff.toLocaleString("en-US")}` : diff.toLocaleString("en-US")
}

export function renderMarkdownTracker(log: GrowthLogFile): string {
  const lines: string[] = [
    "# YouTube Subscriber & Monetization Eligibility Tracker",
    "",
    `Last updated: **${log.updatedAt}**`,
    "",
    "> Run `cd examples/tutorial && bun run track:yt --all` anytime to append a new snapshot.",
    "> To include exact 365-day watch hours from YouTube Studio → Earn, pass `--watch-hours <hours>`.",
    "",
  ]

  for (const [profileId, snapshots] of Object.entries(log.channels)) {
    if (!snapshots.length) continue
    const latest = snapshots[snapshots.length - 1]!
    const prev = snapshots.length >= 2 ? snapshots[snapshots.length - 2] : undefined

    lines.push(`## ${latest.title} (\`${latest.handle}\` · profile: \`${profileId}\`)`)
    lines.push("")
    lines.push(`- **Channel URL:** https://www.youtube.com/${latest.handle.startsWith("@") ? latest.handle : `channel/${latest.channelId}`}`)
    lines.push(`- **Subscribers:** **${latest.subscribers.toLocaleString("en-US")}** (${formatDelta(latest.subscribers, prev?.subscribers)})`)
    lines.push(`- **Total Channel Views:** **${latest.totalViews.toLocaleString("en-US")}** (${formatDelta(latest.totalViews, prev?.totalViews)})`)
    lines.push(`- **Public Videos:** ${latest.totalPublicVideos} (${latest.publicUploads90d} uploaded in last 90d) · **Scheduled:** ${latest.scheduledVideos}`)
    lines.push(`- **90-Day Public Shorts Views:** **${latest.publicShortsViews90d.toLocaleString("en-US")}** (${formatDelta(latest.publicShortsViews90d, prev?.publicShortsViews90d)})`)
    lines.push(
      `- **365-Day Public Watch Hours:** ${
        latest.publicWatchHours365d !== null
          ? `**${latest.publicWatchHours365d.toLocaleString("en-US")} hrs**`
          : "_Not fetched via Data API (pass `--watch-hours <n>` from Studio → Earn)_"
      }`
    )
    lines.push("")

    lines.push("### Monetization Eligibility (YPP)")
    lines.push("")
    lines.push("| Requirement | Tier 1 (Fan Funding) | Tier 2 (Ad Revenue) |")
    lines.push("|---|---|---|")
    lines.push(
      `| **Subscribers** | ${latest.subscribers.toLocaleString("en-US")} / 500 (${latest.tier1.subscribersPct}%) | ${latest.subscribers.toLocaleString("en-US")} / 1,000 (${latest.tier2.subscribersPct}%) |`
    )
    lines.push(
      `| **Public Uploads (90d)** | ${latest.publicUploads90d} / 3 (${latest.tier1.uploads90dPct}%) | ${latest.publicUploads90d} / 3 (${latest.tier2.uploads90dPct}%) |`
    )
    lines.push(
      `| **Public Shorts Views (90d)** | ${latest.publicShortsViews90d.toLocaleString("en-US")} / 3,000,000 (${latest.tier1.shortsViews90dPct}%) | ${latest.publicShortsViews90d.toLocaleString("en-US")} / 10,000,000 (${latest.tier2.shortsViews90dPct}%) |`
    )
    lines.push(
      `| **Public Watch Hours (365d)** | ${latest.publicWatchHours365d ?? "—"} / 3,000 | ${latest.publicWatchHours365d ?? "—"} / 4,000 |`
    )
    lines.push(
      `| **Status** | ${latest.tier1.eligible ? "✅ ELIGIBLE" : "⏳ In Progress"} | ${latest.tier2.eligible ? "✅ ELIGIBLE" : "⏳ In Progress"} |`
    )
    lines.push("")

    if (latest.topRecentVideos.length > 0) {
      lines.push("### Recent Public Videos (Last 90 Days)")
      lines.push("")
      lines.push("| Video | Format | Views | Likes | Published |")
      lines.push("|---|---|---:|---:|---|")
      for (const v of latest.topRecentVideos.slice(0, 8)) {
        const cleanTitle = v.title.replace(/\|/g, "·")
        lines.push(
          `| [${cleanTitle}](https://youtu.be/${v.id}) | ${v.isShort ? "Short" : "Video"} | ${v.views.toLocaleString("en-US")} | ${v.likes.toLocaleString("en-US")} | ${v.publishedAt.slice(0, 10)} |`
        )
      }
      lines.push("")
    }

    lines.push("### Snapshot History")
    lines.push("")
    lines.push("| Date (UTC) | Subs | Total Views | 90d Shorts Views | 90d Uploads | 365d Watch Hrs |")
    lines.push("|---|---:|---:|---:|---:|---:|")
    for (const snap of snapshots.slice(-20)) {
      lines.push(
        `| ${snap.timestamp.replace("T", " ").slice(0, 16)} | ${snap.subscribers.toLocaleString("en-US")} | ${snap.totalViews.toLocaleString("en-US")} | ${snap.publicShortsViews90d.toLocaleString("en-US")} | ${snap.publicUploads90d} | ${snap.publicWatchHours365d ?? "—"} |`
      )
    }
    lines.push("")
  }

  return `${lines.join("\n").trimEnd()}\n`
}

function loadOAuthClientCreds(root: string): { clientId?: string; clientSecret?: string } {
  let clientId = process.env.YOUTUBE_CLIENT_ID
  let clientSecret = process.env.YOUTUBE_CLIENT_SECRET
  const secretsPath = join(root, "client_secrets.json")
  if ((!clientId || !clientSecret) && existsSync(secretsPath)) {
    const raw = JSON.parse(readFileSync(secretsPath, "utf8"))
    const c = raw.installed || raw.web || raw
    clientId = clientId || c.client_id
    clientSecret = clientSecret || c.client_secret
  }
  return { clientId, clientSecret }
}

async function getAccessTokenForProfile(root: string, channelProfileId: string): Promise<string> {
  const tokenPath = resolveYouTubeTokenPath(root, channelProfileId, process.env)
  if (!existsSync(tokenPath)) {
    throw new Error(
      `No OAuth token found for channel "${channelProfileId}" at ${tokenPath}. Run \`bun run upload:yt --auth-only --channel ${channelProfileId}\` first.`
    )
  }
  const tokenData = JSON.parse(readFileSync(tokenPath, "utf8"))
  const now = Date.now()
  if (tokenData.access_token && tokenData.expiry_date && tokenData.expiry_date > now + 60_000) {
    return tokenData.access_token
  }
  const { clientId, clientSecret } = loadOAuthClientCreds(root)
  if (!clientId || !clientSecret || !tokenData.refresh_token) {
    throw new Error(`Cannot refresh YouTube OAuth token for "${channelProfileId}" — missing client credentials or refresh_token.`)
  }
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: tokenData.refresh_token,
      grant_type: "refresh_token",
    }).toString(),
  })
  const fresh = (await res.json()) as Record<string, any>
  if (!res.ok || !fresh.access_token) {
    throw new Error(`Failed to refresh token for "${channelProfileId}": ${JSON.stringify(fresh)}`)
  }
  tokenData.access_token = fresh.access_token
  tokenData.expiry_date = Date.now() + Number(fresh.expires_in || 3600) * 1000
  writeFileSync(tokenPath, JSON.stringify(tokenData, null, 2), { mode: 0o600 })
  try {
    chmodSync(tokenPath, 0o600)
  } catch {
    // ignore on non-POSIX
  }
  return tokenData.access_token
}

async function fetchChannelSnapshot(params: {
  root: string
  channelProfileId: string
  manualWatchHours?: number | null
}): Promise<ChannelSnapshot> {
  const profile = resolveYouTubeChannelProfile(params.channelProfileId, process.env)
  const accessToken = await getAccessTokenForProfile(params.root, profile.id)

  const chRes = await fetch(
    "https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics,contentDetails&mine=true",
    { headers: { Authorization: `Bearer ${accessToken}` } }
  )
  const chJson = (await chRes.json()) as Record<string, any>
  if (!chRes.ok || !chJson.items?.length) {
    throw new Error(`Failed to fetch channel info for "${profile.id}": ${JSON.stringify(chJson)}`)
  }
  const ch = chJson.items[0]
  const uploadsPlaylistId: string | undefined = ch.contentDetails?.relatedPlaylists?.uploads

  const subscribers = Number(ch.statistics?.subscriberCount || 0)
  const totalViews = Number(ch.statistics?.viewCount || 0)
  const totalPublicVideos = Number(ch.statistics?.videoCount || 0)

  // Fetch up to 100 recent uploads to compute exact 90-day public uploads, Shorts views, and scheduled count
  const videoIds: string[] = []
  let pageToken: string | undefined
  let pages = 0
  while (uploadsPlaylistId && pages < 2) {
    const url = new URL("https://www.googleapis.com/youtube/v3/playlistItems")
    url.searchParams.set("part", "snippet")
    url.searchParams.set("playlistId", uploadsPlaylistId)
    url.searchParams.set("maxResults", "50")
    if (pageToken) url.searchParams.set("pageToken", pageToken)
    const plRes = await fetch(url.toString(), { headers: { Authorization: `Bearer ${accessToken}` } })
    const plJson = (await plRes.json()) as Record<string, any>
    if (!plRes.ok) break
    for (const item of plJson.items || []) {
      const vid = item.snippet?.resourceId?.videoId
      if (vid) videoIds.push(vid)
    }
    pageToken = plJson.nextPageToken
    if (!pageToken) break
    pages++
  }

  const nowMs = Date.now()
  const cutoff90dMs = nowMs - 90 * 24 * 60 * 60 * 1000
  let scheduledVideos = 0
  let publicUploads90d = 0
  let publicShortsViews90d = 0
  let publicLongFormViews90d = 0
  const recentPublicVideos: TrackedVideoSummary[] = []

  for (let i = 0; i < videoIds.length; i += 50) {
    const batch = videoIds.slice(i, i + 50)
    const vRes = await fetch(
      `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails,status&id=${batch.join(",")}`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    )
    const vJson = (await vRes.json()) as Record<string, any>
    if (!vRes.ok) continue
    for (const v of vJson.items || []) {
      const privacy = v.status?.privacyStatus
      const publishAt = v.status?.publishAt
      if (privacy === "private" && publishAt && Date.parse(publishAt) > nowMs) {
        scheduledVideos++
        continue
      }
      if (privacy !== "public") continue

      const publishedAt: string = v.snippet?.publishedAt || ""
      const pubMs = Date.parse(publishedAt)
      if (!Number.isFinite(pubMs) || pubMs < cutoff90dMs) continue

      const durationSec = parseIsoDurationSec(v.contentDetails?.duration)
      const title: string = v.snippet?.title || ""
      const isShort = durationSec > 0 && durationSec <= 180
      const views = Number(v.statistics?.viewCount || 0)
      const likes = Number(v.statistics?.likeCount || 0)
      const comments = Number(v.statistics?.commentCount || 0)

      publicUploads90d++
      if (isShort) publicShortsViews90d += views
      else publicLongFormViews90d += views

      recentPublicVideos.push({
        id: v.id,
        title,
        publishedAt,
        durationSec,
        isShort,
        views,
        likes,
        comments,
      })
    }
  }

  recentPublicVideos.sort((a, b) => b.views - a.views)
  const watchHoursVal =
    typeof params.manualWatchHours === "number" && Number.isFinite(params.manualWatchHours)
      ? params.manualWatchHours
      : null

  const metrics = {
    subscribers,
    publicUploads90d,
    publicShortsViews90d,
    publicWatchHours365d: watchHoursVal,
  }

  return {
    timestamp: new Date().toISOString(),
    channelProfile: profile.id,
    channelId: ch.id,
    title: ch.snippet?.title || profile.handle,
    handle: ch.snippet?.customUrl || profile.handle,
    subscribers,
    totalViews,
    totalPublicVideos,
    scheduledVideos,
    publicUploads90d,
    publicShortsViews90d,
    publicLongFormViews90d,
    publicWatchHours365d: watchHoursVal,
    watchHoursSource: watchHoursVal !== null ? "manual" : "unavailable",
    tier1: computeTierProgress(metrics, YPP_TIERS.fanFunding),
    tier2: computeTierProgress(metrics, YPP_TIERS.adRevenue),
    topRecentVideos: recentPublicVideos.slice(0, 10),
  }
}

async function main() {
  const root = join(import.meta.dir, "..")
  const repoRoot = join(root, "..", "..")
  loadSocialEnv(root)

  const booleanFlags = new Set(["all", "json", "no-save", "help", "h"])
  const { flags } = parseArgs(process.argv.slice(2), booleanFlags)

  if (flags.help || flags.h) {
    console.log(`
Usage: bun run track:yt [options]

Options:
  --channel <profile>     Channel profile to track (default | custom slug | all; default: REMOTION_YOUTUBE_CHANNEL or default)
  --all                   Track all authorized channel profiles discovered from .youtube-token*.json
  --watch-hours <hours>   Optional 365-day public watch hours copied from YouTube Studio -> Earn
  --json                  Print raw JSON snapshot(s)
  --no-save               Print metrics without updating projects/youtube-growth-log.json or tracker markdown

Examples:
  bun run track:yt
  bun run track:yt --all
  bun run track:yt --channel default --watch-hours 12.5
`)
    process.exit(0)
  }

  const rawChannel = typeof flags.channel === "string" ? flags.channel.trim() : undefined
  const trackAll = Boolean(flags.all) || rawChannel?.toLowerCase() === "all"
  const manualWatchHours =
    typeof flags["watch-hours"] === "string" && flags["watch-hours"].trim() !== ""
      ? Number(flags["watch-hours"])
      : null

  const discoverAuthorizedProfiles = (): string[] => {
    const found = new Set<string>()
    if (existsSync(resolveYouTubeTokenPath(root, "default", process.env))) {
      found.add("default")
    }
    try {
      for (const name of readdirSync(root)) {
        const m = name.match(/^\.youtube-token\.([a-z0-9._-]+)\.json$/i)
        if (m?.[1]) found.add(m[1])
      }
    } catch {
      // Ignore unreadable dir
    }
    return Array.from(found)
  }

  const targetProfiles: string[] = trackAll
    ? discoverAuthorizedProfiles()
    : [resolveYouTubeChannelProfile(rawChannel ?? process.env.REMOTION_YOUTUBE_CHANNEL ?? "default", process.env).id]

  if (targetProfiles.length === 0) {
    throw new Error("No authorized YouTube channel tokens found. Run `bun run upload:yt --auth-only`.")
  }

  const logPath = join(repoRoot, "projects", "youtube-growth-log.json")
  const mdPath = join(repoRoot, "projects", "YOUTUBE-MONETIZATION-TRACKER.md")
  let log: GrowthLogFile = { updatedAt: new Date().toISOString(), channels: {} }
  if (existsSync(logPath)) {
    try {
      log = JSON.parse(readFileSync(logPath, "utf8")) as GrowthLogFile
      if (!log.channels) log.channels = {}
    } catch {
      log = { updatedAt: new Date().toISOString(), channels: {} }
    }
  }

  const snapshots: ChannelSnapshot[] = []
  for (const profileId of targetProfiles) {
    const prevList = log.channels[profileId] ?? []
    const prevSnap = prevList.length > 0 ? prevList[prevList.length - 1] : undefined
    const effectiveWatchHours =
      manualWatchHours !== null && Number.isFinite(manualWatchHours)
        ? manualWatchHours
        : targetProfiles.length === 1
          ? prevSnap?.publicWatchHours365d ?? null
          : prevSnap?.publicWatchHours365d ?? null

    const snap = await fetchChannelSnapshot({
      root,
      channelProfileId: profileId,
      manualWatchHours: effectiveWatchHours,
    })
    snapshots.push(snap)

    if (!flags["no-save"]) {
      log.channels[profileId] = [...prevList, snap]
    }
  }

  if (!flags["no-save"]) {
    log.updatedAt = new Date().toISOString()
    mkdirSync(dirname(logPath), { recursive: true })
    writeFileSync(logPath, `${JSON.stringify(log, null, 2)}\n`, "utf8")
    writeFileSync(mdPath, renderMarkdownTracker(log), "utf8")
  }

  if (flags.json) {
    console.log(JSON.stringify(snapshots, null, 2))
    return
  }

  for (const snap of snapshots) {
    const history = log.channels[snap.channelProfile] ?? []
    const prev = history.length >= 2 ? history[history.length - 2] : undefined
    console.log(`\n================================================================`)
    console.log(`📈 YOUTUBE TRACKER: ${snap.title} (${snap.handle}) [${snap.channelProfile}]`)
    console.log(`================================================================`)
    console.log(`👥 Subscribers:          ${snap.subscribers.toLocaleString("en-US")} (${formatDelta(snap.subscribers, prev?.subscribers)})`)
    console.log(`👁️ Total Channel Views:  ${snap.totalViews.toLocaleString("en-US")} (${formatDelta(snap.totalViews, prev?.totalViews)})`)
    console.log(`🎬 Public Videos (90d):  ${snap.publicUploads90d} / 3 required  (Scheduled: ${snap.scheduledVideos})`)
    console.log(`⚡ 90d Shorts Views:     ${snap.publicShortsViews90d.toLocaleString("en-US")}`)
    console.log(
      `⏱️ 365d Watch Hours:     ${snap.publicWatchHours365d !== null ? `${snap.publicWatchHours365d} hrs` : "— (pass --watch-hours <n> from Studio -> Earn)"}`
    )
    console.log(`\n🔓 Tier 1 — Fan Funding (500 subs + 3 uploads + 3M Shorts views OR 3K hrs):`)
    console.log(`   Subs:         ${renderProgressBar(snap.tier1.subscribersPct)}  (${snap.tier1.subscribersRemaining} to go)`)
    console.log(`   90d Uploads:  ${renderProgressBar(snap.tier1.uploads90dPct)}  (${snap.tier1.uploads90dRemaining} to go)`)
    console.log(`   90d Shorts:   ${renderProgressBar(snap.tier1.shortsViews90dPct)}  (${snap.tier1.shortsViews90dRemaining.toLocaleString("en-US")} to go)`)
    console.log(`\n💰 Tier 2 — Ad Revenue (1,000 subs + 3 uploads + 10M Shorts views OR 4K hrs):`)
    console.log(`   Subs:         ${renderProgressBar(snap.tier2.subscribersPct)}  (${snap.tier2.subscribersRemaining} to go)`)
    console.log(`   90d Shorts:   ${renderProgressBar(snap.tier2.shortsViews90dPct)}  (${snap.tier2.shortsViews90dRemaining.toLocaleString("en-US")} to go)`)
  }

  if (!flags["no-save"]) {
    console.log(`\n💾 Saved snapshot log: ${logPath}`)
    console.log(`📄 Updated dashboard:  ${mdPath}\n`)
  }
}

if (import.meta.main) {
  main().catch((err) => {
    console.error(`\n❌ [ERROR] ${err.message}`)
    process.exit(1)
  })
}
