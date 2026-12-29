// bun run new-style <slug> [--name "Display Name"] [--family "Custom"] [--global MY_STYLE] [--no-register] [--dry-run]
// Scaffolds a custom internal style engine (src/style/<slug>.js), matching prompt template (prompts/<slug>.md),
// and optionally wires it into src/videos/index.ts and src/style/registry.js.
import { existsSync, mkdirSync, writeFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { registerStyleInProject, slugify, toGlobalName } from "./setup-style"
import { parseArgs } from "./social-utils"

export interface NewStyleSpec {
  slug: string
  name: string
  family: string
  globalName: string
  accent: string
  bg: string
  ink: string
  fonts: string[]
  sounds: string[]
}

function titleCase(slug: string): string {
  return slug
    .split("-")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ")
}

export function buildStyleSpec(
  rawSlug: string,
  opts: Partial<{ name: string; family: string; globalName: string; accent: string; bg: string; ink: string }> = {}
): NewStyleSpec {
  const slug = slugify(rawSlug)
  if (!slug) throw new Error("Style slug must contain at least one letter or digit.")
  return {
    slug,
    name: opts.name || titleCase(slug),
    family: opts.family || "Custom Internal",
    globalName: toGlobalName(opts.globalName || slug),
    accent: opts.accent || "#38bdf8",
    bg: opts.bg || "#0f172a",
    ink: opts.ink || "#f8fafc",
    fonts: ["Inter", "IBM Plex Mono"],
    sounds: ["pop", "whoosh", "click", "ding", "success"],
  }
}

export function scaffoldStyleEngine(spec: NewStyleSpec): string {
  return `// ${spec.name} style engine (${spec.family}).
// Pure deterministic Canvas 2D helpers (seeded H.rng / H.makeNoise only, never Math.random()).
;(function () {
  'use strict'

  const PALETTE = {
    bg: ${JSON.stringify(spec.bg)},
    ink: ${JSON.stringify(spec.ink)},
    accent: ${JSON.stringify(spec.accent)},
    muted: 'rgba(248, 250, 252, 0.72)',
    card: 'rgba(255, 255, 255, 0.08)',
  }

  function backdrop(ctx, W, Hh, opts = {}) {
    ctx.fillStyle = opts.bg || PALETTE.bg
    ctx.fillRect(0, 0, W, Hh)
    const g = ctx.createRadialGradient(W * 0.5, Hh * 0.4, 20, W * 0.5, Hh * 0.5, Math.max(W, Hh) * 0.72)
    g.addColorStop(0, H.rgba(opts.accent || PALETTE.accent, 0.16))
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, Hh)
  }

  function card(ctx, x, y, w, h, opts = {}) {
    const r = opts.radius ?? 16
    ctx.save()
    ctx.fillStyle = opts.bg || PALETTE.card
    ctx.strokeStyle = H.rgba(opts.accent || PALETTE.accent, 0.65)
    ctx.lineWidth = opts.lineWidth ?? 2
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, r)
    ctx.fill()
    ctx.stroke()
    ctx.restore()
  }

  function headline(ctx, text, cx, cy, prog = 1, opts = {}) {
    const p = H.ease.out(H.clamp(prog))
    if (p <= 0) return
    ctx.save()
    ctx.globalAlpha = p
    ctx.fillStyle = opts.color || PALETTE.ink
    ctx.font = opts.font || \`800 \${opts.size || 64}px "Inter", sans-serif\`
    ctx.textAlign = opts.align || 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, cx, cy + (1 - p) * 24)
    ctx.restore()
  }

  function finish(ctx, W, Hh, t = 0) {
    H.grain(ctx, W, Hh, 0.025, 100 + (Math.floor(t * 10) % 4))
    H.vignette(ctx, W, Hh, 0.28, '0,0,0')
  }

  window.${spec.globalName} = {
    PALETTE,
    backdrop,
    card,
    headline,
    finish,
  }
})()
`
}

export function scaffoldPromptTemplate(spec: NewStyleSpec): string {
  return `I want an animated explainer made in the "${spec.name}" visual style (${spec.family}). Use \`examples/tutorial/src/style/${spec.slug}.js\` (\`window.${spec.globalName}\`), \`examples/tutorial/src/lib/harness.js\` (\`window.H\`), and \`examples/tutorial/src/lib/sound.js\` (\`window.SOUND\`) as your style engine and audio kit, and build it around my content.

MY CONTENT:
[Describe your topic or paste your script here. If this is left as is, ask me for it before building.]

STORYBOARD FIRST: before building the animation, make a VISUAL storyboard and wait for my OK.
- One HTML page (or artifact) with a grid of panels, one per beat (about 6-10). Draw each panel using \`window.H\` and \`window.${spec.globalName}\`.
- Under each panel: beat number, start and end time, exact on-screen text, transition from previous beat, and key sounds.
- Below the grid, list any facts or numbers verified or assumed.
When I approve it (or after my changes), build \`timing.js\`, \`visuals.js\`, and \`score.js\` (plus \`narration.json\` if voiceover is requested) reusing the storyboard's drawing code.

WHAT TO BUILD
- Pure deterministic \`draw(ctx, W, H, t)\` (seeded \`H.rng\` / \`H.makeNoise\` only, never \`Math.random()\`), supporting 16:9 (1280x720) and 9:16 (1080x1920) at 60 fps.
- Shared timing table so \`visuals.js\` and \`score.js\` trigger on the exact same timestamps.
- Fonts (self-hosted in \`examples/tutorial/public/fonts/fonts.css\`): ${spec.fonts.map((f) => `\`${f}\``).join(", ")}.

