# Social Media Syndication & Automated Publishing Guide
**YouTube (Data API v3), Instagram Reels, Facebook Reels, TikTok, X (Twitter) & LinkedIn**

This guide walks you through running the **end-to-end automated generation & publishing pipeline** (`bun run pipeline`), generating high-CTR thumbnails/covers, normalizing audio (`-14 LUFS`), exporting native `.srt` captions, and submitting/scheduling videos safely across **YouTube**, **Instagram Reels**, **Facebook Reels**, **TikTok**, **X**, and **LinkedIn**.

---

## ⚡ Quick Start

```bash
cd examples/tutorial

# 1. Generate high-CTR 16:9 YouTube thumbnail + 9:16 TikTok/Reels grid-safe cover
bun run thumbnail time-zones --title "THE 1883 TIME PLOT" --badge "HISTORY" --variants

# 2. Render with automatic -14 LUFS broadcast loudness normalization (+ optional --loop)
bun run render time-zones-vertical

# 3. Preview and validate metadata across platforms without uploading (Dry Run)
bun run schedule time-zones --platform yt,ig,tt,x,li --dry-run

# 4. Run the full end-to-end automated pipeline (Topic -> Generate -> Voice -> Lint -> Render -> Thumbnail -> Submit)
bun run pipeline --check-env
bun run pipeline --topic "Why GPS Needs Einstein's Relativity" --style flat-science --platforms yt,ig,tt,x,li --schedule auto --audience global --dry-run
bun run pipeline --queue projects/queue.json --limit 2 --schedule auto --stagger-hours 24
# Daily series: queue item N goes live on day N at 19:30 Bangkok on every platform
bun run pipeline --queue projects/queue.json --schedule daily --at 19:30 --tz ICT --dry-run
bun run pipeline --status

# 5. Or upload to individual platforms (Safe Mode by default; add --publish to go public immediately)
bun run upload:yt time-zones --comment "Which time zone fact surprised you most? 👇"
bun run upload:ig time-zones --schedule "2026-12-10T15:00:00Z"
bun run upload:fb time-zones --schedule "2026-12-10T15:00:00Z"
bun run upload:tt time-zones --inbox
bun run upload:x time-zones
bun run upload:li time-zones
```

---

## 🛡️ Safe Mode vs. Live Publishing (`--publish`)

All uploaders and `bun run pipeline` default to **Safe Mode** so automated runs never accidentally publish unreviewed videos live:

| Platform | Safe Mode (Default) | Live Mode (`--publish`) |
| :--- | :--- | :--- |
| **YouTube** (`upload:yt`) | Uploads as `private` (or `private` + scheduled `publishAt`) | Publishes as `public` (unless `--schedule` is set) |
| **Instagram** (`upload:ig`) | Schedules Reel if `--schedule` is given; otherwise saves `out/<id>-instagram-draft.json` | Publishes Reel immediately |
| **Facebook** (`upload:fb`) | Schedules Reel if `--schedule` is given; otherwise saves `out/<id>-facebook-draft.json` | Publishes Reel immediately |
| **TikTok** (`upload:tt`) | Sends to Creator Inbox draft (if token set) or auto-exports `out/<id>-tiktok-kit/` | Direct publish via Content Posting API v2 |
| **X / Twitter** (`upload:x`) | Saves reviewable `out/<id>-x-draft.json` | Chunked video upload + live `POST /2/tweets` |
| **LinkedIn** (`upload:li`) | Native `DRAFT` for organization pages, or `out/<id>-linkedin-draft.json` for personal profiles | `PUBLISHED` + `PUBLIC` via Videos & Posts API |

---

## 🤖 End-to-End Automated Pipeline (`bun run pipeline`)

Copy [`examples/tutorial/pipeline.queue.example.json`](../examples/tutorial/pipeline.queue.example.json) to `projects/queue.json` (gitignored), edit your topics, and run:

```bash
cd examples/tutorial
bun run pipeline --queue projects/queue.json --limit 1 --schedule "2026-12-10T15:00:00Z" --stagger-hours 24
```

