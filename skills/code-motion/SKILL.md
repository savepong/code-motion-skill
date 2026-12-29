---
name: code-motion
description: Make, edit or re-render product videos and animated explainers as code — canvas visuals and Web Audio sound, rendered to MP4 with Remotion, styled from an AI Style Atlas prompt. Use when the user asks for a trailer, explainer, promo, documentary loop or social clip of their product, wants to change one, or wants a lost MP4 rendered again.
---

# Code motion

A video is two plain browser scripts plus a thin Remotion shell:

- `src/videos/<id>/visuals.js` — `draw(ctx, W, H, t)` paints the frame at time `t` (seconds).
- `src/videos/<id>/score.js` — `score(k)` schedules every sound with the style's synth kit.

Every frame is a pure function of `t` and all sound is synthesized, so the MP4 and WAV are build
output: never commit them, re-render instead.

## Pick the workflow

| Request                              | Workflow                         |
| ------------------------------------ | -------------------------------- |
| First video in this repo             | [Set up](#set-up), then New video |
| New video (hand-crafted or ad)       | [New video](#new-video)          |
| Batch / autonomous pipeline          | `bun run generate` / `bun run pipeline` (see REFERENCE.md) |
| Export / import VIDEO.md blueprint   | `bun run videomd export <id>` / `import <dir>` / `check <dir>` |
| Visual project board & analytics     | `bun run ui` (Code Motion Studio UI at `http://127.0.0.1:4310`) |
| Change text, numbers or scenes       | [Edit](#edit-a-video)            |
| "I lost the MP4", "render it again"  | [Re-render](#re-render)          |
| Revive / re-boost old YouTube videos | [Re-boost old videos](#re-boost-old-videos) (`bun run reboost:yt`) |

## Set up

Only if there is no video app yet. Ask where it should live (default `apps/video` in a monorepo,
`video/` or `examples/tutorial` otherwise), then ask before installing packages. Create the shell from
[REFERENCE.md](REFERENCE.md).

## New video

1. **Brief.** Get topic and audience, format (`explainer` or commercial `ad`), language, length (default 20–30 s; up to 120 s for documentaries or loops), aspect ratio (16:9,
   9:16, 1:1 square, or multiple; see REFERENCE.md), frame rate (60 by default for smooth motion), brand
   assets (logo file if any, fonts, colours, copyright owner/year, and social handle/platforms for the
   Subscribe & Follow or commercial CTA — defaulting to `BRAND` in `src/config.ts` / `.env`), and whether they want voiceover narration (free
   Edge TTS first; ElevenLabs when `ELEVENLABS_API_KEY` is set; or Paxa Labs via `--engine paxa` with `PAXALABS_API_KEY` for native Thai/Isan/multi-speaker casts) on top of the synthesized
   sound, and if so the voice style (gender, accent, tone). Pick the voice and ElevenLabs model
   from the tables in REFERENCE.md. Ask once, in a single question, for whatever is missing.
2. **Style prompt.** Either pick one of the 31 built-in style engines in `examples/tutorial/src/style/`
   (indexed in `src/style/registry.js` / `window.STYLE_CATALOG` and previewable live in
   `examples/tutorial/style-gallery.html`) with its matching template in `prompts/<style>.md`
   (`flat-science`, `tech-glow`, `chalkboard-math`, `risograph`, `retro-crt`, `synthwave`,
   `film-noir`, `whiteboard`, `watercolor`, `clay-iso`, `editorial-map`, `swiss-bauhaus`,
   `news-journal`, `brutalist`, `circuit-pcb`, `xray-scan`, `pixel-rpg`, `ukiyoe`, `art-deco`,
   `origami`, `product-launch-keynote`, `vintage-lithograph`, `wireframe`, `low-poly`,
   `voxel-diorama`, `manga`, `blueprint`, `music-video`, `visual-parable`, `data-chart`, `timeline`), OR scaffold a custom internal engine with
   `bun run new-style <slug>`, OR ask the user to pick another style on
   https://www.futurepedia.io/resources/ai-style-atlas/view, save its prompt as `prompts/<style>.md`,
   and extract it with `bun run setup-style prompts/<style>.md --register`. Read all of the chosen
   template: its reference code, helper library and sound kit are the style guide.
3. **Facts.** Take features and wording from the codebase, docs, or research, not from memory. Any number
   you invent is listed as illustrative in the storyboard and the README.
4. **Storyboard first.** Write an HTML page with one canvas panel per beat (6–10),
   drawn with the style's own functions. Under each: time range, exact on-screen text, transition,
   key sounds, and the narration for that beat if there is a voiceover. Keep each beat's narration
   inside its time range (about 2.2 English words per second) and name the exact voice. Show it
   (artifact if your tools allow, else the file path) and wait for approval.
5. **Build** `src/videos/<id>/timing.js`, `visuals.js` and `score.js` as storyboarded, and register
   the id in `src/videos/index.ts` (or `projects/<id>/` + `projects/index.ts` for local projects;
   `bun run generate --topic "..."` can scaffold explainers or `--format ad` commercials). Set
   `lang: 'th'` or `'en'` (and optional `brand`, `safeMode`, `logo`, `captionTheme`, `highlightWords`,
   `presenter`, `series`, `engagementPrompts`, `progressBar`; see REFERENCE.md) on `window.VIDEOS[<id>]`
   so the automatic `VideoCanvas` overlays (copyright watermark, `#buildwith<platform>` badge,
   final-4-second Subscribe/Follow or commercial CTA pill, Creator Growth overlays, and word-timed
   `KineticCaptions`) render cleanly without colliding with scene artwork. Put every event time in the
   shared timing table (REFERENCE.md) and read it from both scripts, using `k.sfx` (`pop`, `click`,
   `whoosh`, `subDrop`, `riser`) in `score.js` so sound and picture times match exactly. Use
   `LAYOUT.viewport(W, H)` (`vp.safe`, `vp.captionBottom`; pass `{ mode: 'ad' }` for paid-ad safe
   zones and `window.ADKIT` for commercial product ads). For 9:16, decide between stacked panels and a
   native tall page with a scrolling camera (REFERENCE.md); for 1:1 (1080×1080), register `<id>-square`
   via `square.js` or pass `--aspect 1:1` / `--square`. For satellite/globe/flag/state/choropleth map
   clips via [mapcast](https://github.com/21prnv/mapcast), write `maps.json`, run `bun run mapcast <id>`,
   attach the generated clips via `clips` (or still PNGs via `images`) on `window.VIDEOS[<id>]`, and
   pass the printed satellite credit line to `brand.attribution` (see REFERENCE.md). For a voiceover,
   write `narration.json` with one entry per beat (optional `hooks` for A/B testing, `chapter` for
   YouTube chapters, `cast`/`effect` for multi-speaker scripts) and run `bun run voiceover-beats <id>`
   (writes audio + word-timed `captions.json` + `.srt`) or `bun run voiceover <id>` (supports `cast`,
   `effect`, and `--engine paxa`); fix any beat it reports as overrunning before you go on. For
   background music, either schedule a procedural bed inside `score.js`
   (`k.music('lofi'|'tech'|'noir'|'doc'|'cinematic'|'upbeat', 0, D, { underVoice: true })`) or write
   `music.json` and run `bun run music <id>` (supports free offline `procedural`, free local `acestep`
   / `acestep-hf`, plus `lyria` and `elevenlabs`, auto-ducked by `VideoCanvas.tsx`).
6. **Preview & Lint.** Run `bun run render <id> --audio`, then `bun run studio` (timeline scrubber at
   http://localhost:3000) or `bun run ui` (Code Motion Studio dashboard at http://127.0.0.1:4310).
   Run `bun run lint-stills <id>` to catch text clipping, safe-zone issues, and caption overlaps, then
   work through the checklist below.
7. **Render & Package.** Render with `bun run render <id>` (applies `-14 LUFS` loudness normalization
   automatically via `audio-polish.ts`; add `--loop` for seamless looping shorts, or use
   `bun run variants <id>` for hook × language × aspect batches). Generate dedicated high-CTR covers with
   `bun run thumbnail <id> --title "<2-4 punchy words>" --variants` (never ship raw frame 0 `-0.png` as a
   YouTube thumbnail) and export social metadata with `bun run social <id>`. Output is in `out/<id>.mp4`
   (or `projects/<id>/out/`).
8. **Ship.** Commit on a branch. Push, open a PR, or run `bun run schedule` / `bun run pipeline`
   (Safe Mode by default; `--publish` only when asked). Route animated stories to a dedicated
   secondary YouTube channel with `--channel <profile>` (authorize once via `bun run upload:yt --auth-only --channel <profile>`),
   and pass `--no-notify` when testing an off-niche topic on an existing channel.

## Edit a video

Change text and drawing in `visuals.js`. Change times only in `timing.js`: to insert or lengthen
a beat, add it to the table and `shift("<next beat>", seconds)` everything after it, so `visuals.js`,
`score.js` and any scroll stops move together. Never add fixed offsets in one script only. Copy the
new beat starts into `narration.json` if there is one, then run `bun run voiceover <id>` again.
Older videos without a table: move each changed sound in `score.js` by the same amount by hand.
Run the checklist on the changed beats, then re-render.

## Re-render

```bash
bun install
# if src/lib/ or src/style/ are gitignored, copy them from prompts/<style>.md first
bun run mapcast <id>          # only if the video has maps.json
bun run voiceover-beats <id>  # or `bun run voiceover <id>` if the video has narration.json
bun run music <id>            # only if the video has music.json
bun run lint-stills <id>      # verify text bounds, safe zones & caption clearance
bun run render <id>           # writes public/<id>.wav, out/<id>.mp4 (-14 LUFS polished)
bun run thumbnail <id> --variants  # optional 16:9 YouTube thumb + 9:16 profile-grid cover
```

For an older version, check out its commit in a worktree first. The result matches in picture and
sound but is not byte-identical (float rounding moves a few audio samples by 1 LSB).

## Re-boost old videos

Revive older evergreen YouTube tutorials and talks without re-uploading MP4s (see
[docs/youtube-reboost-guide.md](../../docs/youtube-reboost-guide.md) for the full playbook):

1. **Audit & triage.** Run `bun run reboost:yt --audit --playlist <playlistId> --channel default` (or
   `--videos <id1,id2,...>`) and pair with Studio CTR vs. retention:
   - **High retention (>35–40%) + low CTR (<4%)** or **steady Search impressions:** top re-boost targets.
   - **Obsolete / version-locked tutorials** (e.g., legacy migration guides or outdated SDK setups) or
     **off-niche legacy uploads:** skip re-boosting; remake fresh and redirect via a pinned comment.
2. **Repackage titles, descriptions & tags.** Put the primary search outcome first in the target
   audience's language (e.g., Thai intent + English tool keyword) and move episode labels (`| Flutter EP3`)
   to the end. Remove expired live-event promo dates, fix tag typos, and add clickable YouTube Chapters
   (`00:00 ...`) on long videos.
3. **Ship cohesive 1280×720 branded thumbnails.** Never leave auto-captured desktop/IDE/StreamYard frames.
   Use a consistent dark high-contrast series layout with the real community/series logo in the
   **top-right** and a compact **`© <owner>`** branding pill in the **bottom-left** (always clear of
   YouTube's bottom-right duration overlay). Keep files `<= 2 MB` JPEG/PNG.
4. **Apply via YouTube Data API v3 (`bun run reboost:yt`).** Dry-run first, then `--apply` to push
   `videos.update` (preserving `categoryId`), `thumbnails.set`, `commentThreads.insert`, and playlist
   reorganization (splitting off-topic talks out of tutorial playlists and renaming playlists for search):

```bash
bun run reboost:yt --audit --playlist <playlistId> --channel default
bun run reboost:yt --manifest ./reboost.json --channel default            # dry-run
bun run reboost:yt --manifest ./reboost.json --channel default --apply    # live update + thumbnails.set
bun run reboost:yt --manifest ./reboost.json --thumbnails-only --apply  # upload custom thumbnails only
```

5. **Follow up.** Pin the posted cross-link engagement comment in YouTube Studio, trim slow live-stream
   intros in Studio Editor, clip 1–2 Shorts pointing back via **Related Video**, and wait **7–14 days**
   before judging CTR and Impressions changes.

## Checklist before every render

Render stills with `bun run stills <id> 0 <one time per beat> <last>` (no Chrome app? see
"Stills without Chrome" in REFERENCE.md) and look at each one:

- [ ] No text overflows its box, violates platform safe zones (`LAYOUT.ZONES` / `LAYOUT.AD_ZONES`), or
      overlaps captions/another label: run `bun run lint-stills <id>` and verify 0 errors.
- [ ] **0-second visual hook (Shorts & long-form):** Frame 0 (`t = 0`) opens immediately on high-contrast
      motion, conflict, or the finished payoff — never a static title card, blank dark screen, or light
      B2B slide deck — with `KineticCaptions` visible within `0.2s`.
- [ ] **High-CTR thumbnail & clean title:** Dedicated cover rendered via `bun run thumbnail <id>` with a
      2–4 word curiosity-gap `--title` (not echoing the full video title, and not raw `-0.png`); YouTube
      title is 50–65 characters, hook first, single primary language (use `--cc` for translated subtitles),
      and free of raw Markdown (`**...**`).
- [ ] **No duplicate Video + Short uploads:** Ship individual episodes as 9:16 Shorts; reserve 16:9
      landscape for multi-episode compilations or Search-focused tutorials.
- [ ] Every font the video uses is in `public/fonts/fonts.css` and `FONT_SPECS`; otherwise it
      silently renders in a fallback font.
- [ ] Non-Latin scripts render in the intended font: no tofu boxes, no clipped marks above or below.
- [ ] Thai and other clustered scripts are drawn as whole strings and revealed with a clip, never
      sliced letter by letter (floating or dotted-circle marks).
- [ ] Ink stays inside the safe margin on every still, page furniture excluded:
      `bun scripts/inkbox.ts 64 out/<id>-*.png --ignore x,y,w,h` exits 0 (REFERENCE.md, Checks).
- [ ] The logo, if the brand has one, is the real file, not redrawn.
- [ ] Copyright watermark (`© <year> <owner>`), auto-detected AI platform badge (`[logo] #buildwith<platform>`
      e.g. `#buildwithgemini`, `#buildwithclaude` when running inside an AI platform), and final-4-second
      Subscribe & Follow social CTA render cleanly in the right language (`lang` set on `window.VIDEOS[<id>]`),
      with no overlap against captions or titles in 16:9, 9:16, and 1:1; any `social.json` copy also includes
      copyright, social CTA, and the detected `#buildwith<platform>` hashtag.
- [ ] Every number is real or marked illustrative.
- [ ] With a voiceover: `bun run voiceover <id>` exits 0 (no beat overruns), it used the voice the
      storyboard named, and `public/<id>-voice.mp3` is no longer than the video.
- [ ] Mix mode: a video with `voice` renders its score with `{ voiceover: true }` (ducked under
      the narration), one without renders with `{}`. Say which mode was used.
- [ ] Every sound the score asks for is supported by the sound kit in `src/lib/`; unsupported
      options are silently ignored, so listen to the WAV.
- [ ] Mix levels: `bun run render` normalizes to `-14 LUFS` / `-1.5 dBTP` via `audio-polish.ts`
      (pass `--no-normalize` to skip, `--loop` for seamless looping shorts); confirm
      `ffmpeg -i out/<id>.mp4 -vn -af volumedetect -f null - 2>&1 | grep _volume` shows `max_volume`
      between -6 and -1 dB.
- [ ] No unplanned silence: `ffmpeg -i out/<id>.mp4 -vn -af silencedetect=noise=-50dB:d=1 -f null - 2>&1 | grep silence_`
      lists only pauses the storyboard planned.

## Rules

- Every rendered video must include a visible copyright notice (subtle watermark throughout), a
  Subscribe & Follow social media invitation (animated pill in the final ~4 seconds), and — on
  tech/dev/product videos when an AI coding platform is detected (Gemini / Antigravity, Claude Code,
  Codex, Cursor, Windsurf, Copilot, etc.) — its matching vector logo and `#buildwith<platform>` hashtag
  badge (enforced automatically by `VideoCanvas.tsx` via `drawBrandOverlay` and `src/lib/aiPlatform.ts`,
  configurable via `src/config.ts`, `.env` `REMOTION_AI_PLATFORM`, `--ai-platform <id|none>`, or
  per-video `brand` / `social.json` `youtube.aiPlatform` overrides). For non-tech entertainment series
  (horror, folklore, horoscopes, drama), pass `--ai-platform none` (and set `youtube.aiPlatform: "none"`
  in `social.json`) so AI coding badges don't break viewer immersion.
- **YouTube Shorts retention & mixed-audience hygiene:** Target >65% Stayed to Watch and >80% Average
  Percentage Viewed by cutting slow intros, opening mid-action at `t = 0`, keeping standalone explainers
  tight (25–45s) with `--loop`, and routing animated stories to a dedicated channel profile (`--channel <profile>`)
  instead of mixing unrelated entertainment into a dev/tutorial channel.
- Deterministic frames: seeded RNG only, never `Math.random()` or `Date.now()`.
- Self-host fonts in `public/fonts/` so renders work offline and stay the same. If the style's
  fonts lack the video's script (Thai, Japanese…), add a matching font for that script only; see
  REFERENCE.md.
- Keep `prompts/` verbatim. If the project uses Prettier, add `prompts/` (and `src/lib/`) to
  `.prettierignore`.
- If `src/lib/` or `src/style/` are gitignored, a fresh clone cannot build: say so in the README
  and in the Re-render steps.
- Ask before installing packages. Never commit `out/`, `public/maps/`, `public/*.wav`, `public/*.mp3`, or `.env`.
