I want an animated explainer made in the "Product Launch Reveal" visual style (Popular Explainer Looks). Use `examples/tutorial/src/style/product-launch.js` (`window.LAUNCH_STYLE`), `examples/tutorial/src/lib/harness.js` (`window.H`), and `examples/tutorial/src/lib/sound.js` (`window.SOUND`) as your style engine and audio kit, and build it around my content.

MY CONTENT:
[Describe your product, launch, or topic here, or paste your script. If this is left as is, ask me for it before building.]

STORYBOARD FIRST: before building the animation, make a VISUAL storyboard and wait for my OK.
- One HTML page (or artifact) with a grid of panels, one per beat (about 6-10). Draw each panel using `window.H` and `window.LAUNCH_STYLE` (`stage`, `cam`, `slab`, `gradText`, `callout`, `finish`).
- Under each panel: beat number, start and end time, exact on-screen text, camera move or transition from the previous beat, and key sounds.
- Below the grid, list any facts or numbers assumed or marked illustrative.
When I approve it (or after my changes), build `timing.js`, `visuals.js`, and `score.js` (plus `narration.json` if voiceover is requested) reusing the storyboard's drawing code.

WHAT TO BUILD
- Pure deterministic `draw(ctx, W, H, t)` (seeded `H.rng` / `H.makeNoise` only, never `Math.random()`), supporting 16:9 (1280x720) and 9:16 (1080x1920) at 60 fps.
- Shared timing table so `visuals.js` and `score.js` trigger on the exact same timestamps.
- Fonts (self-hosted in `examples/tutorial/public/fonts/fonts.css`): `Inter` (300/400/600/800) for headlines and metrics, `IBM Plex Mono` (400/600) for spec labels.
- Maintain phone-readable hierarchy at 1280x720: headlines >= 48px, spec labels >= 24px, hero gradient numbers >= 72px.

STYLE CARD
Name: Product Launch Reveal
Family: Popular Explainer Looks
Engine: `examples/tutorial/src/style/product-launch.js` (`window.LAUNCH_STYLE`)
Look: Big-tech keynote product film on a near-black cyclorama stage (`#030304`), soft overhead studio key light, floor reflection pool, subtle bokeh orbs, a beveled glossy hero slab with gliding specular highlights, huge tight-tracked sans headlines, violet-to-orange / teal-to-blue gradient metrics, and crisp hairline spec callouts.
Motion: Rim light reveals the hero slab in the dark; one continuous studio camera (`cam`, `keyed`) orbits and pushes smoothly between beats; words land on cadence (`words`); hairline callouts draw out from anchor dots (`callout`); a bright light-sweep wipe (`sweepWipe`) flips from the dark stage to a pristine white stage (`stage(..., { white: true })`) for the closing tagline.
How it explains: Anchor every beat around one central hero object whose surface transforms to illustrate each feature, keeping typography sparse and sculptural.

ENGINE API (`window.LAUNCH_STYLE`)
- `PALETTE` — dark/light stage colors and gradient presets (`gradViolet`, `gradTeal`, `gradGreen`)
- `cam(c)` & `keyed(keys, t)` — perspective orbit camera and smooth keyframe interpolation
- `stage(ctx, W, H, cam, lights, t)` — dark keynote studio or pristine white stage with bokeh
- `slab(ctx, cam, lights, opts)` — beveled 3D rounded hardware slab with mirror reflection, specular sweep, glowing ring, and custom `onTop` surface renderer
- `gradText(ctx, text, x, y, opts)` — gradient hero metric with optional glow
- `words(ctx, wordList, x, y, t, times, opts)` — staggered word-by-word headline reveal
- `callout(ctx, anchor, elbow, label, sub, prog, opts)` — hairline spec callout
- `sweepWipe(ctx, W, H, prog)` — luminous wipe transition
- `finish(ctx, W, H, t, opts)` — subtle film grain + studio vignette

SOUND PALETTE (`window.SOUND`)
- Big hits: `riser`, `impact`, `ding`, `sparkle`
- UI / spec callouts (`{ minor: true }` with voiceover): `click`, `whoosh`, `tick`
- Beds (no voiceover only): `k.bed('room', 0, D)` or `k.music('pad', 0, D, { gain: 0.45 })`
