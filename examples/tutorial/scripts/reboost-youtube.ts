import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { loadSocialEnv, parseArgs } from "./social-utils"
import { resolveYouTubeChannelProfile, resolveYouTubeTokenPath } from "./youtube-meta"
import {
  auditVideoForReboost,
  buildVideoSnippetUpdatePayload,
  cleanYouTubeTags,
  extractYouTubeVideoId,
  formatReboostAuditReport,
  parseReboostManifest,
  validateThumbnailFile,
  type ReboostAuditResult,
  type ReboostManifest,
  type YouTubeVideoSnippet,
} from "./youtube-reboost-lib"

const root = join(import.meta.dir, "..")
loadSocialEnv(root)

const { flags, positional } = parseArgs(process.argv.slice(2))

if (flags.help || flags.h || (positional.length === 0 && !flags.manifest && !flags.video && !flags.videos && !flags.playlist)) {
  console.log(`
Usage: bun run reboost:yt [options]

Re-boost older YouTube videos via YouTube Data API v3: audit packaging, update
titles/descriptions/tags (preserving categoryId), upload 1280x720 custom
thumbnails (thumbnails.set), post engagement comments, and reorganize playlists.

Safe by default: runs in dry-run mode unless --apply is passed.

Modes:
  --audit                       Audit videos for re-boost opportunities (no mutations)
  --manifest <file.json>        Batch update from a JSON manifest (videos + playlists)
  --video <videoId|url>         Single-video update target

Options:
  --channel <profile>           YouTube channel profile & token (default: default; or custom channel slug)
  --videos <id1,id2,...>        Comma-separated video IDs/URLs for --audit
  --playlist <playlistId>       Playlist ID to inspect during --audit
  --lang <th|en>                Target audience language for --audit (default: th)
  --title "<title>"             New title (single-video mode)
  --desc "<text>"               New description (single-video mode)
  --tags "a,b,c"                Comma-separated replacement tags (single-video mode)
  --thumbnail <file.jpg|png>    Custom thumbnail path (<= 2 MB JPEG/PNG, single-video mode)
  --comment "<text>"            Post a new engagement comment (pin manually in Studio)
  --thumbnails-only             In manifest mode, only upload custom thumbnails (skip metadata/playlists/comments)
  --metadata-only               In manifest mode, only update titles/descriptions/tags
  --skip-playlists              Skip manifest playlist operations
  --skip-comments               Skip posting engagement comments
  --apply                       Execute live YouTube Data API v3 updates (default is dry-run)
  --dry-run                     Preview planned API updates and validate files without mutating YouTube
  --json                        Output audit results as JSON

Examples:
  # Audit an entire playlist for re-boost wins
  bun run reboost:yt --audit --playlist <PLAYLIST_ID> --channel default

  # Dry-run a single thumbnail upload
  bun run reboost:yt --video <VIDEO_ID> --thumbnail ./thumb_upgrade_branded.jpg --channel default

  # Live-apply a batch manifest (thumbnails only)
  bun run reboost:yt --manifest ./reboost.json --thumbnails-only --channel default --apply
`)
  process.exit(0)
}

function loadOAuthClientCreds(): { clientId?: string; clientSecret?: string } {
  let clientId = process.env.YOUTUBE_CLIENT_ID
  let clientSecret = process.env.YOUTUBE_CLIENT_SECRET
  const clientSecretsPath = join(root, "client_secrets.json")
  if ((!clientId || !clientSecret) && existsSync(clientSecretsPath)) {
    try {
      const raw = JSON.parse(readFileSync(clientSecretsPath, "utf8"))
      const creds = raw.installed || raw.web || raw
      clientId = creds.client_id
      clientSecret = creds.client_secret
    } catch (err) {
      console.warn(`[WARN] Failed to read ${clientSecretsPath}:`, err)
    }
  }
  return { clientId, clientSecret }
}

