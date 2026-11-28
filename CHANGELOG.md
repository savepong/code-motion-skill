# Changelog

All notable changes to `code-motion-skill` are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html). Version numbers before formal git tags were introduced are assigned retrospectively from the repository commit history starting at `1a95e06`.

## [Unreleased]

### Added

- `CHANGELOG.md` tracking all repository changes with Semantic Versioning from the initial commit (`1a95e06`).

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
