# Code motion: Remotion shell

The shell is the same for every video and every style. Create these files once. Versions were
current when written; use what the repo already pins if it has them.

```text
<video-app>/
  package.json
  tsconfig.json
  .gitignore
  scripts/render.ts          # bun run render <id>: WAV -> MP4 -> -14 LUFS polish (--aspect, --hook, --lang, --audio, --loop)
  scripts/stills.ts          # bun run stills <id> <t1> <t2>...: PNGs for storyboards and checks
  scripts/lint-stills.ts     # bun run lint-stills <id>: automated text-bounds, safe-zone & caption-overlap check
  scripts/thumbnail.ts       # bun run thumbnail <id>: 16:9 YouTube thumb & 9:16 profile-grid-safe cover
  scripts/inkbox.ts          # optional: ink bounding-box check on stills (see Checks)
  scripts/voiceover.ts       # bun run voiceover <id>: Edge / ElevenLabs / Paxa Labs (+ multi-speaker cast & effects)
  scripts/voiceover-beats.ts # bun run voiceover-beats <id>: variant/hook/lang TTS + word-timed captions JSON + .srt
  scripts/captions.ts        # bun run captions <id>: rebuild captions JSON + .srt from cached beat clips
  scripts/music.ts           # bun run music <id>: procedural, ACE-Step 1.5, Gemini Lyria, or ElevenLabs Music
  scripts/audio-polish.ts    # -14 LUFS broadcast loudnorm + optional seamless loop micro-fades
  scripts/variants.ts        # bun run variants <id>: batch hook × language × aspect ratio rendering
  scripts/social.ts          # bun run social <id>: export .social.json + YouTube chapters
  scripts/generate-project.ts # bun run generate: scaffold explainer or commercial ad project
  scripts/pipeline.ts        # bun run pipeline: stateful end-to-end Topic -> Render -> Multi-Platform Submit
  scripts/mapcast.ts         # bun run mapcast <id>: maps.json -> public/maps/<id>/*
  scripts/schedule-social.ts # bun run schedule: 6-platform (yt,ig,fb,tt,x,li) upload/optimal UTC scheduling
  src/index.ts               # registerRoot
  src/config.ts              # default size, ASPECT_PRESETS, 60 fps, 13 OFL fonts, logo, BRAND
  src/Root.tsx               # video, audio, and thumbnail compositions
  src/VideoCanvas.tsx        # canvas renderer, mapcast clips, KineticCaptions, creator & brand overlays
  src/KineticCaptions.tsx    # word-timed spring captions (6 themes)
  src/ThumbnailCanvas.tsx    # dedicated thumbnail & 9:16 cover canvas
  src/videos/index.ts        # imports lib, 19 styles, canonical videos & optional local projects/index.ts
  src/videos/<id>/timing.js  # shared timing table read by visuals.js and score.js
  src/videos/<id>/visuals.js # window.VIDEOS[id] = { draw, duration, ... }
  src/videos/<id>/score.js   # window.VIDEOS[id].score = (k, variant) => ...
  src/videos/<id>/narration.json # optional: voiceover text, hooks, chapters, cast
  src/videos/<id>/music.json     # optional: background music spec for bun run music
  src/videos/<id>/maps.json      # optional: mapcast scene definitions per beat/clip
  src/lib/                   # harness, sound, sfx, layout, adKit, world-atlas, map, clips, aiPlatform,
                             # brandOverlay, creatorOverlay, thumbnailOverlay
  src/style/                 # 19 style projection engines + registry.js (STYLE_CATALOG)
  prompts/<style>.md         # style prompts
  public/fonts/              # 13 self-hosted OFL font families + fonts.css
  public/logo.svg            # optional
  public/<id>-voice.mp3      # optional voiceover audio (build output, gitignored)
  public/<id>-captions.json  # optional word-timed captions (build output, gitignored)
  public/<id>-music.mp3      # optional background music (build output, gitignored)
  public/maps/<id>/          # optional mapcast clips/stills (build output, gitignored)
  public/<id>.wav            # synthesized audio score (build output, gitignored)
  out/<id>.mp4               # rendered MP4 video (build output, gitignored)
```

## package.json

```json
{
  "name": "video",
  "private": true,
  "scripts": {
    "studio": "remotion studio src/index.ts",
    "ui": "bun run ../../studio/server.ts",
    "render": "bun scripts/render.ts",
    "stills": "bun scripts/stills.ts",
    "thumbnail": "bun scripts/thumbnail.ts",
    "voiceover": "bun scripts/voiceover.ts",
    "voiceover-beats": "bun scripts/voiceover-beats.ts",
    "music": "bun scripts/music.ts",
    "captions": "bun scripts/captions.ts",
    "variants": "bun scripts/variants.ts",
    "lint-stills": "bun scripts/lint-stills.ts",
    "social": "bun scripts/social.ts",
    "generate": "bun scripts/generate-project.ts",
    "pipeline": "bun scripts/pipeline.ts",
    "mapcast": "bun scripts/mapcast.ts",
    "inkbox": "bun scripts/inkbox.ts",
    "setup-style": "bun scripts/setup-style.ts",
    "upload:yt": "bun scripts/upload-youtube.ts",
    "upload:ig": "bun scripts/upload-instagram.ts",
    "upload:fb": "bun scripts/upload-facebook.ts",
    "upload:tt": "bun scripts/upload-tiktok.ts",
    "upload:x": "bun scripts/upload-x.ts",
    "upload:li": "bun scripts/upload-linkedin.ts",
    "schedule": "bun scripts/schedule-social.ts",
    "typecheck": "bunx tsc --noEmit",
    "test": "bun test",
    "verify": "bun scripts/verify.ts"
  },
  "dependencies": {
    "@remotion/bundler": "4.0.530",
    "@remotion/cli": "4.0.530",
    "@remotion/renderer": "4.0.530",
    "msedge-tts": "^2.1.0",
    "react": "19.2.7",
    "react-dom": "19.2.7",
    "remotion": "4.0.530"
  }
}
```

