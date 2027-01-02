# Changelog

All notable changes to `code-motion-skill` are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html). Version numbers before formal git tags were introduced are assigned retrospectively from the repository commit history starting at `1a95e06`.

## [Unreleased]

### Added

- **Multi-Channel YouTube in Studio (`studio/lib/youtube-profiles.ts`, `studio/lib/youtube-channels.ts`, `studio/lib/youtube-channel-totals.ts`, `studio/src/components/YouTubeChannelsPanel.tsx`, `studio/lib/youtube.ts`, `studio/lib/metrics.ts`, `studio/lib/social-sync.ts`, `studio/routes/channels.ts`)**:
  - Studio now tracks every YouTube channel profile (`.youtube-token.<profile>.json` / `--channel <profile>`) side by side: each syncs with its own OAuth token into `youtubeChannels[profile]`, and Settings → Channels → YouTube shows a card per channel plus combined subscribers, videos and views.
  - `youtubeChannels[profile]` is the single stored state per channel, read and written only through `getYouTubeChannelState` / `setYouTubeChannelState`; `youtubeSync` and `channelSyncs.yt` stay as a write-only mirror of the active channel (`REMOTION_YOUTUBE_CHANNEL`) for existing readers.
  - Added `POST /api/channels/yt/profiles/:id/sync` (404 unknown profile, 422 not configured, 502 upstream failure); "Sync All" and auto-sync now cover every channel, merging only the channel each sync touched.
  - A non-active channel never takes over a project's YouTube stats, and the active channel never takes stats that come from another channel's video (`applyMatchedVideosToProjects`).
  - Total Audience (top rail, Channel Hub, Performance summary) counts every YouTube channel once, de-duplicated by channel ID.
  - Per-profile handles via `REMOTION_YOUTUBE_<PROFILE>_HANDLE` / `_URL`; a signed-in channel with no known handle syncs as its token's own channel instead of a guessed `@<profile>`.

### Changed

- **README for first-time visitors (`README.md`, `README.th.md`, `docs/repository-guide.md`, `docs/repository-guide.th.md`, `docs/styles.md`)**: both READMEs now open with the demo video, the one-line install and prompts to copy, and say that the 31 style engines and example videos need a clone. The folder tree, git policy, capability list, render pipeline and commands moved to the repository guide, and the per-style engine table to `docs/styles.md`. Corrected the style count (31), Remotion version (4.0.549), font count (14 families) and example list (6), and marked `tech-docs/` and `prompts/blueprint.md` as not in the repo.

### Fixed

- **Copyright overlay test in a new year (`examples/tutorial/tests/core.test.ts`)**: the `drawBrandOverlay` test now sets `copyrightYear` itself, so it no longer fails once the calendar leaves 2026.
- **`.env` branding in renders (`examples/tutorial/scripts/brand-env.ts`)**: `render`, `stills`, `lint-stills` and `thumbnail` now pass an allowlist of branding settings to the rendered page, so the copyright watermark and social handles set in `.env` appear on videos. Secrets in `.env` are never passed.

## [0.7.13] - 2026-12-09

### Added

- **Content-Overlap Detection Engine & Unit Tests (`examples/tutorial/scripts/lint-stills-lib.ts`, `examples/tutorial/scripts/lint-stills.ts`, `examples/tutorial/src/VideoCanvas.tsx`, `examples/tutorial/tests/lint-stills.test.ts`)**:
  - Upgraded `VideoCanvas` text instrumentation (`recordText`) to record both scene `texts` and brand/creator `overlays` inside an exception-safe `try / finally` block so `ctx.fillText` and `ctx.strokeText` are always restored.
  - Extracted pure lint evaluation helpers into `lint-stills-lib.ts` with pairwise text-vs-text overlap checks (`error` / `warning`), direct overlay collision errors, padded overlay pill encroachment warnings, font-size-scaled shadow/echo deduplication (`shadowDedupTolerance`), digit-normalized cross-frame grouping across both `text` and `rule`, and an explicit offscreen-canvas warning (`emptyTextWarning`) when zero canvas texts are recorded.
- **Studio Pre-Publish 9/9 Quality Gate, Overall Performance Summary & Embedded Style Gallery (`studio/lib/quality-gate.ts`, `studio/lib/analytics-summary.ts`, `studio/lib/router.ts`, `studio/lib/server-helpers.ts`, `studio/routes/projects.ts`, `studio/routes/static.ts`, `studio/src/App.tsx`, `studio/src/components/{OverallSummaryPanel,StyleGalleryView,PerformanceView,PipelineBoard,CalendarView,ScheduleModal,ProjectDrawer,TopControlRail,NavIcons,NewProjectModal}.tsx`, `studio/src/components/drawer/WorkflowTab.tsx`, `studio/src/styles.css`, `examples/tutorial/style-gallery.html`, `studio/tests/{quality-gate,analytics-summary,router,studio}.test.ts`)**:
  - Added server- and UI-enforced 9/9 QA quality gates blocking `ready-to-review -> scheduled` transitions until all checklist items pass.
  - Added `OverallSummaryPanel` and `analytics-summary.ts` computing pipeline funnel, language breakdown, top performers, unit economics, and markdown export inside Performance view.
  - Added the `/styles` Studio route (`StyleGalleryView`), strict `isAllowedStyleGalleryAssetPath` static serving, and upgraded interactive `style-gallery.html`.
- **Canonical Example Metadata & Vertical Cut Coverage (`examples/tutorial/src/videos/{asia-gdp-map,launch,suez-story,tutorial}/*`, `examples/tutorial/src/videos/index.ts`)**:
  - Added `social.json`, `launch/narration.json`, `launch/timing.js`, and responsive portrait/safe-zone metadata across the canonical tutorial, launch, Suez, and Asia GDP map examples.

### Fixed

- **Style Engine & Canvas Overlap Hardening (`examples/tutorial/src/style/film-noir.js`, `examples/tutorial/src/style/lithograph.js`, `examples/tutorial/src/style/music-video.js`, `examples/tutorial/src/videos/tutorial/{visuals,vertical}.js`)**:
  - Fixed `NOIR.evidenceCard` (`film-noir.js`) to auto-fit long lines, shrink font size instead of collapsing `lineH` on compact cards, and use word-bounded font-size regex matching; fixed `lithograph.js` safe-margin clamping and `music-video.js` safe-zone lyric wrapping/scaling.
  - Cleared portrait caption overlap on `tutorial-vertical` (disabling redundant bottom captions where manga panels already carry full dialogue) and adjusted `tutorial` caption positioning (`captionBottom: 0.08`).

## [0.7.12] - 2026-12-08

### Added

- **Studio URL Routing & Full-Page Project Workspace (`studio/lib/router.ts`, `studio/routes/static.ts`, `studio/src/hooks/useStudioRoute.ts`, `studio/src/App.tsx`, `studio/src/components/TopControlRail.tsx`, `studio/src/components/ProjectDrawer.tsx`, `studio/src/components/drawer/ReviewTab.tsx`, `studio/src/components/RemotionPreview.tsx`, `studio/src/styles.css`, `studio/src/index.html`, `studio/tests/router.test.ts`)**:
  - Added shared client/server URL routing with History API navigation (`pushState`/`popstate`), native Cmd/Ctrl/middle-click new-tab links, dynamic `document.title`, and strict server-side SPA fallback for `/pipeline`, `/calendar`, `/performance`, `/growth`, `/budget`, `/projects/:id`, and `/projects/:id/:tab` (`review`/`workflow`/`performance`/`cost` plus aliases) while preserving `404` responses for missing API/media/public assets.
  - Promoted the project slide-over drawer to a full-page Broadcast Project Workspace (`ProjectPage`, re-exported as `ProjectDrawer`) with an originating-view back breadcrumb, `Copy Link` button, full-width 5-stage workflow stepper, URL-synced tabs, a 2-column Review layout (sticky unclipped Live Player / MP4 on the left, Thumbnails & Proof Stills + Narration Script on the right, full-width `74vh` embedded Remotion Studio), a clean 404 screen for unknown project IDs, and an inline SVG broadcast favicon.
- **4-Layer Automatic Data Pull & Live SSE Hub (`studio/lib/auto-sync.ts`, `studio/server.ts`, `studio/routes/runtime.ts`, `studio/routes/context.ts`, `studio/routes/projects.ts`, `studio/lib/social-sync.ts`, `studio/lib/store.ts`, `studio/lib/types.ts`, `studio/src/api.ts`, `studio/src/hooks/useStudioPolling.ts`, `studio/src/components/TopControlRail.tsx`, `studio/src/components/settings/GeneralSettingsTab.tsx`, `studio/src/components/settings/CloudSyncTab.tsx`, `studio/tests/auto-sync.test.ts`)**:
  - Added `GET /api/events` (long-lived SSE with `srv.timeout(req, 0)`, `idleTimeout: 255`, 15s keepalive heartbeats, and 50-client cap) and `GET /api/auto-sync/status`.
  - Added 4 background sync layers driven by a live-settings 60s scheduler + debounced `fs.watch`: (1) live workspace watcher (`projects/`, `examples/tutorial/src/videos/`, `examples/tutorial/out/`, `studio/data/`) with self-write suppression and late-directory attachment, (2) periodic social channel sync (default 15m, respecting `autoSyncSocialOnStartup=false`), (3) periodic live API credits & local AI token session import (default 30m), and (4) periodic Cloud Storage auto-pull (default 15m when enabled, downloading outside `withStudioDataLock`).
  - Wired `EventSource("/api/events")` in `useStudioPolling` with trailing refresh queueing, `X-Studio-Client-Id` self-echo suppression, SWR-style tab-focus revalidation, live lime status indicator on the top-bar Rescan button, and accessible interval controls in Settings → General & Cloud Storage Sync.
