// bun run setup-style <prompts/atlas-style.md> [--slug <id>] [--global <NAME>] [--with-lib] [--register] [--dry-run]
// Extracts a reusable style engine (src/style/<slug>.js) from ANY Futurepedia AI Style Atlas prompt markdown,
// parses its STYLE CARD metadata and fonts, and optionally wires it into src/videos/index.ts & src/style/registry.js.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { basename, dirname, join, resolve } from "node:path"
import { parseArgs } from "./social-utils"

const PRIVATE_CACHE_NAMES = new Set(["PAPER", "TONES", "GTONES", "PAPER_CACHE", "WASH_CACHE", "XC", "CACHE"])

export interface ParsedAtlasPrompt {
  name: string
  family: string
  look: string
  motion: string
  howItExplains: string
  fonts: string[]
  slug: string
  globalName: string
  harness: string
  sound: string
  styleSource: string
  helperNames: string[]
  hasEndMarker: boolean
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
}

export function toGlobalName(slug: string): string {
  const cleaned = slug
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toUpperCase()
  return /^[0-9]/.test(cleaned) ? `STYLE_${cleaned}` : cleaned || "CUSTOM_STYLE"
}

export function parseAtlasPrompt(
  md: string,
  opts: { fallbackSlug?: string; slug?: string; globalName?: string } = {}
): ParsedAtlasPrompt {
  const blocks = [...md.matchAll(/```js\r?\n([\s\S]*?)\r?\n```/g)].map((m) => m[1]!)
  if (blocks.length < 3) {
    throw new Error(
      `Expected at least 3 \`\`\`js code blocks (H library, SOUND kit, style source); found ${blocks.length}.`
    )
  }
  const [harness, sound, styleSource] = blocks as [string, string, string]

  const field = (label: string) => {
    const m = md.match(new RegExp(`^${label}:\\s*(.+)$`, "m"))
    return m ? m[1]!.trim() : ""
  }

  const name = field("Name") || opts.fallbackSlug || "Atlas Style"
  const family = field("Family") || "AI Style Atlas"
  const look = field("Look")
  const motion = field("Motion")
  const howItExplains = field("How it explains")

  const fontMatch = md.match(/Load these Google Fonts[^:\n]*:\s*([^\n]+)/i)
  const fonts = fontMatch
    ? fontMatch[1]!
        .split(",")
        .map((s) => s.replace(/\(.*?\)/g, "").trim())
        .filter(Boolean)
    : ["Inter", "IBM Plex Mono"]

  const slug = slugify(opts.slug || (name !== "Atlas Style" ? name : opts.fallbackSlug || "atlas-style"))
  const globalName = toGlobalName(opts.globalName || slug)

  const END_MARKER = "// ===== END EXPLAINER HELPERS ====="
  const hasEndMarker = styleSource.includes(END_MARKER)
  const helperSection = hasEndMarker
    ? styleSource.slice(styleSource.indexOf("{\n") + 2, styleSource.indexOf(END_MARKER))
    : (() => {
        const regIdx = styleSource.indexOf("registerStyle(")
        const openIdx = styleSource.indexOf("{")
        const bodyStart = openIdx >= 0 ? openIdx + 1 : 0
        return regIdx > bodyStart ? styleSource.slice(bodyStart, regIdx) : styleSource
      })()

  // Discover top-level helper functions/consts declared at 2-space indent
  const helperNames = [
    ...helperSection.matchAll(/^ {2}(?:function\s+(\w+)|const\s+(\w+)\s*=|let\s+(\w+)\s*=)/gm),
  ]
    .map((m) => m[1] ?? m[2] ?? m[3]!)
    .filter((n, i, all) => all.indexOf(n) === i && !PRIVATE_CACHE_NAMES.has(n))

  return {
    name,
    family,
    look,
    motion,
    howItExplains,
    fonts,
    slug,
    globalName,
    harness,
    sound,
    styleSource,
    helperNames,
    hasEndMarker,
  }
}

export function buildExtractedEngine(parsed: ParsedAtlasPrompt): string {
  const header = [
    `// ${parsed.name} (${parsed.family}) — extracted from Futurepedia AI Style Atlas prompt.`,
    `// Global: window.${parsed.globalName}`,
  ].join("\n")

  if (parsed.hasEndMarker) {
    const END_MARKER = "// ===== END EXPLAINER HELPERS ====="
    const start = parsed.styleSource.indexOf("{\n") + 2
    const end = parsed.styleSource.indexOf(END_MARKER)
    const helpers = parsed.styleSource.slice(start, end)
    return `${header}\n;(function () {\n${helpers}\n  window.${parsed.globalName} = { ${parsed.helperNames.join(", ")} };\n})();\n`
  }

  // Generic Atlas template: keep the full scoped block, intercept registerStyle() locally so we capture
  // its reference draw/explainer/explainerSound without polluting window.STYLES, and export discovered helpers.
  const openIdx = parsed.styleSource.indexOf("{")
  const closeIdx = parsed.styleSource.lastIndexOf("}")
  const inner = openIdx >= 0 && closeIdx > openIdx ? parsed.styleSource.slice(openIdx + 1, closeIdx) : parsed.styleSource
  const safeExports = parsed.helperNames
    .map((n) => `    ${n}: typeof ${n} !== 'undefined' ? ${n} : undefined`)
    .join(",\n")

  return `${header}
;(function () {
  let __atlasRef = null;
  const registerStyle = (def) => { __atlasRef = def; };
${inner}
  window.${parsed.globalName} = {
${safeExports}${safeExports ? "," : ""}
    __meta: { id: ${JSON.stringify(parsed.slug)}, name: ${JSON.stringify(parsed.name)}, family: ${JSON.stringify(parsed.family)}, fonts: ${JSON.stringify(parsed.fonts)} },
    __reference: __atlasRef,
  };
})();
`
}

