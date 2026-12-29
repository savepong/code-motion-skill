# Projects

This directory contains your personal, custom, or client video projects created with the `/code-motion` agent skill.

All subdirectories inside `projects/` are ignored by git so that your personal scripts, lyrics, assets, and audio remain strictly local on your machine.

## Structure of a Project

Each project in `projects/<id>/` can contain:
- `timing.js` — Shared beat & event timing table (`window.TIMING["<id>"]`) read by both `visuals.js` and `score.js`.
- `visuals.js` — The deterministic canvas draw function `draw(ctx, W, H, t, variant)` and `window.VIDEOS["<id>"]` registration.
- `score.js` — The Web Audio synthesized sound schedule `score(k, variant)` using `k.sfx`, `k.play`, `k.tone`, `k.noise`, and `k.music`.
- `narration.json` (and optional `narration-<lang>.json`) — Beat-synced voiceover script with optional `hooks`, `chapter` titles, and multi-speaker `cast`/`effect` for Edge TTS, ElevenLabs, or Paxa Labs.
- `music.json` — (Optional) Background music spec for `bun run music <id>` (procedural, ACE-Step 1.5, Gemini Lyria, or ElevenLabs Music).
- `maps.json` — (Optional) Declarative `mapcast` 3D globe / satellite / choropleth clip specs for `bun run mapcast <id>`.
- `social.json` — (Optional) Titles, descriptions, tags, and per-platform scheduling metadata for `bun run schedule` / `bun run pipeline`.
- `explainer.html` / `storyboard.html` — (Optional) Standalone interactive HTML player and visual canvas storyboard panels.
- `images/` — (Optional) Background art, brand logos, or product photos.
- `out/` — Rendered MP4 videos (`<id>.mp4`, `<id>-vertical.mp4`, `<id>-square.mp4`), stills, thumbnails, `.srt` captions, `lint-*` reports, and TikTok Creator Kits.

## Creating, Registering & Rendering a Project

Either scaffold a project automatically with `bun run generate` (supports both `explainer` and commercial `--format ad` projects and updates `projects/index.ts`), or manually import your project scripts in the gitignored `projects/index.ts`:

```ts
import "./my-video/timing.js"
import "./my-video/visuals.js"
import "./my-video/score.js"
```

`examples/tutorial/src/videos/index.ts` loads `projects/index.ts` automatically when present, and skips it cleanly on a fresh clone.

From `examples/tutorial/`:

```bash
# 0. Scaffold a new project (or open Code Motion Studio UI at http://127.0.0.1:4310)
bun run generate --topic "Your Topic" --style tech-glow
bun run ui

# 1. Generate Voiceover + Word-Timed Captions & Optional Music / Map Clips
bun run voiceover-beats <id>        # or `bun run voiceover <id>` for cast/paxa
bun run music <id>                  # optional BGM (if music.json exists)
bun run mapcast <id>                # optional map clips (if maps.json exists)

# 2. Preview & Lint Stills
bun run render <id> --audio
bun run studio                      # http://localhost:3000
bun run lint-stills <id>            # catch text clipping, safe-zone & caption overlap

# 3. Render Final MP4 (-14 LUFS auto-polished) & Thumbnails
bun run render <id>                 # or --aspect 9:16 | 1:1 | 16:9, --loop
bun run thumbnail <id> --variants

# 4. Dry-Run Multi-Platform Schedule or Full Autonomous Pipeline
bun run schedule <id> --platform yt,ig,tt,x,li --schedule auto --dry-run
bun run pipeline --project <id> --dry-run
```