## tsconfig.json

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "jsx": "react-jsx",
    "strict": true,
    "allowJs": true,
    "skipLibCheck": true,
    "noEmit": true,
    "types": ["bun"]
  },
  "include": ["src", "scripts"]
}
```

## .gitignore

```text
node_modules/
out/
*.mp4
*.wav
*.mp3
*.webm
*.mov
.remotion/
.env
.env.*
```

`.env` holds `ELEVENLABS_API_KEY` for narration (see Voiceover narration below). Keep both `.env`
lines even in a video with no voiceover, so a key added later is never committed.

Some repos also gitignore `src/lib/` and `src/style/` (third-party style files copied from the
prompt, as in `examples/tutorial`). Then a fresh clone cannot build until someone copies them in
again from `prompts/<style>.md`: say so in the video app's README, and list that step under
Re-render. If the style's licence allows it, committing them is simpler.

`msedge-tts` and ElevenLabs support in the `voiceover` script are only needed for narration; leave them out otherwise. All generated media outputs (`out/`, `public/*.wav`, `public/*.mp3`) are build artifacts and excluded from git.

## src/index.ts

```ts
import { registerRoot } from "remotion"
import { Root } from "./Root"

registerRoot(Root)
```

## src/config.ts

```ts
export const FPS = 60 // default (60 fps for smooth, high-fidelity motion)
export const WIDTH = 1280
export const HEIGHT = 720
export const SAMPLE_RATE = 48000
// Every weight the videos use; rendering waits for each one.
export const FONT_SPECS = ['800 84px "Noto Sans"', '600 28px "Noto Sans"', '400 18px "Noto Sans"']
// Text that covers the scripts on screen, so the right font files load.
export const FONT_SAMPLE = "AaZz09 © ติดตั้งอนุมัติ กดติดตามสงวนลิขสิทธิ์"
// Logo file in public/, or "" for videos without one.
export const LOGO = "logo.svg"
// Automatic copyright watermark + final-4s Subscribe/Follow social CTA (overridable via REMOTION_* in .env)
export const BRAND = {
  enabled: true,
  copyrightOwner: "Your Studio",
  copyrightYear: "2026",
  socialHandle: "@yourchannel",
  platforms: ["YouTube", "TikTok", "Instagram", "Facebook"],
  socialAccounts: [
    { short: "YT", platform: "YouTube", handle: "@yourchannel", url: "https://www.youtube.com/@yourchannel" },
    { short: "TT", platform: "TikTok", handle: "@yourhandle", url: "https://www.tiktok.com/@yourhandle" },
    { short: "IG", platform: "Instagram", handle: "@yourhandle", url: "https://www.instagram.com/yourhandle/" },
    { short: "FB", platform: "Facebook", handle: "yourpage", url: "https://www.facebook.com/yourpage/" },
  ],
  defaultLang: "auto" as const,
  ctaDurationSec: 4.0,
  ctaPosition: "auto" as const,
  aiPlatform: "auto" as const,
  showAiPlatform: true,
}
```

`examples/tutorial/src/config.ts` also exports `ASPECT_PRESETS` (`"16:9"`, `"9:16"`, `"1:1"`) and preloads 13 self-hosted OFL font families (`Archivo Black`, `Fredoka`, `IBM Plex Mono`, `IBM Plex Sans Thai`, `Inter`, `Kanit`, `Mali`, `Oswald`, `Patrick Hand`, `Silkscreen`, `Space Mono`, `Special Elite`, `VT323`).

## src/videos/index.ts

```ts
// Plain browser scripts that publish window globals. Order matters: lib first.
import "../lib/harness.js"
import "../lib/sound.js"
import "./trailer/visuals.js"
import "./trailer/score.js"

type Draw = (ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => void
type OfflineResult = { inter: Float32Array; peak: number; sr: number }

declare global {
  interface Window {
    VIDEOS: Record<
      string,
      {
        draw: Draw
        duration: number
        score?: unknown
        width?: number
        height?: number
        fps?: number
        voice?: string
        music?: string
        musicVolume?: number
        duckVolume?: number
        images?: string[]
        logo?: string
        safeMode?: "organic" | "ad"
        clips?: VideoClip[]
        lang?: "en" | "th"
        brand?: false | VideoBrandOverride
        captions?: boolean
        captionBottom?: number
        captionTheme?: "default" | "neon-tech" | "horror" | "gold-editorial" | "minimal-pill" | "pop-coral"
        highlightWords?: string[]
        presenter?: PresenterConfig
        series?: SeriesConfig
        engagementPrompts?: EngagementPrompt[]
        progressBar?: boolean | ProgressBarConfig
      }
    >
    SOUND: {
      renderOffline: (score: unknown, duration: number, sampleRate: number, opts: object) => Promise<OfflineResult>
    }
    LOGO: HTMLImageElement | null
    LOADED_IMAGES: Record<string, HTMLImageElement>
  }
}

export const VIDEOS = window.VIDEOS
```

Adapt `SOUND.renderOffline` to the sound kit's real API if the style prompt names it differently.

## Video script contract

```js
// src/videos/<id>/visuals.js
;(function () {
  const draw = (ctx, W, H, t) => {
    /* pure function of t */
  }
  window.VIDEOS = window.VIDEOS || {}
  // width, height, fps and voice are optional; see "Several sizes", "Frame rate" and "Voiceover".
  window.VIDEOS["<id>"] = { ...window.VIDEOS["<id>"], draw, duration: 25 }
})()

// src/videos/<id>/score.js
;(function () {
  window.VIDEOS["<id>"].score = (k) => {
    /* k.play / k.tone / k.noise at the same times as visuals.js */
  }
})()
```

## Shared timing table

Keep every event time in one table that both scripts read, so a sound can never drift from its
picture. Load it first in `src/videos/index.ts`.

```js
// src/videos/<id>/timing.js, imported before visuals.js and score.js
;(function () {
  const beats = [
    { id: "cover", start: 0 },
    { id: "problem", items: [0.4, 1.1, 1.8], dur: 3.5 },
    { id: "demo", items: [0.3, 1.6], dur: 4 },
    { id: "cta", items: [0.5], dur: 3 },
  ]
  // Each beat starts when the previous beat's last element has finished, not at a fixed offset.
  let t = 0
  for (const b of beats) {
    b.start = t
    b.at = (b.items || []).map((dt) => b.start + dt) // absolute event times
    t = b.start + (b.dur || 2.5)
  }
  // Insert or lengthen a beat: shift everything after it by the same amount.
  const shift = (fromId, dt) => {
    let on = false
    for (const b of beats) {
      if (b.id === fromId) on = true
      if (on) { b.start += dt; b.at = b.at.map((x) => x + dt) }
    }
  }
  const T = Object.fromEntries(beats.map((b) => [b.id, b]))
  window.TIMING = window.TIMING || {}
  window.TIMING["<id>"] = { beats, T, shift, duration: t }
})()
```

`visuals.js` sets `duration: window.TIMING["<id>"].duration` and draws from `T.demo.at[1]`;
`score.js` plays the matching sound at the same `T.demo.at[1]`. With a scrolling camera (below),
derive each scroll start from the previous beat's last element end, `T.prev.at.at(-1) + hold`, so
inserting an element never leaves the camera moving early. Narration `start` values in
`narration.json` are plain numbers: copy them from the table after any shift.

## src/VideoCanvas.tsx

```tsx
import { useEffect, useRef, useState } from "react"
import { AbsoluteFill, Audio, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig } from "remotion"
import { FONT_SAMPLE, FONT_SPECS, LOGO } from "./config"
import { VIDEOS } from "./videos"

const FONT_CSS = staticFile("fonts/fonts.css")

const loadAssets = async () => {
  if (!document.querySelector(`link[href="${FONT_CSS}"]`)) {
    const link = document.createElement("link")
    link.rel = "stylesheet"
    link.href = FONT_CSS
    document.head.appendChild(link)
    await new Promise((resolve) => link.addEventListener("load", resolve, { once: true }))
  }
  await Promise.all(FONT_SPECS.map((spec) => document.fonts.load(spec, FONT_SAMPLE)))
  if (!LOGO) return
  const logo = new Image()
  logo.src = staticFile(LOGO)
  await logo.decode()
  window.LOGO = logo
}

