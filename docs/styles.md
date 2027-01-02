# Built-in styles

All 31 style engines live in `examples/tutorial/src/style/`. Each one is pure, deterministic Canvas 2D (`H.rng` / `H.makeNoise`), is registered in `window.STYLE_CATALOG` (`src/style/registry.js`), and comes with a prompt template. To see them move, clone the repo and open `examples/tutorial/style-gallery.html` in a browser.

Engine paths below are relative to `examples/tutorial/`. Prompt paths are relative to the repo root.

| Style | Family | Global | Engine File | Prompt Template |
| :--- | :--- | :--- | :--- | :--- |
| **Manga Page** | Hand-Drawn & Print | `MANGA` | `src/style/manga.js` | `prompts/voiceover-video-prompts.md` |
| **Engineering Blueprint** | Technical & Hand-Drawn | `BP` | `src/style/blueprint.js` | `prompts/blueprint.md` (third-party Atlas prompt, not in the repo) |
| **Voxel Diorama** | Dimensional | `VOXEL` | `src/style/voxel.js` | `prompts/voxel-diorama.md` |
| **Kinetic Music Video** | Cinema & Social | `MV` | `src/style/music-video.js` | `prompts/suno-music-video-prompt.md` |
| **Product Launch Reveal** | Popular Explainer Looks | `LAUNCH_STYLE` | `src/style/product-launch.js` | `prompts/product-launch-keynote.md` |
| **Vintage Lithograph** | Print & Archival | `LITHO` | `src/style/lithograph.js` | `prompts/vintage-lithograph.md` |
| **Hidden-Line Wireframe** | Dimensional | `WIREFRAME` | `src/style/wireframe.js` | `prompts/wireframe.md` |
| **Low-Poly Faceted** | Dimensional | `LOWPOLY` | `src/style/low-poly.js` | `prompts/low-poly.md` |
| **Flat-Vector Science** | Popular Explainer Looks | `FLAT_SCI` | `src/style/flat-science.js` | `prompts/flat-science.md` |
| **Tech Glow HUD** | Popular Explainer Looks | `TECH_GLOW` | `src/style/tech-glow.js` | `prompts/tech-glow.md` |
| **Chalkboard / Manim Math** | Technical & Educational | `CHALK_MATH` | `src/style/chalkboard-math.js` | `prompts/chalkboard-math.md` |
| **Paper Cutout / Risograph** | Print & Editorial | `RISO` | `src/style/risograph.js` | `prompts/risograph.md` |
| **Retro CRT / Terminal** | Retro Digital | `CRT` | `src/style/retro-crt.js` | `prompts/retro-crt.md` |
| **Synthwave Neon** | Retro Digital | `SYNTHWAVE` | `src/style/synthwave.js` | `prompts/synthwave.md` |
| **Film Noir Documentary** | Cinema & Archival | `NOIR` | `src/style/film-noir.js` | `prompts/film-noir.md` |
| **Whiteboard Marker** | Hand-Crafted | `WHITEBOARD` | `src/style/whiteboard.js` | `prompts/whiteboard.md` |
| **Watercolor / Botanical Wash** | Hand-Crafted | `WATERCOLOR` | `src/style/watercolor.js` | `prompts/watercolor.md` |
| **Claymation / Isometric Pastel** | Dimensional & Hand-Crafted | `CLAY` | `src/style/clay-iso.js` | `prompts/clay-iso.md` |
| **Editorial Documentary Map** | Print & Editorial | `DOC_MAP` | `src/style/editorial-map.js` | `prompts/editorial-map.md` |
| **Swiss Grid / Bauhaus Kinetic** | Design & Editorial | `SWISS` | `src/style/swiss-bauhaus.js` | `prompts/swiss-bauhaus.md` |
| **Financial Data Journal** | Design & Editorial | `JOURNAL` | `src/style/news-journal.js` | `prompts/news-journal.md` |
| **Neo-Brutalist Social Reels** | Design & Editorial | `BRUTAL` | `src/style/brutalist.js` | `prompts/brutalist.md` |
| **Circuit PCB / Hardware Schematic** | Tech & Science | `PCB` | `src/style/circuit-pcb.js` | `prompts/circuit-pcb.md` |
| **Medical X-Ray / Thermal Scan** | Tech & Science | `XRAY` | `src/style/xray-scan.js` | `prompts/xray-scan.md` |
| **Pixel Art / 16-Bit RPG** | Tech & Science | `PIXEL` | `src/style/pixel-rpg.js` | `prompts/pixel-rpg.md` |
| **Ukiyo-e Woodblock Print** | Art & Craft | `UKIYOE` | `src/style/ukiyoe.js` | `prompts/ukiyoe.md` |
| **Art Deco / Golden Luxury** | Art & Craft | `DECO` | `src/style/art-deco.js` | `prompts/art-deco.md` |
| **Origami / Layered Papercraft** | Art & Craft | `ORIGAMI` | `src/style/origami.js` | `prompts/origami.md` |
| **Visual Parable** | Cinema & Social | `PARABLE` | `src/style/visual-parable.js` | `prompts/visual-parable.md` |
| **Data Chart / Leaderboard** | Data & Finance | `STATS` | `src/style/data-chart.js` | `prompts/data-chart.md` |
| **Timeline / Day Counter** | Data & Finance | `TIMELINE` | `src/style/timeline.js` | `prompts/timeline.md` |

## Add more styles

- **From any Futurepedia AI Style Atlas template:** `cd examples/tutorial && bun run setup-style prompts/<atlas-style>.md --register`
- **Custom internal build:** `cd examples/tutorial && bun run new-style <slug> --name "My Style" --family "Custom"`
