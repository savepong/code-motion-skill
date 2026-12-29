I want an animated explainer made in the "Neo-Brutalist Social Reels" visual style (Design & Editorial / High-Retention Social). Use `examples/tutorial/src/style/brutalist.js` (`window.BRUTAL`), `examples/tutorial/src/lib/harness.js` (`window.H`), and `examples/tutorial/src/lib/sound.js` (`window.SOUND`) as your style engine and audio kit, and build it around my content.

MY CONTENT:
[Describe your hook, hot take, listicle, or fast-paced Reels/Shorts topic here. If this is left as is, ask me for it before building.]

STORYBOARD FIRST: before building the animation, make a VISUAL storyboard and wait for my OK.
- One HTML page (or artifact) with a grid of panels, one per beat (about 6-10). Draw each panel using `window.H` and `window.BRUTAL` (`backdrop`, `card`, `wordSlam`, `marquee`, `sticker`, `chunkyBar`, `finish`).
- Under each panel: beat number, start and end time, exact punchy on-screen text (max 3-5 words per hit), slam/snap transition, and key sounds.
- Below the grid, list any facts or numbers verified or assumed.
When I approve it (or after my changes), build `timing.js`, `visuals.js`, and `score.js` (plus `narration.json` if voiceover is requested) reusing the storyboard's drawing code.

WHAT TO BUILD
- Pure deterministic `draw(ctx, W, H, t)` (seeded `H.rng` / `H.makeNoise` only, never `Math.random()`), optimized for 9:16 vertical (1080x1920) as well as 16:9 (1280x720) at 60 fps.
- Shared timing table so `visuals.js` and `score.js` trigger on the exact same timestamps.
- Fonts (self-hosted in `examples/tutorial/public/fonts/fonts.css`): `Archivo Black` (400) for giant word-slam titles, stickers, and marquee banners; `Inter` (800) for card stats.
- Keep text oversized and unmistakable on phones: word slams >= 72px, card headlines >= 44px.

STYLE CARD
Name: Neo-Brutalist Social Reels
Family: Design & Editorial / High-Retention Social
Engine: `examples/tutorial/src/style/brutalist.js` (`window.BRUTAL`)
Look: Loud, unapologetic neo-brutalist zine graphics — dotted off-white canvas (`#f7f5ed`), jet-black 4px borders, solid 8px hard offset shadows, electric acid lime (`#d9ff00`), hot magenta (`#ff2e93`), cyber cyan (`#00e5ff`), and bright yellow (`#ffe600`) accent blocks, scrolling marquee tape ribbons, and spiky starburst sticker badges.
Motion: Fast, punchy pattern interrupts every 1.5-2 seconds — words slam in with elastic overshoot (`wordSlam`), cards snap onto the canvas (`card`), tilted marquee tapes stream across the background (`marquee`), and starburst stickers pop onto key numbers (`sticker`).
How it explains: Built specifically for scroll-stopping Shorts, Reels, and TikTok hooks where kinetic typography and bold contrast hold viewers even on mute.

ENGINE API (`window.BRUTAL`)
- `PALETTE` — zine off-white, jet black, acid lime, yellow, magenta, cyan, orange
- `backdrop(ctx, W, H, opts)` — flat solid canvas with crisp geometric dot pattern
- `card(ctx, x, y, w, h, opts)` — thick-bordered block with solid hard offset shadow
- `wordSlam(ctx, text, cx, cy, prog, opts)` — elastic overshoot slam title (optional `pill: true` box)
- `marquee(ctx, W, y, h, phrase, t, opts)` — infinite scrolling horizontal or tilted banner ribbon
- `sticker(ctx, cx, cy, r, text, opts)` — spiky starburst badge with hard offset shadow
- `chunkyBar(ctx, x, y, w, h, ratio, opts)` — bold outlined progress/comparison bar
- `finish(ctx, W, H, t)` — subtle gritty zine grain

SOUND PALETTE (`window.SOUND`)
- Primary medium sounds: `slap`, `impact`, `pop`, `stamp`, `whoosh`, `blip`
- Rapid rhythm accents (`{ minor: true }` with voiceover): `tick`, `click`, `swish`
- Beds (no voiceover only): `k.music('pulse', 0, D, { bpm: 128, gain: 0.55 })`
