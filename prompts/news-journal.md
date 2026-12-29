I want an animated explainer made in the "Financial Data Journal" visual style (Design & Editorial). Use `examples/tutorial/src/style/news-journal.js` (`window.JOURNAL`), `examples/tutorial/src/lib/harness.js` (`window.H`), and `examples/tutorial/src/lib/sound.js` (`window.SOUND`) as your style engine and audio kit, and build it around my content.

MY CONTENT:
[Describe your economics, business, markets, or data-journalism story here. If this is left as is, ask me for it before building.]

STORYBOARD FIRST: before building the animation, make a VISUAL storyboard and wait for my OK.
- One HTML page (or artifact) with a grid of panels, one per beat (about 6-10). Draw each panel using `window.H` and `window.JOURNAL` (`page`, `masthead`, `barChart`, `lineChart`, `ticker`, `pullQuote`, `finish`).
- Under each panel: beat number, start and end time, exact headline/chart labels, data reveal transition, and key sounds.
- Below the grid, list every data point, source, and whether any figure is illustrative.
When I approve it (or after my changes), build `timing.js`, `visuals.js`, and `score.js` (plus `narration.json` if voiceover is requested) reusing the storyboard's drawing code.

WHAT TO BUILD
- Pure deterministic `draw(ctx, W, H, t)` (seeded `H.rng` / `H.makeNoise` only, never `Math.random()`), supporting 16:9 (1280x720) and 9:16 (1080x1920) at 60 fps.
- Shared timing table so `visuals.js` and `score.js` trigger on the exact same timestamps.
- Fonts (self-hosted in `examples/tutorial/public/fonts/fonts.css` plus serif fallback): `Georgia, serif` for authoritative broadsheet headlines, `IBM Plex Mono` (600) for chart axes, percentages, and ticker symbols, `Inter` (600/800) for callout stats.
- Maintain phone-readable hierarchy at 1280x720: headlines >= 44px, chart labels >= 20px, key callouts >= 56px.

STYLE CARD
Name: Financial Data Journal
Family: Design & Editorial / Data Journalism
Engine: `examples/tutorial/src/style/news-journal.js` (`window.JOURNAL`)
Look: Financial Times / Economist / WSJ editorial journalism on signature salmon-cream (`#fff1e5`) or ivory (`#faf7f0`) broadsheet stock, topped with a crimson section tab and double hairline masthead rule, crisp navy (`#0d4f8b`) and crimson (`#d62828`) data visualizations, white pull-quote callouts, and a live bottom dark-slate financial ticker tape.
Motion: Bar charts grow smoothly with ticking data labels (`barChart`), line/area trend curves trace left-to-right with a live pin head (`lineChart`), pull-quote callouts slide onto the margin (`pullQuote`), and the bottom ticker streams continuously (`ticker`).
How it explains: Makes economic trends, market postmortems, startup financials, and policy breakdowns feel immediately credible, crisp, and shareable.

ENGINE API (`window.JOURNAL`)
- `PALETTE` — salmon paper, ivory, charcoal ink, crimson, navy, teal, amber, emerald
- `page(ctx, W, H, opts)` — cached salmon or `ivory: true` textured newsprint sheet
- `masthead(ctx, W, title, section, dateStr, opts)` — crimson editorial tab, section code, serif title & double rule
- `barChart(ctx, x, y, w, h, items, prog, opts)` — animated editorial bar chart with ticking value labels
- `lineChart(ctx, x, y, w, h, values, prog, opts)` — progressive trend line with soft gradient area fill & active pin
- `ticker(ctx, W, y, h, items, t, opts)` — continuous scrolling market/data ticker bar
- `pullQuote(ctx, x, y, w, h, headline, sub, opts)` — crimson-bordered editorial callout box
- `finish(ctx, W, H, t)` — light newsprint grain + warm editorial vignette

SOUND PALETTE (`window.SOUND`)
- Primary medium sounds: `paper`, `stamp`, `typebar`, `ding`, `tick`, `count`
- Subtle data ticks (`{ minor: true }` with voiceover): `tick`, `click`, `key`
- Beds (no voiceover only): `k.bed('room', 0, D, { gain: 0.6 })`
