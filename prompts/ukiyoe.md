I want an animated explainer made in the "Ukiyo-e Woodblock Print" visual style (Art & Craft / Edo Printmaking). Use `examples/tutorial/src/style/ukiyoe.js` (`window.UKIYOE`), `examples/tutorial/src/lib/harness.js` (`window.H`), and `examples/tutorial/src/lib/sound.js` (`window.SOUND`) as your style engine and audio kit, and build it around my content.

MY CONTENT:
[Describe your culture, history, ocean/nature, craft, or folklore explainer topic here. If this is left as is, ask me for it before building.]

STORYBOARD FIRST: before building the animation, make a VISUAL storyboard and wait for my OK.
- One HTML page (or artifact) with a grid of panels, one per beat (about 6-10). Draw each panel using `window.H` and `window.UKIYOE` (`washi`, `bokashiSky`, `waveBand`, `cloudBand`, `cartouche`, `hanko`, `finish`).
- Under each panel: beat number, start and end time, exact cartouche/caption text, wave or cloud transition, and key sounds.
- Below the grid, list any historical or cultural facts verified or assumed.
When I approve it (or after my changes), build `timing.js`, `visuals.js`, and `score.js` (plus `narration.json` if voiceover is requested) reusing the storyboard's drawing code.

WHAT TO BUILD
- Pure deterministic `draw(ctx, W, H, t)` (seeded `H.rng` / `H.makeNoise` only, never `Math.random()`), supporting 16:9 (1280x720) and 9:16 (1080x1920) at 60 fps.
- Shared timing table so `visuals.js` and `score.js` trigger on the exact same timestamps.
- Fonts (self-hosted in `examples/tutorial/public/fonts/fonts.css` plus serif fallback): `Georgia, serif` for classic woodblock cartouche titles, `Space Mono` (700) for dates/edition marks, `Patrick Hand` (400) for annotations.
- Maintain phone-readable hierarchy at 1280x720: headlines >= 44px, cartouche titles >= 28px, key numbers >= 60px.

STYLE CARD
Name: Ukiyo-e Woodblock Print
Family: Art & Craft / Edo Printmaking
Engine: `examples/tutorial/src/style/ukiyoe.js` (`window.UKIYOE`)
Look: Traditional Edo-period woodblock print on fibrous mulberry washi paper (`#f2e8d2`), hand-wiped Prussian indigo (`#1d3c6a`) and warm ochre (`#d49a4a`) bokashi sky gradients, layered curling waves with creamy seafoam crests and bold sumi-e ink keyblock outlines (`#1d1b18`), scalloped cloud ribbons, framed vertical title cartouches, and vermilion artist hanko seals (`#c83e2b`).
Motion: Parallax woodblock wave bands roll steadily across the foreground (`waveBand`), stylized clouds drift gently (`cloudBand`), title cartouches appear with clean print registration, and vermilion hanko seals stamp down at chapter endings (`hanko`).
How it explains: Gives storytelling, maritime history, Japanese culture, philosophy, and nature explainers timeless artistic presence.

ENGINE API (`window.UKIYOE`)
- `PALETTE` — washi paper, indigo, prussian blue, vermilion, ochre, moss, sumi-e black, seafoam
- `washi(ctx, W, H)` — cached mulberry-fiber handmade paper surface
- `bokashiSky(ctx, W, H, opts)` — multiply-blended woodblock gradient wash over washi
- `waveBand(ctx, W, baseY, amp, t, opts)` — rolling scalloped woodblock wave layer with foam crest & ink outline
- `cloudBand(ctx, x, y, w, h, opts)` — stylized rounded woodblock cloud ribbon
- `cartouche(ctx, x, y, w, h, title, sub, opts)` — framed printmaker's title cartouche
- `hanko(ctx, cx, cy, size, glyph, prog)` — vermilion square artist seal stamp
- `finish(ctx, W, H, t)` — woodblock paper tooth grain + warm edge vignette

SOUND PALETTE (`window.SOUND`)
- Primary medium sounds: `paper`, `stroke` (`{ material: 'brush' }`), `press`, `stamp`, `whoosh`, `ding`
- Subtle cadence cues (`{ minor: true }` with voiceover): `tock`, `tick`
- Beds (no voiceover only): `k.bed('room', 0, D, { gain: 0.65 })` or `k.bed('rain', 0, D, { gain: 0.35 })`
