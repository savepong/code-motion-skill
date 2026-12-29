I want an animated explainer made in the "Pixel Art / 16-Bit RPG" visual style (Tech & Retro Gaming). Use `examples/tutorial/src/style/pixel-rpg.js` (`window.PIXEL`), `examples/tutorial/src/lib/harness.js` (`window.H`), and `examples/tutorial/src/lib/sound.js` (`window.SOUND`) as your style engine and audio kit, and build it around my content.

MY CONTENT:
[Describe your gaming, coding, RPG-metaphor, or step-by-step quest explainer topic here. If this is left as is, ask me for it before building.]

STORYBOARD FIRST: before building the animation, make a VISUAL storyboard and wait for my OK.
- One HTML page (or artifact) with a grid of panels, one per beat (about 6-10). Draw each panel using `window.H` and `window.PIXEL` (`ditherSky`, `dialogBox`, `statBar`, `sprite`, `pixelWipe`, `finish`).
- Under each panel: beat number, start and end time, palette (`snes`, `gameboy`, or `pico8`), exact RPG dialog text, pixel transition, and key sounds.
- Below the grid, list any facts or numbers verified or assumed.
When I approve it (or after my changes), build `timing.js`, `visuals.js`, and `score.js` (plus `narration.json` if voiceover is requested) reusing the storyboard's drawing code.

WHAT TO BUILD
- Pure deterministic `draw(ctx, W, H, t)` (seeded `H.rng` / `H.makeNoise` only, never `Math.random()`), supporting 16:9 (1280x720) and 9:16 (1080x1920) at 60 fps.
- Shared timing table so `visuals.js` and `score.js` trigger on the exact same timestamps.
- Fonts (self-hosted in `examples/tutorial/public/fonts/fonts.css`): `Silkscreen` (400) for crisp pixel dialog and RPG HUD labels, `VT323` (400) for larger retro banners.
- Maintain crisp readability on phones: headlines >= 44px, dialog text >= 28px, pixel scale >= 6px.

STYLE CARD
Name: Pixel Art / 16-Bit RPG
Family: Tech & Retro Gaming
Engine: `examples/tutorial/src/style/pixel-rpg.js` (`window.PIXEL`)
Look: Authentic 16-bit console RPG aesthetic with three selectable palettes — royal-blue `snes`, monochrome olive `gameboy`, or vibrant `pico8`. Ordered 4x4 Bayer-dithered pixel skies, double-bordered RPG dialog windows with speaker nameplates and bouncing gold continue arrows, chunky HP/XP stat bars, string-grid bitmap sprites, and checkerboard pixel wipes.
Motion: Dialog types on character-by-character with chiptune text blips (`dialogBox`), stat bars level up smoothly (`statBar`), custom pixel sprites hop on beats (`sprite`), and chapters sweep cleanly through checkerboard pixel wipes (`pixelWipe`).
How it explains: Turns tutorials, career progression, algorithms, and product onboarding into an instantly nostalgic playable quest.

ENGINE API (`window.PIXEL`)
- `PALETTES` & `palette(name)` — `'snes'`, `'gameboy'`, or `'pico8'`
- `ditherSky(ctx, W, H, opts)` — ordered 4x4 Bayer-dithered pixel-grid gradient sky
- `dialogBox(ctx, x, y, w, h, lines, prog, t, opts)` — double-bordered RPG dialog panel with speaker tag & bouncing arrow
- `statBar(ctx, x, y, w, h, ratio, label, opts)` — crisp retro HP/MP/XP progress meter
- `sprite(ctx, x, y, grid, colorMap, scale)` — integer-snapped string-bitmap sprite renderer
- `pixelWipe(ctx, W, H, prog, opts)` — staggered pixel-grid scene transition
- `finish(ctx, W, H, opts)` — optional retro scanlines + soft corner vignette

SOUND PALETTE (`window.SOUND`)
- Primary chiptune sounds: `coin`, `select`, `text`, `jump`, `hurt`, `powerup`, `blip`
- Subtle RPG ticks (`{ minor: true }` with voiceover): `tick`, `pop`
- Beds (no voiceover only): `k.music('chip', 0, D, { bpm: 126, gain: 0.45 })`