async function getStoredAccessToken(channelArg?: string): Promise<{ token: string; channelProfile: ReturnType<typeof resolveYouTubeChannelProfile> }> {
  const channelProfile = resolveYouTubeChannelProfile(channelArg, process.env)
  const tokenPath = resolveYouTubeTokenPath(root, channelProfile.id, process.env)
  if (!existsSync(tokenPath)) {
    throw new Error(
      `No stored YouTube OAuth token for channel "${channelProfile.id}" (${channelProfile.tokenFileName}).\n` +
        `Run \`bun run upload:yt --auth-only --channel ${channelProfile.id}\` first to authorize.`
    )
  }

  const tokenData = JSON.parse(readFileSync(tokenPath, "utf8"))
  const now = Date.now()
  if (tokenData.access_token && tokenData.expiry_date && tokenData.expiry_date > now + 60_000) {
    return { token: tokenData.access_token, channelProfile }
  }

  if (!tokenData.refresh_token) {
    throw new Error(
      `Stored token ${channelProfile.tokenFileName} is expired and has no refresh_token.\n` +
        `Re-authorize with \`bun run upload:yt --auth-only --channel ${channelProfile.id}\`.`
    )
  }

  const { clientId, clientSecret } = loadOAuthClientCreds()
  if (!clientId || !clientSecret) {
    throw new Error(
      `Missing YOUTUBE_CLIENT_ID / YOUTUBE_CLIENT_SECRET (or examples/tutorial/client_secrets.json) to refresh token.`
    )
  }

  console.log(`[YouTube:${channelProfile.id}] Refreshing expired access token...`)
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
  if (!res.ok) {
    const errText = await res.text()
    throw new Error(`Token refresh failed (${res.status}): ${errText}`)
  }
  const fresh = (await res.json()) as { access_token: string; expires_in: number }
  tokenData.access_token = fresh.access_token
  tokenData.expiry_date = Date.now() + fresh.expires_in * 1000
  writeFileSync(tokenPath, JSON.stringify(tokenData, null, 2), { mode: 0o600 })
  try {
    chmodSync(tokenPath, 0o600)
  } catch {
    // Ignore on filesystems without POSIX chmod
  }
  return { token: tokenData.access_token, channelProfile }
}

function parseIso8601Duration(iso?: string): number {
  if (!iso) return 0
  const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/)
  if (!m) return 0
  return Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0)
}

async function fetchPlaylistVideoIds(token: string, playlistId: string): Promise<string[]> {
  const ids: string[] = []
  let pageToken = ""
  do {
    const url = new URL("https://www.googleapis.com/youtube/v3/playlistItems")
    url.searchParams.set("part", "contentDetails")
    url.searchParams.set("playlistId", playlistId)
    url.searchParams.set("maxResults", "50")
    if (pageToken) url.searchParams.set("pageToken", pageToken)
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
    if (!res.ok) {
      throw new Error(`Failed to list playlist ${playlistId}: ${res.status} ${await res.text()}`)
    }
    const data = (await res.json()) as { items?: any[]; nextPageToken?: string }
    for (const item of data.items ?? []) {
      const vid = item?.contentDetails?.videoId
      if (typeof vid === "string") ids.push(vid)
    }
    pageToken = data.nextPageToken || ""
  } while (pageToken)
  return ids
}

async function fetchVideosDetails(token: string, videoIds: string[]): Promise<Map<string, any>> {
  const map = new Map<string, any>()
  for (let i = 0; i < videoIds.length; i += 50) {
    const chunk = videoIds.slice(i, i + 50)
    const url = new URL("https://www.googleapis.com/youtube/v3/videos")
    url.searchParams.set("part", "snippet,statistics,contentDetails")
    url.searchParams.set("id", chunk.join(","))
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
    if (!res.ok) {
      throw new Error(`Failed to fetch videos.list: ${res.status} ${await res.text()}`)
    }
    const data = (await res.json()) as { items?: any[] }
    for (const item of data.items ?? []) {
      if (item?.id) map.set(item.id, item)
    }
  }
  return map
}

