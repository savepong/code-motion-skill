# Generated Videos & `code-motion-skill` Iteration Tracker

This log maps every video created in this workspace (both canonical examples under `examples/tutorial/src/videos/` and local projects under `projects/`) to the exact **`code-motion-skill`** version and capability wave used to generate it, so visual polish, audio quality, layout reliability, and publishing automation can be compared across iterations.

> **Methodology:** Version attribution combines `CHANGELOG.md`, git commit history (`1a95e06` → `4413833` + current uncommitted `v0.6.0-dev` tree), file creation/render timestamps, and architectural fingerprints inside each project's `visuals.js`, `score.js`, `timing.js`, `narration.json`, and `out/` artifacts. Five projects migrated from `code-motion-videos` on `2026-12-05 22:48` are tagged with their original build era based on their code/API signatures.

---

## Summary at a Glance

| Metric | Count / Value |
| :--- | :--- |
| **Total video projects tracked** | **33** (4 canonical examples + 29 local projects) |
| **Projects with rendered `.mp4` locally** | **30** (plus `tutorial` stills/README demo, `pqc-readiness` & `palo-gen-e2-ep01` storyboards/previews) |
| **Primary rendered `.mp4` files** | **49** *(+2 packaged copies inside TikTok kits, excl. 4 raw `mapcast` source clips)* |
| **Total rendered runtime** | **52.2 minutes** (`3,132.6 s`) |
| **Total primary `.mp4` disk size** | **4.77 GB** (`4,885.2 MB`) |
| **Total estimated production cost** | **\$24.45** (`฿843.53` @ 34.5 THB/USD · avg **\$0.74/video**, **\$0.96/min**) |
| **Direct API spend only** | **\$1.64** (`฿56.58` — ElevenLabs `eleven_v3` TTS: \$1.54 across 10 Thai episodes + Suno AI music: \$0.10 across 2 tracks) |
| **Cost breakdown (all 33 videos)** | Voiceover TTS: **\$1.54** · Music: **\$0.10** · AI Script & Code est.: **\$22.00** · Local Render Compute: **\$0.82** · Custom/Ads: **\$0.00** *(each project has a backfilled `cost.json`; refresh via `bun run cost:backfill`)* |
| **Skill versions covered** | `v0.1.0` → `v0.2.0` → `v0.3.0`–`v0.4.0` → `v0.5.0` → `v0.6.0-dev` (Waves A–G) |

---

## Capability Evolution Across Versions