export const VideoCanvas = ({ id, withAudio, voiceAudio }: { id: string; withAudio: boolean; voiceAudio?: string }) => {
  const frame = useCurrentFrame()
  const { width, height, fps } = useVideoConfig()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [handle] = useState(() => delayRender("Loading fonts and logo"))
  const [ready, setReady] = useState(false)

  useEffect(() => {
    loadAssets().then(() => {
      setReady(true)
      continueRender(handle)
    })
  }, [handle])

  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d")
    if (!ready || !ctx) return
    const video = VIDEOS[id]!
    const t = frame / fps
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, width, height)
    video.draw(ctx, width, height, t)
    // Automatically draws the subtle copyright watermark and final-4s Subscribe & Follow CTA pill.
    drawBrandOverlay(ctx, { id, duration: video.duration, t, width, height, lang: video.lang, brand: video.brand })
  }, [id, frame, fps, ready, width, height])

  return (
    <AbsoluteFill>
      <canvas ref={canvasRef} width={width} height={height} />
      {withAudio ? <Audio src={staticFile(`${id}.wav`)} /> : null}
      {voiceAudio ? <Audio src={staticFile(voiceAudio)} /> : null}
    </AbsoluteFill>
  )
}
```

## src/Root.tsx

The `<id>-audio` composition renders the score inside the browser and hands the PCM back to Node
through `calculateMetadata` props, because Web Audio only exists in the browser.

```tsx
import { Composition } from "remotion"
import { FPS, HEIGHT, SAMPLE_RATE, WIDTH } from "./config"
import { VideoCanvas } from "./VideoCanvas"
import { VIDEOS } from "./videos"

const renderScore = async (id: string) => {
  const video = VIDEOS[id]!
  // With narration, voiceover mode ducks the score under the voice.
  const r = await window.SOUND.renderOffline(video.score, video.duration, SAMPLE_RATE, { voiceover: !!video.voice })
  const norm = r.peak > 0.98 ? 0.98 / r.peak : 1
  const pcm = new Int16Array(r.inter.length)
  for (let i = 0; i < pcm.length; i++) pcm[i] = Math.max(-1, Math.min(1, r.inter[i]! * norm)) * 32767
  const bytes = new Uint8Array(pcm.buffer)
  let bin = ""
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return { pcm: btoa(bin), sampleRate: r.sr }
}

export const Root = () => (
  <>
    {Object.entries(VIDEOS).map(([id, video]) => (
      <div key={id}>
        <Composition
          id={id}
          component={VideoCanvas}
          durationInFrames={Math.round(video.duration * (video.fps ?? FPS))}
          fps={video.fps ?? FPS}
          width={video.width ?? WIDTH}
          height={video.height ?? HEIGHT}
          defaultProps={{ id, withAudio: true, voiceAudio: video.voice }}
        />
        <Composition
          id={`${id}-audio`}
          component={() => null}
          durationInFrames={1}
          fps={FPS}
          width={WIDTH}
          height={HEIGHT}
          defaultProps={{ pcm: "", sampleRate: SAMPLE_RATE }}
          calculateMetadata={async () => ({ props: await renderScore(id) })}
        />
      </div>
    ))}
  </>
)
```

Video ids must match `[a-zA-Z0-9-]+`.

## Several sizes (16:9, 9:16, and 1:1)

Each video can set its own canvas size; `config.ts` WIDTH/HEIGHT is the default. Register the same
drawing and score again under a new id with a portrait (`9:16`) or square (`1:1`) size:

```js
// src/videos/<id>/vertical.js, imported after score.js in src/videos/index.ts
;(function () {
  window.VIDEOS["<id>-vertical"] = { ...window.VIDEOS["<id>"], width: 1080, height: 1920 }
})()

// src/videos/<id>/square.js, imported after score.js in src/videos/index.ts
;(function () {
  window.VIDEOS["<id>-square"] = { ...window.VIDEOS["<id>"], width: 1080, height: 1080 }
})()
```

`draw(ctx, W, H, t)` then receives `1080×1920` (9:16) or `1080×1080` (1:1). Use
`const vp = window.LAYOUT.viewport(W, H)` (`vp.vertical`, `vp.square`, `vp.wide`, `vp.safe`,
`vp.captionBottom`) instead of hardcoding `H > W` so 1:1 square cuts get symmetrical feed safe zones
(`6%` left/right, `7%` top, `12%` bottom, `11%` caption baseline) and centered layouts without
stretching. A quick way to reuse a landscape page: draw it at 2× on an offscreen canvas, then clip
each panel and stack the panels top to bottom for 9:16 (or frame cleanly with balanced margins for
1:1). Redraw title and summary pages natively.
Render with `bun run render <id>-vertical` or `bun run render <id>-square` (or render any responsive
video on demand via `bun run render <id> --aspect 1:1` / `bun run render <id> --square`).

### Native 9:16: one tall page with a scrolling camera

Stacked panels look like a shrunk landscape video. For a portrait-first video, lay the content out
as one tall page 1080 px wide (text at least 48 px, 64 px side margins, nothing important in the
top 220 px or bottom 340 px where phone UI sits), and move a camera down it:

```js
const camY = (t) => {
  // one stop per beat; scroll from stop to stop over `move` seconds, starting after the
  // previous beat's last element (see Shared timing table)
  let y = 0
  for (const s of STOPS) {
    if (t < s.at) break
    y = s.from + (s.y - s.from) * ease(Math.min(1, (t - s.at) / s.move))
  }
  return y
}
ctx.save()
ctx.translate(0, -camY(t))
drawPage(ctx, t) // page coordinates; only draw what is inside [camY, camY + H]
ctx.restore()
drawFurniture(ctx, W, H, t) // fixed logo, progress bar, captions: screen coordinates
```

## Frame rate

`config.ts` FPS (60) is the default, providing smooth motion across all videos.
`draw` still gets `t` in seconds, so nothing else changes. A video can override `fps: 30` in its
registration for smaller file sizes or faster rendering. Make film grain, flicker or other per-frame
noise step on a fixed clock (for example `Math.floor(t * 24)`) so it looks the same at any frame rate.


## scripts/render.ts

```ts
// bun run render <id>: renders the score to public/<id>.wav, then the video to out/<id>.mp4.
import { mkdirSync, unlinkSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { bundle } from "@remotion/bundler"
import { ensureBrowser, openBrowser, renderMedia, selectComposition } from "@remotion/renderer"

const args = process.argv.slice(2)
const id = args.find((a) => !a.startsWith("-"))
if (!id) throw new Error("Usage: bun run render <id> [--audio]")
const audioOnly = args.includes("--audio")

const root = join(import.meta.dir, "..")
const entryPoint = join(root, "src/index.ts")
// A pen-heavy score can take longer than the default 28 s to render offline.
const timeoutInMilliseconds = 10 * 60 * 1000

await ensureBrowser()
const puppeteerInstance = await openBrowser("chrome")
try {
  // symlinkPublicDir keeps public/ live in the throwaway bundle so public/<id>.wav needs no re-bundle.
  const serveUrl = await bundle({ entryPoint, symlinkPublicDir: true })
  const audio = await selectComposition({ serveUrl, id: `${id}-audio`, puppeteerInstance, timeoutInMilliseconds })
  const { pcm, sampleRate } = audio.props as { pcm: string; sampleRate: number }
  const data = Buffer.from(pcm, "base64")
  const header = Buffer.alloc(44)
  header.write("RIFF", 0)
  header.writeUInt32LE(36 + data.length, 4)
  header.write("WAVEfmt ", 8)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20) // PCM
  header.writeUInt16LE(2, 22) // stereo
  header.writeUInt32LE(sampleRate, 24)
  header.writeUInt32LE(sampleRate * 4, 28)
  header.writeUInt16LE(4, 32)
  header.writeUInt16LE(16, 34)
  header.write("data", 36)
  header.writeUInt32LE(data.length, 40)
  const wav = join(root, `public/${id}.wav`)
  try { unlinkSync(wav) } catch {}
  writeFileSync(wav, Buffer.concat([header, data]))
  if (audioOnly) {
    console.log(`Wrote public/${id}.wav`)
    process.exit(0)
  }

  const composition = await selectComposition({ serveUrl, id, puppeteerInstance, timeoutInMilliseconds })
  mkdirSync(join(root, "out"), { recursive: true })
  const outputLocation = join(root, `out/${id}.mp4`)
  await renderMedia({ serveUrl, composition, codec: "h264", outputLocation, puppeteerInstance, timeoutInMilliseconds })
  console.log(`Wrote public/${id}.wav and ${outputLocation}`)
} finally {
  await puppeteerInstance.close({ silent: false })
}
```

This assumes the sound kit returns interleaved stereo (`inter`). If it returns mono, set channels
to 1 and the byte rate and block align to `sampleRate * 2` and `2`.

## scripts/stills.ts

Bundles once and reuses a single headless browser across all timestamps, much faster than one `remotion still` call per frame.

```ts
// bun run stills <id> <t1> <t2> ...: one PNG per time (seconds), for storyboards and checks.
import { mkdirSync } from "node:fs"
import { join } from "node:path"
import { bundle } from "@remotion/bundler"
import { ensureBrowser, openBrowser, renderStill, selectComposition } from "@remotion/renderer"

