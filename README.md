# code-motion

[English](README.md) | [ไทย](README.th.md)

[![MIT](https://img.shields.io/badge/license-MIT-black)](LICENSE)

An agent skill for making product videos and animated explainers as code: canvas visuals and Web Audio sound, rendered to
MP4 with [Remotion](https://www.remotion.dev), in styles picked from
[Futurepedia AI Style Atlas](https://www.futurepedia.io/resources/ai-style-atlas/view).

https://github.com/user-attachments/assets/bc4688bd-7462-4f4b-93bf-dfa9f48d5dde

No video editor: every frame is a pure function of time, all sound is synthesized or synced, and the video
lives in git as code, so you can review it in a PR and re-render it at any time.

Works with any coding agent that can read files and run shell commands: Claude Code, Codex,
Cursor, OpenCode, Antigravity, and others. The skill is plain Markdown plus Bun commands.

---

## Repository & Folder Organization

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
│   ├── satellite-mapcast.md         # Satellite / Globe / Choropleth Map (mapcast) prompt template
│   ├── voiceover-video-prompts.md   # Copy-paste prompts for narrated videos
│   ├── suno-music-video-prompt.md   # AI music video prompt templates
│   └── claude-desktop-prompt.md     # Instructions for Claude Desktop & chat prompts
├── docs/
│   ├── music-video-guide.md         # Guide for code-motion music videos
│   ├── music-video-guide.th.md      # Thai edition
│   ├── social-syndication-guide.md  # 6-platform upload, optimal scheduling & autonomous pipeline guide
│   └── youtube-reboost-guide.md     # Old YouTube video audit, packaging, branded thumbnails & reboost CLI guide
├── tech-docs/                       # Architecture specs for captions, variants, layout, SFX, i18n & pipeline
├── projects/                        # Local gitignored user video projects (README tracked)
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
    │   ├── style/                   # 28 reusable style engines + registry.js (STYLE_CATALOG)
    │   ├── videos/                  # Canonical repo examples (tutorial, launch, suez-story, asia-gdp-map)
    │   ├── Root.tsx                 # Composition registry (video, audio & thumbnail compositions)
    │   ├── VideoCanvas.tsx          # Canvas renderer, mapcast video clips, KineticCaptions & overlays
    │   ├── KineticCaptions.tsx      # Word-timed spring-animated captions (6 themes)
    │   ├── ThumbnailCanvas.tsx      # High-CTR 16:9 thumbnail & 9:16 profile-grid-safe cover canvas
    │   └── config.ts                # Resolution presets, 60 fps default, 13 OFL fonts & BRAND config
    ├── tests/                       # Bun unit tests for timing, math, audio, overlays, CLI & pipeline
    └── public/                      # 13 self-hosted OFL fonts, fonts.css & brand logos
```


### Git Policy: Core Code vs. Generated Assets

To keep the repository clean, reproducible, and lightweight:
- **Included in Git (The Core):**
  - All skill definitions (`skills/code-motion/`)
  - Prompts, style guides, and documentation (`prompts/`, `docs/`, `VIDEOS.md`, `CHANGELOG.md`)
  - Local Code Motion Studio UI (`studio/`)
  - Visual, layout, overlay, cartography, ad-kit, and audio source code (`src/videos/`, `src/lib/`, `src/style/`, `src/*.tsx`)
  - Automation, generation, linting, music, thumbnail, and social scripts (`scripts/`)
  - Standalone HTML players, storyboards, and 13 self-hosted OFL web fonts.
- **Excluded from Git (Generated Assets via `.gitignore`):**
  - Rendered MP4 videos (`out/*.mp4`, `out/`, `public/maps/`)
  - Rendered test stills, thumbnails, and lint contact sheets (`out/*.png`, `out/lint-*`)
  - Rendered synthesized audio (`public/*.wav`, `*.wav`)
  - Synthesized voiceover, captions, and music audio (`public/*.mp3`, `*.mp3`, `public/*-captions.json`)
  - Environment files and OAuth tokens (`.env`, `*.env`, `.youtube-token.json`, `client_secrets.json`)
  - Local personal video projects (`projects/*`, except `projects/README.md`) and Studio/pipeline state
  - Remotion build caches (`.remotion/`)

---

## Key Platform Capabilities

- **28 Built-In Style Engines (`src/style/registry.js`) + Live Gallery (`style-gallery.html`)**: Pure, deterministic Canvas 2D engines paired with prompt templates in `prompts/`, an interactive live preview gallery (`examples/tutorial/style-gallery.html`), a generic Futurepedia AI Style Atlas extractor (`bun run setup-style <prompt.md> --register`), a custom style scaffolder (`bun run new-style <slug>`), offline Natural Earth 110m vector cartography (`window.MAP`), and hybrid `mapcast` 3D satellite/globe/choropleth video clips (`bun run mapcast <id>`).
- **Word-Timed Kinetic Captions & Multi-Variant Engine**: Sub-second word alignment (`voiceover-beats`, `captions`) rendered with 6 styled themes in `KineticCaptions.tsx`, plus hook × language × aspect ratio (`16:9`, `9:16`, `1:1`) batch rendering (`bun run variants <id>`).
- **Responsive Safe Zones & Visual Lint Gate**: `window.LAYOUT` (`ZONES` for organic feeds, `AD_ZONES` for paid ads) and `bun run lint-stills <id>` catch text overflow, safe-area violations, and caption overlap before full MP4 renders.
- **Procedural Micro-SFX, AI Music & Broadcast Polish**: `k.sfx` macros (`pop`, `click`, `whoosh`, `subDrop`, `riser`), `bun run music <id>` (free offline procedural 9-preset synth, local/ZeroGPU ACE-Step 1.5, Gemini Lyria, ElevenLabs Music) with word-level BGM ducking, and post-render `-14 LUFS` loudness normalization (`audio-polish.ts`, optional `--loop`).
- **Creator Growth Overlays, Commercial Ad Kit & AI Platform Badge**: Audio-reactive presenter avatar/PiP, episodic series badge & cliffhanger card, timed polls/CTAs, retention progress bar (`creatorOverlay.ts`), dedicated high-CTR thumbnails (`bun run thumbnail <id>`), commercial ad components (`window.ADKIT`, `generate --format ad`), automatic copyright & Subscribe/Follow CTA (`brandOverlay.ts`), and auto-detected `#buildwith<platform>` AI platform logo/hashtag badges (`aiPlatform.ts`).
- **Autonomous End-to-End Pipeline & 6-Platform Syndication**: `bun run generate` + `bun run pipeline` orchestrate Topic → Code → Voice → Lint → Render → Thumbnail → Safe-Mode Submit across **YouTube**, **Instagram**, **Facebook**, **TikTok** (API or Creator Kit), **X**, and **LinkedIn** with global/regional peak UTC scheduling (`--schedule auto --audience global|th|us|eu`).
- **Code Motion Studio UI (`bun run ui`)**: Local Bun + React web dashboard at `http://127.0.0.1:4310` with a Kanban Pipeline Board, Project Drawer (live job runner + QA checklist + media preview), Performance Analytics with YouTube channel sync, and an AI Growth Lab Advisor.

---

## Built-In Style Library (31 Engines + Prompt Templates)

Every style engine in `examples/tutorial/src/style/` is pure, deterministic Canvas 2D (`H.rng` / `H.makeNoise`), registered in `window.STYLE_CATALOG` (`src/style/registry.js`), previewable live in `examples/tutorial/style-gallery.html`, and paired with a ready-to-use prompt template in `prompts/`:

| Style | Family | Global | Engine File | Prompt Template |
| :--- | :--- | :--- | :--- | :--- |
| **Manga Page** | Hand-Drawn & Print | `MANGA` | `src/style/manga.js` | `prompts/voiceover-video-prompts.md` |
| **Engineering Blueprint** | Technical & Hand-Drawn | `BP` | `src/style/blueprint.js` | `prompts/blueprint.md` (local Atlas prompt) |
| **Voxel Diorama** | Dimensional | `VOXEL` | `src/style/voxel.js` | `prompts/voxel-diorama.md` |
| **Kinetic Music Video** | Cinema & Social | `MV` | `src/style/music-video.js` | `prompts/suno-music-video-prompt.md` |
| **Product Launch Reveal** | Popular Explainer Looks | `LAUNCH_STYLE` | `src/style/product-launch.js` | `prompts/product-launch-keynote.md` |
| **Vintage Lithograph** | Print & Archival | `LITHO` | `src/style/lithograph.js` | `prompts/vintage-lithograph.md` |
| **Hidden-Line Wireframe** | Dimensional | `WIREFRAME` | `src/style/wireframe.js` | `prompts/wireframe.md` |
| **Low-Poly Faceted** | Dimensional | `LOWPOLY` | `src/style/low-poly.js` | `prompts/low-poly.md` |
| **Flat-Vector Science** | Popular Explainer Looks | `FLAT_SCI` | `src/style/flat-science.js` | `prompts/flat-science.md` |
| **Tech Glow HUD** | Popular Explainer Looks | `TECH_GLOW` | `src/style/tech-glow.js` | `prompts/tech-glow.md` |
| **Chalkboard / Manim Math** | Technical & Educational | `CHALK_MATH` | `src/style/chalkboard-math.js` | `prompts/chalkboard-math.md` |
| **Paper Cutout / Risograph** | Print & Editorial | `RISO` | `src/style/risograph.js` | `prompts/risograph.md` |
| **Retro CRT / Terminal** | Retro Digital | `CRT` | `src/style/retro-crt.js` | `prompts/retro-crt.md` |
| **Synthwave Neon** | Retro Digital | `SYNTHWAVE` | `src/style/synthwave.js` | `prompts/synthwave.md` |
| **Film Noir Documentary** | Cinema & Archival | `NOIR` | `src/style/film-noir.js` | `prompts/film-noir.md` |
| **Whiteboard Marker** | Hand-Crafted | `WHITEBOARD` | `src/style/whiteboard.js` | `prompts/whiteboard.md` |
| **Watercolor / Botanical Wash** | Hand-Crafted | `WATERCOLOR` | `src/style/watercolor.js` | `prompts/watercolor.md` |
| **Claymation / Isometric Pastel** | Dimensional & Hand-Crafted | `CLAY` | `src/style/clay-iso.js` | `prompts/clay-iso.md` |
| **Editorial Documentary Map** | Print & Editorial | `DOC_MAP` | `src/style/editorial-map.js` | `prompts/editorial-map.md` |
| **Swiss Grid / Bauhaus Kinetic** | Design & Editorial | `SWISS` | `src/style/swiss-bauhaus.js` | `prompts/swiss-bauhaus.md` |
| **Financial Data Journal** | Design & Editorial | `JOURNAL` | `src/style/news-journal.js` | `prompts/news-journal.md` |
| **Neo-Brutalist Social Reels** | Design & Editorial | `BRUTAL` | `src/style/brutalist.js` | `prompts/brutalist.md` |
| **Circuit PCB / Hardware Schematic** | Tech & Science | `PCB` | `src/style/circuit-pcb.js` | `prompts/circuit-pcb.md` |
| **Medical X-Ray / Thermal Scan** | Tech & Science | `XRAY` | `src/style/xray-scan.js` | `prompts/xray-scan.md` |
| **Pixel Art / 16-Bit RPG** | Tech & Science | `PIXEL` | `src/style/pixel-rpg.js` | `prompts/pixel-rpg.md` |
| **Ukiyo-e Woodblock Print** | Art & Craft | `UKIYOE` | `src/style/ukiyoe.js` | `prompts/ukiyoe.md` |
| **Art Deco / Golden Luxury** | Art & Craft | `DECO` | `src/style/art-deco.js` | `prompts/art-deco.md` |
| **Origami / Layered Papercraft** | Art & Craft | `ORIGAMI` | `src/style/origami.js` | `prompts/origami.md` |
| **Visual Parable** | Cinema & Social | `PARABLE` | `src/style/visual-parable.js` | `prompts/visual-parable.md` |
| **Data Chart / Leaderboard** | Data & Finance | `STATS` | `src/style/data-chart.js` | `prompts/data-chart.md` |
| **Timeline / Day Counter** | Data & Finance | `TIMELINE` | `src/style/timeline.js` | `prompts/timeline.md` |

> **Add more styles anytime:**
> - **From any Futurepedia AI Style Atlas template:** `cd examples/tutorial && bun run setup-style prompts/<atlas-style>.md --register`
> - **Custom internal build:** `cd examples/tutorial && bun run new-style <slug> --name "My Style" --family "Custom"`
> - **Live interactive preview:** open `examples/tutorial/style-gallery.html` in a browser.

---

## How It Works

### Workflow

```mermaid
flowchart TD
  brief["Brief<br/>topic, length, brand, voice"] --> stylePrompt["Style prompt<br/>from AI Style Atlas"]
  stylePrompt --> facts["Facts<br/>from your codebase / research"]
  facts --> board["Storyboard<br/>HTML canvas panels per beat<br/>+ narration per beat"]
  board --> ok{"You approve?"}
  ok -- "changes" --> board
  ok -- "yes" --> build["Agent writes<br/>visuals.js + score.js<br/>(+ narration.json)"]
  build --> studio["Remotion Studio<br/>scrub every frame"]
  studio --> check["Checklist on stills<br/>overflow, cover, fonts, voice fit"]
  check --> render["bun run render &lt;id&gt;"]
  render --> pr["Commit + PR<br/>attach the MP4"]
```

### Render Pipeline

```mermaid
flowchart LR
  subgraph code["In git (Core)"]
    visuals["visuals.js + timing.js<br/>draw(ctx, W, H, t)"]
    score["score.js<br/>k.sfx + SOUND.kit"]
    style["19 Style Engines + ADKIT<br/>LAYOUT + MAP"]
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

---

## Canonical Examples & Quick Commands

`examples/tutorial/` ships 4 tracked canonical examples covering Manga Page (`tutorial`), Product Launch Keynote (`launch`), Offline Vector Cartography (`suez-story`), and Hybrid `mapcast` Satellite/Choropleth Documentary (`asia-gdp-map`). See [examples/tutorial/README.md](examples/tutorial/README.md) for the full table and [VIDEOS.md](VIDEOS.md) for the complete workspace iteration log.

### Commands to Run:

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


---

## Install the Skill

**With the [skills CLI](https://github.com/vercel-labs/skills)** (Node.js 22.20+), from your project:

```bash
npx skills add savepong/code-motion-skill
```

Add `-g` to install it globally for all your projects.

**Claude Code:**

```bash
git clone --depth 1 https://github.com/savepong/code-motion-skill /tmp/code-motion-skill
mkdir -p .claude/skills
cp -R /tmp/code-motion-skill/skills/code-motion .claude/skills/
```

Then invoke with `/code-motion`.

**Codex, Cursor, OpenCode and others:** Copy the skill to `.agents/skills/code-motion/` and add to your `AGENTS.md`:

```md
To make or re-render a product video or animated explainer, read and follow `.agents/skills/code-motion/SKILL.md`.
```

---

## Requirements

- **Runtime:** [Bun](https://bun.sh/)
- **Video Renderer:** Remotion 4.0.530 (downloads headless Chrome on first run)
- **Media Tools:** `ffmpeg` and `ffprobe` on your system `PATH`
- **Voiceover:**
  - **Edge TTS (Free):** Works out-of-the-box (no API key required).
  - **ElevenLabs (Optional):** Requires `ELEVENLABS_API_KEY` in `.env` (use `eleven_v3` for Thai).
  - **Paxa Labs (Optional):** Requires `PAXALABS_API_KEY` in `.env` (native Thai/Isan & multilingual voices).
- **Music Generation (Optional):**
  - **Procedural (Free, offline):** Works out-of-the-box (`bun run music <id> --provider procedural`).
  - **ACE-Step 1.5 (Free, local AI / Hugging Face ZeroGPU):** Run `bash scripts/setup-acestep.sh --start` or set `ACESTEP_HF_SPACE`.
  - **Gemini Lyria / ElevenLabs Music (Paid):** Uses `GEMINI_API_KEY` or `ELEVENLABS_API_KEY`.
- **LLM Project Generator & Social Publishing (Optional):** See [docs/social-syndication-guide.md](docs/social-syndication-guide.md) for `GEMINI_API_KEY` / `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` and platform API credentials (`YT`, `IG`, `FB`, `TT`, `X`, `LI`).

---

## Contributing

Pull requests and issues are welcome: bug fixes, new style projection engines, or improvements to `SKILL.md`. Ensure that generated media files (`.mp4`, `.wav`, `.mp3`) and `.env` files are never included in PRs.

## License

MIT for the code and docs in this repo. See [LICENSE](LICENSE).
