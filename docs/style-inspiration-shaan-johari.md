# External Style Reference: "Animation styles you can build with Claude (or Codex)"

**Source:** https://ruby-cotija-fb5.notion.site/Animation-styles-you-can-build-with-Claude-or-Codex-3fa28691eca3814ebb34c73a7cc261bf
**Author:** Shaan Johari ([@viashaan](https://www.instagram.com/viashaan)) — all card content, prompts and hex palettes belong to the author.
**Indexed:** 2026-12-12 (the page grows; new parts are added at the top)
**Coverage last updated:** 2026-12-14 (`timeline` engine and its example video)

This file is an **index and gap map only**. It does not copy the author's prompts or recipes —
open the source card when you want the full look (palette, fonts, texture, motion, "never" list,
paste-ready prompt). Use it to decide which looks code-motion already covers and which are
candidates for new style engines in `examples/tutorial/src/style/`.

## How the source cards are structured

Each card is a one-page recipe: what the style suits, the look (colours, free fonts, layout,
texture), how it moves, what breaks it, and a prompt with a `[YOUR WORDS]` slot. The author
suggests saving a frequently used card as a Claude Code slash command
(`.claude/commands/<style>.md` with `$ARGUMENTS` in the slot) — the same pattern fits our
`prompts/*.md` templates.

## Anti-"AI look" checklist (paraphrased from the page's bonus section)

Useful as a lint-style addendum to any of our prompts:

- Glow only when the style is built on glow.
- No sparkle/particle bursts, lens flares or camera shake.
- Prefer cuts or shape morphs over crossfades.
- Reserve bouncy easing for a single moment.
- No glowing grid floors, no corner-pinned text, nothing that reads as a template.

## Index → code-motion coverage

Legend: **✓ engine** = an existing style id covers it closely · **~ partial** = an existing id is
in the same family · **— gap** = no engine yet (candidate).

Parts 1–3 (the 28 single-card styles): **10 ✓ · 11 ~ · 7 gaps**.

### Part 1
| # | Card | Coverage |
|---|------|----------|
| 1 | Glow Orb | ~ `tech-glow` |
| 2 | Frosted Glass UI | — gap |
| 3 | Apple One-Take | ~ `product-launch` |
| 4 | Retro CRT Glow | ✓ `retro-crt` |
| 5 | Oscilloscope | — gap |
| 6 | Magazine Layout and Note | ~ `news-journal` |
| 7 | Blue Editorial | — gap (kinetic editorial type) |
| 8 | Risograph | ✓ `risograph` |
| 9 | Swiss Grid | ✓ `swiss-bauhaus` |
| 10 | Pencil to Blueprint | ✓ `blueprint` |

### Part 2
| # | Card | Coverage |
|---|------|----------|
| 1 | 3D Map Route | ~ `editorial-map` |
| 2 | Exploded Teardown | ~ `xray-scan` / `wireframe` |
| 3 | Ink Wash | ~ `ukiyoe` / `watercolor` |
| 4 | Paper Desk | ~ `origami` |
| 5 | Headline Highlight | ✓ `news-journal` |
| 6 | Stat Chart | ✓ `data-chart` |
| 7 | App Mockup | ~ `product-launch` |
| 8 | Screen-Recording Zoom | — gap |
| 9 | Timeline | ✓ `timeline` |

### Part 3
| # | Card | Coverage |
|---|------|----------|
| 1 | Globe arcs | ~ `editorial-map` |
| 2 | Laptop reveal | ~ `product-launch` |
| 3 | Isometric flow | ~ `clay-iso` |
| 4 | Notification stack | — gap |
| 5 | Before and after slider | — gap |
| 6 | Ranking bars | ✓ `data-chart` |
| 7 | Social post receipt | — gap |
| 8 | Day counter | ✓ `timeline` |
| 9 | Versus | ✓ `timeline` |

### Part 4 — 3D styles
Product turntable, Money stack, Card flip, Receipt, Iceberg, Text thread, Scale lineup,
Milestone trophy, Donut breakdown — all **gaps** (closest family: `clay-iso`, `low-poly`, `voxel`).

### Part 5 — famous-channel looks
Glow World (~ `tech-glow`), Flat Cartoon (~ `flat-science`), Hologram (~ `tech-glow`),
Red Relief (~ `editorial-map`), Ink Doodle (~ `whiteboard`), Deep Time (gap),
Neon Silhouette (~ `synthwave`), POV Doodle (~ `whiteboard`), Blue Grid (~ `blueprint`).

### Part 6 — Black Friday shop posts
Billboard takeover, Branded bag, Low battery alert, Photo pile, Spin to win, Basket fill — all
**gaps** (closest: `product-launch`). Countdown widget (~ `timeline`: the odometer counts down as
well as up).

### Part 7 — big-channel looks
Clay City (~ `clay-iso`), Paint Comic (~ `manga`), Math Space (~ `chalkboard-math`),
Locked Tip Cards (gap), Toy Soldiers (gap), Live Leaderboard (✓ `data-chart`), Crayon Science (~ `flat-science`).

### Part 8 — trending channels/reels
Pixel Quest (✓ `pixel-rpg`), Machine Room (gap), Void Spotlight (~ `film-noir`),
Pop-up Book (~ `origami`), Wreck Timelapse (gap), Bauhaus Blocks (✓ `swiss-bauhaus`),
Lamplit Night (gap), ASCII Render (~ `retro-crt`), Lit Diorama (~ `voxel`),
Painted Empire (~ `editorial-map`), Teal Duotone (~ `risograph`), Sketch Aisle (~ `whiteboard`),
Paper Stage (~ `origami`), Factory Pass (gap), Case File Vector (~ `film-noir`), Giant Lineup (gap).

### Part 9 — motivation & mindset stories
Sink or Kick, Split Lanes, Two Paths, Door Push, Mindset Lanes, Orb Lessons, Rain Ledger,
Lamp Room, Glass Mannequin, Abyss Flat, Test Bay, Dark Macro, Night Climb — mostly **gaps**;
the metaphor-driven ones overlap with `visual-parable`.

### Part 10 — night scenes
Mirror Floor, Night Rooms, Night Tower, Test Loop (gaps), Pixel Night (~ `pixel-rpg`),
Low-Poly Storm (~ `low-poly`).

### Part 11 — newest looks
Lawn Bunker, Specimen Sheet (~ `vintage-lithograph`), Ant Vault, Candy Desk, City Growth
(~ `clay-iso`), Lamp Treehouse, Toy Machines, Paper Maps (~ `editorial-map`), Gloss Blocks,
Soft Pendulum — mostly **gaps**.

## Built from this index

| Engine | Covers | Example video |
|--------|--------|---------------|
| `data-chart` (`window.STATS`) | Stat Chart, Ranking bars, Live Leaderboard | `megacity-race` (+ `-vertical`): UN WUP 2018 bar race, Delhi passes Tokyo by 2028 |
| `timeline` (`window.TIMELINE`) | Timeline, Day counter, Versus | `orbit-firsts` (+ `-vertical`): eight firsts in orbit 1957 → 2015, a 9,131-day ISS counter, Saturn V vs Falcon Heavy |

Both are our own engines and prompts (`prompts/data-chart.md`, `prompts/timeline.md`), written from
the card *names* and the checklist above, not from the author's recipes.

## Highest-value gaps (suggested next engines)

Data/social formats our explainers lack, each reusable across many videos:

1. ~~**Stat Chart / Ranking bars / Live Leaderboard**~~ — built as `data-chart` (`window.STATS`).
2. **Notification stack / Text thread / Social post receipt** — a phone-UI "proof" engine.
3. **Frosted Glass UI** — glassmorphism panels; complements `product-launch`.
4. ~~**Timeline / Day counter**~~ — built as `timeline` (`window.TIMELINE`), which also has a versus board.
5. **Before and after slider** — comparison engine (Versus is covered by `timeline`).

Remaining single-card gaps after these: Frosted Glass UI, Oscilloscope, Blue Editorial,
Screen-Recording Zoom, Notification stack, Before and after slider, Social post receipt.