- **9 New Built-In Visual Style Engines, Style Gallery & CLI Scaffolding (`examples/tutorial/src/style/{swiss-bauhaus,news-journal,brutalist,circuit-pcb,xray-scan,pixel-rpg,ukiyoe,art-deco,origami}.js`, `prompts/*.md`, `examples/tutorial/style-gallery.html`, `examples/tutorial/scripts/new-style.ts`, `setup-style.ts`, `examples/tutorial/src/style/registry.js`, `examples/tutorial/src/videos/index.ts`, `studio/lib/scanner.ts`, `examples/tutorial/package.json`, `examples/tutorial/tests/core.test.ts`, `README.md`, `skills/code-motion/SKILL.md`)**:
  - Expanded the built-in style catalog from 19 to 28 deterministic Canvas 2D engines (`swiss-bauhaus`, `news-journal`, `brutalist`, `circuit-pcb`, `xray-scan`, `pixel-rpg`, `ukiyoe`, `art-deco`, `origami`) with matching prompt templates, Studio scanner detection, and an interactive `style-gallery.html` browser.
  - Added `bun run new-style` (`scripts/new-style.ts`) to scaffold custom style engines + prompts and upgraded `setup-style.ts` to extract and auto-register any AI Style Atlas prompt markdown.

### Fixed

- **YouTube Same-Channel Duplicate Upload Guard & Atomic Lock Reclamation (`examples/tutorial/scripts/youtube-policy.ts`, `examples/tutorial/scripts/upload-youtube.ts`, `examples/tutorial/tests/youtube-policy.test.ts`)**:
  - Added `checkSameChannelDuplicate` (`SAME_CHANNEL_DUPLICATE`) and per-`(channel, projectId, aspect)` atomic upload locking (`acquireYouTubeUploadLock`) with serialized `.reclaim` stale-lock recovery to prevent concurrent duplicate YouTube uploads and stale-lock unlink TOCTOU races.

## [0.7.11] - 2026-12-07

### Changed

- **Modular Studio Server Architecture (`studio/server.ts`, `studio/routes/*`, `studio/lib/mime.ts`)**:
  - Split the 2,517-line `studio/server.ts` monolith down to ~218 lines by extracting 10 domain route modules (`studio/routes/{context,static,runtime,local-tts,settings-cloud,budget-costs,projects,oauth,channels,growth}.ts`) with a unified PKCE OAuth state store (TikTok & Google Drive), shared `streamFileWithRange` helper, strict `parseJsonBody`/`safeDecodeParam` returning HTTP 400 on malformed requests, and a shared MIME table (`studio/lib/mime.ts`).
- **Studio Frontend Component & Hook Decomposition (`studio/src/App.tsx`, `studio/src/components/ProjectDrawer.tsx`, `SettingsModal.tsx`, `TopControlRail.tsx`, `TelemetryRibbon.tsx`, `drawer/*`, `settings/*`, `hooks/*`, `utils/format.ts`)**:
  - Split `ProjectDrawer.tsx` (2,018 → 314 lines) into `drawer/{ReviewTab,WorkflowTab,PerformanceTab,CostTab}.tsx`, `SettingsModal.tsx` (1,636 → 636 lines) into `settings/{GeneralSettingsTab,RemotionLocalTtsTab,CloudSyncTab,IntegrationsTab}.tsx`, and `App.tsx` (1,258 → 765 lines) into `TopControlRail.tsx`, `TelemetryRibbon.tsx`, `hooks/useToast.ts` (proper unmount timer cleanup), and `hooks/useStudioPolling.ts` (uniform `cancelled` + `inFlight` overlap guards).
  - Extracted shared `formatBytes` and `safeHref` into `studio/src/utils/format.ts` (deduplicating `SettingsModal`, `VoiceCloneLab`, `ChannelHubModal`, and wrapping cloud `publicUrls` links in `WorkflowTab`).
- **2027 Product & Architecture Roadmap (`ROADMAP.md`)**:
  - Re-baselined `ROADMAP.md` from `v0.7.0` to `v0.7.10+`, reconciled the MIT Community Core vs. Pro vs. Cloud boundaries with all shipped capabilities, and added the Q1 `v0.8.0` monorepo extraction (`packages/shared`, `packages/core`, `packages/cli`, `packages/studio`), toolchain consolidation, renderer licensing decision, and TH-AI Passport activation milestones.

### Fixed

- **Security Hardening — SSRF, Credential Exfiltration, DNS Rebinding & Containment (`studio/lib/cloud-sync.ts`, `studio/lib/server-helpers.ts`, `studio/server.ts`, `studio/src/api.ts`, `examples/tutorial/scripts/local-tts-server.py`, `examples/tutorial/scripts/project-paths.ts`, `studio/tests/studio.test.ts`)**:
  - Added `isPrivateOrLoopbackHost` and `validateCloudEndpoint` to block loopback/RFC1918/metadata SSRF targets and non-HTTPS endpoints on S3/R2 cloud sync (opt-in local emulators via `STUDIO_ALLOW_LOCAL_S3_ENDPOINT=1`) and refuse attaching stored credentials when testing an unsaved endpoint origin.
  - Hardened `validateLocalMirrorDir` and `pullCloudSync` to block workspace source directories (`studio/`, `examples/`), sensitive dot-directories (`~/.ssh`, `~/.aws`, `~/.gnupg`, `~/.kube`, `~/.config/gcloud`), and symlink escapes, and made `/api/cloud-sync/test` strictly read-only (no `mkdirSync`).
  - Enforced `isAllowedHostHeader` globally across all static, media, and API routes (rejecting missing/empty `Host` headers), switched preview asset sync to `POST /api/projects/:id/preview-assets` (keeping `GET` read-only), added path-traversal validation to `resolveProjectDir`, and blocked escaping symlinks in `syncProjectAssetsToPublic`.
  - Restricted `ref_audio` in `local-tts-server.py` to `VOICES_DIR` by default (opt-in `LOCAL_TTS_ALLOW_ARBITRARY_REF_AUDIO=1` for CLI) and added loopback `Host`-header validation middleware.
  - Added `sanitizeIdeaSuggestion` to whitelist and bound fields accepted by `/api/ideas/save` and `/api/ideas/promote`, and added a dedicated security regression test suite in `studio/tests/studio.test.ts`.
- **Reliability & Drift Fixes (`studio/lib/youtube.ts`, `studio/lib/advisor.ts`, `studio/lib/remotion-studio.ts`, `studio/lib/local-tts.ts`, `examples/tutorial/scripts/social-utils.ts`, `upload-youtube.ts`, `upload-facebook.ts`, `upload-instagram.ts`)**:
  - Fixed ISO-8601 duration parsing in `studio/lib/youtube.ts` so videos `>= 1h` (`PT1H...`) parse accurately instead of falling back to `999s`.
  - Updated `studio/lib/advisor.ts` default Anthropic model to `claude-sonnet-4-20250514` and added 60s fetch timeouts to Gemini/Anthropic requests.
  - Added `.catch()` error handling to the `remotion-studio.ts` child process promise chain, guarded `loadSocialEnv` against unreadable files and empty keys, escaped HTML interpolations in `upload-youtube.ts` OAuth callbacks, and URL-encoded Graph API path parameters in `upload-facebook.ts` and `upload-instagram.ts`.

## [0.7.10] - 2026-12-07

### Added

- **Studio Credit Pool Metrics, Multi-Modality Gemini Burn & Expiry Tracking (`studio/lib/services-budget.ts`, `studio/lib/tokens.ts`, `studio/lib/types.ts`, `studio/src/components/ServicesBudgetView.tsx`, `ServiceBudgetModal.tsx`, `PerformanceView.tsx`, `studio/src/App.tsx`, `studio/src/styles.css`, `studio/tests/studio.test.ts`)**:
  - Added `creditsSummary` aggregating active USD credit pools, Gemini multi-modality breakdown (LLM tokens, TTS chars, Lyria music minutes), estimated video credit runway, per-service multi-modality usage chips, optional `expiresAt` (`YYYY-MM-DD`) credit-grant countdown badges, a clickable Credits Remaining KPI in Performance view, and `gemini-3.x-flash` / `gemini-3.x-flash-lite` token pricing.
- **Remotion Studio Broadcast Skin & Clean `.env.example` (`examples/tutorial/src/studioSkin.ts`, `examples/tutorial/src/index.ts`, `examples/tutorial/.env.example`)**:
  - Added `applyCodeMotionStudioSkin()` to theme Remotion Studio v4 with Code Motion Studio's dark obsidian palette, self-hosted typography, and custom favicon (strictly gated on `isStudio` and safe DOM checks), and tracked a sanitized `examples/tutorial/.env.example` template.

### Changed

- **Multi-User Privacy Isolation & `.gitignore` Hardening (`.gitignore`, `examples/tutorial/.gitignore`, `studio/lib/youtube.ts`, `social-sync.ts`, `types.ts`, `cloud-sync.ts`, `scanner.ts`, `advisor.ts`, `store.ts`, `studio/server.ts`, `studio/src/components/*`, `examples/tutorial/src/config.ts`, `Root.tsx`, `brandOverlay.ts`, `creatorOverlay.ts`, `thumbnailOverlay.ts`, `examples/tutorial/scripts/*`, `docs/*`, `skills/*`, `VIDEOS.md`)**:
  - Removed all hardcoded personal social handles, creator names, personal YouTube video/playlist/channel IDs, and tracked personal brand logo files so every user sees only their own `.env` / Studio configuration; skipped startup YouTube auto-sync when no channel is configured and added dynamic `.youtube-token*.json` discovery to `track:yt --all`.
  - Expanded `.gitignore` and `examples/tutorial/.gitignore` to block all OAuth token patterns (`*-token.json`, `*-token.*.json`, `.gdrive-token.json`), `.studio-data.json`, `.studio-secrets.json`, `.aipass-quota.json`, `.youtube-uploads.json`, `youtube-growth-log.json`, `client_secret*.json`, `*service-account*.json`, `*.pem`, `*.key`, `reboost*.json`, `.impeccable/hook.cache.json`, and custom logos under `examples/tutorial/public/images/logos/`.
  - Aligned Remotion dependencies (`remotion`, `@remotion/player`, `@remotion/bundler`, `@remotion/cli`, `@remotion/renderer`) to `4.0.549` across both `examples/tutorial` and `studio`.

