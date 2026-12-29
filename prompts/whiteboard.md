I want an animated explainer made in the "Whiteboard Marker" visual style (Hand-Crafted). Use `examples/tutorial/src/style/whiteboard.js` (`window.WHITEBOARD`), `examples/tutorial/src/lib/harness.js` (`window.H`), and `examples/tutorial/src/lib/sound.js` (`window.SOUND`) as your style engine and audio kit, and build it around my content.

MY CONTENT:
[Describe your concept, tutorial, system design, or classroom explainer here. If this is left as is, ask me for it before building.]

STORYBOARD FIRST: before building the animation, make a VISUAL storyboard and wait for my OK.
- One HTML page (or artifact) with a grid of panels, one per beat (about 6-10). Draw each panel using `window.H` and `window.WHITEBOARD` (`board`, `markerPath`, `markerRect`, `markerCircle`, `markerArrow`, `highlight`, `stickyNote`, `finish`).
- Under each panel: beat number, start and end time, exact hand-written text, transition (pan across board or `eraserWipe`), and key sounds.
- Below the grid, list any facts or numbers verified or assumed.
When I approve it (or after my changes), build `timing.js`, `visuals.js`, and `score.js` (plus `narration.json` if voiceover is requested) reusing the storyboard's drawing code.

WHAT TO BUILD
- Pure deterministic `draw(ctx, W, H, t)` (seeded `H.rng` / `H.makeNoise` only, never `Math.random()`), supporting 16:9 (1280x720) and 9:16 (1080x1920) at 60 fps.
- Shared timing table so `visuals.js` and `score.js` trigger on the exact same timestamps.
- Fonts (self-hosted in `examples/tutorial/public/fonts/fonts.css`): `Patrick Hand` (400) and `Mali` (700) for natural hand-lettered marker writing, `Fredoka` (700) for bold diagram headings.
- Maintain phone-readable hierarchy at 1280x720: headlines >= 46px, marker labels >= 30px, key numbers >= 64px.

STYLE CARD
Name: Whiteboard Marker
Family: Hand-Crafted / Sketchbook
Engine: `examples/tutorial/src/style/whiteboard.js` (`window.WHITEBOARD`)
Look: Bright glossy enamel whiteboard (`#f7f8fa`) with faint overhead sheen and ghosted erasure smudges; bold dry-erase marker strokes in charcoal black (`#1a1e26`), cobalt blue (`#1c64f2`), crimson red (`#e02424`), emerald green (`#0e9f6e`), and orange (`#ff5a1f`); yellow chisel-tip highlighter sweeps; and tilted pastel sticky notes with soft curled shadows.
Motion: Diagrams sketch themselves progressively with organic marker wobble (`markerRect`, `markerCircle`, `markerArrow`); highlighter bars zip behind key takeaways (`highlight`); sticky notes slap onto the board (`stickyNote`); full scene resets wipe clean with a felt whiteboard eraser (`eraserWipe`).
How it explains: Feels like a great teacher or Staff Engineer sketching live at a whiteboard — immediate, informal, crystal clear, and easy to follow.

ENGINE API (`window.WHITEBOARD`)
- `PALETTE` — enamel board, black/blue/red/green/orange markers, highlighter yellow, pastel sticky notes
- `board(ctx, W, H)` — cached glossy whiteboard surface with faint smudges
- `markerPath(ctx, pts, prog, opts)` — deterministic hand-jittered progressive dry-erase stroke
- `markerRect(ctx, x, y, w, h, prog, opts)` — hand-sketched box outline
- `markerCircle(ctx, cx, cy, rx, ry, prog, opts)` — hand-circled emphasis loop
- `markerArrow(ctx, a, b, prog, opts)` — sketched shaft + two-stroke arrowhead
- `highlight(ctx, x, y, w, h, prog, color)` — multiply-blended chisel highlighter sweep
- `stickyNote(ctx, x, y, w, h, text, opts)` — angled pastel sticky note with drop shadow
- `eraserWipe(ctx, W, H, prog)` — felt eraser sweep clearing the canvas
- `finish(ctx, W, H, t)` — light surface grain + subtle room vignette

SOUND PALETTE (`window.SOUND`)
- Primary medium sounds: `stroke` (`{ material: 'marker' }` or `{ material: 'sharpie' }`), `erase`, `slap`, `pop`, `swish`, `ding`
- Subtle emphasis (`{ minor: true }` with voiceover): `tick`, `tock`
- Beds (no voiceover only): `k.bed('room', 0, D, { gain: 0.6 })`
