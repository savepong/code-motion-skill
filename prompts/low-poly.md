I want an animated explainer made in the "Low-Poly Faceted" visual style (Dimensional). Use `examples/tutorial/src/style/low-poly.js` (`window.LOWPOLY`), `examples/tutorial/src/lib/harness.js` (`window.H`), and `examples/tutorial/src/lib/sound.js` (`window.SOUND`) as your style engine and audio kit, and build it around my content.

MY CONTENT:
[Describe your topic or paste your script here. If this is left as is, ask me for it before building.]

STORYBOARD FIRST: before building the animation, make a VISUAL storyboard and wait for my OK.
- One HTML page (or artifact) with a grid of panels, one per beat (about 6-10). Draw each panel using `window.H` and `window.LOWPOLY` (`sky`, `makeCam`, `geodesic`, `drawMesh`, `tag`, `arrow`, `finish`).
- Under each panel: beat number, start and end time, exact on-screen text, camera move or transition from previous beat, and key sounds.
- Below the grid, list any facts or numbers verified or assumed.
When I approve it (or after my changes), build `timing.js`, `visuals.js`, and `score.js` (plus `narration.json` if voiceover is requested) reusing the storyboard's drawing code.

WHAT TO BUILD
- Pure deterministic `draw(ctx, W, H, t)` (seeded `H.rng` / `H.makeNoise` only, never `Math.random()`), supporting 16:9 (1280x720) and 9:16 (1080x1920) at 60 fps.
- Shared timing table so `visuals.js` and `score.js` trigger on the exact same timestamps.
- Fonts (self-hosted in `examples/tutorial/public/fonts/fonts.css`): `Inter` (600/800) for clean geometric headlines and tags, `IBM Plex Mono` (600) for numeric readouts.
- Maintain phone-readable hierarchy at 1280x720: headlines >= 46px, tags >= 28px, key numbers >= 64px.

STYLE CARD
Name: Low-Poly Faceted
Family: Dimensional / Geometric 3D
Engine: `examples/tutorial/src/style/low-poly.js` (`window.LOWPOLY`)
Look: Crisp flat-shaded triangular 3D geometry against warm twilight gradients (indigo `#161b48` through violet `#3a3276` to coral dusk `#f29f7d`). Rotating geodesic crystals and faceted meshes lit by directional sun and cool sky bounce, paired with chamfered cut-corner cream tags and two-tone angular ribbon arrows.
Motion: Smooth 3D camera orbits and pushes through faceted sculptures; crystals rotate with catching specular facets; cut-corner tags pop in with crisp scale easing; two-tone ribbon arrows fold forward to connect cause and effect.
How it explains: Ideal for math, cryptography, algorithms, finance, and conceptual models where abstract ideas become sculpted geometric crystals and faceted monuments.

ENGINE API (`window.LOWPOLY`)
- `PALETTE` — twilight sky stops, cream, deep navy, coral, mint, gold, violet
- `vec` — 3D vector primitives (`sub`, `add`, `scl`, `dot`, `cross`, `norm`)
- `makeCam(pos, yaw, pitch, f, cx, cy)` — 3D perspective camera (`cam.proj(p)`)
- `icosahedron()` & `geodesic(subdivisions, jitter, seed)` — faceted polyhedra generators
- `drawMesh(ctx, cam, mesh, opts)` — painter-sorted directional flat-shaded triangle mesh renderer
- `sky(ctx, W, H, colors)` — multi-stop twilight gradient backdrop
- `tag(ctx, x, y, text, opts)` — chamfered cut-corner two-tone dimensional tag
- `arrow(ctx, a, c, b, prog, colA, w)` — quadratic two-tone angular ribbon arrow
- `finish(ctx, W, H, t)` — subtle film grain + twilight vignette

SOUND PALETTE (`window.SOUND`)
- Primary medium sounds: `pop`, `tock`, `whoosh`, `sparkle`, `ding`, `thud`
- Subtle accents (`{ minor: true }` with voiceover): `tick`, `count`, `click`
- Beds (no voiceover only): `k.music('pad', 0, D, { bpm: 96, gain: 0.5 })`
