I want an animated explainer made in the "Tech Glow HUD" visual style (Popular Explainer Looks). Use `examples/tutorial/src/style/tech-glow.js` (`window.TECH_GLOW`), `examples/tutorial/src/lib/harness.js` (`window.H`), and `examples/tutorial/src/lib/sound.js` (`window.SOUND`) as your style engine and audio kit, and build it around my content.

MY CONTENT:
[Describe your SaaS product, AI pipeline, API workflow, or engineering topic here. If this is left as is, ask me for it before building.]

STORYBOARD FIRST: before building the animation, make a VISUAL storyboard and wait for my OK.
- One HTML page (or artifact) with a grid of panels, one per beat (about 6-10). Draw each panel using `window.H` and `window.TECH_GLOW` (`backdrop`, `gridFloor`, `glassCard`, `dataStream`, `codeCard`, `metricBar`, `pill`, `finish`).
- Under each panel: beat number, start and end time, exact on-screen text, transition from previous beat, and key sounds.
- Below the grid, list any benchmarks or metrics verified from the codebase or marked illustrative.
When I approve it (or after my changes), build `timing.js`, `visuals.js`, and `score.js` (plus `narration.json` if voiceover is requested) reusing the storyboard's drawing code.

WHAT TO BUILD
- Pure deterministic `draw(ctx, W, H, t)` (seeded `H.rng` / `H.makeNoise` only, never `Math.random()`), supporting 16:9 (1280x720) and 9:16 (1080x1920) at 60 fps.
- Shared timing table so `visuals.js` and `score.js` trigger on the exact same timestamps.
- Fonts (self-hosted in `examples/tutorial/public/fonts/fonts.css`): `Inter` (400/600/800) for UI headings and metrics, `IBM Plex Mono` (400/600) for code blocks, endpoints, and pill tags.
- Maintain phone-readable hierarchy at 1280x720: headlines >= 46px, labels/code >= 22px, key stats >= 64px.

STYLE CARD
Name: Tech Glow HUD
Family: Popular Explainer Looks / SaaS Motion UI
Engine: `examples/tutorial/src/style/tech-glow.js` (`window.TECH_GLOW`)
Look: Deep obsidian canvas (`#060811`) with soft cyan (`#22d3ee`) and violet (`#a855f7`) ambient radial blooms, a receding perspective floor grid, frosted dark glassmorphism cards with gradient hairline borders, terminal/code chrome windows, glowing bezier data pipes carrying animated light packets, and neon progress bars.
Motion: Cards slide and settle smoothly (`H.ease.out`), bezier data streams draw across to connect components while luminous packets pulse continuously along them, code windows type line-by-line, and glowing metric bars fill cleanly on key stats.
How it explains: Turns architectures, developer tools, AI agent loops, and SaaS workflows into crisp, modern dark-mode product demos.

ENGINE API (`window.TECH_GLOW`)
- `PALETTE` — obsidian bg, dark glass panel, cyan, blue, violet, emerald, amber, rose
- `backdrop(ctx, W, H, opts)` — obsidian backdrop with configurable radial accent blooms
- `gridFloor(ctx, W, H, t, opts)` — animated perspective floor grid
- `glassCard(ctx, x, y, w, h, opts)` — frosted dark card with luminous gradient border and top sheen
- `dataStream(ctx, p0, p1, p2, p3, t, opts)` — cubic bezier pipe with traveling glowing packets
- `codeCard(ctx, x, y, w, h, title, lines, prog, opts)` — macOS-chrome terminal/code window with progressive typing
- `metricBar(ctx, x, y, w, h, value, label, opts)` — neon gradient progress bar
- `pill(ctx, cx, cy, text, opts)` — glowing monospace status/category pill
- `finish(ctx, W, H, t)` — fine grain + deep obsidian vignette

SOUND PALETTE (`window.SOUND`)
- Primary medium sounds: `click`, `blip`, `whoosh`, `riser`, `success`, `ding`
- Code & data accents (`{ minor: true }` with voiceover): `typing`, `key`, `tick`, `pop`
- Beds (no voiceover only): `k.music('pulse', 0, D, { bpm: 116, gain: 0.4 })` or `k.bed('room', 0, D)`
