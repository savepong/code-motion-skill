I want an animated explainer made in the "Timeline / Day Counter" visual style (Data & Finance). Use `examples/tutorial/src/style/timeline.js` (`window.TIMELINE`), `examples/tutorial/src/lib/harness.js` (`window.H`), and `examples/tutorial/src/lib/sound.js` (`window.SOUND`) as your style engine and audio kit, and build it around my content.

MY CONTENT:
[Describe the history: what period, which events matter, and the one moment the viewer should remember. Paste or link the sources. If this is left as is, ask me for it before building.]

DATES FIRST: before any storyboard, list every event as `{ date, label, sub }` with a source for each date. Use full dates (`'1969-07-20'`) where they are known and years where they are not; never invent a day or month. Mark anything approximate ("c. 1450") with `dateLabel`. For a day counter or versus board, list the two dates or the compared numbers with their sources too.

STORYBOARD FIRST: before building the animation, make a VISUAL storyboard and wait for my OK.
- One HTML page (or artifact) with a grid of panels, one per beat (about 5-8). Draw each panel using `window.H` and `window.TIMELINE` (`layout`, `canvas`, `title`, `axis`, `eras`, `events`, `playhead`, `dayCounter`, `versus`, `sourceNote`, `finish`).
- Under each panel: beat number, start and end time, exact on-screen text, which event or number the beat is about, and key sounds.
- Below the grid, list the sources and every approximate date.
When I approve it (or after my changes), build `timing.js`, `visuals.js`, and `score.js` (plus `narration.json` if voiceover is requested) reusing the storyboard's drawing code.

WHAT TO BUILD
- Pure deterministic `draw(ctx, W, H, t)` (no `Math.random()`), supporting 16:9 (1280x720) and 9:16 (1080x1920) at 60 fps. Use `TIMELINE.layout(W, H)`: in 16:9 the rule runs left to right through the middle with cards above and below; in 9:16 it runs top to bottom with cards on the right.
- Shared timing table so `visuals.js` and `score.js` agree. Drive the playhead from the table (`now = fromYear + progress * span`) and get each event's sound cue from `TIMELINE.eventTimes(events, from, to, t0, t1)`, so every pop lands on its frame.
- Keep about 6 events on screen at once (16:9) or 8 (9:16). For a longer history, scroll with `TIMELINE.follow(full, now, spanDays)` or zoom between windows with `TIMELINE.lerpRange(a, b, p)`.
- Fonts (already self-hosted in `examples/tutorial/public/fonts/fonts.css`): `Inter` (500/700/800) for titles, event names and the versus board; `IBM Plex Mono` (600/700) for dates, ticks and values; `Oswald` (700) for odometer digits.
- Phone-readable at 1280x720: titles >= 52px, event names >= 20px, odometer digits >= 120px.

STYLE CARD
Name: Timeline / Day Counter
Family: Data & Finance
Engine: `examples/tutorial/src/style/timeline.js` (`window.TIMELINE`)
Look: An almanac page. Warm paper (`#f3eee4`) with faint ledger lines and a soft vignette, or night (`#15140f`, `dark: true`). A single ink rule with mono year ticks, a short vermilion (`#d9472b`) kicker over the headline, and vermilion reserved for the playhead and the one highlighted event. Eras are pale tinted bands with small caps labels (`TIMELINE.SERIES`).
Motion: The rule draws itself, then the playhead travels it. Each event's stem grows from the rule, its dot lands, and its card slides in once the playhead reaches it. The day counter rolls like a mechanical odometer: digits carry into each other instead of flickering. On the versus board, the names slide in around a "VS" seal and the bars grow out from the spine one row at a time; each row's winner takes its colour.
How it explains: Turns "what happened when" and "how long" into one continuous line the viewer can follow, and "which is bigger" into a single head-to-head board. One highlighted event carries the story.
Never: random event order, dates without a source, cards that overlap the title or footer, more than two colours fighting for attention, cross-dissolves between scenes, 3D rulers, clip-art icons on every event.

ENGINE API (`window.TIMELINE`)
- `PALETTE`, `SERIES`: paper/night, ink, muted, rule, accent; era and event colours
- `layout(W, H)` returns `{ vertical, title, body, track, foot }`. `track` is the rule (`w: 0` when vertical) with the `room` beside it for cards
- `canvas(ctx, W, H, { dark })`: fills paper or night with ledger lines; returns the theme
- `toDay(date)` / `daysBetween(a, b)` / `yearOf(day)` / `formatDate(day, 'year' | 'month' | 'day')` / `formatCount(n)`. Dates are `'YYYY'`, `'YYYY-MM'`, `'YYYY-MM-DD'`, `{ y, m, d }` or a plain (fractional) year number
- `range(from, to)` / `lerpRange(a, b, p)` / `follow(full, now, spanDays, lead)`: the visible window: fixed, zooming or scrolling
- `posOf(track, range, date)`: screen position of a date on the rule
- `title(ctx, L, text, sub, prog)`: slide-up headline with the vermilion kicker
- `axis(ctx, track, range, prog, { step, format })`: the self-drawing rule with year ticks (1/2/5/10/20/25/50… year steps)
- `eras(ctx, track, range, [{ from, to, label, color }], prog)`: tinted bands with labels
- `events(ctx, track, range, list, now, { reveal, dateStyle })`: stems, dots and cards that appear as `now` passes each date; collision-free lanes. Returns the placed cards
- `eventTimes(list, from, to, t0, t1)`: clock times at which a linear playhead reaches each event (for sound cues)
- `playhead(ctx, track, range, now, { label, dateStyle })`: vermilion date pill riding the rule
- `odometer(ctx, x, y, value, { size, digits, align })` / `dayCounter(ctx, x, y, from, to, prog, { size, label, dateStyle })`: rolling digits; the day counter counts the days between two dates and shows the date range underneath
- `versus(ctx, rect, left, right, rows, prog)`: head-to-head board. `left`/`right` are `{ name, color, values }` and `rows` are `[{ key, label, format, lowerWins }]`. Returns each row's winner
- `sourceNote(ctx, L, text, { handle })`: source line bottom-left, handle bottom-right
- `finish(ctx, W, H, t)`: paper grain and a warm vignette

SOUND PALETTE (`window.SOUND`)
- Primary medium sounds: `whoosh` as the rule draws, `pop` (or `paper`) as each event card lands, `ding` on the highlighted event, `tick` / `count` under the odometer, `click` as each versus row resolves, `success` on the final number
- Subtle cadence cues (`{ minor: true }` with voiceover): `tick`, `pop`
- Beds (no voiceover only): `k.music('pulse', 0, D, { bpm: 92, gain: 0.3 })`
