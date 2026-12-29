I want an animated explainer made in the "Retro CRT / Terminal" visual style (Retro Digital). Use `examples/tutorial/src/style/retro-crt.js` (`window.CRT`), `examples/tutorial/src/lib/harness.js` (`window.H`), and `examples/tutorial/src/lib/sound.js` (`window.SOUND`) as your style engine and audio kit, and build it around my content.

MY CONTENT:
[Describe your computing history, cybersecurity, CLI tool, or retro-tech topic here. If this is left as is, ask me for it before building.]

STORYBOARD FIRST: before building the animation, make a VISUAL storyboard and wait for my OK.
- One HTML page (or artifact) with a grid of panels, one per beat (about 6-10). Draw each panel using `window.H` and `window.CRT` (`screen`, `box`, `typeLines`, `bar`, `chromaText`, `glitchBars`, `finish`).
- Under each panel: beat number, start and end time, exact terminal text/output, theme (`green`, `amber`, `ice`, or `dos`), transition (sync-tear glitch or screen clear), and key sounds.
- Below the grid, list any commands, specs, or numbers verified or assumed.
When I approve it (or after my changes), build `timing.js`, `visuals.js`, and `score.js` (plus `narration.json` if voiceover is requested) reusing the storyboard's drawing code.

WHAT TO BUILD
- Pure deterministic `draw(ctx, W, H, t)` (seeded `H.rng` / `H.makeNoise` only, never `Math.random()`), supporting 16:9 (1280x720) and 9:16 (1080x1920) at 60 fps.
- Shared timing table so `visuals.js` and `score.js` trigger on the exact same timestamps.
- Fonts (self-hosted in `examples/tutorial/public/fonts/fonts.css`): `VT323` (400) for authentic bitmap terminal lines and banners, `IBM Plex Mono` (400/600) and `Space Mono` (700) for crisp box titles and numeric columns.
- Keep terminal headlines >= 54px, body lines >= 28px so they stay legible on mobile.

STYLE CARD
Name: Retro CRT / Terminal
Family: Retro Digital
Engine: `examples/tutorial/src/style/retro-crt.js` (`window.CRT`)
Look: Vintage glowing phosphor CRT monitor with four switchable palettes — P39 phosphor `green` (`#4dff88`), `amber` (`#ffb338`), cold `ice` (`#6be6ff`), or classic `dos` blue (`#000084`). Double-line box-drawing frames, glowing monospaced output, segmented ASCII progress bars, RGB chromatic aberration titles, fine scanlines, a rolling refresh band, and deep curved bezel vignetting.
Motion: CRT powers on with a flash; text types out deterministically with a blinking block cursor (`typeLines`); segmented ASCII meters step upward (`bar`); scene shifts snap through brief horizontal sync-tear glitch slices (`glitchBars`).
How it explains: Turns hacker history, bugs, algorithms, and developer tools into an authentic live terminal session.

ENGINE API (`window.CRT`)
- `THEMES` & `theme(name)` — switch between `'green'`, `'amber'`, `'ice'`, `'dos'`
- `screen(ctx, W, H, opts)` — radial phosphor glass glow backdrop
- `box(ctx, x, y, w, h, title, opts)` — glowing double-border terminal window
- `typeLines(ctx, x, y, lines, prog, t, opts)` — deterministic character-by-character terminal stream + blinking block cursor
- `bar(ctx, x, y, w, h, ratio, label, opts)` — segmented retro progress meter
- `chromaText(ctx, text, x, y, opts)` — additive RGB chromatic aberration headline
- `glitchBars(ctx, W, H, t, intensity, opts)` — deterministic horizontal sync-tear bars
- `finish(ctx, W, H, t, opts)` — scanlines, rolling refresh band, grain, and CRT bezel vignette

SOUND PALETTE (`window.SOUND`)
- Primary medium sounds: `crtOn`, `boot`, `typing`, `key`, `blip`, `glitch`, `error`, `select`
- Retro accents (`{ minor: true }` with voiceover): `tick`, `text`, `click`
- Beds (no voiceover only): `k.bed('hum', 0, D, { gain: 0.65 })` or `k.music('chip', 0, D, { bpm: 120, gain: 0.4 })`