| Version | Date / Commit | Key Skill & Engine Additions | New Videos | Notable Quality & Workflow Leap |
| :--- | :--- | :--- | :---: | :--- |
| **`v0.1.0` – `v0.1.1`** | 2026-10-23 (`1a95e06`, `1dc1cbd`) | Core `SKILL.md` / `REFERENCE.md`, deterministic `draw(ctx, W, H, t)` + `score(k)`, Remotion 4.0.530 shell, 30 fps default, 5 OFL fonts (`Archivo Black`, `Kanit`, `Mali`, `Patrick Hand`, `VT323`) | 1 *(canonical)* | Established storyboard-first pure-canvas video workflow (`tutorial` Manga Page). |
| **`v0.2.0`** | 2026-10-24 (`0a3b836` / PR #2) | Per-beat voiceover (`scripts/voiceover.ts`, Edge TTS + ElevenLabs), per-video `fps`, `voice` track, Thai docs, prompt library | 8 *(1 canonical + 5 local + 2 migrated)* | Unlocked narrated explainers, music/lyric videos, 60 fps experiments, and Thai narration. |
| **`v0.2.1` – `v0.4.0`** | 2026-10-26 – 2026-10-28 (`949d69a` → `c0215db`) | Render timeouts, `{ voiceover: true }` audio ducking, shared `timing.js`, 9:16 scrolling camera, Thai `ctx.clip()` / `Intl.Segmenter`, `inkbox` margin checks, Edge-first → ElevenLabs fallback | 0 new *(refactored `tutorial`)* | Eliminated beat-timing drift, clipped Thai diacritics, render timeouts, and TTS WebSocket crashes. |
| **`v0.5.0`** | Authored 2026-10-25 (`539d5eb`), merged 2026-11-28/29 (`34759a6`, `4413833`) | **60 fps default**, `lib/harness.js` (`window.H`), `lib/sound.js` (`window.SOUND`), reusable style engines (`voxel`, `blueprint`, `manga`, `music-video`), `Inter`/`IBM Plex Mono`/`Space Mono` fonts, `projects/` local loader, `inkbox.ts`, `verify.ts`, YouTube/Instagram uploaders, CI | 4 *(8 MP4s)* | Consistent 60 fps dual-cut (16:9 + 9:16) production with interactive `explainer.html` + `storyboard.html` + `social.json`. |
| **`v0.6.0-dev` Wave A** | 2026-12-05 17:33–18:28 *(uncommitted)* | **19 built-in style engines** (`src/style/registry.js`), offline Natural Earth 110m vector cartography (`lib/world-atlas.js`, `lib/map.js`, `style/editorial-map.js`) | 1 *(1 MP4)* | Zero-API broadcast-style vector documentary maps (`suez-story`). |
| **`v0.6.0-dev` Wave B** | 2026-12-05 19:46–20:15 *(uncommitted)* | Automatic copyright watermark & final-4s Subscribe/Follow CTA (`lib/brandOverlay.ts`), hybrid `mapcast` video clip compositing (`lib/clips.ts`, `scripts/mapcast.ts`) | 1 *(1 MP4)* | Hybrid 3D satellite/globe/choropleth clips layered cleanly under Canvas 2D telemetry HUD (`asia-gdp-map`). |
| **`v0.6.0-dev` Wave C** | 2026-12-05 19:42–22:49 *(uncommitted)* | Multi-episode series production via shared themes/cast + `timing.js` + new built-in styles (`film-noir`, `tech-glow`, `flat-science`) | 12 *(11 rendered / 22 MP4s + 1 storyboard)* | High-throughput episodic output (9 Ngao Isan episodes + Tech Glow + Horoscope 2027), all dual 16:9 & 9:16 @60 fps with Thai `ctx.clip()`. |
| **`v0.6.0-dev` Wave D** | 2026-12-05 22:44–23:06 *(uncommitted)* | "Unfair Advantage" engine: word-timed `KineticCaptions.tsx`, responsive `lib/layout.js` (`ZONES` for 9:16, 16:9, 1:1), procedural `lib/sfx.js` (`k.sfx`), `lint-stills.ts`, `captions.ts`, `variants.ts`, `social.ts`, 1:1 `square.js` | 3 *(4 MP4s, migrated)* | Word-synced kinetic captions, automated still-collision linting, procedural micro-SFX, and EN/TH bilingual cuts (`code-motion-launch`). |
| **`v0.6.0-dev` Wave E** | 2026-12-05 23:23–2026-12-06 00:12 *(uncommitted)* | Creator Growth Suite (`creatorOverlay.ts`: presenter avatar/PiP, series badge & cliffhanger card, polls/CTAs, chapter progress bar), `ThumbnailCanvas.tsx` + `thumbnail.ts`, `audio-polish.ts`, TikTok/Facebook uploaders & TikTok publishing kit | 3 *(3 MP4s + 2 full kits + 1 storyboard)* | End-to-end flagship shorts (`channel-motion-intro` EP.01 & `knight-capital-bug-v2` EP.02) with styled neon-tech captions, `-14 LUFS` audio polish, thumbnails, `.srt`, `lint-stills` (0 errors), and ready-to-post TikTok kits, plus `palo-gen-e2-ep01` storyboard. |
| **`v0.6.0-dev` Wave F** | 2026-12-06 00:00–00:43 *(uncommitted)* | AI/procedural music beds (`music.ts`, `music-synth.ts`, `setup-acestep.sh`), 6-platform syndication (`upload-x.ts`, `upload-linkedin.ts`), optimal UTC scheduler (`optimal-schedule.ts`), autonomous project generator (`generate-project.ts`) & stateful pipeline (`pipeline.ts`) | *(Platform milestone)* | Full Topic → Generate → Voice → Lint → Render → Thumbnail → Safe-Mode 6-Platform Submit pipeline with global/regional peak-time scheduling and zero-cost offline procedural or ACE-Step 1.5 music beds. |
| **`v0.6.0-dev` Wave G** | 2026-12-06 00:48–01:06 *(uncommitted)* | **Code Motion Studio UI** (`studio/`, `bun run ui`), Commercial Ad Kit (`lib/adKit.js`, `LAYOUT.AD_ZONES`, `safeMode: "ad"`, `ctaStyle: "commercial"`, `IBM Plex Sans Thai`, `generate --format ad`), auto-detected AI Platform badge & `#buildwith<platform>` hashtags (`lib/aiPlatform.ts`) | *(Platform milestone)* | Local Kanban/Analytics/Growth Lab web dashboard with live job runner + YouTube sync, commercial performance-ad templates for TH/EN, and deterministic `#buildwithgemini`/`#buildwithclaude`/etc. branding across canvas, thumbnails, and social copy. |

---

## Detailed Video Log by `code-motion-skill` Version

### `v0.1.0` – `v0.1.1` (2026-10-23 · Commits `1a95e06`, `1dc1cbd`)
*Foundation: deterministic Canvas 2D `draw()` + Web Audio `score()`, 30 fps default, Manga Page style.*

| Video ID | Title / Topic | Style | Format(s) & Specs | Audio / Voice | Est. Cost (Full / API) | Rendered / Updated | Key Artifacts & Iteration Notes |
| :--- | :--- | :--- | :--- | :--- | :---: | :--- | :--- |
| `tutorial` | How to install and use `/code-motion` | Manga Page (`window.MANGA`) | `1280×720` (16:9), `1080×1920` (9:16), `1080×1080` (1:1 added in `v0.6.0-dev`) · `30 fps` · `34.0 s` | Synth score + `narration.json` (`en-US-GuyNeural`, 4 beats) | `$0.66` / `$0.00` | Stills: `2026-11-28` & `2026-12-05`; demo video attached in `v0.2.1` | Canonical benchmark example. Created in `v0.1.0`, refactored to shared `timing.js` in `v0.3.0`, gained `narration.json` in `v0.5.0`, and tested with `square.js` + `tutorial-thumb.png` / `tutorial-cover-vertical.png` in `v0.6.0-dev`. *(No `.mp4` currently kept in `examples/tutorial/out/`.)* |

---

### `v0.2.0` (2026-10-24 · Commit `0a3b836` / PR #2)
*Added per-beat Edge TTS / ElevenLabs voiceover (`scripts/voiceover.ts`), per-video `fps`, Thai documentation, and prompt library.*

| Video ID | Title / Topic | Style | Rendered MP4(s) & Specs | Audio / Voice | Est. Cost (Full / API) | Render Timestamp | Key Artifacts & Iteration Notes |
| :--- | :--- | :--- | :--- | :--- | :---: | :--- | :--- |
| `suno-mv` | Kinetic Lyric Music Video Prototype | Music Video (`music-video.js`, `window.MV`) | `suno-mv-vertical.mp4` — `1080×1920` @30fps · `16.0 s` (`30.0 MB`) | Suno MP3 (`mv-demo-music.mp3`) + `lyrics.json` (120 BPM) | `$0.36` / `$0.05` | `2026-10-24 00:39` | First music-video experiment: beat-synced kinetic lyrics over AI background art (`LOADED_IMAGES`). Paved the way for `src/style/music-video.js`. |
| `eternal-horizon` | Eternal Horizon (ขอบฟ้านิรันดร์) | Music Video (`window.MV`) | `eternal-horizon.mp4` — `1080×1920` @60fps · `222.4 s` (`368.8 MB`) | Suno MP3 (`eternal-horizon-music.mp3`) + `lyrics.json` (128 BPM) | `$0.38` / `$0.05` | `2026-10-24 01:06` | First full-length **60 fps** video (3m 42s) and first Thai+EN kinetic lyric music video. |
| `zipper-loop` | How a Zipper Locks | Engineering Blueprint (`window.BP`) | `zipper-loop.mp4` — `1080×1920` @30fps · `35.1 s` (`74.3 MB`) | Edge TTS `en-US-GuyNeural` (6 beats) + synth score | `$0.57` / `$0.00` | `2026-10-24 12:48` | First seamless 9:16 loop using a 2160×3840 world-space drafting sheet camera; spawned `src/style/blueprint.js`. |
| `launch` | Introducing `code-motion` *(canonical example)* | Product Launch Reveal (`prompts/product-launch.md`) | `launch.mp4` — `1920×1080` @30fps · `32.8 s` (`22.3 MB`)<br>`launch-vertical.mp4` — `1080×1920` @30fps · `32.8 s` (`20.0 MB`) | Edge TTS (`launch-voice.mp3`) + synth score (`score.js`) + SVG→PNG logos (`logos.js`) | `$1.12` / `$0.00` | `2026-10-24 13:36–13:37` | First 1080p keynote film & first dual 16:9 + 9:16 canonical example (later committed in `v0.5.0` `539d5eb`; `square.js` added `2026-12-05`). |
| `thailand-flood-loop` | The Anatomy of Thai Floods | Voxel Diorama (`window.VOXEL`) | `thailand-flood-loop.mp4` — `1280×720` @30fps · `45.1 s` (`34.9 MB`)<br>`thailand-flood-loop-vertical.mp4` — `1080×1920` @60fps · `45.1 s` (`62.0 MB`) | Edge TTS `en-US-GuyNeural` (6 beats) + synth score | `$0.91` / `$0.00` | `2026-10-24 18:02` (16:9)<br>`2026-10-24 19:08` (9:16) | **Inflection point:** landscape rendered at 30 fps, then vertical upgraded to **60 fps** an hour later. First project with both `storyboard.html` and interactive `explainer.html`, and spawned `src/style/voxel.js`. |
| `aiml-halloween-talk` | AI Match Lab: Mini Dinner Talk 2026 (Halloween) | Custom Dark Neon / Event Ad | `aiml-halloween-talk.mp4` — `1080×1920` @60fps · `60.1 s` (`60.3 MB`) | Edge TTS `th-TH-NiwatNeural` (6 beats) + synth score | `$0.60` / `$0.00` | `2026-10-24 20:13` | First Thai-narrated 60 fps vertical ad with custom brand/speaker images (`LOADED_IMAGES`). *(Note: `visuals.js` was later patched on `2026-12-05` with `lang`/`brand` metadata.)* |
| `thailand-history` *(migrated)* | Thailand History (90s) | Custom Illustrated Timeline | `thailand-history.mp4` — `1080×1920` @30fps · `90.0 s` (`10.4 MB`) | Edge TTS Thai voiceover (`thailand-history-voice.mp3`) + `SOUND` score | `$0.41` / `$0.00` | Migrated `2026-12-05 22:48` *(built in `v0.2.0` era)* | Built in standalone `code-motion-videos` app using `v0.2.0` architecture: 30 fps, `Kanit`/`Mali`/`VT323`, no `timing.js`, no `LAYOUT`, no captions. Great baseline for comparing Thai typography & motion improvements. |
| `american-history` *(migrated)* | American History (90s) | Custom Illustrated Timeline | `american-history.mp4` — `1080×1920` @30fps · `90.0 s` (`21.8 MB`) | Edge TTS English voiceover (`american-history-voice.mp3`) + `SOUND` score | `$0.69` / `$0.00` | Migrated `2026-12-05 22:48` *(built in `v0.2.0` era)* | Companion to `thailand-history` from `code-motion-videos` (`v0.2.0` era: 30 fps, pre-`timing.js`, pre-captions). |

---

### `v0.2.1` – `v0.4.0` (2026-10-26 – 2026-10-28 · PRs #6–#9, Commits `949d69a` → `c0215db`)
*Hardening milestone: 10-minute render timeouts, `{ voiceover: true }` score ducking, `msedge-tts` WebSocket error handling, shared `timing.js`, 9:16 scrolling camera, Thai `ctx.clip()` / `Intl.Segmenter` rules, `inkbox` safe-margin check, and Edge-first → ElevenLabs fallback.*

- No separate new local MP4 projects were rendered strictly on `main` during the Oct 28 hardening PRs; instead, `examples/tutorial/src/videos/tutorial/` was refactored onto `timing.js` (`98de050`), and every project from `v0.6.0-dev` onward inherited these fixes.

---

### `v0.5.0` (Authored 2026-10-25 `539d5eb` · Merged 2026-11-28/29 `34759a6`, `4413833`)
*60 fps default, `lib/harness.js` (`window.H`), `lib/sound.js`, style engines, `Inter`/`IBM Plex Mono`/`Space Mono` fonts, `projects/` loader, `inkbox.ts`, `verify.ts`, YouTube/Instagram uploaders, and CI.*

| Video ID | Title / Topic | Style | Rendered MP4(s) & Specs | Audio / Voice | Est. Cost (Full / API) | Render Timestamp | Key Artifacts & Iteration Notes |
| :--- | :--- | :--- | :--- | :--- | :---: | :--- | :--- |
| `time-zones` | Time Zones: Who Decided What Time It Is? (1883) | Vintage Lithograph / Victorian Broadsheet | `time-zones.mp4` — `1920×1080` @60fps · `60.1 s` (`10.8 MB`)<br>`time-zones-vertical.mp4` — `1080×1920` @60fps · `60.1 s` (`11.1 MB`) | Edge TTS `en-US-ChristopherNeural` (7 beats) + synth score | `$1.14` / `$0.00` | `2026-10-25 17:19–17:21` | First 60 s dual-cut seamless loop with `storyboard.html`, `explainer.html`, and `social.json` metadata; inspired `prompts/vintage-lithograph.md` & `style/lithograph.js`. |
| `knight-capital-bug` | Knight Capital Bug: The $440M Disaster in 45 Minutes | Hidden-Line Wireframe | `knight-capital-bug.mp4` — `1280×720` @60fps · `30.1 s` (`66.8 MB`)<br>`knight-capital-bug-vertical.mp4` — `1080×1920` @60fps · `30.1 s` (`99.1 MB`) | Edge TTS `en-US-ChristopherNeural` (5 beats) + synth score | `$0.78` / `$0.00` | `2026-10-25 21:05–21:07` | First project built on `window.H` (`harness.js`) with 3D wireframe projection, dual storyboards (`storyboard.html`, `storyboard-wireframe.html`), `explainer.html`, and `social.json`. |
| `password-entropy` | Password Entropy: Mathematics & Brute-Force Immunity | Low-Poly Faceted | `password-entropy.mp4` — `1280×720` @60fps · `30.1 s` (`17.7 MB`)<br>`password-entropy-vertical.mp4` — `1080×1920` @60fps · `30.1 s` (`28.7 MB`) | Edge TTS `en-US-ChristopherNeural` (5 beats) + synth score | `$1.22` / `$0.00` | `2026-10-25 22:06–22:08` | 3D faceted geometry on `window.H`, paired with `storyboard.html`, `explainer.html`, and `social-descriptions.md`. Inspired `style/low-poly.js`. |
| `devil-tree-loop` | Devil Tree (*Alstonia scholaris*): Botanical Plate Loop | Copperplate Engraving & Watercolor Wash | `devil-tree-loop.mp4` — `1280×720` @60fps · `54.1 s` (`48.6 MB`)<br>`devil-tree-loop-vertical.mp4` — `720×1280` @60fps · `54.1 s` (`49.6 MB`) | Edge TTS `en-US-ChristopherNeural` (6 beats) + synth score | `$1.70` / `$0.00` | `2026-10-26 15:08–15:10` | Richer painterly/botanical canvas shading on `window.H` + `storyboard.html` + `explainer.html` + reference prompt scripts. |

---

### `v0.6.0-dev` / `[Unreleased]` (2026-12-05 – 2026-12-06 · Uncommitted Working Tree)
*Major platform leap developed in seven progressive waves across `2026-12-05`–`2026-12-06`.*

#### Wave A — 19 Built-in Style Engines & Offline Vector Cartography (`17:33–18:28`)
*Added `src/style/registry.js` (19 style engines), `lib/world-atlas.js`, `lib/map.js`, and `style/editorial-map.js`.*

| Video ID | Title / Topic | Style | Rendered MP4(s) & Specs | Audio / Voice | Est. Cost (Full / API) | Render Timestamp | Key Artifacts & Iteration Notes |
| :--- | :--- | :--- | :--- | :--- | :---: | :--- | :--- |
| `suez-story` | The 193-Kilometer Chokepoint *(canonical example)* | Editorial Documentary Map (`window.MAP` + `window.DOC_MAP`) | `suez-story.mp4` — `1280×720` @60fps · `27.1 s` (`27.4 MB`) | Edge TTS `en-US-AndrewNeural` (6 beats) + synth score | `$0.43` / `$0.00` | `2026-12-05 18:28` | First offline Natural Earth 110m vector map documentary with log-zoom camera keyframes, great-circle routes, hatched country highlights, and `timing.js`. Later extended with `vertical.js` & `square.js` (`23:03–23:06`) and `lint-suez-story-square`. |

#### Wave B — Automatic Brand Watermark/CTA & `mapcast` Hybrid Video Clips (`19:46–20:15`)
*Added `lib/brandOverlay.ts` (copyright watermark + final-4s Subscribe/Follow CTA), `lib/clips.ts`, and `scripts/mapcast.ts`.*

| Video ID | Title / Topic | Style | Rendered MP4(s) & Specs | Audio / Voice | Est. Cost (Full / API) | Render Timestamp | Key Artifacts & Iteration Notes |
| :--- | :--- | :--- | :--- | :--- | :---: | :--- | :--- |
| `asia-gdp-map` | Asia's $28.8T Engine *(canonical example)* | Hybrid `mapcast` + Editorial Map (`clips` + `window.DOC_MAP`) | `asia-gdp-map.mp4` — `1280×720` @60fps · `24.0 s` (`35.7 MB`) | Edge TTS `en-US-AndrewNeural` (4 beats) + synth score | `$0.31` / `$0.00` | `2026-12-05 20:15` | First hybrid video compositing 4 pre-rendered `mapcast` MP4 clips (`globe-asia`, `fly-trio`, `paper-india`, `gdp-choropleth`) beneath Canvas 2D annotations + `timing.js` + `brand.attribution` + `lang: 'en'`. |

#### Wave C — Shared-Theme Episodic Series & Built-in Style Showcases (`19:42–22:49`)
*Combined `timing.js`, Thai `ctx.clip()`, shared series modules (`isan-ghost-shared/`, `horoscope-2027-shared/`), and the new `film-noir`, `tech-glow`, and `flat-science` style engines.*

| Video ID | Title / Topic | Style | Rendered MP4(s) & Specs | Audio / Voice | Est. Cost (Full / API) | Render Timestamp | Key Artifacts & Iteration Notes |
| :--- | :--- | :--- | :--- | :--- | :---: | :--- | :--- |
| `isan-ghost-ep01` | เงาอีสาน S1 EP.01 — สายสิญจน์ขาด (The Broken Thread) | Film Noir (`window.NOIR` + `isan-ghost-shared`) | `isan-ghost-ep01.mp4` — `1280×720` @60fps · `71.1 s` (`96.0 MB`)<br>`isan-ghost-ep01-vertical.mp4` — `1080×1920` @60fps · `71.1 s` (`228.7 MB`) | ElevenLabs `eleven_v3` (544 chars, 10 beats) + series leitmotif | `$0.75` / `$0.12` | `2026-12-05 20:28–20:32` | First multi-episode series architecture (`cast.js` + `theme.js`), shared `timing.js`, `storyboard.html`, Thai folk horror in Film Noir. |
| `isan-ghost-ep02` | เงาอีสาน S1 EP.02 — ข้าวกระทงทางสามแพร่ง (Offerings at the Crossroads) | Film Noir (`window.NOIR` + `isan-ghost-shared`) | `isan-ghost-ep02.mp4` — `1280×720` @60fps · `76.1 s` (`104.0 MB`)<br>`isan-ghost-ep02-vertical.mp4` — `1080×1920` @60fps · `76.1 s` (`247.1 MB`) | ElevenLabs `eleven_v3` (654 chars, 10 beats) + series leitmotif | `$0.77` / `$0.14` | `2026-12-05 20:34–20:39` | Series reuse cut episode build time to ~15 min while keeping consistent cast, lighting, and `storyboard.html`. |
| `isan-ghost-ep03` | เงาอีสาน S1 EP.03 — พิธีเรียกขวัญ (Calling the Soul Back · S1 Finale) | Film Noir (`window.NOIR` + `isan-ghost-shared`) | `isan-ghost-ep03.mp4` — `1280×720` @60fps · `79.1 s` (`101.2 MB`)<br>`isan-ghost-ep03-vertical.mp4` — `1080×1920` @60fps · `79.1 s` (`240.9 MB`) | ElevenLabs `eleven_v3` (647 chars, 10 beats) + series leitmotif | `$0.77` / `$0.14` | `2026-12-05 20:41–20:45` | Completes Season 1 10-beat ritual trilogy with `storyboard.html` and auto-sized archival header tags. |
| `isan-s2-ep01` | เงาอีสาน S2 EP.01 — กี่ทอผ้ายามดึก (The Loom at Midnight) | Film Noir (`window.NOIR` + `isan-ghost-shared`) | `isan-s2-ep01.mp4` — `1280×720` @60fps · `73.0 s` (`98.4 MB`)<br>`isan-s2-ep01-vertical.mp4` — `1080×1920` @60fps · `73.0 s` (`234.2 MB`) | ElevenLabs `eleven_v3` (679 chars, 10 beats) + series leitmotif | `$0.63` / `$0.15` | `2026-12-05 21:09–21:13` | Season 2 batch-production workflow (`timing.js` + shared cast/theme). |
| `isan-s2-ep02` | เงาอีสาน S2 EP.02 — น้ำลายสอ (The Midnight Hunger) | Film Noir (`window.NOIR` + `isan-ghost-shared`) | `isan-s2-ep02.mp4` — `1280×720` @60fps · `71.6 s` (`97.0 MB`)<br>`isan-s2-ep02-vertical.mp4` — `1080×1920` @60fps · `71.6 s` (`230.6 MB`) | ElevenLabs `eleven_v3` (639 chars, 10 beats) + series leitmotif | `$0.62` / `$0.14` | `2026-12-05 21:15–21:21` | Season 2 episode 2, dual 16:9 + 9:16 @60 fps. |
| `isan-s2-ep03` | เงาอีสาน S2 EP.03 — ข้าวสารเสก (The Blessed Rice Circle) | Film Noir (`window.NOIR` + `isan-ghost-shared`) | `isan-s2-ep03.mp4` — `1280×720` @60fps · `80.0 s` (`108.7 MB`)<br>`isan-s2-ep03-vertical.mp4` — `1080×1920` @60fps · `80.0 s` (`257.7 MB`) | ElevenLabs `eleven_v3` (687 chars, 10 beats) + series leitmotif | `$0.63` / `$0.15` | `2026-12-05 21:25–21:30` | Season 2 episode 3, dual 16:9 + 9:16 @60 fps. |
| `isan-s2-ep04` | เงาอีสาน S2 EP.04 — คำสัญญาในผืนไหม (The Vow Woven in Silk) | Film Noir (`window.NOIR` + `isan-ghost-shared`) | `isan-s2-ep04.mp4` — `1280×720` @60fps · `83.6 s` (`112.7 MB`)<br>`isan-s2-ep04-vertical.mp4` — `1080×1920` @60fps · `83.6 s` (`268.0 MB`) | ElevenLabs `eleven_v3` (741 chars, 10 beats) + series leitmotif | `$0.64` / `$0.16` | `2026-12-05 21:33–21:39` | Season 2 episode 4, dual 16:9 + 9:16 @60 fps. |
| `isan-s2-ep05-happy` | เงาอีสาน S2 EP.05A — ปลดพันธนาการ (Untying the Thread · Happy Ending) | Film Noir (`window.NOIR` + `isan-ghost-shared`) | `isan-s2-ep05-happy.mp4` — `1280×720` @60fps · `86.1 s` (`102.0 MB`)<br>`isan-s2-ep05-happy-vertical.mp4` — `1080×1920` @60fps · `86.1 s` (`244.1 MB`) | ElevenLabs `eleven_v3` (755 chars, 10 beats) + series leitmotif | `$0.64` / `$0.17` | `2026-12-05 21:42–21:48` | Alternate-ending storytelling: Season 2 finale branch A (Happy Ending). |
| `isan-s2-ep05-horror` | เงาอีสาน S2 EP.05B — สืบทอดผีปอบ (The New Host · Horror Ending) | Film Noir (`window.NOIR` + `isan-ghost-shared`) | `isan-s2-ep05-horror.mp4` — `1280×720` @60fps · `85.5 s` (`129.0 MB`)<br>`isan-s2-ep05-horror-vertical.mp4` — `1080×1920` @60fps · `85.5 s` (`306.1 MB`) | ElevenLabs `eleven_v3` (751 chars, 10 beats) + series leitmotif | `$0.66` / `$0.17` | `2026-12-05 21:50–21:54` | Alternate-ending storytelling: Season 2 finale branch B (Horror Ending). |
| `flutter-2026` | Flutter in 2026 & Beyond | Tech Glow HUD (`window.TECH_GLOW`) | `flutter-2026.mp4` — `1280×720` @60fps · `60.1 s` (`27.1 MB`)<br>`flutter-2026-vertical.mp4` — `1080×1920` @60fps · `60.1 s` (`46.5 MB`) | Edge TTS `en-US-AndrewNeural` (8 beats) + synth score | `$1.39` / `$0.00` | `2026-12-05 22:26–22:28` | First production video on the new `tech-glow.js` style engine; seamless loop + `timing.js` + `storyboard.html` + `vertical.js` + `lang: 'en'`. |
| `pqc-readiness` *(storyboard only)* | Post-Quantum Cryptography Readiness | Flat-Vector Science | *(Not rendered to MP4 yet — 14 preview PNGs: 7 beats × 16:9 & 9:16)* | — | `$0.61` / `$0.00` | `2026-12-05 22:12–22:30` | Storyboard + headless preview render stage (`storyboard.html`, `render_panels.ts`, `out/preview/beat-1..7*.png`). |
| `horoscope-2027-ep01` | รหัสดาว 2570 EP.01 — ภาพรวมปีมะแมไฟ & ราศีธาตุไฟ | Flat-Vector Science (`window.FLAT_SCI` + `horoscope-2027-shared`) | `horoscope-2027-ep01.mp4` — `1280×720` @60fps · `90.0 s` (`39.7 MB`)<br>`horoscope-2027-ep01-vertical.mp4` — `1080×1920` @60fps · `90.0 s` (`73.9 MB`) | ElevenLabs `eleven_v3` (905 chars, 9 beats) + synth score | `$0.83` / `$0.20` | `2026-12-05 22:46–22:49` | First female Thai voiceover series on `flat-science.js` + shared `horoscope-2027-shared/theme.js` + `timing.js` + `ctx.clip()` Thai rendering. |

#### Wave D — "Unfair Advantage" Content Engine (`22:44–23:06`)
*Added `KineticCaptions.tsx` (word-boundary alignment), `lib/layout.js` (unified `ZONES` for 9:16, 16:9, 1:1), `lib/sfx.js` (`k.sfx` macro kit: `subDrop`, `whoosh`, `pop`, `click`, `riser`), `scripts/captions.ts`, `scripts/variants.ts`, `scripts/lint-stills.ts`, `scripts/social.ts`, and `Oswald` / `Special Elite` fonts.*

| Video ID | Title / Topic | Style | Rendered MP4(s) & Specs | Audio / Voice | Est. Cost (Full / API) | Render Timestamp | Key Artifacts & Iteration Notes |
| :--- | :--- | :--- | :--- | :--- | :---: | :--- | :--- |
| `wwii-history` *(migrated)* | The World at War, 1939–1945 | Archival Newsreel (`Oswald` + `Special Elite`) | `wwii-history.mp4` — `1080×1920` @60fps · `120.0 s` (`228.4 MB`) | Edge TTS `en-GB-RyanNeural` (10 beats) + synth score | `$0.86` / `$0.00` | Migrated `2026-12-05 22:48` | Massive leap over `thailand-history` / `american-history`: 60 fps, 120 s documentary, seeded film grain/flicker/scratches, word-timed captions (`wwii-history-captions.json`), and `lint-stills` verification. |
| `code-motion-launch` *(migrated)* | `code-motion-skill` International Launch Short (EN + TH) | Manga / Editorial Graphic (`MANGA` + `H` + `LAYOUT`) | `code-motion-launch.mp4` (EN) — `1080×1920` @60fps · `45.1 s` (`15.9 MB`)<br>`code-motion-launch-th.mp4` (TH) — `1080×1920` @60fps · `45.1 s` (`14.7 MB`) | EN `en-US-ChristopherNeural` + TH `narration-th.json` (7 beats) + `k.sfx` macros | `$0.69` / `$0.00` | Migrated `2026-12-05 22:48` | First **bilingual (EN + TH)** release from one codebase with `KineticCaptions` (`beat-XX.words.json`), `LAYOUT` safe zones, `k.sfx` procedural micro-SFX, `lint-stills` (`report.json` + `sheet.png`), and `social.json`. |
| `wcag-22-launch` *(migrated)* | `wcag-22-skills` International Launch Short | Manga / Editorial Graphic (`MANGA` + `H` + `LAYOUT`) | `wcag-22-launch.mp4` — `1080×1920` @60fps · `36.1 s` (`11.8 MB`) | Edge TTS `en-US-ChristopherNeural` (6 beats) + `k.sfx` macros | `$0.49` / `$0.00` | Migrated `2026-12-05 22:48` | Full Wave D pipeline: `MANGA` + `LAYOUT` + `k.sfx` + `KineticCaptions` + `lint-stills` (re-verified `22:50`) + `wcag-22-launch.social.json`. |

*(Also in Wave D at `23:03–23:06`: added 1:1 `square.js` variants to `tutorial`, `launch`, and `suez-story`, verified with square stills and `lint-suez-story-square`.)*

#### Wave E — Creator Growth Suite, Thumbnails, Audio Polish & TikTok Publishing Kit (`23:23–23:37`)
*Added `lib/creatorOverlay.ts` (presenter avatar/PiP, series episode badge & cliffhanger card, timed engagement polls/CTAs, chapter progress bar), `ThumbnailCanvas.tsx` + `thumbnailOverlay.ts` + `scripts/thumbnail.ts`, `scripts/audio-polish.ts`, `upload-tiktok.ts`, and `upload-facebook.ts`.*

| Video ID | Title / Topic | Style | Rendered MP4(s) & Specs | Audio / Voice | Est. Cost (Full / API) | Render Timestamp | Key Artifacts & Iteration Notes |
| :--- | :--- | :--- | :--- | :--- | :---: | :--- | :--- |
| `channel-motion-intro` | Pinned Channel Trailer (EP.01) | Neon-Tech Studio (`LAYOUT.viewport` + `TIMING` + `H`) | `channel-motion-intro-vertical.mp4` — `1080×1920` @60fps · `32.3 s` (`14.4 MB`) *(+ packaged copy in `channel-motion-intro-tiktok-kit/`)* | Edge TTS `en-US-ChristopherNeural` (6 beats) + ACE-Step 1.5 local music + `k.sfx` + `audio-polish.ts` (`Lavf63.1.102`) | `$0.70` / `$0.00` | `2026-12-05 23:36` | First full-stack Wave E short: `TIMING`, `LAYOUT.viewport`, `k.sfx`, `captionTheme: "neon-tech"` + `highlightWords`, `presenter` audio-reactive avatar, `series` badge + cliffhanger card, `engagementPrompts` (A/B poll), `progressBar` with beat markers, `brand` overlay, thumbnails, `.srt`, `social.json`, and TikTok publishing kit. |
| `knight-capital-bug-v2` | Knight Capital Bug v2: How 1 Forgotten Server Lost $440M in 45 Min (EP.02) | Hidden-Line Wireframe (`window.WIREFRAME` + `LAYOUT` + `TIMING`) | `knight-capital-bug-v2.mp4` — `1280×720` @60fps · `36.5 s` (`35.6 MB`)<br>`knight-capital-bug-v2-vertical.mp4` — `1080×1920` @60fps · `36.5 s` (`70.2 MB`) *(+ packaged copy in `knight-capital-bug-v2-tiktok-kit/`)* | Edge TTS `en-US-ChristopherNeural` (6 beats, 68 words) + `k.sfx` + `-14 LUFS` `audio-polish.ts` (`max -1.4 dB`) | `$0.72` / `$0.00` | `2026-12-06 00:12` | Direct v1→v2 A/B regeneration of `knight-capital-bug` (original kept intact). Upgrades from custom `v0.5.0` wireframe code to built-in `window.WIREFRAME`, `TIMING`, `LAYOUT`, `k.sfx`, `neon-tech` `KineticCaptions`, `presenter` avatar, `EP.02` series badge + EP.03 cliffhanger, A/B Poll, `progressBar`, `brandOverlay`, `lint-stills` (0 errors/0 warnings on both cuts), 16:9/9:16 thumbnails, `.srt`, and TikTok Creator Kit. Also fixed portrait `series` pill vs. top-center Brand CTA clearance in `creatorOverlay.ts` / `VideoCanvas.tsx`. |
| `palo-gen-e2-ep01` *(storyboard only)* | PALO IT Gen-e2™ Explanation Series EP.01 | Tech Glow HUD (`window.TECH_GLOW` + `palo-gen-e2-shared`) | *(Storyboard stage — 16 preview PNGs: 8 beats × 16:9 & 9:16)* | Planned: `en-US-AndrewNeural` + `k.sfx` | `$0.78` / `$0.00` | `2026-12-06 00:09–00:11` | Series bible + shared emerald/obsidian theme (`palo-gen-e2-shared/theme.js`), interactive `storyboard.html`, and 16 headless dual-aspect beat preview PNGs (`out/preview/beat-1..8*.png`). |

#### Wave F — AI/Procedural Music Beds, 6-Platform Optimal Scheduling & Autonomous Pipeline (`2026-12-06 00:00–00:43`)
*Added `scripts/music.ts` + `music-synth.ts` + `setup-acestep.sh` (9 procedural presets, ACE-Step 1.5 local & HF ZeroGPU, Gemini Lyria, ElevenLabs Music), `upload-x.ts`, `upload-linkedin.ts`, `optimal-schedule.ts` (`--schedule auto --audience global|th|us|eu`), `generate-project.ts`, `pipeline.ts` + `pipeline-lib.ts`, and `pipeline.queue.example.json`.*

#### Wave G — Code Motion Studio UI, Commercial Ad Kit & Auto AI Platform Badges (`2026-12-06 00:48–01:06`)
*Added `studio/` (`bun run ui` local Kanban, live job runner, QA checklist, Performance Analytics, YouTube channel sync & Growth Lab AI Advisor), `src/lib/adKit.js` (`window.ADKIT`), `LAYOUT.AD_ZONES` (`safeMode: "ad"`), `brand.ctaStyle: "commercial"`, `IBM Plex Sans Thai` font, `generate --format ad`, and `src/lib/aiPlatform.ts` (`#buildwithgemini`, `#buildwithclaude`, `#buildwithcodex`, `#buildwithcursor`, etc. across canvas overlays, thumbnails, and social metadata).*

#### Season 3 — เงาอีสาน: คำสาปดอนปู่ตา (`2026-12-14 19:15–20:09`)
*Added `projects/isan-ghost-shared/s3.js` (S3 props + `window.ISAN_S3.defineEpisode/defineScore` factory) so each episode only writes its story beats; timing/narration/social generated from one script source. All 10 cuts: `lint-stills` 0 errors, -14 LUFS.*

| Video ID | Title / Topic | Style | Rendered MP4(s) & Specs | Audio / Voice | Est. Cost (Full) | Render Time (16:9 / 9:16) | Key Artifacts & Iteration Notes |
| :--- | :--- | :--- | :--- | :--- | :---: | :--- | :--- |
| `isan-s3-ep01` | เงาอีสาน S3 EP.01 — เขตหวงห้ามดอนปู่ตา (The Sacred Grove) | Film Noir (`window.NOIR` + `isan-ghost-shared/s3.js`) | `isan-s3-ep01.mp4` — `1280×720` @60fps · `77.1 s` (`137.4 MB`)<br>`isan-s3-ep01-vertical.mp4` — `1080×1920` @60fps · `77.1 s` (`374.7 MB`) | Paxa `paxa-tts-flash` (ElevenLabs quota exhausted → fallback), 10 beats | `$3.11` | `2026-12-14 19:15 / 19:23` | First S3 episode on the new `isan-ghost-shared/s3.js` episode factory (shared cover/rule beats, sprocket reel framing, S3 leitmotifs); new `drawEk` rig, `drawPuTaShrine`, `drawGrove`. |
| `isan-s3-ep02` | เงาอีสาน S3 EP.02 — ห่อข้าวสากที่หายไป (The Missing Ghost Parcel) | Film Noir (`window.NOIR` + `isan-ghost-shared/s3.js`) | `isan-s3-ep02.mp4` — `1280×720` @60fps · `75.6 s` (`136.1 MB`)<br>`isan-s3-ep02-vertical.mp4` — `1080×1920` @60fps · `75.6 s` (`365.0 MB`) | Paxa, 10 beats | `$1.07` | `2026-12-14 19:27 / 19:31` | `drawPreta` tall hungry-ghost silhouette, `drawKhaoSakParcels`, darkroom tape waveform, frame-24 reel reveal. |
| `isan-s3-ep03` | เงาอีสาน S3 EP.03 — เทปม้วนที่สาม (Reel Three) | Film Noir (`window.NOIR` + `isan-ghost-shared/s3.js`) | `isan-s3-ep03.mp4` — `1280×720` @60fps · `73.6 s` (`131.9 MB`)<br>`isan-s3-ep03-vertical.mp4` — `1080×1920` @60fps · `73.6 s` (`347.3 MB`) | Paxa, 10 beats | `$0.87` | `2026-12-14 19:35 / 19:44` | `drawFuneralProcession` on projected film with tracked zoom onto Ek’s face, `drawProjector` 3 AM switch-on. |
| `isan-s3-ep04` | เงาอีสาน S3 EP.04 — เสียงแคนเรียกวิญญาณ (The Haunted Khaen) | Film Noir (`window.NOIR` + `isan-ghost-shared/s3.js`) | `isan-s3-ep04.mp4` — `1280×720` @60fps · `73.6 s` (`130.9 MB`)<br>`isan-s3-ep04-vertical.mp4` — `1080×1920` @60fps · `73.6 s` (`351.3 MB`) | Paxa, 10 beats | `$0.78` | `2026-12-14 19:49 / 19:55` | `drawKhaen` soundwave rings, `drawCandleRing` blow-out, pocket pinhole-camera light, guardian red eyes. |
| `isan-s3-ep05` | เงาอีสาน S3 EP.05 — ฟิล์มม้วนสุดท้าย (The Final Reel · Horror Ending) | Film Noir (`window.NOIR` + `isan-ghost-shared/s3.js`) | `isan-s3-ep05.mp4` — `1280×720` @60fps · `79.1 s` (`145.6 MB`)<br>`isan-s3-ep05-vertical.mp4` — `1080×1920` @60fps · `79.1 s` (`386.1 MB`) | **Gemini TTS** (Paxa credits ran out mid-season), 10 beats incl. `ekGhost` | `$1.11` | `2026-12-14 19:58 / 20:09` | Season finale: possessed-Ek reel footage with doubled ghost echo, three-knock beat, CASE UNSOLVED card. Voices differ from EP.01–04 until re-voiced. |

---

## Side-by-Side Benchmarks to Track Iteration Improvements

Compare these pairs directly to measure progress across `code-motion-skill` versions:

| Dimension | Earlier Baseline | Newer Iteration | What Improved |
| :--- | :--- | :--- | :--- |
| **Direct Same-Topic A/B (`v0.5.0` → `v0.6.0-dev` Wave E)** | `knight-capital-bug` (`v0.5.0`, 30.1 s, custom wireframe, no captions/overlays) | `knight-capital-bug-v2` (`v0.6.0-dev` Wave E, 36.5 s, EP.02) | Built-in `window.WIREFRAME` engine, shared `timing.js`, `LAYOUT.viewport` safe zones, `neon-tech` word-timed `KineticCaptions`, `k.sfx` micro-SFX, `-14 LUFS` `audio-polish`, presenter avatar, A/B poll, EP.03 cliffhanger, `brandOverlay`, `lint-stills` (0 errors), 16:9 + 9:16 thumbnails, and TikTok Creator Kit. |
| **Manga / Editorial Style** | `tutorial` (`v0.1.0`, 30 fps, static captions) | `code-motion-launch` & `wcag-22-launch` (`v0.6.0-dev` Wave D, 60 fps) | `LAYOUT` safe zones, word-synced `KineticCaptions`, `k.sfx` micro-SFX, automated `lint-stills`, bilingual EN/TH output. |
| **Historical Documentary** | `thailand-history` & `american-history` (`v0.2.0`, 30 fps, 90 s) | `wwii-history` (`v0.6.0-dev` Wave D, 60 fps, 120 s) | 2× frame rate, archival typography (`Oswald` + `Special Elite`), deterministic film grain/scratches, word-timed captions, still lint pass. |
| **Thai Language & Typography** | `aiml-halloween-talk` & `thailand-history` (`v0.2.0`) | `isan-ghost-ep01..s2-ep05` & `horoscope-2027-ep01` (`v0.6.0-dev` Wave C) | `ctx.clip()` / `Intl.Segmenter` Thai rendering (zero broken tone marks/vowels), shared `timing.js`, reusable series themes/cast, dual 16:9 + 9:16 @60 fps. |
| **Maps & Data Journalism** | `suez-story` (`v0.6.0-dev` Wave A — pure vector canvas) | `asia-gdp-map` (`v0.6.0-dev` Wave B — hybrid `mapcast`) | Adds 3D satellite globe dives, flag tours, and choropleth MP4 clips layered under deterministic Canvas 2D telemetry + attribution watermark. |
| **Launch / Channel Promo** | `launch` (`v0.2.0`→`v0.5.0`, 30 fps, synth-only) | `channel-motion-intro` (`v0.6.0-dev` Wave E, 60 fps) | Voiceover + `k.sfx` + `audio-polish`, neon-tech kinetic captions, presenter avatar, series cliffhanger, A/B poll overlay, chapter progress bar, auto thumbnails, and ready-to-post TikTok kit. |

---

## Template for Future Releases

When cutting a new `code-motion-skill` version or generating a new video, append a row under the matching version section:

```markdown
| `<video-id>` | <Title / Topic> | <Style Engine> | `<file>.mp4` — `<WxH>` @<fps>fps · `<dur> s` (`<MB> MB`) | <Voice / Score / SFX> | `$0.XX` / `$0.XX` | `YYYY-MM-DD HH:MM` | <New skill features tested & quality observations> |
```