async function runAudit(channelArg?: string) {
  const targetLang = flags.lang === "en" ? "en" : "th"
  const { token } = await getStoredAccessToken(channelArg)
  const videoIds: string[] = []

  if (typeof flags.videos === "string") {
    for (const raw of flags.videos.split(",")) {
      const id = extractYouTubeVideoId(raw)
      if (id) videoIds.push(id)
    }
  }
  if (typeof flags.video === "string") {
    const id = extractYouTubeVideoId(flags.video)
    if (id) videoIds.push(id)
  }
  if (typeof flags.playlist === "string") {
    const plIds = await fetchPlaylistVideoIds(token, flags.playlist.trim())
    videoIds.push(...plIds)
  }

  const uniqueIds = [...new Set(videoIds)]
  if (uniqueIds.length === 0) {
    throw new Error("Provide --videos <id1,id2> or --playlist <playlistId> for --audit.")
  }

  const details = await fetchVideosDetails(token, uniqueIds)
  const results: ReboostAuditResult[] = []
  for (const id of uniqueIds) {
    const item = details.get(id)
    if (!item) continue
    const snippet = item.snippet || {}
    const stats = item.statistics || {}
    const thumbs = snippet.thumbnails || {}
    // Videos with custom thumbnails normally expose maxres or standard variants
    const hasCustomThumbnail = Boolean(thumbs.maxres || thumbs.standard)
    results.push(
      auditVideoForReboost({
        videoId: id,
        title: snippet.title || "",
        description: snippet.description || "",
        tags: snippet.tags || [],
        durationSec: parseIso8601Duration(item.contentDetails?.duration),
        views: Number(stats.viewCount || 0),
        publishedAt: snippet.publishedAt,
        hasCustomThumbnail,
        targetLang,
      })
    )
  }

  if (flags.json) {
    console.log(JSON.stringify(results, null, 2))
  } else {
    console.log(formatReboostAuditReport(results))
  }
}

