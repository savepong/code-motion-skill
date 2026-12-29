I want an animated explainer made in the "Film Noir Documentary" visual style (Cinema & Archival). Use `examples/tutorial/src/style/film-noir.js` (`window.NOIR`), `examples/tutorial/src/lib/harness.js` (`window.H`), and `examples/tutorial/src/lib/sound.js` (`window.SOUND`) as your style engine and audio kit, and build it around my content.

MY CONTENT:
[Describe your investigative story, mystery, corporate scandal, or documentary topic here. If this is left as is, ask me for it before building.]

STORYBOARD FIRST: before building the animation, make a VISUAL storyboard and wait for my OK.
- One HTML page (or artifact) with a grid of panels, one per beat (about 6-10). Draw each panel using `window.H` and `window.NOIR` (`backdrop`, `blinds`, `evidenceCard`, `redaction`, `stamp`, `finish`).
- Under each panel: beat number, start and end time, exact on-screen dossier text/stamps, transition from previous beat, and key sounds.
- Below the grid, list any dates, quotes, or numbers verified from sources or marked illustrative.
When I approve it (or after my changes), build `timing.js`, `visuals.js`, and `score.js` (plus `narration.json` if voiceover is requested) reusing the storyboard's drawing code.

WHAT TO BUILD
- Pure deterministic `draw(ctx, W, H, t)` (seeded `H.rng` / `H.makeNoise` only, never `Math.random()`), supporting 16:9 (1280x720) and 9:16 (1080x1920) at 60 fps.
- Shared timing table so `visuals.js` and `score.js` trigger on the exact same timestamps.
- Fonts (self-hosted in `examples/tutorial/public/fonts/fonts.css`): `Archivo Black` (400) for dramatic rubber stamps and chapter titles, `IBM Plex Mono` (400/600) and `Space Mono` (700) for typewriter case files and timestamps.
- Maintain phone-readable hierarchy at 1280x720: headlines/stamps >= 44px, evidence dossier lines >= 24px, key figures >= 64px.

STYLE CARD
Name: Film Noir Documentary
Family: Cinema & Archival
Engine: `examples/tutorial/src/style/film-noir.js` (`window.NOIR`)
Look: High-contrast 16mm investigative noir — deep charcoal chiaroscuro spotlight (`#0c0c0e` -> `#2c2c32`), diagonal Venetian-blind shadows (`blinds`), cream archival case-file folders (`#ece7da`) typed in monospace, stark black redaction bars (`redaction`), crimson (`#c92a2a`) or amber (`#d99b26`) rubber stamps, vertical emulsion scratches, projector gate flicker, and heavy monochrome film grain.
Motion: Evidence folders slide into the spotlight; redaction bars peel away to expose hidden facts (or slam shut to conceal them); heavy red rubber stamps smash down with scale overshoot (`stamp`); optional cinema letterbox bars frame key twists.
How it explains: Builds suspense and journalistic gravitas for investigative explainers, security postmortems, legal/historical cases, and mysteries.

ENGINE API (`window.NOIR`)
- `PALETTE` — noir black, charcoal, silver, archival paper, ink, crimson stamp, amber highlight
- `backdrop(ctx, W, H, opts)` — overhead chiaroscuro spotlight backdrop
- `blinds(ctx, W, H, opts)` — diagonal Venetian-blind shadow bands
- `evidenceCard(ctx, x, y, w, h, title, lines, opts)` — tilted archival dossier folder with header bar
- `redaction(ctx, x, y, w, h, prog, opts)` — animated black redaction bar (redact or `reveal: true`)
- `stamp(ctx, cx, cy, text, prog, opts)` — angled double-border rubber-stamp impact
- `finish(ctx, W, H, t, opts)` — 24fps projector flicker, vertical 16mm scratches, optional `letterbox: true`, heavy film grain & deep vignette

SOUND PALETTE (`window.SOUND`)
- Primary medium sounds: `typebar`, `shutter`, `stamp`, `paper`, `thud`, `bell`, `impact`
- Subtle archive cues (`{ minor: true }` with voiceover): `key`, `typing`, `tick`
- Beds (no voiceover only): `k.bed('projector', 0, D, { gain: 0.7 })` or `k.bed('rain', 0, D, { gain: 0.6 })`