export function registerStyleInProject(
  root: string,
  entry: {
    id: string
    name: string
    family: string
    global: string
    source: "template" | "internal"
    file: string
    prompt: string
    fonts: string[]
    sounds: string[]
    summary: string
  }
): { indexUpdated: boolean; registryUpdated: boolean } {
  const indexPath = join(root, "src/videos/index.ts")
  const registryPath = join(root, "src/style/registry.js")
  let indexUpdated = false
  let registryUpdated = false

  if (existsSync(indexPath)) {
    const cur = readFileSync(indexPath, "utf8")
    const importLine = `import "../style/${entry.id}.js"`
    if (!cur.includes(importLine)) {
      const marker = 'import "../style/registry.js"'
      if (cur.includes(marker)) {
        writeFileSync(indexPath, cur.replace(marker, `${importLine}\n${marker}`))
        indexUpdated = true
      }
    }
  }

  if (existsSync(registryPath)) {
    const cur = readFileSync(registryPath, "utf8")
    if (!cur.includes(`id: '${entry.id}'`) && !cur.includes(`id: "${entry.id}"`)) {
      const snippet = `    {\n      id: ${JSON.stringify(entry.id)},\n      name: ${JSON.stringify(entry.name)},\n      family: ${JSON.stringify(entry.family)},\n      global: ${JSON.stringify(entry.global)},\n      source: ${JSON.stringify(entry.source)},\n      file: ${JSON.stringify(entry.file)},\n      prompt: ${JSON.stringify(entry.prompt)},\n      fonts: ${JSON.stringify(entry.fonts)},\n      sounds: ${JSON.stringify(entry.sounds)},\n      summary: ${JSON.stringify(entry.summary)},\n    },\n  ]`
      const updated = cur.replace(/\n  \]\n\n  window\.STYLE_CATALOG/, `\n${snippet}\n\n  window.STYLE_CATALOG`)
      if (updated !== cur) {
        writeFileSync(registryPath, updated)
        registryUpdated = true
      }
    }
  }

  return { indexUpdated, registryUpdated }
}

if (import.meta.main) {
  const { flags, positional } = parseArgs(
    process.argv.slice(2),
    new Set(["with-lib", "register", "dry-run", "help", "h"])
  )
  const promptArg = positional[0]
  if (!promptArg || flags.help || flags.h) {
    console.log(
      "Usage: bun run setup-style <prompts/style.md> [--slug <id>] [--global <NAME>] [--with-lib] [--register] [--dry-run]"
    )
    process.exit(promptArg ? 0 : 1)
  }

  const root = join(import.meta.dir, "..")
  const repoRoot = resolve(root, "../..")
  const candidates = [resolve(promptArg), join(repoRoot, promptArg), join(root, promptArg)]
  const promptPath = candidates.find((p) => existsSync(p))
  if (!promptPath) {
    throw new Error(`Prompt file not found: ${promptArg}`)
  }

  const fallbackSlug = basename(promptPath, ".md")
  const md = readFileSync(promptPath, "utf8")
  const parsed = parseAtlasPrompt(md, {
    fallbackSlug,
    slug: typeof flags.slug === "string" ? flags.slug : undefined,
    globalName: typeof flags.global === "string" ? flags.global : undefined,
  })
  const engineCode = buildExtractedEngine(parsed)
  const outRel = `src/style/${parsed.slug}.js`

  if (flags["dry-run"]) {
    console.log(`[dry-run] Parsed "${parsed.name}" (${parsed.family})`)
    console.log(`  slug:    ${parsed.slug}`)
    console.log(`  global:  window.${parsed.globalName}`)
    console.log(`  fonts:   ${parsed.fonts.join(", ")}`)
    console.log(`  helpers: ${parsed.helperNames.length} (${parsed.helperNames.slice(0, 12).join(", ")}${parsed.helperNames.length > 12 ? ", ..." : ""})`)
    console.log(`  target:  ${outRel}`)
    process.exit(0)
  }

  const write = (rel: string, text: string) => {
    const full = join(root, rel)
    mkdirSync(dirname(full), { recursive: true })
    writeFileSync(full, text)
    console.log(`wrote ${rel}`)
  }

  if (flags["with-lib"]) {
    write("src/lib/harness.js", parsed.harness + "\n")
    write("src/lib/sound.js", parsed.sound + "\n")
  }
  write(outRel, engineCode)

  if (flags.register) {
    const res = registerStyleInProject(root, {
      id: parsed.slug,
      name: parsed.name,
      family: parsed.family,
      global: parsed.globalName,
      source: "template",
      file: outRel,
      prompt: `prompts/${basename(promptPath)}`,
      fonts: parsed.fonts,
      sounds: ["pop", "whoosh", "click", "ding"],
      summary: parsed.look || `${parsed.name} style extracted from AI Style Atlas template.`,
    })
    console.log(`registered: index.ts=${res.indexUpdated}, registry.js=${res.registryUpdated}`)
  } else {
    console.log(`Tip: pass --register to automatically wire ${outRel} into src/videos/index.ts and src/style/registry.js.`)
  }
}
