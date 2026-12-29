I want an animated explainer made in the "Vintage Lithograph" visual style (Print & Archival). Use `examples/tutorial/src/style/lithograph.js` (`window.LITHO`), `examples/tutorial/src/lib/harness.js` (`window.H`), and `examples/tutorial/src/lib/sound.js` (`window.SOUND`) as your style engine and audio kit, and build it around my content.

MY CONTENT:
[Describe your historical story, timeline, or topic here, or paste your script. If this is left as is, ask me for it before building.]

STORYBOARD FIRST: before building the animation, make a VISUAL storyboard and wait for my OK.
- One HTML page (or artifact) with a grid of panels, one per beat (about 6-10). Draw each panel using `window.H` and `window.LITHO` (`parchment`, `frame`, `crosshatch`, `stipple`, `banner`, `ornamentRule`, `letterpress`, `finish`).
- Under each panel: beat number, start and end time, exact on-screen text, transition from previous beat, and key sounds.
- Below the grid, list any historical facts or numbers verified or assumed.
When I approve it (or after my changes), build `timing.js`, `visuals.js`, and `score.js` (plus `narration.json` if voiceover is requested) reusing the storyboard's drawing code.

WHAT TO BUILD
- Pure deterministic `draw(ctx, W, H, t)` (seeded `H.rng` / `H.makeNoise` only, never `Math.random()`), supporting 16:9 (1280x720) and 9:16 (1080x1920) at 60 fps.
- Shared timing table so `visuals.js` and `score.js` trigger on the exact same timestamps.
- Fonts (self-hosted in `examples/tutorial/public/fonts/fonts.css` plus serif fallback): `Archivo Black`, `Georgia, serif` for broadsheet headlines and banners; `Space Mono` (700) for archival dates, timetables, and figures.
- Maintain phone-readable hierarchy at 1280x720: headlines >= 44px, labels >= 28px, key numbers >= 64px.

STYLE CARD
Name: Vintage Lithograph / Victorian Broadside
Family: Print & Archival
Engine: `examples/tutorial/src/style/lithograph.js` (`window.LITHO`)
Look: 19th-century Victorian broadsheet and hand-pulled woodcut engraving on aged sepia parchment (`#f3ebd7`) with cotton fibers, radial edge darkening, double engraved border with corner rosettes, charcoal printer's ink (`#241a14`), antique brass gold (`#c49339`), and crimson accents (`#942b23`).
Motion: Heavy letterpress stamp reveals (`letterpress`), ornamental dividers expanding from center (`ornamentRule`), ribbon banners stamping into place, cross-hatched engravings filling in, and mechanical escapement jumps for dials and clocks (`watch`).
How it explains: Structured like an illustrated Victorian broadsheet plate — masthead banner at top, engraved diagrams and comparisons in framed columns, crimson stamps for dramatic turns, and a bold archival takeaway.

ENGINE API (`window.LITHO`)
- `PALETTE` — parchment, charcoal ink, antique gold, crimson, slate
- `parchment(ctx, W, H, opts)` — cached textured parchment background + optional Victorian double border
- `frame(ctx, W, H, opts)` — double engraved broadsheet border with corner rosettes
- `crosshatch(ctx, x, y, w, h, opts)` — clipped diagonal woodcut cross-hatching
- `stipple(ctx, x, y, w, h, count, seed, color)` — seeded engraving stipple dots
- `ornamentRule(ctx, cx, y, w, prog, color)` — animated horizontal divider with central diamond medallion
- `banner(ctx, cx, cy, w, h, title, subtitle, opts)` — swallowtail ribbon banner
- `watch(ctx, x, y, r, hAngle, mAngle, secAngle, label, subtext)` — engraved Roman-numeral pocket watch
- `letterpress(ctx, text, x, y, prog, opts)` — stamp-in headline with subtle blind deboss
- `finish(ctx, W, H, t)` — archival paper grain + warm sepia vignette

SOUND PALETTE (`window.SOUND`)
- Primary medium sounds: `press`, `roller`, `stamp`, `paper`, `tock`, `bell`
- Subtle details (`{ minor: true }` with voiceover): `tick`, `stroke` (`{ material: 'pen' }`)
- Beds (no voiceover only): `k.bed('vinyl', 0, D, { gain: 0.6 })` or `k.bed('room', 0, D)`