const [id, ...rawTimes] = process.argv.slice(2).filter((a) => !a.startsWith("-"))
const times = rawTimes.map((t) => ({ label: t, sec: Number(t) }))
if (!id || times.length === 0 || times.some((t) => Number.isNaN(t.sec) || t.sec < 0)) {
  throw new Error("Usage: bun run stills <id> <t1> <t2> ...")
}

const root = join(import.meta.dir, "..")
mkdirSync(join(root, "out"), { recursive: true })
const inputProps = { id, withAudio: false }
const timeoutInMilliseconds = 10 * 60 * 1000 // the default 28 s is too short for heavy scenes
const serveUrl = await bundle({ entryPoint: join(root, "src/index.ts"), symlinkPublicDir: true })
await ensureBrowser()
const puppeteerInstance = await openBrowser("chrome")
try {
  const composition = await selectComposition({ serveUrl, id, inputProps, puppeteerInstance, timeoutInMilliseconds })
  for (const t of times) {
    const frame = Math.min(composition.durationInFrames - 1, Math.round(t.sec * composition.fps))
    const output = join(root, `out/${id}-${t.label}.png`)
    await renderStill({ serveUrl, composition, frame, output, inputProps, puppeteerInstance, timeoutInMilliseconds })
    console.log(output)
  }
} finally {
  await puppeteerInstance.close({ silent: false })
}
```

### Stills without Chrome

`renderStill` needs a browser. On a machine without the Chrome app (CI, a fresh container), open
Remotion's own headless shell once and reuse it; this is also how to turn storyboard panels into
PNGs when you cannot open the storyboard HTML in a browser (register the storyboard as a video and
render one still per beat):

```ts
import { ensureBrowser, openBrowser } from "@remotion/renderer"

await ensureBrowser() // downloads Chrome Headless Shell once if missing
const puppeteerInstance = await openBrowser("chrome")
// ...pass puppeteerInstance to every renderStill call in the loop above...
await puppeteerInstance.close({ silent: false })
```

## Checks

### Ink bounding box per still

Finds the box around everything that is not background, ignoring fixed page furniture (logo,
progress bar, captions), and fails if ink comes closer than the safe margin to an edge. Needs only
`ffmpeg`/`ffprobe`.

```ts
// scripts/inkbox.ts
// bun scripts/inkbox.ts <margin px> <png>... [--ignore x,y,w,h]...
import { execFileSync } from "node:child_process"

const args = process.argv.slice(2)
const ignore: number[][] = []
const files: string[] = []
for (let i = 1; i < args.length; i++) {
  if (args[i] === "--ignore") ignore.push(args[++i].split(",").map(Number))
  else files.push(args[i])
}
const margin = Number(args[0])
let bad = 0
for (const f of files) {
  const [W, H] = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v", "-show_entries", "stream=width,height", "-of", "csv=p=0", f])
    .toString().trim().split(",").map(Number)
  const px = execFileSync("ffmpeg", ["-v", "error", "-i", f, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1 << 28 })
  const bg = [px[0], px[1], px[2]] // top-left pixel is the background
  let x0 = W, y0 = H, x1 = -1, y1 = -1
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (ignore.some(([ix, iy, iw, ih]) => x >= ix && x < ix + iw && y >= iy && y < iy + ih)) continue
      const o = (y * W + x) * 3
      if (Math.abs(px[o] - bg[0]) + Math.abs(px[o + 1] - bg[1]) + Math.abs(px[o + 2] - bg[2]) < 48) continue
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y
    }
  const ok = x1 < 0 || (x0 >= margin && y0 >= margin && x1 < W - margin && y1 < H - margin)
  if (!ok) bad++
  console.log(`${ok ? "ok  " : "FAIL"} ${f} ink ${x0},${y0} → ${x1},${y1} (${W}×${H})`)
}
process.exit(bad ? 1 : 0)
```

```bash
bun run stills <id> 0 3 7 12 18 24
bun scripts/inkbox.ts 64 out/<id>-*.png --ignore 0,1880,1080,40   # e.g. a progress bar
```

Textured or gradient backgrounds defeat the background guess: render a still with the content
hidden and compare against that instead, or raise the threshold.

### Audio levels and gaps

```bash
# Peak and mean of the final mix: max_volume should be between -6 and -1 dB (no clipping),
# mean_volume roughly -20 to -14 dB.
ffmpeg -v info -i out/<id>.mp4 -vn -af volumedetect -f null - 2>&1 | grep -E "max_volume|mean_volume"

