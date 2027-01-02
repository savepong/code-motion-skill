# Repository guide

[English](repository-guide.md) | [ไทย](repository-guide.th.md)

For people working on this repo or running the full video engine: what is where, what goes into git, every platform capability, and the command list. To try the skill, start with the [README](../README.md).

- [Folder organization](#folder-organization)
- [Git policy](#git-policy-core-code-vs-generated-assets)
- [Platform capabilities](#platform-capabilities)
- [Render pipeline](#render-pipeline)
- [Commands](#commands)

## Folder organization

```text
code-motion-skill/
├── skills/
│   └── code-motion/
│       ├── SKILL.md                 # Agent skill instructions & workflow gates
│       └── REFERENCE.md             # Technical reference (Remotion shell, Web Audio, voiceover, overlays)
├── studio/                          # Local Code Motion Studio UI (bun run ui -> http://127.0.0.1:4310)
│   ├── server.ts                    # Bun HTTP API, job runner, media streaming & YouTube channel sync
│   ├── lib/                         # Project scanner, metrics store, YouTube sync & AI Growth Advisor
│   └── src/                         # Kanban Pipeline Board, Project Drawer, Performance & Growth Lab UI
├── prompts/
│   ├── product-launch-keynote.md    # Product Launch Reveal prompt template
│   ├── voxel-diorama.md             # Voxel Diorama (Dimensional) prompt template
│   ├── vintage-lithograph.md        # Vintage Lithograph prompt template
│   ├── wireframe.md                 # Hidden-Line Wireframe prompt template
│   ├── low-poly.md                  # Low-Poly Faceted prompt template
│   ├── flat-science.md              # Flat-Vector Science prompt template
│   ├── tech-glow.md                 # Tech Glow HUD prompt template
│   ├── chalkboard-math.md           # Chalkboard / Manim Math prompt template
│   ├── risograph.md                 # Paper Cutout / Risograph prompt template
│   ├── retro-crt.md                 # Retro CRT / Terminal prompt template
│   ├── synthwave.md                 # Synthwave Neon prompt template
│   ├── film-noir.md                 # Film Noir Documentary prompt template
│   ├── whiteboard.md                # Whiteboard Marker prompt template
│   ├── watercolor.md                # Watercolor / Botanical Wash prompt template
│   ├── clay-iso.md                  # Claymation / Isometric Pastel prompt template
│   ├── editorial-map.md             # Editorial Documentary Map prompt template
│   ├── swiss-bauhaus.md            # Swiss Grid / Bauhaus Kinetic prompt template
│   ├── news-journal.md             # Financial Data Journal prompt template
│   ├── brutalist.md                # Neo-Brutalist Social Reels prompt template
│   ├── circuit-pcb.md              # Circuit PCB / Hardware Schematic prompt template
│   ├── xray-scan.md                # Medical X-Ray / Thermal Scan prompt template
│   ├── pixel-rpg.md                # Pixel Art / 16-Bit RPG prompt template
│   ├── ukiyoe.md                   # Ukiyo-e Woodblock Print prompt template
│   ├── art-deco.md                 # Art Deco / Golden Luxury prompt template
│   ├── origami.md                  # Origami / Layered Papercraft prompt template
│   ├── visual-parable.md           # Visual Parable prompt template
│   ├── data-chart.md               # Data Chart / Leaderboard prompt template
│   ├── timeline.md                 # Timeline / Day Counter prompt template
│   ├── satellite-mapcast.md         # Satellite / Globe / Choropleth Map (mapcast) prompt template
│   ├── voiceover-video-prompts.md   # Copy-paste prompts for narrated videos
│   ├── suno-music-video-prompt.md   # AI music video prompt templates
│   └── claude-desktop-prompt.md     # Instructions for Claude Desktop & chat prompts
├── docs/
│   ├── music-video-guide.md         # Guide for code-motion music videos
│   ├── music-video-guide.th.md      # Thai edition
│   ├── paid-cost-and-cloud-economics.md # Paid API and cloud rendering costs
│   ├── repository-guide.md          # This page
│   ├── repository-guide.th.md       # Thai edition
│   ├── social-syndication-guide.md  # 6-platform upload, optimal scheduling & autonomous pipeline guide
│   ├── style-inspiration-shaan-johari.md # Style study notes
│   ├── styles.md                    # All 31 styles: engine file, global and prompt template
│   └── youtube-reboost-guide.md     # Old YouTube video audit, packaging, branded thumbnails & reboost CLI guide
├── tech-docs/                       # Local only, gitignored: architecture specs (captions, variants, layout, SFX, i18n, pipeline)
├── projects/                        # Local gitignored user video projects (README tracked)
├── ROADMAP.md                       # Planned work
├── VIDEOS.md                        # Versioned video & capability iteration tracker
├── CHANGELOG.md                     # Semantic version history
└── examples/tutorial/               # Full Remotion video engine & canonical examples
    ├── package.json
    ├── pipeline.queue.example.json  # Example JSON topic queue for bun run pipeline
    ├── scripts/
    │   ├── render.ts                # bun run render <id> (--aspect, --hook, --lang, --audio, -14 LUFS polish)
    │   ├── stills.ts                # bun run stills <id> <t1> <t2>...
    │   ├── lint-stills.ts           # bun run lint-stills <id> (text clipping, safe-zone & caption overlap check)
    │   ├── thumbnail.ts             # bun run thumbnail <id> (16:9 YouTube thumb + 9:16 profile-grid cover)
    │   ├── voiceover.ts             # bun run voiceover <id> (Edge TTS / ElevenLabs / Paxa Labs + multi-speaker cast)
    │   ├── voiceover-beats.ts       # bun run voiceover-beats <id> (variant/hook/lang TTS + word timings)
    │   ├── captions.ts              # bun run captions <id> (rebuild word-timed captions JSON + .srt)
    │   ├── music.ts                 # bun run music <id> (procedural, ACE-Step 1.5, Gemini Lyria, ElevenLabs Music)
    │   ├── music-synth.ts           # Offline procedural stereo music bed synthesizer (9 presets)
    │   ├── setup-acestep.sh         # Local ACE-Step 1.5 AI music server installer/runner
    │   ├── audio-polish.ts          # Post-render -14 LUFS loudnorm + seamless loop micro-fades
    │   ├── variants.ts              # bun run variants <id> (batch hook × lang × aspect rendering)
    │   ├── social.ts                # bun run social <id> (export .social.json + YouTube chapters)
    │   ├── generate-project.ts      # bun run generate --topic "..." (explainer & commercial ad generator)
    │   ├── pipeline.ts              # bun run pipeline (end-to-end Topic -> Render -> Multi-Platform Submit)
    │   ├── mapcast.ts               # bun run mapcast <id> (satellite/globe/choropleth clips via mapcast)
    │   ├── inkbox.ts                # Safe-margin ink bounding-box check on stills
    │   ├── verify.ts                # bun run verify [<id>] (tsc, tests, fonts, stills, audio)
    │   ├── setup-style.ts           # Extract helpers from a style prompt markdown
    │   ├── render-svgs.ts           # Rasterize SVG brand logos to PNG
    │   ├── optimal-schedule.ts      # Global & regional (global/th/us/eu) peak UTC slot calculator
    │   ├── schedule-social.ts       # Multi-platform social syndication CLI (yt, ig, fb, tt, x, li)
    │   ├── upload-youtube.ts        # YouTube Data API v3 uploader/scheduler + .srt + first comment
    │   ├── reboost-youtube.ts       # YouTube old-video re-boost CLI (audit, videos.update, thumbnails.set, playlists)
    │   ├── youtube-reboost-lib.ts   # Pure helpers for re-boost manifests, packaging audits & tag/thumbnail validation
    │   ├── upload-instagram.ts      # Meta Graph API Reels / 1:1 feed uploader/scheduler
    │   ├── upload-facebook.ts       # Facebook Page Reels uploader/scheduler
    │   ├── upload-tiktok.ts         # TikTok Content Posting API v2 uploader + Creator Kit exporter
    │   ├── upload-x.ts              # X (Twitter) chunked media uploader & tweet publisher
    │   ├── upload-linkedin.ts       # LinkedIn Videos + Posts API uploader
    │   ├── project-paths.ts         # Shared project resolution & asset sync helpers
    │   ├── narration.ts             # Shared narration spec, hook/lang variant & file helpers
    │   ├── variant-args.ts          # Shared CLI parser for --aspect, --hook, --lang, --ai-platform
    │   ├── captions-lib.ts          # Edge/ElevenLabs word-boundary parser, silence estimator & .srt exporter
    │   ├── pipeline-lib.ts          # Persistent pipeline state, env audit & queue helpers
    │   └── social-utils.ts          # Shared CLI arg parser, env & social config loader
    ├── src/
    │   ├── lib/                     # harness.js, sound.js, sfx.js, layout.js, adKit.js, world-atlas.js, map.js,
    │   │                            # clips.ts, aiPlatform.ts, brandOverlay.ts, creatorOverlay.ts, thumbnailOverlay.ts
    │   ├── style/                   # 31 reusable style engines + registry.js (STYLE_CATALOG)
    │   ├── videos/                  # Canonical repo examples (tutorial, launch, suez-story, asia-gdp-map,
    │   │                            # megacity-race, orbit-firsts)
    │   ├── Root.tsx                 # Composition registry (video, audio & thumbnail compositions)
    │   ├── VideoCanvas.tsx          # Canvas renderer, mapcast video clips, KineticCaptions & overlays
    │   ├── KineticCaptions.tsx      # Word-timed spring-animated captions (6 themes)
    │   ├── ThumbnailCanvas.tsx      # High-CTR 16:9 thumbnail & 9:16 profile-grid-safe cover canvas
    │   └── config.ts                # Resolution presets, 60 fps default, 14 font families & BRAND config
    ├── tests/                       # Bun unit tests for timing, math, audio, overlays, CLI & pipeline
    └── public/                      # 14 self-hosted font families, fonts.css & brand logos
```

The tree shows the main scripts. `examples/tutorial/scripts/` has a few more, and `examples/tutorial/package.json` lists every `bun run` command.

## Git policy: core code vs. generated assets

To keep the repository clean, reproducible, and lightweight:
- **Included in Git (The Core):**
  - All skill definitions (`skills/code-motion/`)
  - Prompts, style guides, and documentation (`prompts/`, `docs/`, `VIDEOS.md`, `CHANGELOG.md`)
  - Local Code Motion Studio UI (`studio/`)
  - Visual, layout, overlay, cartography, ad-kit, and audio source code (`src/videos/`, `src/lib/`, `src/style/`, `src/*.tsx`)
  - Automation, generation, linting, music, thumbnail, and social scripts (`scripts/`)
  - Standalone HTML players, storyboards, and 14 self-hosted web font families.
- **Excluded from Git (Generated Assets via `.gitignore`):**
  - Rendered MP4 videos (`out/*.mp4`, `out/`, `public/maps/`)
  - Rendered test stills, thumbnails, and lint contact sheets (`out/*.png`, `out/lint-*`)
  - Rendered synthesized audio (`public/*.wav`, `*.wav`)
  - Synthesized voiceover, captions, and music audio (`public/*.mp3`, `*.mp3`, `public/*-captions.json`)
  - Environment files and OAuth tokens (`.env`, `*.env`, `.youtube-token.json`, `client_secrets.json`)
  - Local personal video projects (`projects/*`, except `projects/README.md`) and Studio/pipeline state
  - Third-party Style Atlas prompts (`prompts/blueprint.md`, `prompts/product-launch.md`) and local technical docs (`tech-docs/`)
  - Remotion build caches (`.remotion/`)

## Platform capabilities

- **31 Built-In Style Engines (`src/style/registry.js`) + Live Gallery (`style-gallery.html`)**: Pure, deterministic Canvas 2D engines paired with prompt templates in `prompts/`, an interactive live preview gallery (`examples/tutorial/style-gallery.html`), a generic Futurepedia AI Style Atlas extractor (`bun run setup-style <prompt.md> --register`), a custom style scaffolder (`bun run new-style <slug>`), offline Natural Earth 110m vector cartography (`window.MAP`), and hybrid `mapcast` 3D satellite/globe/choropleth video clips (`bun run mapcast <id>`).
- **Word-Timed Kinetic Captions & Multi-Variant Engine**: Sub-second word alignment (`voiceover-beats`, `captions`) rendered with 6 styled themes in `KineticCaptions.tsx`, plus hook × language × aspect ratio (`16:9`, `9:16`, `1:1`) batch rendering (`bun run variants <id>`).
- **Responsive Safe Zones & Visual Lint Gate**: `window.LAYOUT` (`ZONES` for organic feeds, `AD_ZONES` for paid ads) and `bun run lint-stills <id>` catch text overflow, safe-area violations, and caption overlap before full MP4 renders.
- **Procedural Micro-SFX, AI Music & Broadcast Polish**: `k.sfx` macros (`pop`, `click`, `whoosh`, `subDrop`, `riser`), `bun run music <id>` (free offline procedural 9-preset synth, local/ZeroGPU ACE-Step 1.5, Gemini Lyria, ElevenLabs Music) with word-level BGM ducking, and post-render `-14 LUFS` loudness normalization (`audio-polish.ts`, optional `--loop`).
- **Creator Growth Overlays, Commercial Ad Kit & AI Platform Badge**: Audio-reactive presenter avatar/PiP, episodic series badge & cliffhanger card, timed polls/CTAs, retention progress bar (`creatorOverlay.ts`), dedicated high-CTR thumbnails (`bun run thumbnail <id>`), commercial ad components (`window.ADKIT`, `generate --format ad`), automatic copyright & Subscribe/Follow CTA (`brandOverlay.ts`), and auto-detected `#buildwith<platform>` AI platform logo/hashtag badges (`aiPlatform.ts`).
- **Autonomous End-to-End Pipeline & 6-Platform Syndication**: `bun run generate` + `bun run pipeline` orchestrate Topic → Code → Voice → Lint → Render → Thumbnail → Safe-Mode Submit across **YouTube**, **Instagram**, **Facebook**, **TikTok** (API or Creator Kit), **X**, and **LinkedIn** with global/regional peak UTC scheduling (`--schedule auto --audience global|th|us|eu`).
- **Code Motion Studio UI (`bun run ui`)**: Local Bun + React web dashboard at `http://127.0.0.1:4310` with a Kanban Pipeline Board, Project Drawer (live job runner + QA checklist + media preview), Performance Analytics with YouTube channel sync, and an AI Growth Lab Advisor.

## Render pipeline

```mermaid
flowchart LR
  subgraph code["In git (Core)"]
    visuals["visuals.js + timing.js<br/>draw(ctx, W, H, t)"]
    score["score.js<br/>k.sfx + SOUND.kit"]
    style["31 Style Engines + ADKIT<br/>LAYOUT + MAP"]
    narration["narration.json + music.json<br/>+ maps.json"]
  end
  subgraph browser["Headless Chrome / Audio / Media"]
    canvas["Canvas + KineticCaptions<br/>+ Brand & Creator Overlays"]
    webaudio["Web Audio<br/>offline render"]
  end
  visuals --> canvas
  style --> canvas
  score --> webaudio
  webaudio --> wav[("public/&lt;id&gt;.wav")]
  narration --> tts["Edge / ElevenLabs / Paxa<br/>+ word timings & .srt"]
  narration --> bgm["music.ts (Procedural /<br/>ACE-Step / Lyria / 11Labs)"]
  tts --> voice[("public/&lt;id&gt;-voice.mp3<br/>+ captions.json")]
  bgm --> music[("public/&lt;id&gt;-music.mp3")]
  canvas --> remotion["Remotion Bundler"]
  wav --> remotion
  voice --> remotion
  music --> remotion
  remotion --> polish["audio-polish (-14 LUFS)"]
  polish --> mp4[("out/&lt;id&gt;.mp4")]
```

Same code in, same video out: re-render any time with `bun run render <id>`.

## Commands

Run `bun install` in `examples/tutorial/` first. The Studio dashboard (`bun run ui`) has its own dependencies, so run `bun install` in `studio/` too before you open it.

```bash
cd examples/tutorial

# 1. Preview in Remotion Studio or launch Code Motion Studio UI
bun run studio                       # Remotion timeline scrubber at http://localhost:3000
bun run ui                           # Local Studio dashboard at http://127.0.0.1:4310

# 2. Generate Voiceover, Captions, Music & Mapcast Clips (as needed)
bun run voiceover-beats tutorial     # Per-beat TTS + word-timed captions JSON + .srt
bun run music tutorial               # Ducked BGM track (procedural / ACE-Step / Lyria / ElevenLabs)
bun run mapcast asia-gdp-map         # Pre-render mapcast 3D globe / choropleth MP4 clips

# 3. Render Synthesized Audio & Final MP4 (with automatic -14 LUFS polish)
bun run render tutorial --audio      # Output: public/tutorial.wav
bun run render tutorial              # Output: out/tutorial.mp4 (16:9)
bun run render tutorial-vertical     # Output: out/tutorial-vertical.mp4 (9:16)
bun run render tutorial-square       # Output: out/tutorial-square.mp4 (1:1)

# 4. Lint Stills, Generate Thumbnails & Verify
bun run lint-stills tutorial         # Automated clipping, safe-zone & caption-overlap check
bun run thumbnail tutorial --variants # 16:9 YouTube thumb + 9:16 TikTok/Reels grid-safe cover
bun run verify tutorial              # TypeScript, unit tests, fonts, stills & audio checks

# 5. Autonomous Generation, Pipeline & Multi-Platform Syndication
bun run generate --topic "Why GPS Needs Einstein's Relativity" --style flat-science
bun run generate --format ad --topic "GlowLab Vitamin C Serum" --brand "GlowLab" --price "$29" --code "GLOW40"
bun run pipeline --check-env
bun run schedule tutorial --platform yt,ig,tt,x,li --schedule auto --dry-run
```