What it orchestrates with persistent checkpointing in `projects/.pipeline-state.json`:
1. **Generate (`bun run generate`)**: Uses `GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, or `OPENAI_API_KEY` (or deterministic `--provider template` offline) to build `timing.js`, `narration.json`, `visuals.js`, `score.js`, and `social.json`, and registers the project in `projects/index.ts`.
2. **Voiceover & Captions**: Runs `voiceover-beats` + `captions` (word-timed JSON + native `.srt`).
3. **Visual Lint Gate**: Runs `lint-stills` and halts on layout clipping errors before spending render time.
4. **Render & Audio Polish**: Renders 9:16 and/or 16:9 MP4 with `-14 LUFS` loudness normalization.
5. **Thumbnails & Covers**: Generates 16:9 YouTube thumbnails and 9:16 profile-grid-safe covers.
6. **Idempotent Multi-Platform Auto-Submit**: Submits to each platform and records per-platform checkpoints so re-runs never double-post and `--retry-failed` only retries failures.

---

## 🔑 Credential Setup

Add your credentials to `examples/tutorial/.env`:

```ini
# Voiceover
ELEVENLABS_API_KEY=your_elevenlabs_api_key

# YouTube Studio (Data API v3)
YOUTUBE_CLIENT_ID=your_client_id.apps.googleusercontent.com
YOUTUBE_CLIENT_SECRET=your_client_secret
YOUTUBE_REDIRECT_URI=http://localhost:8085/oauth2callback

# Instagram Reels (Meta Graph API)
INSTAGRAM_USER_ID=your_instagram_account_id
INSTAGRAM_ACCESS_TOKEN=your_meta_access_token

# Facebook Page Reels (Meta Graph API v21.0)
FACEBOOK_PAGE_ID=your_facebook_page_id
FACEBOOK_PAGE_ACCESS_TOKEN=your_facebook_page_token

# TikTok Login Kit for Desktop (PKCE) & Content Posting API v2
# (optional — or use `bun run upload:tt <id> --export-kit`)
TIKTOK_CLIENT_KEY=your_tiktok_client_key
TIKTOK_CLIENT_SECRET=your_tiktok_client_secret
# Studio default: http://127.0.0.1:4310/api/tiktok/callback/ | CLI default: http://127.0.0.1:8086/callback/
# TIKTOK_REDIRECT_URI=http://127.0.0.1:4310/api/tiktok/callback/
# TIKTOK_SCOPES=user.info.basic,video.upload,user.info.profile,user.info.stats,video.list
# Optional static token override (otherwise `.tiktok-token.json` is saved & auto-refreshed):
# TIKTOK_ACCESS_TOKEN=your_tiktok_oauth_access_token

# X / Twitter API v2 (OAuth 2.0 User Context OR OAuth 1.0a keys)
X_ACCESS_TOKEN=your_x_oauth2_user_token
# Or OAuth 1.0a:
# X_API_KEY=...
# X_API_SECRET=...
# X_OAUTH1_TOKEN=...
# X_OAUTH1_TOKEN_SECRET=...

# LinkedIn Videos + Posts API
LINKEDIN_ACCESS_TOKEN=your_linkedin_oauth2_token
LINKEDIN_AUTHOR_URN=urn:li:person:your_member_id   # or urn:li:organization:your_org_id

# Optional AI Script Generator key for `bun run generate` / `bun run pipeline` (falls back to template mode if omitted)
GEMINI_API_KEY=your_gemini_api_key
# ANTHROPIC_API_KEY=...
# OPENAI_API_KEY=...

