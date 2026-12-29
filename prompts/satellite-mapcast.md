I want a narrated documentary or explainer video combining animated satellite/paper/data map clips rendered with [mapcast](https://github.com/21prnv/mapcast) and crisp Canvas 2D documentary HUD overlays (`window.DOC_MAP`, `window.H`, `window.SOUND`) in `code-motion`.

MY STORY:
[Describe your geographic topic, countries/states/provinces, data comparison (GDP, population, trade, etc.), camera moves (globe dive, fly tour, push-in), and key facts/stats here. If this is left as is, ask me for it before building.]

STORYBOARD FIRST: before rendering clips or building the animation, make a VISUAL storyboard and wait for my OK.
- One HTML page (or artifact) with a grid of panels, one per beat (about 5-8).
- Under each panel: beat number, start and end time, `mapcast` scene summary (basemap, camera, countries/regions/data, style), Canvas overlay elements (headline banner, callout card, stat card, timeline), exact on-screen text, narration lines (~2.2 English words/s), and key sounds.
- Below the grid, list every fact, figure, and source verified or marked illustrative.
When I approve it (or after my changes), build `timing.js`, `maps.json` (plus `maps-vertical.json` for 9:16 if framing differs), `visuals.js`, `score.js`, `vertical.js`, and `narration.json`.

WHAT TO BUILD
- **Declarative map scenes (`maps.json`)**: tracked in git; never commit rendered `.mp4`/`.png` outputs.
  - Set `defaults: { width: 1280, height: 720, fps: 60 }` (or `1080x1920` for `-vertical`) so `mapcast` renders match `code-motion`'s 60 fps Remotion timeline frame-for-frame.
  - Choose `basemap`: `"satellite"` (real imagery), `"sentinel"`, `"bluemarble"`, or `"paper"` (aged parchment).
  - Choose `camera`: `"globe"` (3D Earth dive, ~7s), `"fly"` (multi-country flight), `"zoom-in"`, `"push-in"`, or `"static"`.
  - Choose `highlights[].style`: `"solid"`, `"highlight"` (spotlight with greyed-out world), `"outline"`, or `"flag"` (country flag clipped to terrain); use `region` for states/provinces (`"California"`, `"IN-MH"`), `capital: true` or city name, and `data` for choropleth maps with legends.
  - Set `label: false` on any `mapcast` highlight where you prefer drawing custom multilingual/Thai or stylized documentary labels on the Canvas layer instead.
- **Render pipeline**:
  1. `bun run mapcast <id>` — renders `maps.json` clips into `public/maps/<id>/<name>.mp4` (and `.png` stills), caches by content hash, and prints the required satellite imagery `credit:` line.
  2. `bun run voiceover <id>` — synthesizes beat-synced voiceover from `narration.json`.
  3. `bun run render <id>` — synthesizes Web Audio SFX (`score.js`) and composites `<OffthreadVideo>` map clips behind the transparent `<canvas>` overlay layer.
- **Canvas HUD layer (`visuals.js`)**:
  - Register clips on `window.VIDEOS[<id>].clips` (`[{ src: 'maps/<id>/<name>.mp4', from, duration, fadeIn, fadeOut }]`) and any static stills on `images`.
  - Keep the canvas background transparent during `mapcast` clip beats (`ctx.clearRect` runs automatically) so satellite/globe footage shows cleanly underneath `DOC_MAP.headline`, `DOC_MAP.statCard`, `DOC_MAP.timeline`, kinetic captions, and transitions.
  - Copy the printed `mapcast` satellite attribution string into `brand: { attribution: '...' }` on `window.VIDEOS[<id>]` so `drawBrandOverlay` displays the required credit pill automatically without colliding with the copyright watermark or Subscribe & Follow CTA.
  - Pure deterministic `draw(ctx, W, H, t)` (seeded `H.rng` only, never `Math.random()`).

WHEN TO USE `mapcast` VS `window.DOC_MAP`
- Use **`mapcast`** beats for: real satellite imagery, 3D WebGL Earth dives (`camera: "globe"`), multi-country aerial flights (`camera: "fly"`), country flag fills (`style: "flag"`), 4,500 sub-national states/provinces (`region`), official disputed-border views (`pov`), and choropleth data legends (`data`).
- Use **`window.DOC_MAP` / `window.MAP`** beats (even in the same video!) for: 100% offline vector diagrams, custom animated multi-leg great-circle routes with moving ships/planes, taped paper cutout callouts, and frame-exact custom geometry.

SOUND PALETTE (`window.SOUND`)
- Primary medium sounds: `whoosh` (camera dives/flights), `stamp` / `pop` (country highlight & stat reveals), `paper` (parchment map transitions), `tick` (timeline/data ticks), `tape` (callout cards).
- With voiceover, keep transitions `{ minor: true }` and omit ambient beds (handled automatically by `{ voiceover: true }`).
