I want a narrated documentary story video with animated map overlays made in the "Editorial Documentary Map" visual style (Print & Editorial). Use `examples/tutorial/src/lib/world-atlas.js` (`window.WORLD_ATLAS`), `examples/tutorial/src/lib/map.js` (`window.MAP`), `examples/tutorial/src/style/editorial-map.js` (`window.DOC_MAP`), `examples/tutorial/src/lib/harness.js` (`window.H`), and `examples/tutorial/src/lib/sound.js` (`window.SOUND`) as your cartography engine, style layer, and audio kit, and build it around my story.

MY STORY:
[Describe your geographic story, historical event, supply chain, travel route, or geopolitical explainer here, along with key locations, dates, and stats. If this is left as is, ask me for it before building.]

STORYBOARD FIRST: before building the animation, make a VISUAL storyboard and wait for my OK.
- One HTML page (or artifact) with a grid of panels, one per beat (about 6-10). Draw each panel using `window.H`, `window.MAP`, and `window.DOC_MAP` (`cameraAt`, `createProjection`, `renderMap`, `highlightCountry`, `route`, `pin`, `callout`, `headlineBanner`, `statCard`, `hud`, `timeline`, `finish`).
- Under each panel: beat number, start and end time, camera target `(lat, lng, zoom)`, highlighted countries/routes, exact on-screen text, narration lines (~2.2 English words/s), and key sounds.
- Below the grid, list all facts, distances, dates, and coordinates verified or marked illustrative.
When I approve it (or after my changes), build `timing.js`, `visuals.js`, `score.js`, `vertical.js`, and `narration.json` reusing the storyboard's drawing code.

WHAT TO BUILD
- Pure deterministic `draw(ctx, W, H, t)` (seeded `H.rng` / `H.makeNoise` only, never `Math.random()`), supporting 16:9 (1280x720) and 9:16 (1080x1920) at 60 fps.
- Smooth log-zoom camera choreography using `MAP.cameraAt(keyframes, t)` with `MAP.createProjection({ mode: 'mercator' | 'equirectangular' | 'orthographic', ... })`.
- Hybrid vector + optional image backdrop: works 100% offline with bundled Natural Earth 110m countries (`window.WORLD_ATLAS`) and procedural bathymetric relief, OR composites a preloaded high-res satellite/terrain PNG (`video.images` -> `backdropImage` + `backdropBounds`).
- Shared timing table so `visuals.js`, `score.js`, and `narration.json` trigger on the exact same timestamps.
- Fonts (self-hosted in `examples/tutorial/public/fonts/fonts.css`): `Archivo Black` (400) for punchy documentary headlines and big stats, `Inter` (600/800) for card titles and callouts, `IBM Plex Mono` (400/600) for coordinates, dates, scale bars, and timelines.
- Safe margins: keep all callout cards, banners, scale bars, and timelines >= 64px inside frame edges (or pass `clamp: true` on `DOC_MAP.callout`).

STYLE CARD
Name: Editorial Documentary Map
Family: Print & Editorial
Engine: `examples/tutorial/src/lib/map.js` (`window.MAP`) + `examples/tutorial/src/style/editorial-map.js` (`window.DOC_MAP`)
Look: Vox / Johnny Harris documentary cartography — muted sage-parchment oceans (`#d4dfde`), cream cotton-paper continents (`#f4eee1`) with subtle coast drop shadows and latitude/longitude graticules, high-contrast vermilion (`#d93829`) and maritime slate (`#2b5b84`) great-circle routes with paper casings, hatched country highlights, taped cutout callout cards, ochre highlighter sweeps (`#f4c430`), dynamic kilometer scale bars, compass roses, and chapter timelines.
Themes (`DOC_MAP.THEMES`):
- `editorial` (default): warm Vox / Johnny Harris sage-and-cream paper stock
- `archival`: aged sepia atlas parchment with crimson ink
- `tactical`: dark obsidian geopolitics HUD with glowing vermilion & cyan vectors
- `satellite`: translucent borders & high-contrast neon routes over a geo-referenced satellite/terrain PNG
Motion: Camera glides between world, regional, and chokepoint views with logarithmic zoom easing; territories fade in with diagonal print hatching; multi-leg great-circle routes draw smoothly with moving ship/plane/arrow heads; location pins pulse; taped callout cards snap into place on narration beats.

CARTOGRAPHY API (`window.MAP`)
- `getWorldCountries()`, `findCountry(query)`, `getCountryCentroid(query)`, `getCountryBBox(query)` — offline Natural Earth 110m lookup by name, ISO numeric ID, or ISO-2/ISO-3 alias (`'US'`, `'UK'`, `'EG'`, `'TH'`, `'JP'`, etc.)
- `cameraAt(keyframes, t)` — smooth log-zoom + shortest-longitude camera interpolation from `[{ t, lat, lng, zoom }]`
- `createProjection({ mode, width, height, lat, lng, zoom })` — `'mercator'`, `'equirectangular'`, or `'orthographic'` (3D rotating globe)
- `haversineKm(a, b)`, `routeDistanceKm(waypoints)`, `greatCirclePoints(a, b, steps)` — real geodesic math
- `drawImageBackdrop(ctx, proj, imageOrKey, bounds, opts)` — geo-aligned satellite/terrain PNG compositing

STYLE ENGINE API (`window.DOC_MAP`)
- `renderMap(ctx, W, H, cam, opts)` — creates projection (`mercator` / `equirectangular` / `orthographic`), draws ocean, optional `backdropImage` or procedural relief, graticule, coast shadows, land, borders, paper texture, and country highlights, and returns `proj`
- `highlightCountry(ctx, proj, query, opts)` — animated country fill + diagonal print hatch + crisp stroke
- `route(ctx, proj, waypoints, progress, opts)` — multi-leg cased geodesic route with `'arrow' | 'ship' | 'plane' | 'dot' | 'none'` head
- `pin(ctx, proj, lat, lng, opts)` — animated `'editorial' | 'target' | 'city'` pin with radar pulse and label pill
- `callout(ctx, proj, lat, lng, opts)` — geo-anchored leader-line paper card with badge, big stat, title, subtitle, and masking tape
- `headline(ctx, x, y, title, opts)` (alias `headlineBanner`) — documentary chapter headline card with optional yellow highlighter sweep
- `statCard(ctx, x, y, w, h, value, label, opts)` — floating editorial stat card with tape strip
- `hud(ctx, proj, opts)` — dynamic real-km scale bar, compass rose, and optional live coordinate readout
- `timeline(ctx, W, H, progress, stops, opts)` — chapter/year progress bar along bottom edge
- `finish(ctx, W, H, t, opts)` — archival print grain + warm edge vignette + optional cinema letterbox

SOUND PALETTE (`window.SOUND`)
- Primary medium sounds: `paper`, `stroke` (`{ material: 'marker' }`), `whoosh`, `stamp`, `tape`, `tick`, `pop`
- Subtle transitions (`{ minor: true }` with voiceover): `tick`, `swish`, `click`, `pop`
- Beds (no voiceover only): `k.bed('room', 0, D)` or `k.bed('vinyl', 0, D, { gain: 0.4 })`
