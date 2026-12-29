I want an animated explainer made in the "Claymation / Isometric Pastel" visual style (Dimensional & Hand-Crafted). Use `examples/tutorial/src/style/clay-iso.js` (`window.CLAY`), `examples/tutorial/src/lib/harness.js` (`window.H`), and `examples/tutorial/src/lib/sound.js` (`window.SOUND`) as your style engine and audio kit, and build it around my content.

MY CONTENT:
[Describe your product, economics, everyday-object, or friendly explainer topic here. If this is left as is, ask me for it before building.]

STORYBOARD FIRST: before building the animation, make a VISUAL storyboard and wait for my OK.
- One HTML page (or artifact) with a grid of panels, one per beat (about 6-10). Draw each panel using `window.H` and `window.CLAY` (`backdrop`, `makeIso`, `clayBox`, `claySphere`, `clayTag`, `trail`, `finish`).
- Under each panel: beat number, start and end time, exact on-screen text, camera/model transition from previous beat, and key sounds.
- Below the grid, list any facts or numbers verified or assumed.
When I approve it (or after my changes), build `timing.js`, `visuals.js`, and `score.js` (plus `narration.json` if voiceover is requested) reusing the storyboard's drawing code.

WHAT TO BUILD
- Pure deterministic `draw(ctx, W, H, t)` (seeded `H.rng` / `H.makeNoise` only, never `Math.random()`), supporting 16:9 (1280x720) and 9:16 (1080x1920) at 60 fps (use `CLAY.stepT(t, 12)` on clay props for tactile stop-motion charm while keeping camera motion buttery).
- Shared timing table so `visuals.js` and `score.js` trigger on the exact same timestamps.
- Fonts (self-hosted in `examples/tutorial/public/fonts/fonts.css`): `Fredoka` (400/700) for chunky friendly display headers and pillowy clay tags, `Inter` (600/800) for crisp supporting stats.
- Maintain phone-readable hierarchy at 1280x720: headlines >= 48px, clay tags >= 28px, key numbers >= 66px.

STYLE CARD
Name: Claymation / Isometric Pastel
Family: Dimensional & Hand-Crafted
Engine: `examples/tutorial/src/style/clay-iso.js` (`window.CLAY`)
Look: Warm miniature pastel tabletop set (`#fdf6ee` -> `#efe1d1` cyclorama) photographed under soft studio light — true 30-degree isometric rounded clay blocks and spheres in coral (`#ff8a7a`), peach (`#ffb570`), butter (`#ffe074`), mint (`#6ee0b8`), sky (`#7cc6fe`), and lavender (`#b59cff`), with waxy specular rim highlights, soft cocoa floor ambient occlusion shadows, and chunky extruded clay pill tags.
Motion: Isometric blocks bounce into place with playful overshoot (`H.ease.back`), subtle 12fps stop-motion frame stepping (`stepT`) gives props handcrafted charm, dotted bead trails (`trail`) connect steps in a flow, and chunky clay tags pop upward on key facts.
How it explains: Makes consumer apps, fintech, supply chains, productivity concepts, and friendly how-it-works stories feel warm, tangible, and instantly approachable.

ENGINE API (`window.CLAY`)
- `PALETTE` — studio cyclorama cream, coral, peach, butter, mint, sky, lavender, cocoa ink
- `stepT(t, fps)` — quantizes time to stop-motion frame rate (default 12 fps)
- `makeIso(cx, cy, s)` — true 30-degree isometric projection (`proj(x,y,z)`, `depth(x,y,z)`)
- `backdrop(ctx, W, H, top, bot)` — soft pastel tabletop studio gradient
- `clayBox(ctx, iso, x, y, z, sx, sy, sz, color, opts)` — bevelled 3-tone waxy isometric block with soft floor AO shadow
- `claySphere(ctx, cx, cy, r, color, opts)` — tactile matte-gloss plasticine sphere with contact shadow
- `clayTag(ctx, cx, cy, text, opts)` — extruded pillowy 3D pastel pill label
- `trail(ctx, a, c, b, prog, opts)` — quadratic dotted clay-bead motion trail
- `finish(ctx, W, H, t)` — stop-motion stepped grain + warm studio vignette

SOUND PALETTE (`window.SOUND`)
- Primary medium sounds: `pop`, `tock`, `slap`, `thud`, `sparkle`, `success`, `ding`
- Playful stepping accents (`{ minor: true }` with voiceover): `tick`, `click`, `swish`
- Beds (no voiceover only): `k.music('pad', 0, D, { bpm: 104, gain: 0.45 })`
