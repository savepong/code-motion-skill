I want an animated explainer made in the "Origami / Layered Papercraft" visual style (Art & Craft / Tactile Diorama). Use `examples/tutorial/src/style/origami.js` (`window.ORIGAMI`), `examples/tutorial/src/lib/harness.js` (`window.H`), and `examples/tutorial/src/lib/sound.js` (`window.SOUND`) as your style engine and audio kit, and build it around my content.

MY CONTENT:
[Describe your creative, educational, sustainability, architecture, or storytelling topic here. If this is left as is, ask me for it before building.]

STORYBOARD FIRST: before building the animation, make a VISUAL storyboard and wait for my OK.
- One HTML page (or artifact) with a grid of panels, one per beat (about 6-10). Draw each panel using `window.H` and `window.ORIGAMI` (`backdrop`, `foldedShape`, `foldEmblem`, `paperLayer`, `foldBanner`, `finish`).
- Under each panel: beat number, start and end time, exact on-screen text, paper fold or layer transition, and key sounds.
- Below the grid, list any facts or numbers verified or assumed.
When I approve it (or after my changes), build `timing.js`, `visuals.js`, and `score.js` (plus `narration.json` if voiceover is requested) reusing the storyboard's drawing code.

WHAT TO BUILD
- Pure deterministic `draw(ctx, W, H, t)` (seeded `H.rng` / `H.makeNoise` only, never `Math.random()`), supporting 16:9 (1280x720) and 9:16 (1080x1920) at 60 fps.
- Shared timing table so `visuals.js` and `score.js` trigger on the exact same timestamps.
- Fonts (self-hosted in `examples/tutorial/public/fonts/fonts.css`): `Inter` (600/800) for crisp papercraft banner headlines, `Fredoka` (700) for warm friendly labels.
- Maintain phone-readable hierarchy at 1280x720: headlines >= 46px, banner labels >= 32px, key stats >= 64px.

STYLE CARD
Name: Origami / Layered Papercraft
Family: Art & Craft / Tactile Diorama
Engine: `examples/tutorial/src/style/origami.js` (`window.ORIGAMI`)
Look: Studio-photographed folded cardstock diorama on warm cream matte paper (`#f5efe7` -> `#e3d8ca`) — crisp multi-facet folded polygons in terracotta coral (`#ec6b56`), teal (`#2f9e9a`), indigo (`#3c4f8c`), ochre (`#f0b643`), and sage (`#6fa87a`), lit from top-left with sharp center fold crease highlights, stacked die-cut parallax landscape ridges casting soft depth shadows, and creased title banners.
Motion: Folded geometric emblems unfold smoothly along central creases (`foldEmblem`), stacked die-cut cardstock layers slide with gentle parallax depth (`paperLayer`), and folded banners pop cleanly into center frame (`foldBanner`).
How it explains: Makes complex ideas feel crafted, serene, and tactile — ideal for design stories, sustainability, product journeys, and educational explainers.

ENGINE API (`window.ORIGAMI`)
- `PALETTE` — warm matte cardstock backdrop, coral, teal, indigo, ochre, sage, cream, deep ink
- `backdrop(ctx, W, H, top, bot)` — soft matte studio paper gradient
- `foldedShape(ctx, facets, baseColor, opts)` — renders arbitrary multi-facet `{ pts, shade }` folded paper geometry with cast shadow & crease bevels
- `foldEmblem(ctx, cx, cy, r, color, prog)` — unfolding 4-facet origami diamond emblem
- `paperLayer(ctx, W, H, baseY, peaks, color, opts)` — stacked die-cut cardstock horizon ridge with shadow & top highlight
- `foldBanner(ctx, cx, cy, w, h, title, opts)` — center-creased two-tone cardstock title ribbon
- `finish(ctx, W, H, t)` — tactile cardstock tooth grain + soft studio vignette

SOUND PALETTE (`window.SOUND`)
- Primary medium sounds: `paper`, `swish`, `pop`, `slap`, `ding`, `sparkle`
- Subtle fold ticks (`{ minor: true }` with voiceover): `tick`, `tock`
- Beds (no voiceover only): `k.bed('room', 0, D, { gain: 0.6 })` or `k.music('pad', 0, D, { bpm: 98, gain: 0.42 })`
