# Example Video Compositions

[English](README.md) | [ไทย](README.th.md)

This directory contains full Remotion video compositions built using the `/code-motion` agent skill:

| ID | Title / Style | Resolution | Duration | Audio / Narration |
|---|---|---|---|---|
| `tutorial` | **Code Motion Skill Tutorial** (Manga Page) | 1280×720 (16:9) | 34.0s | Synthesized SFX + Optional Voiceover |
| `tutorial-vertical` | **Code Motion Skill Tutorial** (Vertical) | 1080×1920 (9:16) | 34.0s | Synthesized SFX + Optional Voiceover |
| `tutorial-square` | **Code Motion Skill Tutorial** (Square) | 1080×1080 (1:1) | 34.0s | Synthesized SFX + Optional Voiceover |
| `launch` | **Product Launch Reveal** (Popular Looks) | 1920×1080 (16:9) | 32.77s | Synthesized SFX + Voiceover |
| `launch-vertical` | **Product Launch Reveal** (Vertical) | 1080×1920 (9:16) | 32.77s | Synthesized SFX + Voiceover |
| `launch-square` | **Product Launch Reveal** (Square) | 1080×1080 (1:1) | 32.77s | Synthesized SFX + Voiceover |
| `suez-story` | **The 193 KM Chokepoint** (Editorial Map) | 1280×720 (16:9) | 27.0s | Synthesized SFX + Voiceover |
| `suez-story-vertical` | **The 193 KM Chokepoint** (Vertical) | 1080×1920 (9:16) | 27.0s | Synthesized SFX + Voiceover |
| `suez-story-square` | **The 193 KM Chokepoint** (Square) | 1080×1080 (1:1) | 27.0s | Synthesized SFX + Voiceover |
| `asia-gdp-map` | **Asia's $28.8T Engine** (Hybrid `mapcast` + Editorial Map) | 1280×720 (16:9) | 24.0s | Synthesized SFX + Voiceover + `mapcast` clips |

---

## Quick Start: Rendering Videos

### 1. Install Dependencies
```bash
bun install
```

### 2. Generate Voiceover, Captions, Music & Map Clips (Optional)
For videos using narration, word-timed captions, background music, or `mapcast` satellite/globe clips:
```bash
# Voiceover + word-timed kinetic captions JSON + .srt
bun run voiceover-beats launch

# Or multi-speaker / Edge / ElevenLabs / Paxa Labs voiceover
bun run voiceover launch
bun run voiceover launch --engine elevenlabs   # requires ELEVENLABS_API_KEY
bun run voiceover launch --engine paxa         # requires PAXALABS_API_KEY

# Background music bed (auto: local ACE-Step -> HF ZeroGPU -> Lyria -> ElevenLabs -> offline procedural)
bun run music launch

# Pre-render mapcast 3D globe / choropleth clips for hybrid map videos
bun run mapcast asia-gdp-map
```

### 3. Preview in Remotion Studio or Code Motion Studio UI
Scrub every frame in Remotion Studio, or manage projects, run jobs, and inspect analytics in Code Motion Studio UI:
```bash
# Render synthesized audio score first
bun run render tutorial --audio

# Launch Remotion Studio at http://localhost:3000
bun run studio

# Launch Code Motion Studio UI at http://127.0.0.1:4310
bun run ui
```

### 4. Render Final Video (MP4) & Variants
Every render applies automatic `-14 LUFS` loudness normalization (`audio-polish.ts`; pass `--loop` for seamless loop fades or `--no-normalize` to skip):
```bash
# Render canonical tutorial
bun run render tutorial                      # Output: out/tutorial.mp4
bun run render tutorial-vertical             # Output: out/tutorial-vertical.mp4
bun run render tutorial-square               # Output: out/tutorial-square.mp4 (1:1)

# Render product launch trailer & maps
bun run render launch                        # Output: out/launch.mp4
bun run render suez-story --aspect 1:1       # Output: out/suez-story-square.mp4
bun run render asia-gdp-map                  # Output: out/asia-gdp-map.mp4

# Batch-render every hook × language × aspect ratio combination
bun run variants tutorial --aspects all
```

### 5. Lint Stills, Generate Thumbnails, Verify & Publish
```bash
# Automated text-clipping, safe-zone & caption-overlap linter
bun run lint-stills tutorial

# High-CTR 16:9 YouTube thumbnail + 9:16 TikTok/Reels profile-grid-safe cover
bun run thumbnail tutorial --variants

# Extract manual check stills & run full verification suite (tsc, tests, fonts, stills, audio)
bun run stills tutorial 0 5 12 20 28 34
bun run verify tutorial

# Export social metadata (.social.json + YouTube chapters) & preview multi-platform schedule
bun run social tutorial
bun run schedule tutorial --platform yt,ig,tt,x,li --schedule auto --dry-run

# Generate a new explainer or commercial ad project, or run the autonomous pipeline
bun run generate --topic "Why GPS Needs Einstein's Relativity" --style flat-science
bun run pipeline --check-env
```


---

## Git Policy: Generated Assets vs. Core Code

- **Never committed to git (ignored by `.gitignore`):**
  - `out/` and `*.mp4` (video renders, thumbnails, lint reports, TikTok kits)
  - `public/maps/` (pre-rendered `mapcast` clips/stills)
  - `public/*.wav` and `*.wav` (synthesized audio)
  - `public/*.mp3`, `*.mp3`, and `public/*-captions.json` (voiceover, music, captions)
  - `.env`, `.youtube-token.json`, and `client_secrets.json` (API keys & OAuth tokens)
  - `.remotion/` (bundler cache)
- **Always committed (Core code):**
  - `src/lib/` (`harness.js`, `sound.js`, `sfx.js`, `layout.js`, `adKit.js`, `world-atlas.js`, `map.js`, `clips.ts`, `aiPlatform.ts`, `brandOverlay.ts`, `creatorOverlay.ts`, `thumbnailOverlay.ts`)
  - `src/style/` (19 style engines + `registry.js`)
  - `src/videos/` (canonical repo examples: `tutorial/`, `launch/`, `suez-story/`, `asia-gdp-map/`)
  - `src/` Remotion shell (`Root.tsx`, `VideoCanvas.tsx`, `KineticCaptions.tsx`, `ThumbnailCanvas.tsx`, `config.ts`)
  - `scripts/` (rendering, linting, voiceover, captions, music, thumbnails, variants, generation, pipeline, `mapcast`, 6-platform uploaders, scheduling & verification)
  - `tests/` (unit tests)
  - `public/fonts/` (13 self-hosted OFL font families)

