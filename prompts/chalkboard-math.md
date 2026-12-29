I want an animated explainer made in the "Chalkboard / Manim Math" visual style (Technical & Educational). Use `examples/tutorial/src/style/chalkboard-math.js` (`window.CHALK_MATH`), `examples/tutorial/src/lib/harness.js` (`window.H`), and `examples/tutorial/src/lib/sound.js` (`window.SOUND`) as your style engine and audio kit, and build it around my content.

MY CONTENT:
[Describe your math, physics, ML, or algorithmic concept here, or paste your script. If this is left as is, ask me for it before building.]

STORYBOARD FIRST: before building the animation, make a VISUAL storyboard and wait for my OK.
- One HTML page (or artifact) with a grid of panels, one per beat (about 6-10). Draw each panel using `window.H` and `window.CHALK_MATH` (`slate`, `axes`, `plotCurve`, `vector`, `chalkPath`, `brace`, `calloutBox`, `finish`).
- Under each panel: beat number, start and end time, exact on-screen equations/labels, visual morph or transition from previous beat, and key sounds.
- Below the grid, list any formulas or numerical examples double-checked for mathematical accuracy.
When I approve it (or after my changes), build `timing.js`, `visuals.js`, and `score.js` (plus `narration.json` if voiceover is requested) reusing the storyboard's drawing code.

WHAT TO BUILD
- Pure deterministic `draw(ctx, W, H, t)` (seeded `H.rng` / `H.makeNoise` only, never `Math.random()`), supporting 16:9 (1280x720) and 9:16 (1080x1920) at 60 fps.
- Shared timing table so `visuals.js` and `score.js` trigger on the exact same timestamps.
- Fonts (self-hosted in `examples/tutorial/public/fonts/fonts.css`): `IBM Plex Mono` (400/600) for equations and coordinates, `Inter` (600/800) for section headings, `Patrick Hand` (400) for casual chalk margin notes.
- Maintain phone-readable hierarchy at 1280x720: headlines >= 44px, equations >= 36px, labels >= 24px.

STYLE CARD
Name: Chalkboard / Manim Math
Family: Technical & Educational
Engine: `examples/tutorial/src/style/chalkboard-math.js` (`window.CHALK_MATH`)
Look: 3Blue1Brown / Manim-inspired deep slate canvas (`#13171d` or classic chalkboard green `#172320`) with subtle chalk-dust clouding, luminous sky-blue (`#58c4dd`) coordinate grids, chalk-white axes (`#f4f2eb`), warm gold (`#f7c948`) vectors, emerald (`#83c167`), coral-red (`#fc6255`), and lavender (`#c48aff`) curves and highlight boxes.
Motion: Coordinate grids grow cleanly outward from the origin (`axes`); mathematical curves trace progressively across the domain (`plotCurve`); vectors extend smoothly (`vector`); point arrays morph seamlessly from one curve or geometry into another (`morphPath`); curly braces unfold to annotate terms (`brace`).
How it explains: Builds intuition step-by-step on a distraction-free blackboard, letting geometric shapes and equations transform directly into the next insight rather than hard-cutting.

ENGINE API (`window.CHALK_MATH`)
- `PALETTE` — slate, greenboard, chalk white, Manim blue, gold, green, red, purple
- `slate(ctx, W, H, opts)` — cached chalk-dusted dark slate or green chalkboard surface
- `axes(ctx, originX, originY, unit, opts)` — animated Cartesian grid, axes, and ticks; returns `{ toScreen }`
- `plotCurve(ctx, toScreen, fn, x0, x1, prog, opts)` — progressive mathematical curve plotter
- `vector(ctx, p0, p1, prog, opts)` — crisp vector arrow with smooth extension
- `chalkPath(ctx, pts, prog, opts)` — double-pass hand-drawn grainy chalk line
- `morphPath(ptsA, ptsB, u)` — smooth eased interpolation between two equal-length point arrays
- `brace(ctx, x0, x1, y, label, prog, opts)` — horizontal curly brace annotation
- `calloutBox(ctx, x, y, w, h, prog, opts)` — subtle glowing focus highlight box
- `finish(ctx, W, H, t)` — fine chalk grain + slate vignette

SOUND PALETTE (`window.SOUND`)
- Primary medium sounds: `stroke` (`{ material: 'chalk' }`), `erase`, `pop`, `ding`, `success`
- Axis ticks & step reveals (`{ minor: true }` with voiceover): `tick`, `tock`, `click`
- Beds (no voiceover only): `k.bed('room', 0, D, { gain: 0.7 })` or `k.music('pad', 0, D, { gain: 0.35 })`