# Silent stretches longer than 1 s. Every one should be a planned pause; an unexpected one is a
# sound the kit ignored or a voice clip that failed.
ffmpeg -v info -i out/<id>.mp4 -vn -af silencedetect=noise=-50dB:d=1 -f null - 2>&1 | grep silence_
```

## Remotion Studio

`bun run studio` opens the Studio in the browser (http://localhost:3000): pick the video in the
sidebar, scrub the timeline, and every saved edit to `visuals.js` reloads at once. It plays
`public/<id>.wav`, so run `bun run render <id> --audio` first and again after changing `score.js`.

## Fonts for other scripts

A style's fonts often cover Latin only. For Thai, Japanese, Arabic and so on, pick a font with the
same feel per role (hand-lettered, heavy display, mono) and switch to it only for text in that
script, for example:

```js
const THAI = /[\u0E00-\u0E7F]/
const F = (size, s) => (THAI.test(s) ? `700 ${size}px "Mali"` : `400 ${size}px "Patrick Hand"`)
```

Add those faces to `FONT_SPECS` and a sample of the script to `FONT_SAMPLE` so rendering waits for
them.

### Thai and other clustered scripts

Never animate Thai, Devanagari, Khmer and similar scripts letter by letter: `"น้ำ".slice(0, 2)`
cuts a vowel or tone mark from its base, so marks float, stack on the wrong letter or show as
dotted circles. Draw the whole string every frame and reveal it with a clip:

```js
const reveal = (ctx, s, x, y, p) => {
  // p: 0..1 reveal progress
  const w = ctx.measureText(s).width
  ctx.save()
  ctx.beginPath()
  ctx.rect(x - 4, y - 200, (w + 8) * p, 400) // tall enough for marks above and below
  ctx.clip()
  ctx.fillText(s, x, y)
  ctx.restore()
}
```

If you need per-unit steps (a typewriter sound per character), split into grapheme clusters with
`[...new Intl.Segmenter("th", { granularity: "grapheme" }).segment(s)].map((g) => g.segment)` and
still draw each prefix as one `fillText`. Leave extra line height (about 1.5×) for marks above and
below the line.

## Self-hosting fonts

Fetch the Google Fonts CSS with a browser User-Agent so it returns woff2, download the files for
the subsets you need into `public/fonts/`, and rewrite the `url(...)` entries to the local file
names in `public/fonts/fonts.css`. Keep the font's licence (most Google Fonts are SIL OFL 1.1,
which allows this).

## Voiceover narration (optional)

Spoken narration is generated once into `public/<id>-voice.mp3` and played over the score.
Edge TTS (free, no key) is tried first. If Edge fails (it has refused connections from
`msedge-tts` 2.1.0) and `ELEVENLABS_API_KEY` is set, the script redoes every beat with ElevenLabs.
Needs `ffmpeg` and `ffprobe` on the PATH.

Generate **one clip per beat** and place each at its beat's start time. One long clip for the whole
video drifts out of sync with the scenes, and if it is longer than the video the end is cut off.

1. Write `src/videos/<id>/narration.json` with the approved transcript:

   ```json
   {
     "voice": "en-GB-RyanNeural",
     "rate": "+0%",
     "gap": 0.4,
     "duration": 90,
     "beats": [
       { "start": 0.6, "text": "First beat's narration." },
       { "start": 9.4, "text": "Second beat's narration." }
     ],
     "elevenlabs": { "voice": "<voice-id>", "model": "eleven_multilingual_v2" }
   }
   ```

   - `voice`: the Edge voice. Always name it explicitly (see the table below).
   - `rate`: Edge speaking rate (`"+10%"`, `"-5%"`). Prefer shortening text over going above +15%.
   - `gap`: seconds of silence required before the next beat starts.
   - `start`: a little after the scene cut (about 0.4–0.6 s) so the picture lands first.
   - `elevenlabs` (optional): the fallback voice, used only when `ELEVENLABS_API_KEY` is set and
     Edge fails, or with `--engine elevenlabs`. `voice` is a voice ID; `model` defaults to
     `eleven_multilingual_v2`. Fill it in whenever the key is set, so a fallback uses a voice
     the storyboard named.
   - Budget: English Edge voices speak about 2.1–2.5 words per second at `+0%`, so a 10 s beat
     holds about 20 words. Thai runs at roughly 4–5 syllables per second. Check with a test run.
2. Run `bun run voiceover <id>`. It prints where each clip ends and exits with code 2 if any clip
   runs into the next beat. Shorten that beat's text (or nudge `rate`) and run it again.
3. Add `voice: "<id>-voice.mp3"` to the video's registration in `visuals.js`. Remotion mixes it
   over `<id>.wav` in Studio and in the MP4. Keep the score quieter under speech.

### Picking a voice

Edge TTS voices that suit narration (from the `msedge-tts` voice list):

| Style                          | Edge voice                                        |
| ------------------------------ | ------------------------------------------------- |
| Documentary, authoritative     | `en-US-ChristopherNeural` (M), `en-GB-RyanNeural` (M), `en-GB-SoniaNeural` (F) |
| News, confident                | `en-US-GuyNeural` (M), `en-US-AriaNeural` (F), `en-US-MichelleNeural` (F) |
| Warm, conversational product   | `en-US-AndrewNeural` (M), `en-US-AvaNeural` (F), `en-US-EmmaNeural` (F) |
| Casual, social clip            | `en-US-BrianNeural` (M), `en-US-RogerNeural` (M, lively), `en-US-JennyNeural` (F) |
| Thai                           | `th-TH-NiwatNeural` (M), `th-TH-PremwadeeNeural` (F) |

ElevenLabs models for this offline, per-beat generation:

| Model                    | Use it for                                                                 |
| ------------------------ | -------------------------------------------------------------------------- |
| `eleven_multilingual_v2` | Default. Stable, natural long-form narration in its 29 languages. **No Thai.** |
| `eleven_v3`              | Most expressive delivery, and needed for Thai and other languages v2 lacks. Check each clip: it varies more between runs. |
| `eleven_flash_v2_5`      | Not needed here; its advantage is low latency for real-time use.           |

ElevenLabs limits:

- **Library voices need a paid plan.** On the free plan the API returns 402
  `paid_plan_required` for a voice added from the Voice Library. Premade voices (the default
  voices every account has) work on the free plan.
- **Thai needs `eleven_v3`.** Its clip lengths change between runs, so a re-run can overrun a beat
  slot that fit before. Run `bun run voiceover <id>` again after any re-generation and check the
  slot report, and leave Thai beats some slack.
- **Keep the key in `.env`.** Put `ELEVENLABS_API_KEY=...` in `.env` at the video app's root; Bun
  loads it by itself, so no `dotenv` is needed. The shell's `.gitignore` ignores `.env` and
  `.env.*`. Never print, log, or commit the key, and never paste it into `narration.json`.

### scripts/voiceover.ts

`examples/tutorial/scripts/voiceover.ts` adds content-hash beat caching (`--force` to regenerate all beats), optional `--captions` WordBoundary JSON output, and concrete file copies into `public/` alongside `projects/<id>/` resolution. Minimal single-project version:

```ts
// bun run voiceover <id>: one TTS clip per beat, each placed at its beat start, mixed into
// public/<id>-voice.mp3 trimmed to the video length. Narration can't drift or run past the end.
//
// Reads src/videos/<id>/narration.json:
//   { voice, rate?, gap?, duration, beats: [{ start, text }], elevenlabs?: { voice, model? } }
//
// Tries Edge TTS first (free, no key) with `voice` (an Edge voice name such as "th-TH-PremwadeeNeural").
// If Edge fails and ELEVENLABS_API_KEY is set, it regenerates every beat with ElevenLabs, so the
// video keeps one voice, using `elevenlabs.voice` (a voice ID) and `elevenlabs.model` (default
// eleven_multilingual_v2; use eleven_v3 for Thai and other languages multilingual_v2 does not cover).
// Flags override the file: --engine edge|elevenlabs (one engine, no fallback), --voice, --model.
import { execFileSync } from "node:child_process"
import { createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts"

const args = process.argv.slice(2)
const id = args[0]
if (!id || id.startsWith("-")) {
  console.log("Usage: bun run voiceover <id> [--engine edge|elevenlabs] [--voice <name or id>] [--model <elevenlabs model>]")
  process.exit(1)
}
const getArg = (flag: string) => {
  const i = args.indexOf(flag)
  return i !== -1 ? args[i + 1] : undefined
}

const root = join(import.meta.dir, "..")
const specPath = join(root, `src/videos/${id}/narration.json`)
if (!existsSync(specPath)) throw new Error(`Missing ${specPath}`)
const spec = JSON.parse(readFileSync(specPath, "utf8")) as {
  voice?: string // Edge TTS voice name
  rate?: string // Edge TTS speaking rate, e.g. "+10%"
  gap?: number // seconds a clip must end before the next clip starts (default 0.4)
  duration: number
  beats: { start: number; text: string }[]
  elevenlabs?: { voice?: string; model?: string }
}
const gap = spec.gap ?? 0.4

const forced = getArg("--engine")
const hasKey = Boolean(process.env.ELEVENLABS_API_KEY)
if (forced === "elevenlabs" && !hasKey) throw new Error("ELEVENLABS_API_KEY is not set")
let engine = forced ?? "edge"
// --voice names a voice for the first engine only; a fallback uses the file's elevenlabs.voice.
const voiceFor = (e: string, flag?: string) =>
  flag ?? (e === "elevenlabs" ? spec.elevenlabs?.voice ?? "21m00Tcm4TlvDq8ikWAM" : spec.voice ?? "en-US-AriaNeural")
let voice = voiceFor(engine, getArg("--voice"))
const model = getArg("--model") ?? spec.elevenlabs?.model ?? "eleven_multilingual_v2"
const workDir = join(root, `out/voice-${id}`)
mkdirSync(workDir, { recursive: true })
mkdirSync(join(root, "public"), { recursive: true })

const probe = (file: string) =>
  Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]).toString().trim())