# Copyright, Subscribe/Follow Overlay & Auto AI Platform Badge Defaults
REMOTION_COPYRIGHT_OWNER=Your Studio
REMOTION_COPYRIGHT_YEAR=2026
# Optional creator name used in YouTube description provenance footer
# REMOTION_CREATOR_NAME=Your Name
# Optional default logo path relative to examples/tutorial/public/
# REMOTION_LOGO_PATH=images/logos/your-logo.png
REMOTION_YOUTUBE_HANDLE=@yourchannel
REMOTION_YOUTUBE_URL=https://www.youtube.com/@yourchannel
REMOTION_TIKTOK_HANDLE=@yourhandle
REMOTION_TIKTOK_URL=https://www.tiktok.com/@yourhandle
REMOTION_INSTAGRAM_HANDLE=@yourhandle
REMOTION_INSTAGRAM_URL=https://www.instagram.com/yourhandle/
REMOTION_FACEBOOK_HANDLE=yourpage
REMOTION_FACEBOOK_URL=https://www.facebook.com/yourpage/
REMOTION_BRAND_LANG=auto
# auto (detects active AI agent/IDE) | gemini | claude | codex | cursor | windsurf | copilot | antigravity | none
REMOTION_AI_PLATFORM=auto
REMOTION_SHOW_AI_PLATFORM=true
```

> **Automatic Copyright, Social CTA & `#buildwith<platform>` Hashtag:** Both the video canvas (`VideoCanvas.tsx` / `ThumbnailCanvas.tsx`) and the social helpers (`loadSocialConfig` in `scripts/social-utils.ts` and `scripts/social.ts`) automatically ensure a copyright notice, Subscribe/Follow CTA, and detected AI platform hashtag/tag (e.g. `#buildwithgemini`, `#buildwithclaude`, `#buildwithcodex`, `#buildwithcursor` via `src/lib/aiPlatform.ts`) are included—adapting to Thai or English per video/copy without duplicating if already present. Override with `--ai-platform <id|none>` or `REMOTION_SHOW_AI_PLATFORM=false`.

> **Visual Dashboard & YouTube Analytics Sync:** Run `bun run ui` from `examples/tutorial/` to open **Code Motion Studio UI** (`http://127.0.0.1:4310`), where you can manage projects on a 4-column Kanban board, trigger dry-runs/renders/thumbnails/TikTok kits, auto-sync YouTube channel performance, and get AI Growth Lab recommendations.

---

## 1. YouTube Data API v3 Setup (2 Minutes)

