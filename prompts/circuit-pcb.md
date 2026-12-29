I want an animated explainer made in the "Circuit PCB / Hardware Schematic" visual style (Tech & Science). Use `examples/tutorial/src/style/circuit-pcb.js` (`window.PCB`), `examples/tutorial/src/lib/harness.js` (`window.H`), and `examples/tutorial/src/lib/sound.js` (`window.SOUND`) as your style engine and audio kit, and build it around my content.

MY CONTENT:
[Describe your hardware, chip architecture, electronics, embedded systems, or compute topic here. If this is left as is, ask me for it before building.]

STORYBOARD FIRST: before building the animation, make a VISUAL storyboard and wait for my OK.
- One HTML page (or artifact) with a grid of panels, one per beat (about 6-10). Draw each panel using `window.H` and `window.PCB` (`board`, `trace`, `pad`, `chip`, `silkBox`, `scope`, `finish`).
- Under each panel: beat number, start and end time, exact silkscreen/chip text, signal flow transition, and key sounds.
- Below the grid, list any hardware specs or numbers verified or assumed.
When I approve it (or after my changes), build `timing.js`, `visuals.js`, and `score.js` (plus `narration.json` if voiceover is requested) reusing the storyboard's drawing code.

WHAT TO BUILD
- Pure deterministic `draw(ctx, W, H, t)` (seeded `H.rng` / `H.makeNoise` only, never `Math.random()`), supporting 16:9 (1280x720) and 9:16 (1080x1920) at 60 fps.
- Shared timing table so `visuals.js` and `score.js` trigger on the exact same timestamps.
- Fonts (self-hosted in `examples/tutorial/public/fonts/fonts.css`): `Space Mono` (700) for IC package silkscreen markings and titles, `IBM Plex Mono` (400/600) for component designators (`U1`, `R4`, `CLK`) and telemetry.
- Maintain phone-readable hierarchy at 1280x720: headlines >= 44px, chip labels >= 24px, key figures >= 60px.

STYLE CARD
Name: Circuit PCB / Hardware Schematic
Family: Tech & Science / Electronics
Engine: `examples/tutorial/src/style/circuit-pcb.js` (`window.PCB`)
Look: Authentic FR-4 printed circuit board in classic emerald solder mask (`#0a3320`) or stealth matte black (`#111418`) with subtle fiberglass weave, gleaming copper traces (`#d99b38`) routed at 45-degree angles, gold-plated through-hole vias (`#f5c85b`), dark silicon IC packages with metallic pins, crisp white silkscreen outlines, and glowing cyan oscilloscope monitors (`#5ef2ff`).
Motion: Copper traces route themselves progressively between gold vias (`trace`), bright electric signal pulses race along buses to trigger downstream chips, and live oscilloscope panels visualize clock signals and analog/digital waves (`scope`).
How it explains: Makes CPUs, GPUs, sensors, networking stacks, and state machines tangible by showing data literally flowing across silicon and copper.

ENGINE API (`window.PCB`)
- `PALETTE` — emerald/black solder mask, copper, gold, white silkscreen, cyan pulse, alert red
- `board(ctx, W, H, opts)` — cached FR-4 emerald or `black: true` solder-mask substrate
- `pad(ctx, x, y, r, opts)` — gold-plated through-hole via / solder pad
- `trace(ctx, pts, t, opts)` — progressive copper bus polyline with end vias and traveling electric pulse
- `chip(ctx, x, y, w, h, label, sub, opts)` — IC package with gull-wing gold pins, pin-1 dot, and silkscreen text
- `silkBox(ctx, x, y, w, h, code, opts)` — white silkscreen component outline & designator
- `scope(ctx, x, y, w, h, fn, t, opts)` — live glowing oscilloscope waveform panel
- `finish(ctx, W, H, t)` — fine substrate grain + dark edge vignette

SOUND PALETTE (`window.SOUND`)
- Primary medium sounds: `click`, `blip`, `boot`, `buzz`, `success`, `ding`
- Clock & signal pulses (`{ minor: true }` with voiceover): `tick`, `tock`, `key`
- Beds (no voiceover only): `k.bed('hum', 0, D, { gain: 0.45 })` or `k.music('pulse', 0, D, { bpm: 120, gain: 0.4 })`