async function edgeClip(text: string, out: string) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const tts = new MsEdgeTTS()
      await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3)
      const { audioStream } = tts.toStream(text, spec.rate ? { rate: spec.rate } : undefined)
      const file = createWriteStream(out)
      // msedge-tts 2.1.0 raises "Expected 101 status code" from a WebSocket error event that
      // no stream listener sees, so catch it as an uncaught exception while the clip is pending.
      await new Promise<void>((resolve, reject) => {
        const onUncaught = (err: Error) => reject(err)
        process.once("uncaughtException", onUncaught)
        const cleanup = () => {
          process.off("uncaughtException", onUncaught)
          tts.close?.()
        }
        audioStream.pipe(file)
        file.on("finish", () => { cleanup(); resolve() })
        file.on("error", (err) => { cleanup(); reject(err) })
        audioStream.on("error", (err) => { cleanup(); reject(err) })
      })
      if (probe(out) > 0.35) return
      throw new Error("empty clip")
    } catch (err) {
      if (attempt === 4) throw err
      await new Promise((r) => setTimeout(r, 1500))
    }
  }
}

async function elevenClip(text: string, out: string) {
  // eleven_v3 only accepts stability 0, 0.5 or 1.
  const voice_settings = model === "eleven_v3" ? { stability: 0.5 } : { stability: 0.55, similarity_boost: 0.8 }
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}`, {
    method: "POST",
    headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY!, "Content-Type": "application/json", Accept: "audio/mpeg" },
    body: JSON.stringify({ text, model_id: model, voice_settings }),
  })
  if (res.status === 402) {
    // Library voices need a paid plan; premade voices work on the free plan.
    throw new Error(`ElevenLabs 402 (voice ${voice} needs a paid plan, pick a premade voice): ${await res.text()}`)
  }
  if (!res.ok) throw new Error(`ElevenLabs ${res.status}: ${await res.text()}`)
  writeFileSync(out, Buffer.from(await res.arrayBuffer()))
}

async function makeClips() {
  console.log(`[voiceover] ${id}: ${spec.beats.length} beats, engine=${engine}, voice=${voice}${engine === "elevenlabs" ? `, model=${model}` : ""}`)
  const clips: { file: string; start: number }[] = []
  let overruns = 0
  for (const [i, beat] of spec.beats.entries()) {
    const file = join(workDir, `beat-${String(i + 1).padStart(2, "0")}.mp3`)
    if (engine === "elevenlabs") await elevenClip(beat.text, file)
    else {
      try {
        await edgeClip(beat.text, file)
      } catch (err) {
        throw new Error(`beat ${i + 1} after 4 attempts: ${err instanceof Error ? err.message : err}`)
      }
    }
    const len = probe(file)
    const slotEnd = (spec.beats[i + 1]?.start ?? spec.duration) - gap
    const slot = slotEnd - beat.start
    const flag = len > slot ? "  OVERRUNS SLOT" : ""
    if (len > slot) overruns++
    console.log(`  beat ${i + 1}: ${beat.start.toFixed(1)}s -> ends ${(beat.start + len).toFixed(2)}s (clip ${len.toFixed(2)}s / slot ${slot.toFixed(2)}s)${flag}`)
    clips.push({ file, start: beat.start })
  }
  return { clips, overruns }
}

let result: Awaited<ReturnType<typeof makeClips>>
try {
  result = await makeClips()
} catch (err) {
  if (engine !== "edge") throw err
  console.error(`[voiceover] Edge TTS failed on ${err instanceof Error ? err.message : err}`)
  if (forced || !hasKey) {
    console.error("[voiceover] Edge TTS may be refusing the connection. Retry later, or set ELEVENLABS_API_KEY in .env.")
    process.exit(1)
  }
  // Redo every beat so the whole video uses one voice.
  console.error("[voiceover] Falling back to ElevenLabs for every beat.")
  engine = "elevenlabs"
  voice = voiceFor(engine)
  result = await makeClips()
}
const { clips, overruns } = result

// Place every clip at its start time, mix (no level normalisation), and trim to the video length.
const inputs = clips.flatMap((c) => ["-i", c.file])
const delays = clips.map((c, i) => `[${i}:a]adelay=${Math.round(c.start * 1000)}:all=1[a${i}]`).join(";")
const mix = `${clips.map((_, i) => `[a${i}]`).join("")}amix=inputs=${clips.length}:normalize=0,apad,atrim=0:${spec.duration}[out]`
const output = join(root, `public/${id}-voice.mp3`)
execFileSync("ffmpeg", ["-y", "-v", "error", ...inputs, "-filter_complex", `${delays};${mix}`, "-map", "[out]", "-ar", "48000", "-b:a", "128k", output])
console.log(`Wrote ${output} (${probe(output).toFixed(2)}s)`)
if (overruns) {
  console.error(`${overruns} clip(s) run longer than their slot. Shorten that text or move the next beat's start.`)
  process.exit(2)
}
process.exit(0)
```

## Animated satellite & choropleth maps (`mapcast`)

For 100% offline vector cartography, great-circle shipping/flight routes, and custom beat-level
Canvas animations, use the built-in `window.MAP` + `window.DOC_MAP` engine (`prompts/editorial-map.md`).
When a video needs **real satellite imagery** (`satellite` / `sentinel` / `bluemarble`), **4,500
states/provinces**, **flag fills**, **official disputed-border POVs**, **choropleth data maps**,
or a **WebGL 3D Earth globe dive**, pair `code-motion` with
[mapcast](https://github.com/21prnv/mapcast) (`prompts/satellite-mapcast.md`):

1. **Declare scenes in `maps.json`** (tracked in git alongside `visuals.js` / `narration.json`;
   use `maps-vertical.json` or `maps-square.json` when a `-vertical` or `-square` cut needs different framing):

   ```json
   {
     "defaults": { "width": 1280, "height": 720, "fps": 60, "basemap": "satellite" },
     "clips": [
       {
         "name": "globe-india",
         "format": "mp4",
         "from": 0,
         "duration": 6,
         "scene": {
           "camera": "globe",
           "highlights": [{ "country": "India", "style": "flag", "label": "INDIA" }]
         }
       },
       {
         "name": "gdp-still",
         "format": "png",
         "at": 4.5,
         "scene": {
           "data": {
             "title": "GDP (trillion US$)",
             "prefix": "$",
             "unit": "T",
             "scheme": "heat",
             "values": { "India": 3.9, "China": 18.7, "Japan": 4.1 }
           }
         }
       }
     ]
   }
   ```

2. **Render map assets** (cached by content hash; skips unchanged clips unless `--force`):

   ```bash
   bun run mapcast <id>              # renders public/maps/<id>/<name>.<ext>
   bun run mapcast <id> --dry-run    # validate maps.json and preview resolved scenes
   bun run mapcast <id> --only globe-india --force
   ```

   Runs `npx -y mapcast render - -o <path>` (or a local checkout via `MAPCAST_BIN=/path/to/bin/mapcast.js`
   or `--bin`). First run downloads map borders (~40 MB, cached in `~/.cache/mapcast`) and Playwright
   headless Chromium (~100 MB).

3. **Composite in `visuals.js` + `VideoCanvas.tsx`:**
   - **Animated MP4 clips behind Canvas overlays:** add `clips` to `window.VIDEOS[<id>]`:

     ```js
     window.VIDEOS['my-map-story'] = {
       duration: 24,
       clips: [
         { src: 'maps/my-map-story/globe-india.mp4', from: 0, duration: 6, fadeIn: 0.3, fadeOut: 0.4 },
       ],
       images: ['maps/my-map-story/gdp-still.png'],
       brand: {
         attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
       },
       draw(ctx, W, H, t) {
         // VideoCanvas clears the canvas each frame and paints it above OffthreadVideo clips.
         // Leave background transparent on clip beats and draw only HUD cards, captions, or routes.
       },
     }
     ```

   - **Satellite attribution:** `bun run mapcast <id>` prints the exact `credit:` line returned by
     `mapcast`. Pass it via `brand: { attribution: "..." }` on `window.VIDEOS[<id>]` so
     `drawBrandOverlay` renders a matching attribution pill (bottom-left in 16:9 and 1:1, top-left in 9:16).
   - **MCP interactive preview (optional):** agents can also attach `npx -y mapcast mcp`
     (`render_map`, `preview_map`) while storyboarding before committing the final scenes to
     `maps.json`.

## Automatic copyright & social CTA overlay

`src/VideoCanvas.tsx` automatically calls `drawBrandOverlay(ctx, ...)` from `src/lib/brandOverlay.ts`
after `video.draw(ctx, width, height, t)` on every rendered video:

- **Subtle copyright watermark** throughout the video (bottom-right in 16:9 and 1:1, top-right in 9:16), drawn
  as a frosted translucent pill so it stays legible on both dark and light visual styles.
- **Animated Subscribe & Follow pill** in the final `ctaDurationSec` seconds (default `4.0 s`, no
  change to video duration or audio sync), featuring a vector play badge, social handle + platforms,
  and a gently ringing vector notification bell (top-right in 16:9, top-center in 9:16 and 1:1).
- **Adaptive language:** reads `video.brand.lang` → `video.lang` → `BRAND.defaultLang` (`auto` detects
  Thai vs English). Set `lang: 'th'` or `lang: 'en'` on `window.VIDEOS[<id>]` whenever registering a
  video.
- **Build with AI Platform logo & hashtag badge:** automatically detects the active AI platform
  via `src/lib/aiPlatform.ts` (explicit override → `REMOTION_AI_PLATFORM` / `AI_PLATFORM` →
  active agent/IDE env such as Antigravity / Gemini CLI → `#buildwithgemini`, Claude Code →
  `#buildwithclaude`, OpenAI Codex → `#buildwithcodex`, Cursor → `#buildwithcursor`, Windsurf →
  `#buildwithwindsurf`, GitHub Copilot → `#buildwithcopilot` → skill path hints → LLM provider)
  and draws its crisp deterministic Canvas 2D vector logo + `#buildwith<platform>` pill
  (bottom-left in 16:9 and 1:1, top-left in 9:16; automatically steps aside if map `attribution`
  is also present). Pass `--ai-platform <id|auto|none>` to `render`, `stills`, `thumbnail`,
  `social`, or `generate`, or set `REMOTION_AI_PLATFORM` / `REMOTION_SHOW_AI_PLATFORM=false` in
  `.env`.