STYLE CARD
Name: ${spec.name}
Family: ${spec.family}
Engine: \`examples/tutorial/src/style/${spec.slug}.js\` (\`window.${spec.globalName}\`)
Look: Custom internal visual style with base \`${spec.bg}\`, ink \`${spec.ink}\`, and accent \`${spec.accent}\`. Customize surface textures, typography, and motion primitives in \`src/style/${spec.slug}.js\`.
Motion: Smooth eased entrances (\`H.ease.out\`), clean visual continuity across beats, and medium-true transitions.

ENGINE API (\`window.${spec.globalName}\`)
- \`PALETTE\` — core surface, ink, and accent colors
- \`backdrop(ctx, W, H, opts)\` — full-frame background with subtle radial accent glow
- \`card(ctx, x, y, w, h, opts)\` — framed callout container
- \`headline(ctx, text, cx, cy, prog, opts)\` — eased display title reveal
- \`finish(ctx, W, H, t)\` — deterministic film grain + vignette pass

SOUND PALETTE (\`window.SOUND\`)
- Primary sounds: ${spec.sounds.map((s) => `\`${s}\``).join(", ")}
`
}

if (import.meta.main) {
  const { flags, positional } = parseArgs(
    process.argv.slice(2),
    new Set(["no-register", "dry-run", "force", "help", "h"])
  )
  const rawSlug = positional[0]
  if (!rawSlug || flags.help || flags.h) {
    console.log(
      'Usage: bun run new-style <slug> [--name "Display Name"] [--family "Custom"] [--global MY_STYLE] [--accent "#38bdf8"] [--bg "#0f172a"] [--no-register] [--dry-run]'
    )
    process.exit(rawSlug ? 0 : 1)
  }

  const spec = buildStyleSpec(rawSlug, {
    name: typeof flags.name === "string" ? flags.name : undefined,
    family: typeof flags.family === "string" ? flags.family : undefined,
    globalName: typeof flags.global === "string" ? flags.global : undefined,
    accent: typeof flags.accent === "string" ? flags.accent : undefined,
    bg: typeof flags.bg === "string" ? flags.bg : undefined,
    ink: typeof flags.ink === "string" ? flags.ink : undefined,
  })

  const root = join(import.meta.dir, "..")
  const repoRoot = resolve(root, "../..")
  const engineRel = `src/style/${spec.slug}.js`
  const enginePath = join(root, engineRel)
  const promptRel = `prompts/${spec.slug}.md`
  const promptPath = join(repoRoot, promptRel)

  if (flags["dry-run"]) {
    console.log(`[dry-run] Would scaffold style "${spec.name}" (${spec.family})`)
    console.log(`  engine:  examples/tutorial/${engineRel} (window.${spec.globalName})`)
    console.log(`  prompt:  ${promptRel}`)
    console.log(`  register: ${!flags["no-register"]}`)
    process.exit(0)
  }

  if (!flags.force && (existsSync(enginePath) || existsSync(promptPath))) {
    throw new Error(`Style "${spec.slug}" already exists. Pass --force to overwrite.`)
  }

  mkdirSync(dirname(enginePath), { recursive: true })
  writeFileSync(enginePath, scaffoldStyleEngine(spec))
  console.log(`wrote examples/tutorial/${engineRel}`)

  mkdirSync(dirname(promptPath), { recursive: true })
  writeFileSync(promptPath, scaffoldPromptTemplate(spec))
  console.log(`wrote ${promptRel}`)

  if (!flags["no-register"]) {
    const res = registerStyleInProject(root, {
      id: spec.slug,
      name: spec.name,
      family: spec.family,
      global: spec.globalName,
      source: "internal",
      file: engineRel,
      prompt: promptRel,
      fonts: spec.fonts,
      sounds: spec.sounds,
      summary: `${spec.name} custom internal style engine.`,
    })
    console.log(`registered: index.ts=${res.indexUpdated}, registry.js=${res.registryUpdated}`)
  }
}