1. Open [Google Cloud Console Credentials](https://console.cloud.google.com/apis/credentials).
2. Create or select a project (e.g. `Code Motion`).
3. Enable the **YouTube Data API v3**:
   - Go to **APIs & Services > Library** > Search for "YouTube Data API v3" > Click **Enable**.
4. Configure OAuth Consent Screen:
   - Go to **APIs & Services > OAuth consent screen**.
   - Choose **External**, enter your App Name and support email.
   - Add test user: Add your Google / YouTube account email.
5. Create OAuth 2.0 Client ID:
   - Go to **APIs & Services > Credentials** > **Create Credentials** > **OAuth client ID**.
   - Application type: **Desktop app** (or **Web application** with Authorized redirect URI: `http://localhost:8085/oauth2callback`).
   - Copy the **Client ID** and **Client Secret** into `examples/tutorial/.env` (or save as `examples/tutorial/client_secrets.json`).
6. First-time Authentication:
   - Run `bun run upload:yt time-zones --auth-only` (or run during regular upload).
   - Your browser will open asking for permission to manage YouTube videos.
   - Click **Allow**.
   - The token will be safely saved locally to `.youtube-token.json` and automatically refreshed whenever needed.

---

## 2. Instagram Reels Setup (2 Minutes)

Instagram Content Publishing requires an **Instagram Professional Account** (Creator or Business) connected to a Facebook Page.

1. Convert Instagram account to Professional:
   - In Instagram app: **Settings > Account type and tools > Switch to professional account**.
   - Connect it to any Facebook Page you manage.
2. Get Meta Access Token & User ID:
   - Visit the [Meta Graph API Explorer](https://developers.facebook.com/tools/explorer/).
   - Select your Meta App.
   - In **Permissions**, add:
     - `instagram_basic`
     - `instagram_content_publish`
   - Click **Generate Access Token**.
   - To find your `INSTAGRAM_USER_ID`, query:
     ```
     GET /me/accounts?fields=instagram_business_account
     ```
   - Copy the `id` from `instagram_business_account` and the token into `examples/tutorial/.env`.

---

## 📁 Project Configuration (`social.json`)

Each video project can have a `social.json` inside its folder (e.g. `projects/time-zones/social.json`):

```json
{
  "youtube": {
    "title": "Who Decided What Time It Is? (The Secret 1883 Railroad Plot) #shorts",
    "description": "Ever wonder why noon is noon?...\n\n#shorts #history #timezones",
    "tags": ["time zones", "railroads", "1883", "history", "shorts"],
    "categoryId": "27",
    "privacyStatus": "private",
    "publishAt": "2026-10-26T15:30:00.000Z",
    "selfDeclaredMadeForKids": false
  },
  "instagram": {
    "caption": "Who actually decided what time it is? 🕰️🚂...\n\n#historyfacts #timezones",
    "scheduledPublishTime": "2026-10-26T15:30:00.000Z",
    "thumbOffsetMs": 4000
  },
  "files": {
    "verticalVideo": "out/time-zones-vertical.mp4",
    "landscapeVideo": "out/time-zones.mp4",
    "squareVideo": "out/time-zones-square.mp4",
    "thumbnail": "out/time-zones-4.png"
  }
}
```

---

## 🎛️ CLI Options & Flags

| Flag | Script | Description |
| :--- | :--- | :--- |
| `--dry-run` | All | Validate credentials, files, and payload without making API calls |
| `--publish` | All / `schedule` / `pipeline` | Publish live immediately (overrides Safe Mode private/draft defaults) |
| `--schedule "<ISO\|auto\|daily>"` | All / `schedule` / `pipeline` | Fixed ISO 8601 release time, `auto` to assign each platform its own optimal peak UTC slot, OR `daily` to post on every platform at one fixed local time every day (no skipped weekdays — best for serialized episodes) |
| `--at <HH:MM>` | `schedule`, `pipeline` | Local release time for `--schedule daily` (default `19:30`) |
| `--tz <zone>` | `schedule`, `pipeline` | Fixed-offset zone for `--schedule daily`: `ICT`, `UTC`, or `+07:00` (default `ICT`) |
| `--audience <region>` | `schedule`, `pipeline` | Audience timezone profile for `--schedule auto`: `auto` (EN→global, TH→th), `global`, `th`, `us`, `eu` |
| `--day-offset <N>` | `schedule` | Shift `--schedule auto\|daily` slots forward by `N` days (daily: `N = episode − 1`) |
| `--platform <targets>` | `schedule` | Target platform(s): `all`, `yt`, `ig`, `fb`, `tt`, `x`, `li`, or comma-separated `yt,ig,fb,tt,x,li` |
| `--ai-platform <id\|none>` | `social`, `generate`, `render`, `thumbnail` | Override detected AI platform logo & `#buildwith<platform>` hashtag (`auto`, `gemini`, `claude`, `codex`, `cursor`, ..., or `none`) |
| `--export-kit` | `upload:tt`, `schedule` | Bundle MP4 + 9:16 cover + `.srt` + `caption.txt` into `out/<id>-tiktok-kit/` |
| `--inbox` | `upload:tt`, `schedule` | Send video to TikTok Creator Inbox as a draft |
| `--comment "<text>"` | `upload:yt` | Post automatic first engagement comment after upload |
| `--lang <en\|th>` | `upload:yt`, `social` | Override YouTube `defaultLanguage` (auto-detected if omitted) |
| `--no-srt` | `upload:yt` | Skip native `.srt` subtitle upload |
| `--vertical` | `upload:yt`, `upload:x` | Use 9:16 vertical video (default for Shorts) |
| `--landscape` | `upload:yt`, `upload:x`, `upload:li`, `schedule` | Use 16:9 landscape video |
| `--square` | `upload:yt`, `upload:ig`, `upload:x`, `upload:li`, `schedule` | Use 1:1 square video (`out/<id>-square.mp4`) |
| `--text "<text>"` / `--reply "<text>"` | `upload:x` | Override X post text (auto-truncated to 280 chars) and optional follow-up reply tweet |
| `--title "<title>"` | `upload:yt` | Override title |
| `--desc "<text>"` | `upload:yt` | Override description |
| `--caption "<text>"` | `upload:ig`, `upload:fb`, `upload:tt` | Override caption and hashtags |
| `--thumb-offset <ms>` | `upload:ig` | Millisecond offset for thumbnail frame |
| `--auth-only` | `upload:yt`, `upload:tt` | Authenticate OAuth (YouTube or TikTok Desktop PKCE) and save token only |