- **Global defaults:** edit `BRAND` in `src/config.ts` or set `REMOTION_COPYRIGHT_OWNER`,
  `REMOTION_COPYRIGHT_YEAR`, `REMOTION_SOCIAL_HANDLE`, `REMOTION_SOCIAL_PLATFORMS`,
  `REMOTION_BRAND_LANG`, `REMOTION_CTA_DURATION`, `REMOTION_CTA_POSITION`, `REMOTION_AI_PLATFORM`,
  and `REMOTION_SHOW_AI_PLATFORM` in `.env`.
- **Per-video overrides:** pass `brand: { copyrightOwner, socialHandle, ctaHeadline, ctaPosition, ctaDurationSec, showCopyright, showCta, aiPlatform, showAiPlatform }`
  on `window.VIDEOS[<id>]` (or `brand: false` to opt out for special test fixtures).
- **Social uploads:** `loadSocialConfig()` in `scripts/social-utils.ts` and `scripts/social.ts`
  automatically append a matching Subscribe/Follow CTA, copyright line, and detected
  `#buildwith<platform>` hashtag/tag (e.g. `#buildwithgemini`, `#buildwithclaude`) to YouTube,
  Instagram, TikTok, Facebook, X (within 280 chars), and LinkedIn copy when not already present.

## Background music generation (`lib/sound.js` & `scripts/music.ts`)

Every video can layer background music alongside `score.js` (`k.sfx`) and `voice` in two ways:

1. **In-score procedural beds (`src/lib/sound.js`):** call `k.music(preset, t0, t1, opts)` directly inside `score.js`.
   - **9 deterministic presets:** `pad`, `pulse`, `chip`, `lofi`, `tech`, `noir`, `doc`, `cinematic`, `upbeat`.
   - **Voiceover mode:** by default `k.music` drops in `{ voiceover: true }` mode. Pass `{ underVoice: true, voGain: 0.32 }` to keep a subtle ducked procedural bed underneath narration.
2. **Standalone ducked music track (`bun run music <id>`):** generates `public/<id>-music.mp3` (and copies to `projects/<id>/`), trimmed/looped via `ffmpeg` to exact duration (auto-inferred from `narration.json` or `timing.js`) and normalized to `-18 LUFS` so `VideoCanvas.tsx` can apply word-level speech ducking (`musicVolume`, `duckVolume`).
   - **Providers:**
     - `procedural` *(free, offline, <1 s)*: renders any of the 9 `lib/sound.js` presets to stereo MP3 via `scripts/music-synth.ts`.
     - `acestep` *(free, commercial-safe local AI)*: talks to a local ACE-Step 1.5 REST server (`bash scripts/setup-acestep.sh --start` on port `8001`).
     - `acestep-hf` *(free, cloud ZeroGPU)*: calls a Hugging Face ACE-Step Gradio Space (`ACESTEP_HF_SPACE`).
     - `lyria` *(paid)*: Google Gemini API `lyria-3.5` / `lyria-3-clip-preview` (`GEMINI_API_KEY` or `gemini-api` CLI).
     - `elevenlabs` *(paid)*: ElevenLabs Music API (`ELEVENLABS_API_KEY`, exact `music_length_ms`, `force_instrumental`).
     - `auto` *(default)*: local `acestep` (if `:8001/health` responds) → `acestep-hf` (if `ACESTEP_HF_SPACE` set) → `lyria` → `elevenlabs` → `procedural`.
   - **Wire into `visuals.js`:** set `music: "<id>-music.mp3"`, `musicVolume: 0.42`, `duckVolume: 0.14` on `window.VIDEOS[<id>]`.

