I want an animated explainer made in the "Swiss Grid / Bauhaus Kinetic" visual style (Design & Editorial). Use `examples/tutorial/src/style/swiss-bauhaus.js` (`window.SWISS`), `examples/tutorial/src/lib/harness.js` (`window.H`), and `examples/tutorial/src/lib/sound.js` (`window.SOUND`) as your style engine and audio kit, and build it around my content.

MY CONTENT:
[Describe your design, product, architecture, or editorial explainer topic here. If this is left as is, ask me for it before building.]

STORYBOARD FIRST: before building the animation, make a VISUAL storyboard and wait for my OK.
- One HTML page (or artifact) with a grid of panels, one per beat (about 6-10). Draw each panel using `window.H` and `window.SWISS` (`canvas`, `grid`, `geoBlock`, `kineticMask`, `splitFlap`, `ruleBar`, `finish`).
- Under each panel: beat number, start and end time, exact on-screen typography, geometric grid move from previous beat, and key sounds.
- Below the grid, list any facts or numbers verified or assumed.
When I approve it (or after my changes), build `timing.js`, `visuals.js`, and `score.js` (plus `narration.json` if voiceover is requested) reusing the storyboard's drawing code.

WHAT TO BUILD
- Pure deterministic `draw(ctx, W, H, t)` (seeded `H.rng` / `H.makeNoise` only, never `Math.random()`), supporting 16:9 (1280x720) and 9:16 (1080x1920) at 60 fps.
- Shared timing table so `visuals.js` and `score.js` trigger on the exact same timestamps.
- Fonts (self-hosted in `examples/tutorial/public/fonts/fonts.css`): `Inter` (600/800) for Swiss grotesque display headlines, `IBM Plex Mono` (600) for grid indices, section codes, and split-flap counters.
- Maintain phone-readable hierarchy at 1280x720: headlines >= 56px, labels >= 24px, split-flap counters >= 68px.

STYLE CARD
Name: Swiss Grid / Bauhaus Kinetic
Family: Design & Editorial
Engine: `examples/tutorial/src/style/swiss-bauhaus.js` (`window.SWISS`)
Look: International Typographic Style poster come alive — warm gallery stock (`#f4f1ea`) or stark obsidian (`#111215`) divided by crisp 12-column hairline grids, primary Bauhaus geometry in vermilion red (`#e52521`), cobalt (`#1548c7`), and cadmium yellow (`#f6c700`), bold asymmetric typography, thick black index rules, and dark mechanical split-flap counters.
Motion: Headlines slide sharply up from invisible clipping baselines (`kineticMask`), geometric circles/quarter-arcs scale onto grid intersections (`geoBlock`), heavy horizontal rules wipe left-to-right (`ruleBar`), and split-flap digits snap crisply on key figures (`splitFlap`).
How it explains: Elevates brand manifests, design breakdowns, essays, and product specs with museum-grade grid discipline and zero visual clutter.

ENGINE API (`window.SWISS`)
- `PALETTE` — gallery paper, obsidian dark, ink, Bauhaus red, cobalt, yellow, grid hairlines
- `canvas(ctx, W, H, opts)` — light or `dark: true` backdrop with modular grid overlay
- `grid(ctx, W, H, opts)` — configurable column/row Swiss poster hairline grid
- `geoBlock(ctx, kind, x, y, size, color, opts)` — `'circle' | 'rect' | 'triangle' | 'quarter'` Bauhaus block
- `kineticMask(ctx, text, x, y, prog, opts)` — hard-clipped baseline slide-up type reveal
- `splitFlap(ctx, cx, cy, w, h, label, opts)` — mechanical split-flap counter tile
- `ruleBar(ctx, x, y, w, indexText, label, prog, opts)` — Swiss section rule with index & caption
- `finish(ctx, W, H, t)` — fine gallery print grain + subtle vignette

SOUND PALETTE (`window.SOUND`)
- Primary medium sounds: `click`, `tock`, `stamp`, `swish`, `pop`, `ding`
- Subtle cadence cues (`{ minor: true }` with voiceover): `tick`, `count`
- Beds (no voiceover only): `k.bed('room', 0, D, { gain: 0.55 })` or `k.music('pulse', 0, D, { bpm: 114, gain: 0.38 })`
