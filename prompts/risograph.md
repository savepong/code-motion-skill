I want an animated explainer made in the "Paper Cutout / Risograph" visual style (Print & Editorial). Use `examples/tutorial/src/style/risograph.js` (`window.RISO`), `examples/tutorial/src/lib/harness.js` (`window.H`), and `examples/tutorial/src/lib/sound.js` (`window.SOUND`) as your style engine and audio kit, and build it around my content.

MY CONTENT:
[Describe your editorial story, journalism piece, or explainer topic here. If this is left as is, ask me for it before building.]

STORYBOARD FIRST: before building the animation, make a VISUAL storyboard and wait for my OK.
- One HTML page (or artifact) with a grid of panels, one per beat (about 6-10). Draw each panel using `window.H` and `window.RISO` (`paper`, `risoRect`, `risoText`, `halftone`, `cutoutCard`, `tapeStrip`, `highlighter`, `finish`).
- Under each panel: beat number, start and end time, exact on-screen text, cutout card transition from previous beat, and key sounds.
- Below the grid, list any facts or numbers verified or assumed.
When I approve it (or after my changes), build `timing.js`, `visuals.js`, and `score.js` (plus `narration.json` if voiceover is requested) reusing the storyboard's drawing code.

WHAT TO BUILD
- Pure deterministic `draw(ctx, W, H, t)` (seeded `H.rng` / `H.makeNoise` only, never `Math.random()`), supporting 16:9 (1280x720) and 9:16 (1080x1920) at 60 fps.
- Shared timing table so `visuals.js` and `score.js` trigger on the exact same timestamps.
- Fonts (self-hosted in `examples/tutorial/public/fonts/fonts.css`): `Archivo Black` (400) for punchy risograph headlines, `Inter` (400/600/800) for editorial callouts, `IBM Plex Mono` (600) for data labels and citations.
- Maintain phone-readable hierarchy at 1280x720: headlines >= 52px, labels >= 28px, key numbers >= 68px.

STYLE CARD
Name: Paper Cutout / Risograph Editorial
Family: Print & Editorial
Engine: `examples/tutorial/src/style/risograph.js` (`window.RISO`)
Look: Vox / NYT editorial collage printed on warm uncoated cream paper stock (`#f5efe2`) with bold fluorescent coral (`#ff4f42`), cobalt (`#1c5cff`), sunshine yellow (`#ffcb2e`), and charcoal ink (`#18181b`) spot layers intentionally misregistered with `multiply` overprinting, halftone dot blocks, tilted paper cutout cards, translucent masking tape strips, and highlighter marker sweeps.
Motion: Paper cutout cards slap onto the desk with crisp directional shadows (`cutoutCard`), masking tape zips across corners (`tapeStrip`), yellow highlighter sweeps rapidly behind key phrases (`highlighter`), and headlines stamp with duotone offset bounce (`risoText`).
How it explains: Makes essays, economics, history, and media explainers feel handmade, authoritative, and relentlessly readable on mobile screens.

ENGINE API (`window.RISO`)
- `PALETTE` — uncoated cream paper, charcoal ink, coral, cobalt, sun yellow, mint, masking tape
- `paper(ctx, W, H)` — cached warm fiber-flecked newsprint backdrop
- `risoRect(ctx, x, y, w, h, opts)` — duotone multiply-blended misregistered ink block
- `risoText(ctx, text, x, y, opts)` — overprinted two-color risograph display headline
- `halftone(ctx, x, y, w, h, opts)` — staggered print halftone dot screen
- `cutoutCard(ctx, x, y, w, h, opts)` — layered paper card with shadow and optional tilt
- `tapeStrip(ctx, cx, cy, w, h, angle)` — translucent angled masking tape strip
- `highlighter(ctx, x, y, w, h, prog, color)` — multiply-blended marker highlight sweep
- `finish(ctx, W, H, t)` — print tooth grain + warm edge vignette

SOUND PALETTE (`window.SOUND`)
- Primary medium sounds: `paper`, `slap`, `tape`, `stamp`, `roller`, `stroke` (`{ material: 'marker' }`)
- Subtle transitions (`{ minor: true }` with voiceover): `tick`, `pop`, `swish`
- Beds (no voiceover only): `k.bed('room', 0, D)` or `k.bed('vinyl', 0, D, { gain: 0.45 })`
