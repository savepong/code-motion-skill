I want an animated explainer made in the "Watercolor / Botanical Wash" visual style (Hand-Crafted Natural History). Use `examples/tutorial/src/style/watercolor.js` (`window.WATERCOLOR`), `examples/tutorial/src/lib/harness.js` (`window.H`), and `examples/tutorial/src/lib/sound.js` (`window.SOUND`) as your style engine and audio kit, and build it around my content.

MY CONTENT:
[Describe your nature, biology, ecology, history, or calm narrative topic here. If this is left as is, ask me for it before building.]

STORYBOARD FIRST: before building the animation, make a VISUAL storyboard and wait for my OK.
- One HTML page (or artifact) with a grid of panels, one per beat (about 6-10). Draw each panel using `window.H` and `window.WATERCOLOR` (`paper`, `wash`, `bloom`, `contour`, `ribbonPath`, `plateLabel`, `finish`).
- Under each panel: beat number, start and end time, exact specimen text/captions, watercolor bloom or copperplate reveal transition, and key sounds.
- Below the grid, list any botanical, scientific, or historical facts verified or assumed.
When I approve it (or after my changes), build `timing.js`, `visuals.js`, and `score.js` (plus `narration.json` if voiceover is requested) reusing the storyboard's drawing code.

WHAT TO BUILD
- Pure deterministic `draw(ctx, W, H, t)` (seeded `H.rng` / `H.makeNoise` only, never `Math.random()`), supporting 16:9 (1280x720) and 9:16 (1080x1920) at 60 fps.
- Shared timing table so `visuals.js` and `score.js` trigger on the exact same timestamps.
- Fonts (self-hosted in `examples/tutorial/public/fonts/fonts.css` plus classic serif fallback): `Georgia, serif` (italic & bold) for natural-history plate titles and taxonomy, `Patrick Hand` (400) for field notes, `IBM Plex Mono` (400) for specimen numbers and scale bars.
- Maintain phone-readable hierarchy at 1280x720: headlines >= 44px, plate labels >= 24px, key figures >= 60px.

STYLE CARD
Name: Watercolor / Botanical Copperplate Wash
Family: Hand-Crafted / Natural History
Engine: `examples/tutorial/src/style/watercolor.js` (`window.WATERCOLOR`)
Look: 19th-century natural-history plate printed on warm cotton watercolor paper (`#efe5cf`) with antique foxing spots and a debossed copperplate impression border. Translucent multiply-blended sage (`#4e7a5b`), ochre (`#c98a3b`), terracotta (`#b85038`), dusty rose (`#c46c72`), and indigo (`#3a547a`) pigment washes with darker wet-edge pooling, overlaid with variable-width sepia copperplate ink contours and italic figure callouts.
Motion: Soft pigment blooms spread gently outward on wet paper (`bloom`), translucent color washes bleed slightly off-register behind botanical forms (`wash`), fine engraved contours trace organically (`contour`), and dashed figure leaders point out anatomical details (`plateLabel`).
How it explains: Ideal for nature documentaries, ecology, medicine, craft, and serene visual essays where organic beauty drives viewer retention.

ENGINE API (`window.WATERCOLOR`)
- `PALETTE` — warm cotton paper, sepia ink, sage, moss, ochre, terracotta, indigo, dusty rose
- `paper(ctx, W, H)` — cached foxed cotton paper with debossed copperplate plate-mark
- `washTex(W, H)` — cached fBm pigment granulation alpha mask
- `wash(ctx, pts, color, opts)` — multiply-blended watercolor polygon wash with wet-edge rim
- `bloom(ctx, cx, cy, r, color, opts)` — multi-layered organic wet-on-wet watercolor blotch
- `ribbonPath(ctx, run)` — variable-width calligraphic/copperplate ribbon stroke
- `contour(ctx, pts, w0, w1, close, color)` — directional light-modulated engraved contour outline
- `plateLabel(ctx, anchor, pos, figureId, title, prog)` — dashed leader + italic specimen annotation
- `finish(ctx, W, H, t)` — fine paper grain + warm archival vignette

SOUND PALETTE (`window.SOUND`)
- Primary medium sounds: `stroke` (`{ material: 'brush' }` or `{ material: 'pen' }`), `paper`, `swish`, `ding`, `sparkle`
- Delicate accents (`{ minor: true }` with voiceover): `tick`, `pop`
- Beds (no voiceover only): `k.bed('room', 0, D, { gain: 0.65 })` or `k.bed('rain', 0, D, { gain: 0.4 })`