## Responsive layout, micro-SFX, captions & variants

- **Responsive Safe Zones (`src/lib/layout.js` / `window.LAYOUT`):** call `const vp = LAYOUT.viewport(W, H)` (or `LAYOUT.viewport(W, H, { mode: "ad" })` for paid-ad safe zones `AD_ZONES`, which keep the bottom 30% clear on 9:16 for TikTok/Reels Shop Now bars). Gives `vp.vertical`, `vp.square`, `vp.wide`, `vp.aspect`, `vp.scale`, `vp.safe` (`left`, `top`, `right`, `bottom`, `w`, `h`, `cx`, `cy`), and `vp.captionBottom`, plus `LAYOUT.wrap(ctx, text, maxW)`, `LAYOUT.textBlock(...)`, and `LAYOUT.strings(table, lang)` (Thai/CJK-safe via `Intl.Segmenter`).
- **Procedural Micro-SFX (`src/lib/sfx.js` / `k.sfx`):** `Root.tsx` attaches `k.sfx = window.SFX(k)` to every score:
  - `k.sfx.pop(t, { f, gain, pan })` — item appearance
  - `k.sfx.click(t, { f, gain, pan })` — typing / ticking counters
  - `k.sfx.whoosh(t, { dur, dir: "up"|"down", gain, pan })` — camera moves & cuts
  - `k.sfx.subDrop(t, { dur, gain })` — big reveals & stats
  - `k.sfx.riser(t, { dur, gain, f0, f1 })` — tension crescendo into a payoff
- **Word-Timed Kinetic Captions (`src/KineticCaptions.tsx` + `voiceover-beats.ts` + `captions.ts`):**
  - Run `bun run voiceover-beats <id> [--hook <id>] [--lang <code>] [--engine edge|elevenlabs|say]` to synthesize beats and write word-level `public/<id>[-<variant>]-captions.json` + native `.srt`. Use `bun run captions <id> [--estimate]` to rebuild captions without re-calling TTS.
  - Configure per video via `captions: boolean`, `captionBottom: number`, `captionTheme` (`default`, `neon-tech`, `horror`, `gold-editorial`, `minimal-pill`, `pop-coral`), and `highlightWords: string[]`.
- **Multi-Variant Batch Rendering (`scripts/variants.ts` & `scripts/social.ts`):**
  - Define `hooks: [{ id, text }]` and beat `chapter` titles in `narration.json`, plus translations in `narration-<lang>.json`.
  - Run `bun run variants <id> --hooks all --langs en,th --aspects all` to render every hook × language × aspect ratio combination, and `bun run social <id>` to export `.social.json` with validated YouTube chapters.
- **Automated Still Linting (`scripts/lint-stills.ts`) & Audio Polish (`scripts/audio-polish.ts`):**
  - `bun run lint-stills <id> [--aspect 16:9|9:16|1:1] [--hook <id>] [--lang <code>]` instruments `ctx.fillText`/`ctx.strokeText`, checks canvas clipping (error), safe-zone overflow (warning), and caption-overlay overlap (warning), and writes a contact sheet + `report.json`.
  - `bun run render` automatically runs `audio-polish.ts` (`-14 LUFS`, `-1.5 dBTP`, `LRA 11`, `-movflags +faststart`); pass `--loop` for seamless loop micro-fades, `--lufs <n>`, or `--no-normalize`.

## Creator Growth Overlays, Thumbnails & Commercial Ad Kit

- **Creator Growth Overlays (`src/lib/creatorOverlay.ts`):** configure directly on `window.VIDEOS[<id>]`:
  - `presenter`: foreground talking-head `videoSrc` PiP or audio-reactive circular `image` avatar pulsing to speech activity (`computeSpeechActivity`, which also drives BGM ducking).
  - `series`: `{ name, episode, total, nextTitle, cliffhangerSec }` renders a corner episode badge (`EP. 01 / 05`) and final cliffhanger card (auto-hides top-left badge on portrait when top-center Brand CTA is active).
  - `engagementPrompts`: timed `comment` / `save` / `poll` / `like` / `follow` cards.
  - `progressBar`: retention progress bar with optional beat `markers`.
- **Dedicated Thumbnails (`src/ThumbnailCanvas.tsx` + `scripts/thumbnail.ts`):**
  - `bun run thumbnail <id> [--title "..."] [--badge "..."] [--at <sec>] [--aspect 16:9|9:16|1:1|all] [--theme neon-cyan|bold-yellow|horror-red|editorial-gold|clean-light] [--variants] [--safe-grid]` keeps 9:16 cover headlines inside the center 1:1 / 4:5 TikTok & Instagram profile-grid safe zone.
- **Commercial & Performance Ad Kit (`src/lib/adKit.js` / `window.ADKIT`):**
  - Deterministic Canvas 2D ad helpers: `ADKIT.packshot`, `ADKIT.priceSlash`, `ADKIT.promoBadge`, `ADKIT.promoCode`, `ADKIT.reviewCard`, `ADKIT.beforeAfter`, `ADKIT.countdownBar`, `ADKIT.endCard`, and Thai+EN `ADKIT.fontFor` (uses `IBM Plex Sans Thai` + `Kanit` + `Inter`).
  - Pair with `safeMode: "ad"`, per-video `logo`, and `brand: { ctaStyle: "commercial", ctaHeadline, ctaButtonLabel, ctaUrl, ctaAccent }`.
- **Multi-Speaker & Paxa Labs Voiceover (`scripts/voiceover.ts`):**
  - In addition to Edge TTS and ElevenLabs, `voiceover.ts` supports `--engine paxa` (`PAXALABS_API_KEY` for native Thai/Isan/multilingual voices), multi-speaker `cast` maps in `narration.json`, and per-beat `effect` (`ghost`, `whisper`, `phone`, `echo`).

## Autonomous Generation, Pipeline & Studio UI

- **Project Generator (`bun run generate`):** `bun run generate --topic "<topic>" [--format explainer|ad] [--style <style>] [--lang en|th] [--provider auto|gemini|anthropic|openai|template]` creates `timing.js`, `narration.json`, `visuals.js`, `score.js`, and `social.json` in `projects/<id>/` and registers it in `projects/index.ts`.
- **End-to-End Pipeline (`bun run pipeline`):** stateful orchestrator (`projects/.pipeline-state.json`) running Generate → Voiceover & Captions → `lint-stills` → Render → Thumbnail → Safe-Mode Submit across `yt`, `ig`, `fb`, `tt`, `x`, `li` with optimal peak UTC scheduling (`--schedule auto --audience auto|global|th|us|eu`).
- **Code Motion Studio UI (`bun run ui`):** local web dashboard at `http://127.0.0.1:4310` (`studio/server.ts`) featuring a 4-column Kanban Pipeline Board, Project Drawer with live CLI job runner & QA checklist, Performance Analytics with YouTube channel sync, and an AI Growth Lab Advisor.

Bun may print an "unexpected-response" warning from the Edge connection; the retry loop handles it.