### Fixed

- **Channel Sync Precedence, Email-Safe `@handle` Parsing & Budget Modal Persistence (`studio/lib/youtube.ts`, `studio/lib/social-sync.ts`, `studio/src/components/ServiceBudgetModal.tsx`, `examples/tutorial/scripts/youtube-policy.ts`, `lint-policy.ts`, `upload-youtube.ts`)**:
  - Preferred `studioData.channelSyncs.yt.handle` over legacy `studioData.youtubeSync.handle` in `syncYouTubeChannel` and kept `youtubeSync` in sync when saving a YouTube profile via `updateChannelProfileState`.
  - Bounded `@handle` detection regexes in `youtube-policy.ts` and `lint-policy.ts` so email addresses in upload notes are not misread as channel handles.
  - Fixed `ServiceBudgetModal` so clearing `notes` persists and an explicit `0` USD credit pool is preserved, and omitted empty `()` in `upload:yt --auth-only` logs when no handle is configured.

## [0.7.9] - 2026-12-07

### Added

- **YouTube Old-Video Re-Boost CLI & Playbook (`examples/tutorial/scripts/reboost-youtube.ts`, `examples/tutorial/scripts/youtube-reboost-lib.ts`, `examples/tutorial/scripts/social-utils.ts`, `examples/tutorial/package.json`, `examples/tutorial/tests/reboost-youtube.test.ts`, `skills/code-motion/SKILL.md`, `docs/youtube-reboost-guide.md`, `README.md`)**:
  - Added `bun run reboost:yt` with safe-by-default `--dry-run` and live `--apply` modes supporting `--audit` (packaging/CTR/SEO/chapter/obsolete-topic diagnostics), single-video (`--video`) and batch manifest (`--manifest`) metadata refreshes via `videos.update` (preserving `categoryId` & `defaultLanguage`), custom 1280×720 JPEG/PNG thumbnail uploads via `thumbnails.set` (`--thumbnails-only`, 2 MB validation), engagement comments via `commentThreads.insert`, and playlist reorganization (`create`, `update`, `move`).
  - Documented the end-to-end YouTube old-video re-boost workflow (triage rubric, Thai/English outcome-first title formulas, branded series thumbnails with top-right community logo & bottom-left copyright badge clear of YouTube's bottom-right timestamp, playlist hygiene, and Shorts Related Video bridges) in `skills/code-motion/SKILL.md` and `docs/youtube-reboost-guide.md`.

## [0.7.8] - 2026-12-07

### Added

- **Voice Clone Studio & Saved Voice Library (`studio/src/components/VoiceCloneLab.tsx`, `studio/lib/local-tts.ts`, `studio/server.ts`, `studio/src/api.ts`, `studio/src/components/SettingsModal.tsx`, `studio/src/App.tsx`, `studio/lib/types.ts`)**:
  - Added the **04 Voice Clone** tab in Studio Settings (and direct topbar mic-button navigation) with browser microphone recording + live waveform canvas, audio file upload (`.wav`, `.mp3`, `.m4a`, `.webm`, `.ogg`, `.flac`), Thai/English/Custom recording script presets, saved voice library with inline transcript editing, overwrite indicator, 2-step delete confirmation, CLI copy, and live Thai/English clone preview with cancellation (`AbortController`).
  - Added Local TTS voice management APIs: `GET/POST /api/local-tts/voices`, `GET /api/local-tts/voices/:name/audio` (with HTTP `Range` / `206 Partial Content` support), `PATCH/DELETE /api/local-tts/voices/:name`, and `POST /api/local-tts/preview`.
  - Added non-blocking async `ffmpeg` normalization (`saveLocalTtsVoiceAsync`, 24 kHz mono PCM + 65 Hz high-pass), atomic file writes, symlink containment checks, 4 KB header-only WAV duration probing, pre-buffer 25 MB upload limits (`413`), and preview model/voice allowlisting.
- **English Zero-Shot Voice Cloning via Qwen3-TTS (`examples/tutorial/scripts/local-tts-server.py`)**:
  - Added `_synth_mlx_clone` routing English/multilingual requests with `ref_audio` or a recorded voice sample in `$LOCAL_TTS_VOICES_DIR` to `mlx-audio` (`mlx-community/Qwen3-TTS-12Hz-1.7B-Base-8bit` by default, alongside Kokoro-82M for preset voices and `F5-TTS-TH` for Thai), advertising `backends.en_clone` and `en_clone_model` in `/health` and `qwen3-tts` in `/v1/models`.

### Fixed

- **Scheduled vs. Published Multi-Platform Sync (`studio/lib/store.ts`, `studio/lib/youtube.ts`, `studio/lib/social-sync.ts`, `studio/server.ts`)**:
  - Added shared `applySyncedPostStatus` so future-scheduled posts map to `scheduled` (with `scheduledAt` updates on reschedule) without demoting projects that are already live on another platform back from `published` to `scheduled`.
- **Voice Server Security, Lifecycle & Repo Hygiene (`examples/tutorial/scripts/local-tts-server.py`, `studio/src/components/VoiceCloneLab.tsx`, `.gitignore`, `studio/tests/studio.test.ts`)**:
  - Restricted dynamic MLX model IDs in `local-tts-server.py` to configured models or strict `mlx-community/<repo>` IDs, supported `**kwargs` signatures in `_synth_mlx_clone`, returned HTTP 404 for missing explicit named voices, hardened `VoiceCloneLab` against unmount mic/Blob URL leaks, ignored `.yt-thumbnails/` in `.gitignore`, and added Studio regression tests for voice library management, symlink rejection, preview model allowlisting, and multi-platform sync status guards.

## [0.7.7] - 2026-12-07

### Added

- **4-Platform Policy Guardrails — YouTube, TikTok, Instagram Reels & Facebook Reels (`examples/tutorial/scripts/youtube-policy.ts`, `social-policy.ts`, `lint-policy.ts`, `upload-youtube.ts`, `upload-tiktok.ts`, `upload-instagram.ts`, `upload-facebook.ts`, `schedule-social.ts`, `pipeline.ts`, `examples/tutorial/package.json`)**:
  - Added `youtube-policy.ts` and `social-policy.ts` covering official YouTube Data API v3 `status.containsSyntheticMedia` disclosure (`--synthetic` / `--no-synthetic` + auto-inference for realistic AI cues), human-authorship provenance footers (`--no-provenance`), atomic cross-channel duplicate upload ledger (`projects/.youtube-uploads.json`, `--allow-duplicate`, `--backfill-ledger`, `--no-oembed`), generic Edge TTS / legacy voice detection, YMYL, template-burst spacing (`publishAt`-aware), standalone AI music, trademark spec-ad context, duplicate movie cuts, TikTok `is_aigc` / `brand_organic_toggle` / `brand_content_toggle` / 60s payout checks, and Meta Reels AI Info label / competitor-logo / engagement-bait / 180s ceiling guardrails.
  - Added standalone CLI `bun run lint:policy` (`lint:policy:all`, `lint:policy:backfill`) wired into `pipeline.ts` step 6b (`--platforms`) and all four platform uploaders, plus comprehensive unit tests in `examples/tutorial/tests/youtube-policy.test.ts` and `examples/tutorial/tests/social-policy.test.ts`.
- **Multi-Language YouTube Localizations & Connected TV (`--tv`) Preset (`examples/tutorial/scripts/localize-youtube.ts`, `youtube-meta.ts`, `upload-youtube.ts`, `variant-args.ts`, `render.ts`, `lint-stills.ts`, `examples/tutorial/src/VideoCanvas.tsx`, `Root.tsx`)**:
  - Added `bun run localize:yt` (`localize-youtube.ts`) to translate YouTube titles, descriptions, and batched `.srt` Closed Caption tracks across global languages (`en,th,es,pt,ja,id,ko`) with incremental `social.json` persistence, BCP-47 validation, and AiPASS quota-aware LLM fallback.
  - Added `resolveYouTubeLocalizations`, `mergeYouTubeLocalizations`, and `upload:yt --update-localizations <videoId>` (`--locales`, `--localize-file`, `--no-localizations`) with `defaultLanguage` exclusion and UTF-16 surrogate-safe truncation (`safeSlice`).
  - Added `--tv` (16:9 1080p/4K Connected TV master, `--no-captions` clean feed while keeping caption timings loaded for BGM auto-ducking and presenter reactivity) and `auditTvGlobalReadiness` (1080p+, 8-minute mid-roll eligibility, Thai-aware opening spoken keywords via `\p{M}` + `Intl.Segmenter("th")`, localizations, and native CC).
- **Creator Voice Preset (`--preset creator`) & Voice Engine Validation (`examples/tutorial/scripts/tts-engines.ts`, `voiceover.ts`, `voiceover-beats.ts`, `narration.ts`, `generate-project.ts`, `discover-topics.ts`, `pipeline-lib.ts`)**:
  - Added `resolveCreatorVoicePreset` supporting zero-shot local voice clones (`CREATOR_VOICE_REF_AUDIO`), ElevenLabs creator voices (`CREATOR_ELEVENLABS_VOICE_ID` + `ELEVENLABS_API_KEY`), GCP Chirp 3 HD (API key or `GOOGLE_CLOUD_ACCESS_TOKEN`), and OpenAI TTS, plus `--voice-engine` validation and `spec.engine: "creator"` support.
- **Studio Managed Local TTS Server & 9-Point QA Checklist (`studio/lib/local-tts.ts`, `studio/server.ts`, `studio/lib/store.ts`, `studio/lib/scanner.ts`, `studio/lib/types.ts`, `studio/src/App.tsx`, `studio/src/api.ts`, `studio/src/components/SettingsModal.tsx`, `ProjectDrawer.tsx`, `PipelineBoard.tsx`, `CalendarView.tsx`, `NavIcons.tsx`, `studio/src/styles.css`)**:
  - Added Studio-managed Local TTS server lifecycle (`/api/local-tts`, `/api/local-tts/start`, `/api/local-tts/stop`) with optional auto-start (`settings.localTts`), topbar launch/status button with error/external states, Settings modal controls and log tail, singleflight start mutex, strict `/health` verification, child env secret allowlist, `LOCAL_TTS_URL` restore on stop/crash, and `SIGKILL` shutdown escalation.
  - Expanded Studio pre-publish QA `ReviewChecklist` from 6 to 9 items (`syntheticDisclosureReviewed`, `originalVoiceAndScript`, `channelUnique`) with channel-normalized `.youtube-uploads.json` scanning and cast/beat-level Edge TTS detection.

### Changed

- **Watermark-Safe 9:16 Portrait CTAs & Platform-Native Footers (`examples/tutorial/src/lib/brandOverlay.ts`, `examples/tutorial/src/config.ts`, `examples/tutorial/scripts/social-utils.ts`)**:
  - Defaulted `9:16` portrait renders to `ctaMode: "clean"` (no cross-platform competitor icons) and kept TikTok/Instagram/Facebook footers platform-native to avoid cross-platform watermark demotion, with `maxWidth` text clamping, custom `socialHandle` override support, and portrait AI-pill overlap prevention.
- **Safer Default TTS Fallback (`examples/tutorial/scripts/tts-engines.ts`, `generate-project.ts`, `discover-topics.ts`, `pipeline.ts`)**:
  - Kept canonical built-in examples on free `"edge"`, defaulted generated projects to `"local"` only when `LOCAL_TTS_URL` is configured, and prioritized free `"edge"` fallback ahead of paid cloud TTS APIs when local TTS is unreachable.

### Fixed

- **Security, CLI Parsing, Unicode & Process-Lifecycle Hardening**:
  - Restricted `buildLocalTtsRequest` to loopback hosts unless `LOCAL_TTS_ALLOW_REMOTE=1`, prevented `LOCAL_TTS_API_KEY` leakage to overridden origins, added 60s TTS fetch timeouts, and enforced slug validation (`validatePathSlug`) against path traversal across render/voiceover/lint scripts.
  - Added missing boolean flags (`--no-provenance`, `--no-localizations`, `--allow-duplicate`, `--backfill-ledger`, `--no-oembed`, `--with-srt`, `--no-fallback`) to `parseArgs`, preserved Thai `\p{M}` vowels/tone marks in hashtags and keyword extraction, updated hardcoded `/6` Studio QA denominators to `/9`, fixed keystroke port clamping and Reset Defaults sync in `SettingsModal`, and replaced host-coupled Local TTS Studio tests with deterministic stub-process lifecycle tests.

## [0.7.6] - 2026-12-06

### Added

- **Multi-Engine TTS Expansion — Google Cloud Chirp 3: HD, OpenAI `gpt-4o-mini-tts`, Self-Hosted Local TTS & Smart Fallback Chain (`examples/tutorial/scripts/tts-engines.ts`, `local-tts-server.py`, `setup-local-tts.sh`, `voiceover.ts`, `voiceover-beats.ts`, `narration.ts`, `variant-args.ts`, `examples/tutorial/package.json`)**:
  - Added `gcp` (Google Cloud Text-to-Speech Chirp 3: HD with auto Thai/English voice detection, API key or OAuth Bearer auth, and Chirp pitch guard), `openai` (OpenAI `gpt-4o-mini-tts` with steerable `instructions` and fast-fail `insufficient_quota` detection), and `local` (self-hosted OpenAI-compatible FastAPI server in `local-tts-server.py` + `setup-local-tts.sh` / `bun run tts:local` / `bun run tts:local:check`, auto-routing Thai text to zero-shot `F5-TTS-TH` and English to Apple Silicon `mlx-audio` Kokoro-82M) alongside `edge`, `elevenlabs`, `paxa`, `gemini`, and `say`.
  - Added deterministic SHA-256 beat caching (`buildBeatCacheHash`), shared ElevenLabs `429`/`5xx` retry with fast-fail `402` quota detection (`fetchElevenLabsWithRetry`), engine alias normalization (`google-cloud`, `chirp3`, `openai-tts`, `self-hosted`, `f5-tts`, `mlx`), `--force` / `--no-fallback` flags, and configurable `TTS_FALLBACK_CHAIN` failover across configured engines on quota/rate-limit errors.
  - Added unit tests in `examples/tutorial/tests/core.test.ts` covering GCP/OpenAI/Local request builders, mocked synthesis & quota fast-fail, fallback chain resolution, beat cache hashing, and voiceover CLI flags.
- **Studio TTS Cost & Services Budget Support (`studio/lib/types.ts`, `studio/lib/cost.ts`, `studio/lib/services-budget.ts`, `studio/src/components/CostRatesModal.tsx`, `studio/src/components/ProjectDrawer.tsx`)**:
  - Added `gcp`, `openai`, and `local` to `VoiceCostEngine`, added `gcpPer1kChars` (`$0.03/1K`, `$0` in Lean/Free presets) and `openaiTtsPer1kChars` (`$0.015/1K`) to `CostRates` and `CostRatesModal.tsx`, added voice engine options in `ProjectDrawer.tsx`, and added built-in **Google Cloud TTS (Chirp 3 HD)** (`1M chars/mo` free allowance) plus `openai` and `local` (`$0`) usage attribution in `services-budget.ts`.
  - Expanded `studio/tests/studio.test.ts` to verify GCP/OpenAI/Local cost rates, presets, sanitization, and Services Budget credit/spend attribution.
- **Project Video Clips Asset Mirroring (`examples/tutorial/scripts/project-paths.ts`, `.gitignore`)**:
  - Extended `syncProjectAssetsToPublic` to mirror `projects/<id>/clips/` into `examples/tutorial/public/clips/` (excluding dotfiles), ignored `public/clips/` and Python `__pycache__/` in `.gitignore`, and added test coverage in `examples/tutorial/tests/mapcast.test.ts`.

### Changed

- **Compact Studio Broadcast Control Rail & Vector Navigation Icons (`studio/src/components/NavIcons.tsx`, `studio/src/App.tsx`, `studio/src/styles.css`)**:
  - Redesigned the top Studio control rail with crisp inline SVG icons (`NavIcons.tsx`), instant hover/focus CSS tooltips (`.has-tip`), compact icon-button clusters for Remotion Studio, Cost Rate Card, Sync All, Rescan, and Settings, micro-count badges, and responsive small-screen collapsing.

## [0.7.5] - 2026-12-06

### Added

- **TH-AI Passport (AiPASS 3.0) OpenAI-Compatible LLM Provider (`studio/lib/llm.ts`, `studio/lib/advisor.ts`, `studio/lib/tokens.ts`, `studio/lib/cloud-sync.ts`, `examples/tutorial/scripts/generate-project.ts`, `pipeline.ts`, `pipeline-lib.ts`, `ROADMAP.md`)**:
  - Added native `aipass` LLM provider (`AIPASS_API_KEY` / `TH_AI_PASSPORT_API_KEY`, default `https://api.aipass.go.th/v1` and `deepseek-flash`), custom `OPENAI_BASE_URL` routing, automatic retry without `response_format` when open-weight models reject `json_object` mode, `$0` USD token pricing, and an Asia/Bangkok (UTC+7) `02:00 ICT` daily quota ledger & cap guard (`10M tokens/day` default) that automatically falls back to paid providers when exceeded.
  - Added unit tests in `studio/tests/aipass-llm.test.ts`.
- **Autonomous Tech Topic Discovery (`examples/tutorial/scripts/discover-topics.ts`, `examples/tutorial/package.json`)**:
  - Added `bun run discover` to pull trending topics from `somkiat.cc`, Hacker News, Hugging Face Daily Papers, GitHub Trending, Cloudflare Engineering Blog, and custom RSS/Atom feeds, infer code-motion styles and clean ASCII slugs, optionally refine hooks/facts/polls via LLM (`aipass` / `gemini` / `anthropic` / `openai`), write pipeline-ready `projects/queue.json`, and save Studio draft cards without clobbering existing projects.
  - Added unit tests in `examples/tutorial/tests/discover.test.ts`.
- **YouTube Chapters, Multi-Language Closed Captions (CC), Multi-Channel Routing, High-CTR Thumbnails & YPP Monetization Tracker (`examples/tutorial/scripts/youtube-meta.ts`, `upload-youtube.ts`, `track-youtube.ts`, `thumbnail.ts`, `social-utils.ts`, `schedule-social.ts`, `examples/tutorial/src/lib/thumbnailOverlay.ts`, `skills/code-motion/SKILL.md`)**:
  - Added `youtube-meta.ts` for YouTube video sections/chapters validation and description injection (`social.json`, `--sections`, or `narration.json`), multi-language CC track auto-discovery (`.srt`, `.vtt`, `-captions.json`), and multipart/related YouTube caption uploads (`--cc`, `--cc-langs`, `--no-cc`).
  - Added multi-channel YouTube routing (`--channel <profile>`, per-channel `.youtube-token.<channel>.json` ignored in `.gitignore`), `--no-notify` (`notifySubscribers=false`), and `bun run track:yt` (`track-youtube.ts`) for YouTube Partner Program (YPP) Tier 1 & Tier 2 monetization eligibility tracking.
  - Upgraded `thumbnail.ts` and `thumbnailOverlay.ts` to read `social.json` thumbnail metadata (`thumbnailTitle`, `thumbnailSubtitle`, `thumbnailBadge`, `thumbnailTheme`, `thumbnailAt`, `aiPlatform`), extract short high-CTR cover headlines (`cleanTitleForCover`), auto-infer episode badges (`inferBadgeFromTitle`), automatically hide `#buildwith<platform>` badges on entertainment/narrative genres (`isEntertainmentProject`, `resolveThumbnailAiPlatform`), prefer generated `-thumb.png` covers over raw `-0.png` frames, and soften `horror-red` scrims.
  - Added unit tests in `examples/tutorial/tests/youtube-meta.test.ts`.
- **Studio Content Calendar & Scheduled Workflow Stage (`studio/lib/calendar.ts`, `studio/src/components/CalendarView.tsx`, `studio/src/components/ScheduleModal.tsx`, `studio/lib/types.ts`, `studio/lib/scanner.ts`, `studio/lib/server-helpers.ts`, `studio/src/components/PipelineBoard.tsx`, `studio/src/components/ProjectDrawer.tsx`, `studio/src/components/NewProjectModal.tsx`, `studio/src/App.tsx`)**:
  - Added the `scheduled` workflow status across the pipeline board, project drawer, new project modal, and `sanitizeProjectPatch` (`targetDate`, `scheduledAt`, `scheduledPlatforms`, `scheduleNotes`), auto-promoting `scheduled` projects to `published` on YouTube/social sync.
  - Added Month/Week **Content Calendar** views with weekly cadence progress, overdue indicators, and quick-schedule modal controls.
- **Studio Services & Credits Budget Hub & Cloud Economics Model (`studio/lib/services-budget.ts`, `studio/src/components/ServicesBudgetView.tsx`, `studio/src/components/ServiceBudgetModal.tsx`, `studio/lib/store.ts`, `studio/lib/cost.ts`, `studio/server.ts`, `studio/src/api.ts`, `docs/paid-cost-and-cloud-economics.md`)**:
  - Added `/api/services/budget` (`GET`/`PATCH`), `/api/services/budget/service` (`POST`/`DELETE`), and `/api/services/budget/sync` (`POST`) to track per-service monthly/daily/total usage, remaining credits, and studio budget caps across ElevenLabs, Paxa Labs, AiPASS, Gemini, Anthropic, OpenAI, Suno, Edge TTS, Cloud Storage, and custom services, including live ElevenLabs credit sync and AiPASS quota telemetry.
  - Added `docs/paid-cost-and-cloud-economics.md` detailing workspace telemetry and Paid Starter / Pro Commercial cloud unit economics.
- **Google Drive OAuth & Incremental Cloud Sync (`studio/lib/google-drive.ts`, `studio/lib/cloud-sync.ts`, `studio/server.ts`, `studio/src/api.ts`, `studio/src/components/SettingsModal.tsx`)**:
  - Added Google Drive (`gdrive`) as a Cloud Storage Sync provider with OAuth 2.0 PKCE authentication (`/api/gdrive/auth/status`, `/api/gdrive/auth/start`, `/api/gdrive/callback`, `/api/gdrive/auth/disconnect`), `0600` token storage (`.gdrive-token.json`), folder URL/ID parsing, and incremental SHA-256 Drive v3 push/pull sync.
- **Render Resolution/Encoding Overrides & Paxa TTS Retry (`examples/tutorial/scripts/render.ts`, `variant-args.ts`, `voiceover.ts`)**:
  - Added `--4k`, `--1080p`, `--width`, `--height`, `--crf`, `--concurrency`, and `--video-bitrate` flags for render quality and resolution control.
  - Added HTTP `429` / `5xx` retry with `Retry-After` backoff and inter-request pacing (`450ms`) for Paxa Labs TTS in `voiceover.ts`.

### Fixed

- **TypeScript & test isolation (`examples/tutorial/scripts/social-utils.ts`, `thumbnail.ts`, `examples/tutorial/tests/core.test.ts`, `studio/tests/studio.test.ts`)**:
  - Aligned `formatSocialFooter` options typing with `resolveSocialBrandFromEnv` (omitting `youtubeChannel`) and expanded `resolveThumbnailAiPlatform` to accept `AiPlatformOverride` objects.
  - Made Studio scanner and multi-channel default tests resilient to local `projects/` renders and workspace `.env` channel overrides, adding deterministic isolated temp-repo checks and `--4k`/`--1080p`/custom-dimension tests.

## [0.7.4] - 2026-12-06

### Added

- **Google Gemini TTS Engine (`examples/tutorial/scripts/gemini-tts.ts`, `voiceover.ts`, `voiceover-beats.ts`, `narration.ts`)**:
  - Added `--engine gemini` and `gemini: { voice?, model?, style?, languageCode? }` support across spec, multi-character `cast`, and per-beat overrides (defaulting to `gemini-3.8-flash-tts` and `Kore`, overridable via `GEMINI_TTS_MODEL` or CLI flags).
  - Used Gemini 3.8’s native `part.speechMetadata.style` field for acting/pacing directions without style-prompt read-aloud leakage (with automatic `"Say in a ... tone:"` fallback for legacy Gemini 2.5/3.1 TTS models).
  - Added automatic `audio/wav` and raw PCM `audio/L16` decoding to `24kHz` mono `96kbps` MP3 via `ffmpeg`, free-tier RPM `429` retry/backoff, daily RPD quota detection, immediate per-beat `cache.json` persistence, and Edge TTS fallback to Gemini when `GEMINI_API_KEY` is configured.
- **Studio Gemini TTS Cost & UI Support (`studio/lib/types.ts`, `studio/lib/cost.ts`, `studio/lib/cloud-sync.ts`, `studio/src/components/CostRatesModal.tsx`, `studio/src/components/ProjectDrawer.tsx`)**:
  - Added `"gemini"` to `VoiceCostEngine`, `geminiPer1kChars` to `CostRates` (defaulting to `$0` for free tier), a **Gemini TTS** selector option in `ProjectDrawer.tsx`, a rate input in `CostRatesModal.tsx`, and updated the Gemini integration status label in `cloud-sync.ts`.
  - Added unit tests in `examples/tutorial/tests/core.test.ts` covering Gemini cast resolution, `voiceover-beats` engine/voice selection, `speechMetadata.style` request building, PCM rate parsing, and quota/retry helpers.

## [0.7.3] - 2026-12-06

### Added

- **Embedded `@remotion/player` Live Preview in Studio (`studio/src/components/RemotionPreview.tsx`, `studio/lib/bundler.ts`, `studio/server.ts`)**:
  - Pinned `remotion@4.0.548` and `@remotion/player@4.0.548` in `studio/package.json` (aligned with `examples/tutorial/package.json`).
  - Added `studio/lib/bundler.ts` (`buildStudioClientBundle`) with Bun plugins to bridge local `projects/index.ts` via `virtual:local-projects`, deduplicate `react`/`react-dom`/`remotion` contexts across `studio/` and `examples/tutorial/src/`, and parse `projects/**/*.js` with the `ts` loader.
  - Added Range-aware `examples/tutorial/public/` static asset serving (`isAllowedPublicAssetPath`) and `GET /api/projects/:id/preview-assets` (auto-syncing local `projects/<id>/` media to `public/`), plus `<RemotionPreview />` with `9:16` / `16:9` / `1:1` switching, `0s` / `3s Hook` / `Mid` seek controls, live timecode/frame display, loop toggle, error boundary, and 1-click **Bake Score WAV** (`render-audio`).
- **Managed Remotion Studio Launcher & Embed (`studio/lib/remotion-studio.ts`, `studio/server.ts`, `studio/src/components/ProjectDrawer.tsx`, `studio/src/App.tsx`)**:
  - Added `GET /api/remotion-studio`, `POST /api/remotion-studio/start`, and `POST /api/remotion-studio/stop` to manage `bunx remotion studio src/index.ts --port <port> --no-open` (detecting externally running instances and cleaning up child processes on `SIGINT`/`SIGTERM`).
  - Added top-rail Remotion Studio controls and a 3-mode Broadcast Video Monitor switcher (**Live Player** / **Rendered MP4** / **Remotion Studio** iframe embed + new-tab deep link).
- **Real-Time Render Progress Streaming (`examples/tutorial/scripts/render.ts`, `studio/lib/jobs.ts`, `studio/src/components/ProjectDrawer.tsx`, `studio/src/App.tsx`)**:
  - Emitted structured `[PROGRESS] {...}` events across `bundle`, `audio`, `render`, `encoding`, `polish`, and `done` stages from `render.ts`, parsed via `parseJobProgressLine` in `studio/lib/jobs.ts`.
  - Added live progress bars and frame counters inside `ProjectDrawer.tsx` and live percentage badges in the Studio top rail.
- **Unified Studio Settings Modal & Cloud Storage Sync (`studio/src/components/SettingsModal.tsx`, `studio/lib/cloud-sync.ts`, `studio/lib/store.ts`, `studio/server.ts`)**:
  - Added a 5-panel Settings modal (**General & Goals**, **Channels YT·TT·IG·FB**, **Remotion & Render**, **Cloud Storage Sync**, and **Integrations**) persisted in `.studio-data.json` via `GET`/`PATCH /api/settings`.
  - Added incremental SHA-256 Cloud Storage Sync (`POST /api/cloud-sync/test`, `/push`, `/pull`, `GET /api/cloud-sync/status`) powered by native `Bun.S3Client` (Cloudflare R2, AWS S3, Google Cloud Storage S3 Interop, S3-compatible B2/MinIO/Spaces) and **Local Folder / Drive Mirror**, with `0600` local credential storage (`projects/.studio-secrets.json`, never synced to cloud), secret/path-traversal guards, optional post-render auto-push, and per-project **Cloud Push ↑** controls in `ProjectDrawer.tsx`.

### Changed

- **Decluttered Studio Top Rail (`studio/src/App.tsx`, `studio/src/components/ChannelHubModal.tsx`, `studio/src/components/SettingsModal.tsx`)**: Moved the `YT / TT / IG / FB` Channel Hub into **Settings → 02 Channels (YT·TT·IG·FB)** using an embedded mode on `ChannelHubModal`, keeping the Total Audience telemetry card wired directly to the Channels tab.
- **Upgraded Remotion packages**: Bumped `remotion`, `@remotion/bundler`, `@remotion/cli`, `@remotion/renderer`, and `@remotion/player` to `4.0.548` across `examples/tutorial/` and `studio/`.

## [0.7.2] - 2026-12-06

### Security

- **Studio API CSRF, Host & `/media/` isolation (`studio/server.ts`, `studio/lib/server-helpers.ts`, `studio/src/api.ts`)**:
  - Enforced local `Host` validation on `/api/*` and Origin/Referer + `Content-Type: application/json` or `X-Studio-Request: 1` checks on mutating API routes (`POST`/`PATCH`/`DELETE`).
  - Restricted `/media/` to an explicit media/preview extension allowlist (`ALLOWED_MEDIA_EXTENSIONS`) and added `X-Content-Type-Options: nosniff` plus sandboxed `Content-Security-Policy` headers (`sandbox allow-scripts` for `.html`, `sandbox` for `.svg`).
  - Validated `http:`/`https:` URL schemes across performance/post endpoints and `ChannelHubModal.tsx` links, whitelisted `PATCH /api/goals` (`sanitizeGoalsPatch`), and validated `style`/`lang`/`priority`/`episode` inputs on project creation and engine actions.
- **Credential & OAuth hardening**:
  - Bound the YouTube CLI loopback listener (`examples/tutorial/scripts/upload-youtube.ts`) to `127.0.0.1` using the parsed `YOUTUBE_REDIRECT_URI`, added error handling and a 180 s timeout, and enforced `0o600` permissions on `.youtube-token.json` and `.tiktok-token.json` (`chmodSync` even on pre-existing files).
  - Moved Gemini API keys (`studio/lib/advisor.ts`, `examples/tutorial/scripts/generate-project.ts`) and Meta Graph tokens (`studio/lib/social-sync.ts`) from URL query parameters to request headers, and restricted `Authorization` header forwarding on `music.ts` audio downloads to same-origin URLs.

### Fixed

- **Commercial ad LLM generator crash (`examples/tutorial/scripts/generate-project.ts`)**: Extracted `mergeLlmBlueprint`, guarded optional `base.poll` references so `bun run generate --format ad` no longer crashes with live LLM providers, and added all 5 ad diagram kinds (`beforeAfter`, `packshot`, `review`, `price`, `offer`) to `allowedDiagrams`.
- **Studio persistence races & UI clearing (`studio/lib/store.ts`, `studio/server.ts`, `studio/lib/tokens.ts`, `studio/src/components/ProjectDrawer.tsx`, `studio/lib/cost.ts`)**:
  - Switched `.studio-data.json` and `usage.json` writes to unique temp files with an in-process mutex (`withStudioDataLock`) and reload-and-merge semantics after async channel/AI syncs so concurrent edits are not clobbered.
  - Sent `null` instead of `undefined` when clearing `hookText`, `series`, and `aiIterations` in `ProjectDrawer.tsx`, and prevented channel/YouTube import slug collisions (`resolveUniqueProjectId`).
- **Studio advisor, metrics, and job runner (`studio/lib/advisor.ts`, `studio/lib/metrics.ts`, `studio/lib/youtube.ts`, `studio/lib/jobs.ts`)**:
  - Fixed invalid default Gemini model (`gemini-3.5-flash-lite` → `gemini-2.5-flash`), deduplicated YouTube OAuth refresh into `getYouTubeApiAuth`, mapped malformed metrics JSON imports (`MetricsImportError`) to HTTP `400`, and buffered UTF-8/lines with error handling in `jobs.ts`.
- **Voiceover & multi-platform uploaders (`examples/tutorial/scripts/`)**:
  - Aligned `voiceover-beats.ts` with `voiceover.ts` to default to free Edge TTS with automatic ElevenLabs fallback while respecting `narration.json` `engine` and `elevenlabs` settings.
  - Added `--non-interactive` support to `upload-tiktok.ts` (used by Studio `tiktok-inbox` jobs), allowed `upload-youtube.ts --auth-only` without a positional project ID, capped X transcoding poll loops, failed on LinkedIn processing timeout, and parsed Facebook error responses safely.
- **Pipeline, CI & git hygiene**: Updated `auditPipelineEnv` to detect `.tiktok-token.json` and Desktop OAuth client credentials, honored `--retry-failed` in `shouldUploadPlatform`, added `src/videos/*/usage.json` to `examples/tutorial/.gitignore`, and switched `.github/workflows/ci.yml` to `bun install --frozen-lockfile`.

## [0.7.1] - 2026-12-06

### Added

- **Studio CI job & bundle check**: Added `verify-studio` job (`typecheck`, `bun test`, `build:check`) to `.github/workflows/ci.yml` and `build:check` script to `studio/package.json`.
- **Studio server security helpers (`studio/lib/server-helpers.ts`)**: Extracted and unit-tested `isAllowedMediaPath`, `isAllowedFontPath`, `parseByteRange`, and `sanitizeProjectPatch` to block hidden paths, secrets, path traversal, and symlink escapes, and validate HTTP byte ranges and project `PATCH` payloads (`studio/tests/studio.test.ts`).
- **TikTok multi-chunk upload planner**: Added `planTikTokUploadChunks` and `parseTikTokInitResponse` in `examples/tutorial/scripts/upload-tiktok.ts` (handling >64 MB `FILE_UPLOAD` chunking and non-JSON error responses), with unit tests in `examples/tutorial/tests/tiktok-auth.test.ts`.
- **2027 Product & Monetization Roadmap**: Added `ROADMAP.md`.

### Fixed

- **TikTok OAuth & callback hardening**:
  - Escaped HTML in OAuth callback responses (`escapeHtml`), separated `cli` vs. `studio` redirect URI resolution (`TIKTOK_CLI_REDIRECT_URI` / `TIKTOK_STUDIO_REDIRECT_URI`), and validated `http://` loopback redirect URIs in `examples/tutorial/scripts/tiktok-auth.ts`.
  - Validated `window.location.origin` and avoided stale closures in `ChannelHubModal.tsx` OAuth `postMessage` handling.
  - Surfaced `/v2/user/info/` auth errors in `studio/lib/social-sync.ts` instead of silently returning empty posts.
- **Studio server & jobs hardening**: Hardened URI decoding and media/font serving in `studio/server.ts` and tightened `studio/lib/jobs.ts`.
- **Git hygiene for generated Studio artifacts**: Ignored `src/videos/*/cost.json` and `src/videos/*/token-usage.json` in `examples/tutorial/.gitignore` and removed generated `cost.json` snapshots from the four canonical examples (`asia-gdp-map`, `launch`, `suez-story`, `tutorial`).

## [0.7.0] - 2026-12-06

Commit: `5d4d4a7`.

### Added

- **19 Built-In Style Engines & Catalog** (`examples/tutorial/src/style/` + `src/style/registry.js` exposing `window.STYLE_CATALOG` and `window.getStyleMeta`), paired with matching prompt templates in `prompts/`:
  - Added `product-launch.js`, `lithograph.js`, `wireframe.js`, `low-poly.js`, `flat-science.js`, `tech-glow.js`, `chalkboard-math.js`, `risograph.js`, `retro-crt.js`, `synthwave.js`, `film-noir.js`, `whiteboard.js`, `watercolor.js`, `clay-iso.js`, and `editorial-map.js` alongside existing `manga.js`, `blueprint.js`, `voxel.js`, and `music-video.js`.
- **Offline Vector & Hybrid Satellite Cartography**:
  - `src/lib/world-atlas.js` (Natural Earth 110m TopoJSON) and `src/lib/map.js` (`window.MAP` with Mercator, Equirectangular, and Orthographic 3D globe projections, log-zoom cameras, great-circle routes, hatched country highlights, and anchored callouts).
  - Canonical `suez-story` example (`16:9`, `9:16`, `1:1`) in `examples/tutorial/src/videos/suez-story/`.
  - `src/lib/clips.ts` and `scripts/mapcast.ts` (`bun run mapcast <id>`) to pre-render and composite [mapcast](https://github.com/21prnv/mapcast) satellite/globe/choropleth MP4 clips behind Canvas 2D overlays, showcased in canonical example `asia-gdp-map`.
- **Word-Timed Kinetic Captions, Responsive Layout, Micro-SFX & Multi-Variant Engine**:
  - `src/KineticCaptions.tsx` (6 styled themes: `default`, `neon-tech`, `horror`, `gold-editorial`, `minimal-pill`, `pop-coral`, plus `highlightWords`).
  - `src/lib/layout.js` (`window.LAYOUT` with `ZONES` for `9:16`/`1:1`/`16:9`, `AD_ZONES` for paid ads, `viewport`, `wrap`, `textBlock`, and `strings`).
  - `src/lib/sfx.js` (`k.sfx` macro kit: `pop`, `click`, `whoosh`, `subDrop`, `riser`).
  - `scripts/narration.ts`, `scripts/variant-args.ts`, `scripts/voiceover-beats.ts`, `scripts/captions-lib.ts`, `scripts/captions.ts` (JSON + `.srt`), `scripts/variants.ts` (batch hook × lang × aspect rendering), `scripts/lint-stills.ts` (automated clipping, safe-zone, and caption-overlap linter), and `scripts/social.ts` (`.social.json` + YouTube chapters exporter).
  - 1:1 square cuts (`square.js`) for `tutorial`, `launch`, and `suez-story`, plus `--aspect 16:9|9:16|1:1` / `--square` CLI flags.
- **Creator Growth Overlays, Thumbnails, Audio Polish & Brand / AI Platform Overlays**:
  - `src/lib/creatorOverlay.ts` (audio-reactive presenter avatar/PiP, episodic series badge & cliffhanger card, timed engagement polls/CTAs, retention progress bar, and deterministic speech-activity BGM ducking).
  - `src/ThumbnailCanvas.tsx`, `src/lib/thumbnailOverlay.ts`, and `scripts/thumbnail.ts` (`bun run thumbnail <id>`) for 16:9 YouTube thumbnails and 9:16 profile-grid-safe TikTok/Reels covers across 5 themes.
  - `scripts/audio-polish.ts` for automatic post-render `-14 LUFS` / `-1.5 dBTP` loudness normalization (`--no-normalize`, `--lufs`, `--loop`).
  - `src/lib/brandOverlay.ts` (automatic copyright watermark, final-4s Subscribe/Follow or Commercial CTA pill, map attribution pill) and `src/lib/aiPlatform.ts` (auto-detected Canvas 2D vector logo + `#buildwith<platform>` badge & hashtag injection across 8 platforms: Gemini, Claude, Codex, OpenAI, Cursor, Windsurf, Copilot, Antigravity).
- **Commercial & Performance Ad Kit**:
  - `src/lib/adKit.js` (`window.ADKIT`: `packshot`, `priceSlash`, `promoBadge`, `promoCode`, `reviewCard`, `beforeAfter`, `countdownBar`, `endCard`, Thai+EN `fontFor`).
  - `safeMode: "ad"` (`LAYOUT.AD_ZONES`), per-video `logo`, and `brand.ctaStyle: "commercial"`.
  - Self-hosted `IBM Plex Sans Thai`, `Kanit` (400/600/800), `Oswald`, and `Special Elite` `.woff2` fonts (13 OFL font families total).
- **Background Music Generation (`bun run music`)**:
  - Expanded `src/lib/sound.js` to 9 deterministic music presets (`pad`, `pulse`, `chip`, `lofi`, `tech`, `noir`, `doc`, `cinematic`, `upbeat`) with `{ underVoice: true }` ducking.
  - `scripts/music.ts`, `scripts/music-synth.ts`, and `scripts/setup-acestep.sh` supporting `procedural` (free offline), `acestep` (free local ACE-Step 1.5), `acestep-hf` (Hugging Face ZeroGPU), `lyria` (Gemini API), and `elevenlabs` (ElevenLabs Music API), normalized to `-18 LUFS`.
- **Autonomous Project Generator, End-to-End Pipeline & 6-Platform Syndication**:
  - `scripts/generate-project.ts` (`bun run generate` for both `explainer` and `ad` formats with Gemini/Anthropic/OpenAI/offline template providers).
  - `scripts/pipeline.ts`, `scripts/pipeline-lib.ts`, and `pipeline.queue.example.json` (`bun run pipeline` with persistent checkpointing, `--check-env`, `--status`, `--dry-run`, `--retry-failed`).
  - `scripts/upload-facebook.ts`, `scripts/upload-tiktok.ts` (API + Creator Kit exporter), `scripts/upload-x.ts`, `scripts/upload-linkedin.ts`, and `scripts/optimal-schedule.ts` (`--schedule auto --audience auto|global|th|us|eu`).
- **Production Cost & AI Token Tracking (`bun run cost`, `bun run tokens`)**:
  - `scripts/cost.ts` (`cost`, `cost:backfill`) and `studio/lib/cost.ts` for itemized TTS, music, AI token, render compute, and custom/ad spend tracking in USD/THB with per-video `cost.json` artifacts.
  - `scripts/tokens.ts` and `studio/lib/tokens.ts` for logging manual token events and importing local agent session usage (`claude-code`, `codex`).
- **Code Motion Studio UI (`studio/`, `bun run ui`)**:
  - Local Bun + React web dashboard (`http://127.0.0.1:4310`) with Kanban Pipeline Board, Project Drawer (live CLI job runner, QA checklist, media preview), Performance Analytics with YouTube/social sync (`ChannelHubModal`), customizable cost rates (`CostRatesModal`), and Growth Lab AI Advisor, backed by unit tests (`studio/tests/studio.test.ts`).
- `VIDEOS.md` cataloging repository video iterations and expanded unit test suites in `examples/tutorial/tests/` (`ad-engine`, `ai-platform`, `creator-growth`, `mapcast`, `music`, `pipeline`).

### Changed

- **Multi-speaker & Paxa Labs TTS in `scripts/voiceover.ts`**: Added `paxa` engine (`PAXALABS_API_KEY`), multi-speaker `cast`, per-beat `effect` (`ghost`, `whisper`, `phone`, `echo`), content-hash caching (`--force`), and `--captions` output.
- **Safe-Mode Social Uploads**: Defaulted all uploaders and `bun run pipeline` to Safe Mode (private/scheduled/draft/Creator Kit) unless `--publish` is explicitly passed; added native `.srt` upload & auto first-comment to `upload-youtube.ts`.
- **Remotion Shell (`Root.tsx`, `VideoCanvas.tsx`, `config.ts`)**: Added `ASPECT_PRESETS`, `BRAND` env-driven config, `ThumbnailCanvas` composition, `OffthreadVideo` clip compositing, word-level BGM ducking, and `lint-stills` canvas text bounding-box instrumentation.

## [0.6.0] - 2026-11-29

Merged in PR #2 (`4413833` — commit `34759a6`).

### Added

- **GitHub Actions CI & automated verification**:
  - `.github/workflows/ci.yml` running `bun install` and `bun run verify` on pushes to `main` and pull requests.
  - `examples/tutorial/scripts/verify.ts` (`bun run verify`) running TypeScript type-checking, unit tests, font/CSS integrity checks, and optional per-video audio/still verification.
  - `examples/tutorial/scripts/inkbox.ts` (`bun run inkbox`) for safe-margin bounding-box checks and `examples/tutorial/scripts/project-paths.ts` for shared project path resolution.
  - `examples/tutorial/tests/core.test.ts` unit test suite plus `typecheck`, `test`, `verify`, and `inkbox` scripts and TypeScript devDependencies in `examples/tutorial/package.json` (`bun.lock`).
- **Style engines**:
  - `examples/tutorial/src/style/music-video.js` (`window.MV` beat-sync, Ken Burns camera, atmospheric FX, and kinetic lyrics engine).
  - Full implementation of `examples/tutorial/src/style/manga.js` replacing the initial standalone stubs.
- **Self-hosted fonts**: Added `Fredoka` and `Silkscreen` `.woff2` fonts with OFL licenses (`OFL-fredoka.txt`, `OFL-silkscreen.txt`) and registered them in `fonts.css` and `config.ts`.
- `CHANGELOG.md` tracking all repository changes with Semantic Versioning from the initial commit (`1a95e06`).

### Changed

- **CLI hardening across render, stills, voiceover, and social scripts**: Hardened `render.ts`, `stills.ts`, `voiceover.ts`, `render-svgs.ts`, `social-utils.ts`, `upload-youtube.ts`, and `upload-instagram.ts` to use shared `project-paths.ts` resolution and stricter argument/error handling.
- Updated `harness.js`, `Root.tsx`, `tsconfig.json`, `REFERENCE.md`, prompts, and READMEs to reflect the new style engines and verification workflow.

## [0.5.0] - 2026-11-28

Commit: `539d5eb` (authored `2026-10-25`, rebased onto `c0215db` on `main`).

### Added

- **Core helper & audio libraries** in `examples/tutorial/src/lib/`:
  - `harness.js` (`window.H` seeded PRNG, gradient/FBM noise, math/easing utilities, and canvas layer helpers).
  - `sound.js` (`window.SOUND` offline and live Web Audio synthesis kit with `{ voiceover: true }` ducking and minor sound support).
- **Style projection engines** in `examples/tutorial/src/style/`:
  - `voxel.js` (Voxel Diorama isometric projection and block-tag helpers).
  - `blueprint.js` (Engineering Blueprint sheet texture and world-space camera helpers).
  - `manga.js` (Manga Page helper stubs for standalone builds).
- **Product Launch Reveal canonical example** (`launch` at 1920×1080 and `launch-vertical` at 1080×1920) in `examples/tutorial/src/videos/launch/` (`visuals.js`, `score.js`, `vertical.js`, `logos.js`), plus `examples/tutorial/src/videos/tutorial/narration.json`.
- **Self-hosted fonts & logo assets** in `examples/tutorial/public/`:
  - `Inter`, `IBM Plex Mono`, and `Space Mono` `.woff2` fonts with `OFL-*.txt` licenses and updated `fonts.css`.
  - Tool logos (`claude`, `codex`, `cursor`, `git`, `openai`) in `public/images/logos/` and SVG-to-PNG rasterizer `examples/tutorial/scripts/render-svgs.ts`.
- **Social media syndication scripts** in `examples/tutorial/scripts/`:
  - `upload-youtube.ts` (YouTube Data API v3 OAuth upload/scheduling), `upload-instagram.ts` (Meta Graph API Reels upload/scheduling), `schedule-social.ts`, and `social-utils.ts`.
  - Added `upload:yt`, `upload:ig`, and `schedule` scripts to `examples/tutorial/package.json`.
- **Documentation & prompt templates**:
  - `docs/music-video-guide.md`, `docs/music-video-guide.th.md`, `docs/social-syndication-guide.md`, and `projects/README.md`.
  - `prompts/voxel-diorama.md`, `prompts/suno-music-video-prompt.md`, and `prompts/vintage-lithograph.md`.
- `.prettierignore` excluding `prompts/`.

### Changed

- **Default frame rate**: Raised default `FPS` from `30` to `60` across `examples/tutorial/src/config.ts`, `skills/code-motion/SKILL.md`, `skills/code-motion/REFERENCE.md`, `prompts/claude-desktop-prompt.md`, and `prompts/voiceover-video-prompts.md` (videos can still set `fps: 30`).
- **Remotion shell & asset loading** in `examples/tutorial/src/`:
  - Expanded `FONT_SPECS` in `config.ts` to preload `IBM Plex Mono`, `Space Mono`, and `Inter` font weights.
  - Updated `Root.tsx` and `VideoCanvas.tsx` to make `score` optional, preload per-video `images` into `window.LOADED_IMAGES`, and play optional `musicAudio` tracks.
  - Updated `src/videos/index.ts` to import the new style engines and `launch` example, extend `Window.VIDEOS` types (`score?`, `music?`, `images?`), and optionally load gitignored local `projects/index.ts` without failing on clean clones.
- **Render, stills & voiceover scripts** in `examples/tutorial/scripts/`:
  - Updated `render.ts` and `stills.ts` to resolve local `projects/<id>/` media and write outputs under `projects/<id>/out/` when present, and skip audio synthesis when a video has no `score`.
  - Updated `voiceover.ts` to read `projects/<id>/narration.json`, reuse valid cached beat clips unless `--force` is passed, and symlink project voice tracks into `public/`.
- **Tutorial score helper**: Forwarded `hz` on `base` in `examples/tutorial/src/videos/tutorial/score.js`.
- **Documentation & git hygiene**:
  - Reorganized `README.md`, `README.th.md`, `examples/tutorial/README.md`, and `examples/tutorial/README.th.md` with repository layout, git policy (core code vs. generated assets), `launch` usage, and updated skill/prompt docs.
  - Updated `.gitignore` and `examples/tutorial/.gitignore` to ignore generated media (`*.mp4`, `*.wav`, `*.mp3`, `*.webm`, `*.mov`), credentials (`.env`, `.youtube-token.json`, `client_secrets.json`), local `projects/*` (except `projects/README.md`), local `tech-docs/`, and local third-party prompts (`prompts/blueprint.md`, `prompts/product-launch.md`), while tracking `src/lib/` and `src/style/`.

## [0.4.0] - 2026-10-28

Merged in PR #9 (`c0215db` — commits `d3fa7fe`, `f3ca6fb`; closes #4).

### Added

- **Edge-first with ElevenLabs fallback** in `voiceover.ts` (`skills/code-motion/REFERENCE.md` and `examples/tutorial/scripts/voiceover.ts`): attempts free Edge TTS first and, when `ELEVENLABS_API_KEY` is set, regenerates all beats with ElevenLabs so the entire video keeps one voice (`--engine` forces a single engine without fallback).
- **ElevenLabs & `.env` guidance** in `skills/code-motion/REFERENCE.md` and `SKILL.md`: documented HTTP `402 paid_plan_required` for Voice Library voices vs. premade voices on free plans, `eleven_v3` requirement and run-to-run clip-length drift for Thai, and storing `ELEVENLABS_API_KEY` in a Bun-loaded `.env`.

### Changed

- Synced `examples/tutorial/scripts/voiceover.ts` with `skills/code-motion/REFERENCE.md` (including `msedge-tts` 2.1.0 WebSocket crash handling and fallback behavior).
- Ignored `.env` and `.env.*` in `examples/tutorial/.gitignore` and in the `skills/code-motion/REFERENCE.md` `.gitignore` template.

## [0.3.0] - 2026-10-28

Merged in PR #8 (`eae527a` — commits `b44c2b0`, `98de050`; closes #5).

### Added

- **Shared timing table pattern** (`src/videos/<id>/timing.js` exposing `window.TIMING[id]` with `beats`, `T`, `shift()`, and `duration`) in `skills/code-motion/REFERENCE.md` and `SKILL.md` so visuals, audio cues, and scroll stops move together.
- `examples/tutorial/src/videos/tutorial/timing.js` driving page starts, page turns, and duration for the `tutorial` video.
- **Layout, script & verification guidance** in `skills/code-motion/REFERENCE.md` and `SKILL.md`:
  - Native 9:16 tall-page scrolling camera (`camY`) layout and safe zones.
  - Thai and clustered-script rendering via `ctx.clip()` and `Intl.Segmenter` (avoiding character-by-character slicing).
  - Headless Chrome-less still rendering using `ensureBrowser` and `openBrowser`.
  - Safe-margin verification (`scripts/inkbox.ts`) and `ffmpeg` `volumedetect` / `silencedetect` audio checks.

### Changed

- Refactored `examples/tutorial/src/videos/tutorial/visuals.js` and `score.js` (and updated `src/videos/index.ts`, `examples/tutorial/README.md`, and `examples/tutorial/README.th.md`) to read page timing from `timing.js` instead of duplicated `COVER`/`SHIFT` offsets and nested score wrappers.
- Clarified gitignored `src/lib/` / `src/style/` handling and `.prettierignore` guidance in `skills/code-motion/SKILL.md` and `REFERENCE.md`.

## [0.2.2] - 2026-10-28

Merged in PR #7 (`9569ae4` — commit `af7e4d6`).

### Fixed

- Added `timeoutInMilliseconds` (`10 * 60 * 1000`) to `selectComposition`, `renderMedia`, and `renderStill` in `skills/code-motion/REFERENCE.md` so pen-heavy scenes do not time out at Remotion's 28-second default.
- Passed `{ voiceover: !!video.voice }` to `window.SOUND.renderOffline` in `skills/code-motion/REFERENCE.md` (`Root.tsx`) so scores duck under narration.
- Caught the `msedge-tts` 2.1.0 WebSocket `uncaughtException` ("Expected 101 status code") in `skills/code-motion/REFERENCE.md` (`scripts/voiceover.ts`) and exited non-zero with a clear message.

### Changed

- Added explicit mix-mode verification (`{ voiceover: true }` vs. `{}`) to the pre-render checklist in `skills/code-motion/SKILL.md`.

## [0.2.1] - 2026-10-26

Merged in PR #6 (`949d69a` — commit `937b01b`).

### Added

- Embedded the demo preview video attachment link in `README.md`.

## [0.2.0] - 2026-10-24

Merged in PR #2 (`2bb5f6a` — commit `0a3b836`).

### Added

- **Per-beat voiceover narration** via `examples/tutorial/scripts/voiceover.ts` (and `msedge-tts` `^2.1.0` in `examples/tutorial/package.json`) supporting Edge TTS and ElevenLabs, placing each clip at its beat's `start` time and exiting with code `2` on slot overruns.
- **Per-video `fps` and optional `voice` track** support in `examples/tutorial/src/Root.tsx`, `VideoCanvas.tsx`, and `src/videos/index.ts`.
- **Thai documentation**: `README.th.md` and `examples/tutorial/README.th.md`, plus language links in `README.md` and `examples/tutorial/README.md`.
- **Prompt library**: `prompts/claude-desktop-prompt.md` and `prompts/voiceover-video-prompts.md` with voice tables, ElevenLabs model selection, and agent model guidance.

### Changed

- Documented the voiceover workflow, `narration.json` schema, Edge TTS voice tables, ElevenLabs models, and per-video `fps` in `skills/code-motion/SKILL.md`, `skills/code-motion/REFERENCE.md`, `README.md`, and `examples/tutorial/README.md`.
- Updated `.gitignore` and `examples/tutorial/.gitignore` to ignore `public/*.mp3` and `.github/instructions/codacy.instructions.md`.

## [0.1.1] - 2026-10-23

Merged in PR #1 (`daae23f` — commit `1dc1cbd`).

### Added

- `npx skills add savepong/code-motion-skill` installation instructions in `README.md`.

## [0.1.0] - 2026-10-23

Initial commit (`1a95e06`).

### Added

- **`code-motion` agent skill** (`skills/code-motion/SKILL.md`, `skills/code-motion/REFERENCE.md`) defining the storyboard-first workflow, deterministic `draw(ctx, W, H, t)` and `score(k)` contracts, Remotion 4.0.530 + React 19.2.7 shell, and pre-render checklist.
- **Manga Page tutorial example** in `examples/tutorial/` (`tutorial` 1280×720 and `tutorial-vertical` 1080×1920, 34 s, 30 fps) including `visuals.js`, `score.js`, `vertical.js`, `Root.tsx`, `VideoCanvas.tsx`, `config.ts`, `scripts/render.ts`, `scripts/stills.ts`, `scripts/setup-style.ts`, and self-hosted OFL fonts (`Archivo Black`, `Kanit`, `Mali`, `Patrick Hand`, `VT323`).
- Repository root `README.md`, `LICENSE` (MIT), and `.gitignore`.
