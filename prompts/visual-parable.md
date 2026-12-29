I want an animated short made in the "Visual Parable" storytelling style (Cinema & Social / Wordless Music-Scored 2D Parable). Use `examples/tutorial/src/style/visual-parable.js` (`window.PARABLE`), `examples/tutorial/src/lib/harness.js` (`window.H`), and `examples/tutorial/src/lib/sound.js` (`window.SOUND`) as your style engine and audio kit, and build it around my topic or archetype.

MY CONTENT:
[Describe the zodiac sign, personality paradox, or human-behavior parable here (e.g., "Leo — Too proud to ask, first to give", "Virgo — Fixes everyone's storm while hiding their own", "Libra — Keeps the peace while quietly breaking"). If this is left as is, ask me for it before building.]

STORYBOARD FIRST: before building the animation, make a VISUAL storyboard and wait for my OK.
- One HTML page (or artifact) with a grid of panels, one per beat (6–8 beats over ~24–30 seconds). Draw each panel using `window.H` and `window.PARABLE` (`stageLayout`, `beginStage`, `nightSky`, `twoTierSlope`, `rain`, `boulder`, `rope`, `character`, `endStage`, `header`, `thesisReveal`, `curvedArrow`).
- Under each panel: beat number, start/end time, camera scale (`medium` / `close-up` / `wide two-tier`), character pose & expression state, aura level (`0..1`), weather intensity, exact late-reveal text (only in the final 20% of runtime), and musical/Foley cues.
- The last panel must show the follow CTA pill under the curved arrow (see FOLLOW CTA below).
- Do **not** add voiceover unless explicitly requested — this format is **wordless pantomime carried by expressive music + rain/Foley sound design** (not silent!).

WHAT TO BUILD
- Pure deterministic `draw(ctx, W, H, t)` (seeded `H.rng` only, never `Math.random()`), native 9:16 vertical (`1080×1920`, 60 fps) with adaptive 1:1 and 16:9 support.
- **80/20 Visual-First Rule:** Zero story captions for the first ~80% of the video — only the persistent top series header (`handle` + vector zodiac/archetype glyph + bold title). Crystallize the emotional paradox with a 3-line typographic punchline cascade + glowing hand-drawn curved arrow CTA in the final ~5 seconds.
- **Follow CTA (mandatory):** end on `PARABLE.followCta(...)` — a gold pill reading `ติดตาม <channel handle> · ราศีถัดไปมาพรุ่งนี้ ✨` (`--lang en`: `Follow <handle> · your sign is next ✨`) that lands just under the curved arrow and **holds for at least 2.5 s before the video ends**. Give the final `thesis` beat a 4th timing item for it (~0.6 s after the arrow) and size the beat so the CTA stays up ≥2.5 s. Keep the built-in brand overlay CTA off (`brand.showCta: false`): in 9:16 it sits top-center on the series header. Why: single-sign parables held ~81% of viewers but converted zero followers without it.
- Shared timing table (`timing.js`) so `visuals.js` and `score.js` lock facial snaps, weather shifts, camera cuts, and musical swells to the exact same timestamps.
- Fonts (self-hosted in `examples/tutorial/public/fonts/fonts.css`): `Inter` (600/800) for English titles & punchlines, `Kanit` (600/800) for Thai titles & punchlines. Always render Thai strings whole (never character-sliced).

STYLE CARD
Name: Visual Parable
Family: Cinema & Social
Engine: `examples/tutorial/src/style/visual-parable.js` (`window.PARABLE`)
Look: Pure `#000000` vertical letterbox framing a centered ~1:1 starry night stage with feathered top/bottom black curtains (`beginStage` / `endStage`). Two parallel inclined dark-indigo hillside slopes (`twoTierSlope`) separate the protagonist's burden from another person's struggle. Minimalist luminous-white articulated stick-figure actors carry iconic glowing zodiac headwear/auras (`character`), contrasted against translucent cool-gray bystanders (`role: 'npc'`) and one vivid colored companion (`role: 'companion'`).
Motion: Snap-cut 1-frame facial acting (`strained` ↔ `maskSmile` ↔ `warmSmile` ↔ `sad`), emotional aura dimming/reigniting (`aura: 0..1`), angled rain escalation (`rain`), 3-scale cinematic camera cuts (`cameraAt`), and a late bottom-band thesis cascade (`thesisReveal`) capped by a trim-path glowing hand-drawn curved arrow (`curvedArrow`).
How it tells stories: Lets viewers *feel* an emotional paradox through pure pantomime, weather, light, and music first—so when the two-line thesis lands at the end, it hits like a gut-punch and naturally triggers shares and tags.

ENGINE API (`window.PARABLE`)
- `PALETTE` — pure void black, starry night indigo, warm/dimmed gold aura, coral-magenta accent, companion auburn/pink, translucent NPC gray, faceted stone grays
- `stageLayout(W, H)` — responsive letterbox & safe-zone geometry (`9:16`, `1:1`, `16:9`)
- `cameraAt(keyframes, t)` — deterministic keyframe camera supporting hard cuts (`cut: true`) and cubic ease-in-out pans/zooms
- `beginStage(ctx, W, H, cam, layout)` / `endStage(ctx, W, H, layout)` — clipped 1000×1000 world stage + soft top/bottom pure-black feather curtains
- `nightSky(ctx, t, opts)` — twinkling starry sky that dims as `rainIntensity` rises
- `twoTierSlope(ctx, opts)` + `slopeY(x, tier)` / `slopeAngle(x, tier)` — parallel upper ridge & lower foreground slope with contact helpers
- `rain(ctx, t, intensity, opts)` — diagonal rain streaks + ground splash ticks
- `boulder(ctx, x, y, r, opts)` — faceted moonlight-lit rock with contact shadow, harness wrap, and strain shake
- `rope(ctx, p1, p2, opts)` — taut vibrating rope (`slack: 0`) or sagging abandoned rope (`slack: 1`)
- `zodiacGlyph(ctx, sign, cx, cy, r, opts)` — crisp vector geometry for all 12 zodiac signs
- `character(ctx, opts)` — articulated actor with `role`, `archetype`, `aura`, `pose`, `expression`, `sweat`, `tremble`
- `header(ctx, W, H, layout, opts)` — persistent top series header (`handle`, vector glyph, bold title, optional subtitle)
- `thesisReveal(ctx, W, H, layout, lines, t, opts)` — late-reveal bottom typographic cascade (Thai + English safe-width auto-fit)
- `curvedArrow(ctx, x0, y0, cx, cy, x1, y1, prog, opts)` — glowing hand-drawn trim-path arrow CTA
- `followCta(ctx, W, H, layout, t, { handle, at, y, lang, label?, teaser?, accent? })` — follow pill under the arrow; pass `y` = the arrow's visible bottom + ~12 px. It shrinks to fit above `layout.safe.bottom` and is skipped (never overlaps) when there is no room, as in 1:1 / 16:9 with a 3-line thesis
- `scoreParable(k, opts)` — complete emotional felt-piano/strings + dynamic rain bed + Foley cue scheduler

SOUND PALETTE (`window.SOUND` — NOT Silent!)
- Emotional music bed: custom felt-piano & cello progression inside `PARABLE.scoreParable(k, opts)` (lonely minor → rain tension → warm major lift → poignant resolve)
- Atmospheric beds: `k.bed('room', 0, D)` + `k.bed('rain', rainStart, D)`
- Character Foley & transitions: `pop`, `ding`, `thud`, `whoosh`, `sparkle`, `success`, `stroke`
