I want an animated explainer made in the "Flat-Vector Science" visual style (Popular Explainer Looks). Use `examples/tutorial/src/style/flat-science.js` (`window.FLAT_SCI`), `examples/tutorial/src/lib/harness.js` (`window.H`), and `examples/tutorial/src/lib/sound.js` (`window.SOUND`) as your style engine and audio kit, and build it around my content.

MY CONTENT:
[Describe your science, space, biology, or big-idea explainer topic here. If this is left as is, ask me for it before building.]

STORYBOARD FIRST: before building the animation, make a VISUAL storyboard and wait for my OK.
- One HTML page (or artifact) with a grid of panels, one per beat (about 6-10). Draw each panel using `window.H` and `window.FLAT_SCI` (`backdrop`, `starfield`, `orb`, `capsule`, `orbitRing`, `badge`, `statCard`, `flowArrow`, `finish`).
- Under each panel: beat number, start and end time, exact on-screen text, transition (continuous zoom/morph or `irisWipe`), and key sounds.
- Below the grid, list any scientific facts or numbers verified or assumed.
When I approve it (or after my changes), build `timing.js`, `visuals.js`, and `score.js` (plus `narration.json` if voiceover is requested) reusing the storyboard's drawing code.

WHAT TO BUILD
- Pure deterministic `draw(ctx, W, H, t)` (seeded `H.rng` / `H.makeNoise` only, never `Math.random()`), supporting 16:9 (1280x720) and 9:16 (1080x1920) at 60 fps.
- Shared timing table so `visuals.js` and `score.js` trigger on the exact same timestamps.
- Fonts (self-hosted in `examples/tutorial/public/fonts/fonts.css`): `Inter` (600/800) for clean headlines & giant numbers, `Fredoka` (700) for friendly pill badges.
- Maintain phone-readable hierarchy at 1280x720: headlines >= 48px, labels >= 28px, key stats >= 66px.

STYLE CARD
Name: Flat-Vector Science
Family: Popular Explainer Looks
Engine: `examples/tutorial/src/style/flat-science.js` (`window.FLAT_SCI`)
Look: Kurzgesagt-inspired modern science illustration — zero black outlines, deep cosmic navy-to-violet gradient backdrops (`#0b1026` -> `#2f205f`), luminous multi-stop shaded orbs and capsules with soft crescent rim highlights, vibrant coral (`#ff5d73`), teal (`#29e3c4`), amber (`#ffb647`), and cyan (`#36c5ff`) accents, twinkling starfields, and clean stat cards.
Motion: Elastic pop-ins (`H.ease.back`), steady orbital motion along tilted ellipses (`orbitRing`), smooth curved arrows drawing on (`flowArrow`), seamless scale zooms between micro and macro views, and crisp circular iris wipes (`irisWipe`) between chapters.
How it explains: Makes awe-inspiring scale comparisons, physics, biology, and macro systems immediately clear and joyful through color-coded flat-vector diagrams.

ENGINE API (`window.FLAT_SCI`)
- `PALETTE` — cosmic backdrop stops plus coral, amber, teal, cyan, violet, cream
- `backdrop(ctx, W, H, colors)` — smooth multi-stop vertical gradient sky
- `starfield(ctx, W, H, t, opts)` — deterministic twinkling starfield
- `orb(ctx, cx, cy, r, opts)` — outline-free shaded vector sphere/planet with aura and crescent rim highlight
- `capsule(ctx, x, y, w, h, colTop, colBot)` — shaded rounded vector pill/capsule with specular highlight
- `orbitRing(ctx, cx, cy, rx, ry, rot, opts)` — tilted ellipse track with optional animated orbiting dot
- `badge(ctx, cx, cy, text, opts)` — rounded geometric pill label with soft shadow
- `statCard(ctx, x, y, w, h, value, label, opts)` — high-contrast metric callout card
- `flowArrow(ctx, a, c, b, prog, opts)` — smooth tapered quadratic arrow
- `irisWipe(ctx, W, H, prog, color)` — circular iris scene transition
- `finish(ctx, W, H, t)` — soft print-like grain + cosmic vignette

SOUND PALETTE (`window.SOUND`)
- Primary medium sounds: `pop`, `whoosh`, `swish`, `sparkle`, `ding`, `success`
- Counting & micro-pops (`{ minor: true }` with voiceover): `tick`, `count`, `blip`
- Beds (no voiceover only): `k.music('pad', 0, D, { bpm: 108, gain: 0.45 })`