async function runApplyOrDryRun() {
  const isApply = Boolean(flags.apply) && !Boolean(flags["dry-run"])
  const thumbnailsOnly = Boolean(flags["thumbnails-only"])
  const metadataOnly = Boolean(flags["metadata-only"])
  const skipPlaylists = Boolean(flags["skip-playlists"]) || thumbnailsOnly
  const skipComments = Boolean(flags["skip-comments"]) || thumbnailsOnly || metadataOnly

  let manifest: ReboostManifest
  if (typeof flags.manifest === "string") {
    const manifestPath = resolve(flags.manifest)
    if (!existsSync(manifestPath)) {
      throw new Error(`Manifest file not found: ${manifestPath}`)
    }
    const raw = JSON.parse(readFileSync(manifestPath, "utf8"))
    manifest = parseReboostManifest(raw, dirname(manifestPath))
  } else {
    const rawId = typeof flags.video === "string" ? flags.video : positional[0] || ""
    const videoId = extractYouTubeVideoId(rawId)
    if (!videoId) {
      throw new Error(`Invalid or missing --video ID/URL ("${rawId}").`)
    }
    manifest = {
      ...(typeof flags.channel === "string" ? { channel: flags.channel } : {}),
      videos: [
        {
          videoId,
          ...(typeof flags.title === "string" ? { title: flags.title } : {}),
          ...(typeof flags.desc === "string" ? { description: flags.desc } : {}),
          ...(typeof flags.tags === "string" ? { tags: cleanYouTubeTags(flags.tags) } : {}),
          ...(typeof flags.thumbnail === "string" ? { thumbnail: resolve(flags.thumbnail) } : {}),
          ...(typeof flags.comment === "string" ? { comment: flags.comment } : {}),
        },
      ],
    }
  }

  const channelArg = typeof flags.channel === "string" ? flags.channel : manifest.channel
  const channelProfile = resolveYouTubeChannelProfile(channelArg, process.env)
  const tokenPath = resolveYouTubeTokenPath(root, channelProfile.id, process.env)

  console.log(`\n======================================================`)
  console.log(`🚀 YOUTUBE RE-BOOST ${isApply ? "(LIVE APPLY)" : "(DRY RUN)"}`)
  console.log(`======================================================`)
  console.log(`Channel Profile: ${channelProfile.id} (${channelProfile.handle})`)
  console.log(`Stored Token:    ${existsSync(tokenPath) ? `✅ ${channelProfile.tokenFileName}` : `❌ Missing (${channelProfile.tokenFileName})`}`)
  console.log(`Videos in batch: ${manifest.videos.length}`)
  console.log(`======================================================\n`)

  // Pre-validate all thumbnails up front
  const validatedThumbs = new Map<string, ReturnType<typeof validateThumbnailFile>>()
  for (const v of manifest.videos) {
    if (v.thumbnail && !metadataOnly) {
      const check = validateThumbnailFile(v.thumbnail)
      validatedThumbs.set(v.videoId, check)
      if (!check.valid) {
        throw new Error(`[${v.videoId}] ${check.error}`)
      }
    }
  }

  if (!isApply) {
    for (const [i, v] of manifest.videos.entries()) {
      console.log(`[${i + 1}/${manifest.videos.length}] ${v.videoId}${v.label ? ` (${v.label})` : ""}`)
      if (!thumbnailsOnly && (v.title || v.description !== undefined || v.tags)) {
        if (v.title) console.log(`  • Title:       "${v.title}"`)
        if (v.description !== undefined) console.log(`  • Description: ${v.description.length} chars`)
        if (v.tags) console.log(`  • Tags (${v.tags.length}):   ${v.tags.join(", ")}`)
      }
      if (!metadataOnly && v.thumbnail) {
        const chk = validatedThumbs.get(v.videoId)!
        console.log(
          `  • Thumbnail:   ✅ ${chk.path} (${chk.mimeType}, ${(chk.sizeBytes! / 1024).toFixed(1)} KB)`
        )
      }
      if (!skipComments && v.comment) {
        console.log(`  • Comment:     "${v.comment.split("\n")[0]}"`)
      }
    }
    if (!skipPlaylists && manifest.playlists) {
      console.log(`\nPlaylists planned:`)
      for (const c of manifest.playlists.create ?? []) console.log(`  • Create [${c.privacyStatus}]: "${c.title}"`)
      for (const u of manifest.playlists.update ?? []) console.log(`  • Update ${u.playlistId}: "${u.title}"`)
      for (const m of manifest.playlists.move ?? []) {
        console.log(`  • Move ${m.videoIds.length} videos: ${m.fromPlaylistId} -> ${m.toPlaylistId || m.toPlaylistTitle}`)
      }
    }
    console.log(`\n✅ Dry-run complete. Re-run with --apply to push changes to YouTube.`)
    return
  }

  const { token } = await getStoredAccessToken(channelProfile.id)

  // Fetch current snippets once for metadata updates (to preserve categoryId & defaultLanguage)
  const needsSnippetIds = thumbnailsOnly
    ? []
    : manifest.videos
        .filter((v) => v.title || v.description !== undefined || v.tags || v.defaultLanguage || v.categoryId)
        .map((v) => v.videoId)
  const existingMap = needsSnippetIds.length > 0 ? await fetchVideosDetails(token, needsSnippetIds) : new Map()

  let updatedMeta = 0
  let uploadedThumbs = 0
  let postedComments = 0

  for (const [i, v] of manifest.videos.entries()) {
    console.log(`[${i + 1}/${manifest.videos.length}] Processing ${v.videoId}${v.label ? ` (${v.label})` : ""}...`)

    // 1. Metadata update (videos.update)
    if (!thumbnailsOnly && (v.title || v.description !== undefined || v.tags || v.defaultLanguage || v.categoryId)) {
      const existing = existingMap.get(v.videoId)?.snippet as YouTubeVideoSnippet | undefined
      if (!existing) {
        console.warn(`  ⚠️ Video ${v.videoId} not found via videos.list — skipping metadata update.`)
      } else {
        const body = buildVideoSnippetUpdatePayload(v.videoId, existing, v)
        const res = await fetch("https://www.googleapis.com/youtube/v3/videos?part=snippet", {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json; charset=UTF-8",
          },
          body: JSON.stringify(body),
        })
        if (res.ok) {
          updatedMeta++
          console.log(`  ✅ Metadata updated (categoryId=${body.snippet.categoryId}).`)
        } else {
          console.warn(`  ❌ Metadata update failed (${res.status}): ${await res.text()}`)
        }
      }
    }

    // 2. Thumbnail upload (thumbnails.set)
    if (!metadataOnly && v.thumbnail) {
      const check = validatedThumbs.get(v.videoId)!
      const buf = readFileSync(check.path)
      const res = await fetch(
        `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(v.videoId)}&uploadType=media`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": check.mimeType!,
          },
          body: buf,
        }
      )
      if (res.ok) {
        uploadedThumbs++
        console.log(`  ✅ Thumbnail uploaded (${check.mimeType}, ${(check.sizeBytes! / 1024).toFixed(1)} KB).`)
      } else {
        console.warn(`  ❌ Thumbnail upload failed (${res.status}): ${await res.text()}`)
      }
    }

    // 3. Engagement comment (commentThreads.insert)
    if (!skipComments && v.comment) {
      const res = await fetch("https://www.googleapis.com/youtube/v3/commentThreads?part=snippet", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json; charset=UTF-8",
        },
        body: JSON.stringify({
          snippet: {
            videoId: v.videoId,
            topLevelComment: { snippet: { textOriginal: v.comment } },
          },
        }),
      })
      if (res.ok) {
        postedComments++
        console.log(`  ✅ Comment posted (remember to pin it in YouTube Studio).`)
      } else {
        console.warn(`  ❌ Comment post failed (${res.status}): ${await res.text()}`)
      }
    }
  }

  // 4. Playlist operations
  if (!skipPlaylists && manifest.playlists) {
    const createdByTitle = new Map<string, string>()

    for (const c of manifest.playlists.create ?? []) {
      const res = await fetch("https://www.googleapis.com/youtube/v3/playlists?part=snippet,status", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json; charset=UTF-8",
        },
        body: JSON.stringify({
          snippet: { title: c.title, ...(c.description ? { description: c.description } : {}) },
          status: { privacyStatus: c.privacyStatus || "public" },
        }),
      })
      if (res.ok) {
        const data = (await res.json()) as { id: string }
        createdByTitle.set(c.title, data.id)
        console.log(`✅ Created playlist "${c.title}" (${data.id}).`)
      } else {
        console.warn(`❌ Playlist create failed (${res.status}): ${await res.text()}`)
      }
    }

    for (const u of manifest.playlists.update ?? []) {
      const res = await fetch("https://www.googleapis.com/youtube/v3/playlists?part=snippet", {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json; charset=UTF-8",
        },
        body: JSON.stringify({
          id: u.playlistId,
          snippet: { title: u.title, ...(u.description !== undefined ? { description: u.description } : {}) },
        }),
      })
      if (res.ok) {
        console.log(`✅ Updated playlist ${u.playlistId} -> "${u.title}".`)
      } else {
        console.warn(`❌ Playlist update failed (${res.status}): ${await res.text()}`)
      }
    }

    for (const m of manifest.playlists.move ?? []) {
      const targetPlId = m.toPlaylistId || (m.toPlaylistTitle ? createdByTitle.get(m.toPlaylistTitle) : undefined)
      if (!targetPlId) {
        console.warn(`⚠️ Skipping move from ${m.fromPlaylistId}: target playlist not resolved.`)
        continue
      }
      // List items in source playlist to get playlistItem IDs for deletion
      const srcItems = new Map<string, string>()
      let pageToken = ""
      do {
        const url = new URL("https://www.googleapis.com/youtube/v3/playlistItems")
        url.searchParams.set("part", "id,contentDetails")
        url.searchParams.set("playlistId", m.fromPlaylistId)
        url.searchParams.set("maxResults", "50")
        if (pageToken) url.searchParams.set("pageToken", pageToken)
        const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
        if (!r.ok) break
        const data = (await r.json()) as { items?: any[]; nextPageToken?: string }
        for (const it of data.items ?? []) {
          if (it?.contentDetails?.videoId && it?.id) srcItems.set(it.contentDetails.videoId, it.id)
        }
        pageToken = data.nextPageToken || ""
      } while (pageToken)

      for (const vid of m.videoIds) {
        const addRes = await fetch("https://www.googleapis.com/youtube/v3/playlistItems?part=snippet", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json; charset=UTF-8",
          },
          body: JSON.stringify({
            snippet: {
              playlistId: targetPlId,
              resourceId: { kind: "youtube#video", videoId: vid },
            },
          }),
        })
        if (!addRes.ok) {
          console.warn(`  ❌ Failed to add ${vid} to ${targetPlId}: ${addRes.status}`)
          continue
        }
        const itemId = srcItems.get(vid)
        if (itemId) {
          const delRes = await fetch(
            `https://www.googleapis.com/youtube/v3/playlistItems?id=${encodeURIComponent(itemId)}`,
            { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }
          )
          if (delRes.ok) {
            console.log(`  ✅ Moved ${vid}: ${m.fromPlaylistId} -> ${targetPlId}`)
          } else {
            console.warn(`  ⚠️ Added ${vid} to ${targetPlId}, but failed to remove from ${m.fromPlaylistId} (${delRes.status})`)
          }
        }
      }
    }
  }

  console.log(`\n======================================================`)
  console.log(`🎉 RE-BOOST COMPLETE`)
  console.log(`   Metadata updated:   ${updatedMeta}`)
  console.log(`   Thumbnails set:     ${uploadedThumbs}`)
  console.log(`   Comments posted:    ${postedComments}`)
  console.log(`======================================================\n`)
}

async function main() {
  if (flags.audit) {
    await runAudit(typeof flags.channel === "string" ? flags.channel : undefined)
  } else {
    await runApplyOrDryRun()
  }
}

main().catch((err) => {
  console.error(`\n❌ [ERROR] ${err.message}`)
  process.exit(1)
})
