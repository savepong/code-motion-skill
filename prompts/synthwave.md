I want an animated explainer made in the "Synthwave Neon" visual style (Retro Digital). Use `examples/tutorial/src/style/synthwave.js` (`window.SYNTHWAVE`), `examples/tutorial/src/lib/harness.js` (`window.H`), and `examples/tutorial/src/lib/sound.js` (`window.SOUND`) as your style engine and audio kit, and build it around my content.

MY CONTENT:
[Describe your topic, promo, music/gaming/tech story, or script here. If this is left as is, ask me for it before building.]

STORYBOARD FIRST: before building the animation, make a VISUAL storyboard and wait for my OK.
- One HTML page (or artifact) with a grid of panels, one per beat (about 6-10). Draw each panel using `window.H` and `window.SYNTHWAVE` (`sky`, `retroSun`, `mountains`, `laserGrid`, `neonBox`, `chromeText`, `finish`).
- Under each panel: beat number, start and end time, exact on-screen text, camera/grid speed or beat transition, and key sounds.
- Below the grid, list any facts or numbers verified or assumed.
When I approve it (or after my changes), build `timing.js`, `visuals.js`, and `score.js` (plus `narration.json` if voiceover is requested) reusing the storyboard's drawing code.

WHAT TO BUILD
- Pure deterministic `draw(ctx, W, H, t)` (seeded `H.rng` / `H.makeNoise` only, never `Math.random()`), supporting 16:9 (1280x720) and 9:16 (1080x1920) at 60 fps.
- Shared timing table so `visuals.js` and `score.js` trigger on the exact same timestamps.
- Fonts (self-hosted in `examples/tutorial/public/fonts/fonts.css`): `Archivo Black` (400) for metallic chrome headlines, `Space Mono` (700) for glowing neon callouts and counters.
- Maintain phone-readable hierarchy at 1280x720: headlines >= 54px, neon card labels >= 28px, key numbers >= 68px.

STYLE CARD
Name: Synthwave Neon
Family: Retro Digital / 80s Outrun
Engine: `examples/tutorial/src/style/synthwave.js` (`window.SYNTHWAVE`)
Look: Electric 1980s Outrun horizon — deep ultraviolet-to-hot-magenta twilight sky (`#0a031d` -> `#ff2a85`), twinkling cyan stars, sliced gradient retro sun, jagged dark mountain ridges rim-lit in hot pink, endlessly scrolling cyan perspective laser grid (`#00f0ff`), double-pass neon tube panels with white-hot cores, and metallic chrome-gradient headlines.
Motion: Continuous forward momentum across the scrolling laser grid (`laserGrid`), animated horizontal slice ripples across the retro sun (`retroSun`), neon tube boxes flickering on (`neonBox`), and chrome headlines slamming in on beat drops.
How it explains: Gives promos, culture explainers, AI/tech hype reels, and gaming breakdowns unmistakable kinetic energy and nostalgic contrast.

ENGINE API (`window.SYNTHWAVE`)
- `PALETTE` — twilight sky stops, hot pink, electric cyan, amber, violet, deep ground
- `sky(ctx, W, H, horizonY, seed)` — ultraviolet-to-magenta sky with starfield
- `retroSun(ctx, cx, cy, R, t)` — glowing gradient sun with animated horizontal cutout stripes
- `mountains(ctx, W, horizonY, seed, opts)` — silhouetted horizon ridge with neon rim glow
- `laserGrid(ctx, W, H, horizonY, t, opts)` — scrolling perspective neon grid
- `neonBox(ctx, x, y, w, h, opts)` — double-pass glowing neon frame with white inner filament
- `chromeText(ctx, text, x, y, opts)` — reflective 80s chrome-gradient display text
- `finish(ctx, W, H, t)` — VHS scanlines, subtle noise grain, and deep violet vignette

SOUND PALETTE (`window.SOUND`)
- Primary medium sounds: `neon`, `riser`, `impact`, `whoosh`, `blip`, `powerup`, `sparkle`
- Beat accents (`{ minor: true }` with voiceover): `tick`, `pop`, `click`
- Beds (no voiceover only): `k.music('pulse', 0, D, { bpm: 118, gain: 0.55 })`
