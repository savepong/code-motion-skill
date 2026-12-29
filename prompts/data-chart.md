I want an animated explainer made in the "Data Chart / Leaderboard" visual style (Data & Finance). Use `examples/tutorial/src/style/data-chart.js` (`window.STATS`), `examples/tutorial/src/lib/harness.js` (`window.H`), and `examples/tutorial/src/lib/sound.js` (`window.SOUND`) as your style engine and audio kit, and build it around my content.

MY CONTENT:
[Describe the numbers story: who is competing, over what period, and the one change the viewer should remember. Paste or link the dataset. If this is left as is, ask me for it before building.]

DATA FIRST: before any storyboard, write the dataset as keyframes (`[{ t, values: { name: number } }]`) with a source for every series. Mark any value that is estimated or interpolated. Never invent numbers; if a value is missing, ask me.

STORYBOARD FIRST: before building the animation, make a VISUAL storyboard and wait for my OK.
- One HTML page (or artifact) with a grid of panels, one per beat (about 5-8). Draw each panel using `window.H` and `window.STATS` (`layout`, `canvas`, `title`, `bigStat`, `barRace`, `leaderboard`, `lineChart`, `sourceNote`, `finish`).
- Under each panel: beat number, start and end time, exact on-screen text, which rank change or value the beat is about, and key sounds.
- Below the grid, list the data sources and every assumed value.
When I approve it (or after my changes), build `timing.js`, `visuals.js`, and `score.js` (plus `narration.json` if voiceover is requested) reusing the storyboard's drawing code.

WHAT TO BUILD
- Pure deterministic `draw(ctx, W, H, t)` (no `Math.random()`), supporting 16:9 (1280x720) and 9:16 (1080x1920) at 60 fps. Use `STATS.layout(W, H)` so title, plot and footnote bands adapt to either aspect.
- Shared timing table so `visuals.js` and `score.js` trigger on the exact same timestamps. Keyframe `t` values in the data should come from that table, so rank swaps land on the beat.
- Fonts (already self-hosted in `examples/tutorial/public/fonts/fonts.css`): `Inter` (600/700/800) for titles, names and hero numbers; `IBM Plex Mono` (400/600) for values, axis ticks, ranks and the source note.
- Phone-readable at 1280x720: titles >= 52px, bar labels and values >= 22px, hero stats >= 120px, at most 8 bars on screen (6 for 9:16).

STYLE CARD
Name: Data Chart / Leaderboard
Family: Data & Finance
Engine: `examples/tutorial/src/style/data-chart.js` (`window.STATS`)
Look: Broadcast data graphics on a near-black slate (`#0d1117`) or warm paper (`#f6f5f1`, `dark: false`). Eight fixed categorical colours (`STATS.SERIES`, each series keeps its colour for the whole video), hairline value gridlines, tabular mono numbers, green `#2fbf71` / red `#e5484d` only for up/down movement, amber `#ffb224` reserved for the one highlighted series.
Motion: Values ease between keyframes; bars grow and rows slide into their new rank instead of jumping (`barRace` / `leaderboard`, tune with `swap`); the axis rescales smoothly with the leader; lines draw left to right with a labelled end dot (`lineChart`); hero numbers count up once (`bigStat`). Changes happen by motion, never by dissolve.
How it explains: Turns rankings, market share, growth and "who overtook whom" into a race the viewer can follow. One highlighted series carries the story.
Never: glow, particles, 3D bars, pie charts with more than 4 slices, crossfades between charts, bouncing every bar, unlabelled axes, numbers without a source line.

ENGINE API (`window.STATS`)
- `PALETTE`, `SERIES` — slate/paper backgrounds, ink, muted, grid, up/down, highlight; categorical series colours
- `layout(W, H)` — `{ vertical, title, plot, foot }` safe rectangles for 16:9 and 9:16
- `canvas(ctx, W, H, opts)` — fills the background (`dark: false` for paper); returns the theme
- `formatValue(v, { prefix, suffix, decimals, compact, signed })` — `1.2M`, `$4,500`, `+3.1%`
- `countUp(from, to, prog)` / `niceScale(min, max, ticks)` — eased count and 1-2-2.5-5 axis steps
- `interpolateFrames(frames, t, { ease })` / `rankOf(values)` / `rankedRows(frames, t, { swap, ease })` (`ease: 'linear'` for an even pace) — keyframed data and fractional ranks
- `title(ctx, L, text, sub, prog, opts)` — clipped slide-up headline with subtitle
- `bigStat(ctx, x, y, value, label, prog, { size, format, delta })` — count-up hero number with optional ▲/▼ delta
- `barRace(ctx, rect, frames, t, { top, highlight, colors, format, period, swap, fixedMax })` — horizontal bar race; `period` can be a function of `t` for the big year label
- `leaderboard(ctx, rect, frames, t, { top, highlight, format })` — ranked table with movement arrows vs the first keyframe
- `lineChart(ctx, rect, series, prog, { xLabels, format, zero })` — progressive multi-series line chart
- `valueAxis(ctx, rect, scale, { orientation })` — hairline gridlines with tick labels
- `sourceNote(ctx, L, text, { handle })` — source line bottom-left, handle bottom-right
- `finish(ctx, W, H, t)` — very light grain; charts stay crisp

SOUND PALETTE (`window.SOUND`)
- Primary medium sounds: `tick` / `count` under count-ups, `click` on each rank swap, `tock` when a chart lands, `whoosh` on chart-to-chart moves, `ding` / `success` when the highlighted series takes first place
- Subtle cadence cues (`{ minor: true }` with voiceover): `tick`, `count`
- Beds (no voiceover only): `k.music('pulse', 0, D, { bpm: 104, gain: 0.34 })`
