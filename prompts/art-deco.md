I want an animated explainer made in the "Art Deco / Golden Luxury" visual style (Art & Craft / 1920s Cinema). Use `examples/tutorial/src/style/art-deco.js` (`window.DECO`), `examples/tutorial/src/lib/harness.js` (`window.H`), and `examples/tutorial/src/lib/sound.js` (`window.SOUND`) as your style engine and audio kit, and build it around my content.

MY CONTENT:
[Describe your luxury brand, event trailer, history, architecture, or awards topic here. If this is left as is, ask me for it before building.]

STORYBOARD FIRST: before building the animation, make a VISUAL storyboard and wait for my OK.
- One HTML page (or artifact) with a grid of panels, one per beat (about 6-10). Draw each panel using `window.H` and `window.DECO` (`backdrop`, `sunburst`, `decoFrame`, `divider`, `goldText`, `shimmer`, `finish`).
- Under each panel: beat number, start and end time, exact symmetrical title card text, golden transition, and key sounds.
- Below the grid, list any facts, dates, or numbers verified or assumed.
When I approve it (or after my changes), build `timing.js`, `visuals.js`, and `score.js` (plus `narration.json` if voiceover is requested) reusing the storyboard's drawing code.

WHAT TO BUILD
- Pure deterministic `draw(ctx, W, H, t)` (seeded `H.rng` / `H.makeNoise` only, never `Math.random()`), supporting 16:9 (1280x720) and 9:16 (1080x1920) at 60 fps.
- Shared timing table so `visuals.js` and `score.js` trigger on the exact same timestamps.
- Fonts (self-hosted in `examples/tutorial/public/fonts/fonts.css` plus classic serif fallback): `Georgia, serif` (uppercase wide-tracked) for brushed metallic gold titles, `Inter` (300/600) and `IBM Plex Mono` (600) for dates and subtitles.
- Maintain phone-readable hierarchy at 1280x720: gold headlines >= 54px, subtitles >= 26px, key figures >= 68px.

STYLE CARD
Name: Art Deco / Golden Luxury
Family: Art & Craft / 1920s Cinema
Engine: `examples/tutorial/src/style/art-deco.js` (`window.DECO`)
Look: Roaring Twenties Gatsby glamour on deep velvet obsidian (`#0b0c10`) or emerald-noir (`#0c2422`) backdrops — slowly turning geometric gold sunburst fans, symmetrical stepped metallic gold double-border frames (`#d4af37` / `#fff0b8`), diamond dividers, brushed-gold uppercase typography, and drifting champagne shimmer motes.
Motion: Golden sunburst rays rotate majestically behind centered symmetrical compositions (`sunburst`), diamond dividers unfold smoothly from center (`divider`), shimmer particles rise continuously like champagne bubbles (`shimmer`), and metallic titles bloom smoothly into focus (`goldText`).
How it explains: Ideal for gala/event invitations, luxury promos, architectural history, award reels, and cinematic chapter openers.

ENGINE API (`window.DECO`)
- `PALETTE` — velvet obsidian, emerald-noir, champagne gold light/mid/dark, cream, crimson
- `goldGrad(ctx, x0, y0, x1, y1)` — multi-stop brushed metallic gold linear gradient
- `backdrop(ctx, W, H, opts)` — radial velvet obsidian or `emerald: true` backdrop
- `sunburst(ctx, cx, cy, R, t, opts)` — rotating radiating Art Deco golden fan rays
- `decoFrame(ctx, W, H, opts)` — symmetrical stepped geometric double-gold border
- `divider(ctx, cx, y, w, prog)` — expanding gold diamond medallion rule
- `goldText(ctx, text, cx, cy, opts)` — metallic brushed-gold display headline with soft glow
- `shimmer(ctx, W, H, t, opts)` — deterministic rising champagne gold particles
- `finish(ctx, W, H, t)` — fine cinema grain + deep noir-gold vignette

SOUND PALETTE (`window.SOUND`)
- Primary medium sounds: `sparkle`, `ding`, `riser`, `impact`, `whoosh`, `bell`
- Subtle glints (`{ minor: true }` with voiceover): `tick`, `pop`
- Beds (no voiceover only): `k.music('pad', 0, D, { bpm: 92, gain: 0.45 })` or `k.bed('vinyl', 0, D, { gain: 0.4 })`
