I want an animated explainer made in the "Hidden-Line Wireframe" visual style (Dimensional). Use `examples/tutorial/src/style/wireframe.js` (`window.WIREFRAME`), `examples/tutorial/src/lib/harness.js` (`window.H`), and `examples/tutorial/src/lib/sound.js` (`window.SOUND`) as your style engine and audio kit, and build it around my content.

MY CONTENT:
[Describe your system architecture, incident breakdown, or technical topic here. If this is left as is, ask me for it before building.]

STORYBOARD FIRST: before building the animation, make a VISUAL storyboard and wait for my OK.
- One HTML page (or artifact) with a grid of panels, one per beat (about 6-10). Draw each panel using `window.H` and `window.WIREFRAME` (`sky`, `makeCam`, `terrain`, `sphere`, `wireBox`, `hudBox`, `hudTag`, `arrow`, `finish`).
- Under each panel: beat number, start and end time, exact on-screen text, camera flight path from previous beat, and key sounds.
- Below the grid, list any facts or numbers verified or assumed.
When I approve it (or after my changes), build `timing.js`, `visuals.js`, and `score.js` (plus `narration.json` if voiceover is requested) reusing the storyboard's drawing code.

WHAT TO BUILD
- Pure deterministic `draw(ctx, W, H, t)` (seeded `H.rng` / `H.makeNoise` only, never `Math.random()`), supporting 16:9 (1280x720) and 9:16 (1080x1920) at 60 fps.
- Shared timing table so `visuals.js` and `score.js` trigger on the exact same timestamps.
- Fonts (self-hosted in `examples/tutorial/public/fonts/fonts.css`): `IBM Plex Mono` (400/600) and `Space Mono` (700) for all tactical HUD overlays, telemetry readouts, and callouts.
- Keep HUD headlines >= 44px, tags >= 24px, key telemetry figures >= 64px.

STYLE CARD
Name: Hidden-Line Wireframe
Family: Dimensional / Tactical Vector
Engine: `examples/tutorial/src/style/wireframe.js` (`window.WIREFRAME`)
Look: Midnight navy space sky (`#02051a` to `#0f2160`) with pinpoint stars, hidden-line occluded 3D wireframe terrain grid in luminous cyan (`#7feaff`), rotating vector spheres and 3D wireframe server/node boxes, and crisp chamfered HUD readouts with amber (`#ffd36b`), crimson alert (`#ff5a6e`), and emerald (`#5dffb0`) status accents.
Motion: Continuous 3D camera flight (`makeCam`, `lerpCam`) gliding over hidden-line vector terrain; HUD boxes wipe open horizontally (`hudBox`); telemetry tags type on character-by-character (`hudTag`); glowing dashed vector arrows trace routes between nodes (`arrow`); alert states flip wireframe accents to pulsing red.
How it explains: Turns complex infrastructure, trading systems, networks, or failure postmortems into an interactive 3D tactical command display where the viewer flies directly across the topology.

ENGINE API (`window.WIREFRAME`)
- `PALETTE` — deep navy sky, cyan, amber, red, green, HUD dark glass
- `makeCam(pos, yaw, pitch, f, cx, cy)` & `lerpCam(a, b, u)` — 3D yaw/pitch perspective camera with `horizonY`
- `sky(ctx, W, H, horizonY, seed)` — gradient night sky, deterministic stars, horizon fade
- `terrain(ctx, cam, heightFn, opts)` — back-to-front hidden-line occluded 3D heightfield
- `sphere(ctx, mx, my, R, spin, opts)` — rotating 3D latitude/longitude globe with backface dimming
- `wireBox(ctx, cam, center, size, color, lineWidth)` — 3D projected glowing wireframe box
- `hudBox(ctx, x, y, w, h, prog, accent)` — chamfered tactical readout panel
- `hudTag(ctx, x, y, text, opts)` — typewriter-animated HUD badge
- `arrow(ctx, pts, prog, col, w)` — glowing dashed vector flow arrow
- `finish(ctx, W, H, t)` — subtle CRT scanlines, grain, and deep vignette

SOUND PALETTE (`window.SOUND`)
- Primary medium sounds: `blip`, `click`, `boot`, `glitch`, `error`, `whoosh`
- Telemetry ticks (`{ minor: true }` with voiceover): `tick`, `count`, `typing`
- Beds (no voiceover only): `k.bed('hum', 0, D, { gain: 0.55 })` or `k.music('pulse', 0, D, { bpm: 112, gain: 0.45 })`
