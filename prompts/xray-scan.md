I want an animated explainer made in the "Medical X-Ray / Thermal Scan" visual style (Tech & Science Diagnostics). Use `examples/tutorial/src/style/xray-scan.js` (`window.XRAY`), `examples/tutorial/src/lib/harness.js` (`window.H`), and `examples/tutorial/src/lib/sound.js` (`window.SOUND`) as your style engine and audio kit, and build it around my content.

MY CONTENT:
[Describe your medical, anatomical, engineering-inspection, physics, or thermal topic here. If this is left as is, ask me for it before building.]

STORYBOARD FIRST: before building the animation, make a VISUAL storyboard and wait for my OK.
- One HTML page (or artifact) with a grid of panels, one per beat (about 6-10). Draw each panel using `window.H` and `window.XRAY` (`screen`, `radiographPoly`, `scanBeam`, `dicomHud`, `caliper`, `thermalColor`, `finish`).
- Under each panel: beat number, start and end time, exact diagnostic HUD readouts, scan-beam reveal transition, and key sounds.
- Below the grid, list any anatomical, medical, or scientific numbers verified or assumed.
When I approve it (or after my changes), build `timing.js`, `visuals.js`, and `score.js` (plus `narration.json` if voiceover is requested) reusing the storyboard's drawing code.

WHAT TO BUILD
- Pure deterministic `draw(ctx, W, H, t)` (seeded `H.rng` / `H.makeNoise` only, never `Math.random()`), supporting 16:9 (1280x720) and 9:16 (1080x1920) at 60 fps.
- Shared timing table so `visuals.js` and `score.js` trigger on the exact same timestamps.
- Fonts (self-hosted in `examples/tutorial/public/fonts/fonts.css`): `IBM Plex Mono` (400/600) for clinical DICOM corner metadata and caliper measurements, `Inter` (600/800) for clean section titles.
- Maintain phone-readable hierarchy at 1280x720: headlines >= 44px, caliper readouts >= 24px, key stats >= 64px.

STYLE CARD
Name: Medical X-Ray / Thermal Scan
Family: Tech & Science Diagnostics
Engine: `examples/tutorial/src/style/xray-scan.js` (`window.XRAY`)
Look: Luminous radiographic lightbox (`#02070d` -> `#092438`) or deep purple FLIR thermal display — translucent additive-blended ice-cyan density silhouettes (`#8deeff`) with glowing white cortical rims, sweeping emerald-cyan laser scan beams (`#00ffd5`), ironbow thermal heatmaps (`thermalColor`), DICOM corner telemetry with millimeter rulers, and amber measurement calipers (`#ffbe3b`).
Motion: A bright diagnostic laser sweeps smoothly across the subject (`scanBeam`) to reveal hidden internal structures underneath; measurement calipers extend across key dimensions (`caliper`); thermal hotspots shift smoothly along the ironbow ramp.
How it explains: Perfect for "what's inside" reveals — medicine, biomechanics, jet engines, batteries, buildings, and security scans.

ENGINE API (`window.XRAY`)
- `PALETTE` — deep diagnostic black, lightbox glow, xray cyan, bone white, scan teal, alert crimson, caliper amber
- `thermalColor(v)` — maps normalized intensity `0..1` to ironbow FLIR thermal RGB `[r, g, b]`
- `screen(ctx, W, H, opts)` — radiographic or `thermal: true` lightbox with subtle calibration grid
- `radiographPoly(ctx, pts, opts)` — additive translucent X-ray density polygon with glowing outer rim
- `scanBeam(ctx, W, H, pos, opts)` — horizontal or `vertical: true` sweeping diagnostic laser line
- `dicomHud(ctx, W, H, meta)` — clinical corner telemetry strings + right-edge millimeter scale bar
- `caliper(ctx, a, b, label, prog, opts)` — dashed measurement caliper with animated label
- `finish(ctx, W, H, t)` — diagnostic sensor grain + deep radiographic vignette

SOUND PALETTE (`window.SOUND`)
- Primary medium sounds: `blip`, `boot`, `whoosh`, `riser`, `ding`, `error`
- Clinical telemetry cues (`{ minor: true }` with voiceover): `tick`, `click`, `count`
- Beds (no voiceover only): `k.bed('hum', 0, D, { gain: 0.45 })` or `k.music('pad', 0, D, { gain: 0.35 })`
