// bun run videomd <export|import|check|inspect> ...
// Bidirectional VIDEO.md v1 interop between JuneYaooo/rea-video (or any videomd package) and code-motion.
import { join, resolve } from "node:path"
import { parseArgs } from "./social-utils"
import {
  estimateTokens,
  exportProjectToVideoMd,
  importVideoMdToProject,
  readVideoMdPackage,
  validateVideoMdPackage,
} from "./videomd-lib"
import { readFileSync } from "node:fs"

function printUsage() {
  console.log(`
Usage: bun run videomd <command> [args]

Commands:
  export <id> [--out <dir>]
      Export a code-motion project (projects/<id> or src/videos/<id>) as a VIDEO.md v1 package.

  import <pkgDir> [options]
      Scaffold a runnable code-motion project from a VIDEO.md v1 package (e.g. rea-video output).
      Options:
        --id <slug>              Target project slug (default: package name)
        --style <name>           Style engine (default: inferred or flat-science / product-launch)
        --lang <en|th>           Narration language (default: card lang)
        --format <explainer|ad>  Project structure (default: explainer)
        --voice-engine <name>    TTS engine override
        --out <dir>              Custom output folder (skips projects/index.ts registration)
        --force                  Overwrite existing visuals.js
        --no-register            Do not add imports to projects/index.ts

  check <pkgDir>
      Validate a directory against the VIDEO.md v1 spec (exit code 1 on violations).

  inspect <pkgDir> [--json]
      Print L0 card metadata, L1 token map, and timeline shot summary.
`)
}

function main() {
  const tutorialRoot = join(import.meta.dir, "..")
  const repoRoot = join(tutorialRoot, "..", "..")
  const { flags, positional } = parseArgs(
    process.argv.slice(2),
    new Set(["help", "h", "force", "no-register", "json"])
  )

  if (flags.help || flags.h || positional.length === 0) {
    printUsage()
    process.exit(0)
  }

  const cmd = positional[0]!
  const target = positional[1]

  if (cmd === "export") {
    if (!target) {
      throw new Error("Missing project <id>. Usage: bun run videomd export <id> [--out <dir>]")
    }
    const res = exportProjectToVideoMd({
      tutorialRoot,
      id: target,
      outDir: typeof flags.out === "string" ? flags.out : undefined,
    })
    const errors = validateVideoMdPackage(res.outDir)
    if (errors.length > 0) {
      throw new Error(`Exported package failed VIDEO.md validation:\n- ${errors.join("\n- ")}`)
    }
    const entryTokens = estimateTokens(readFileSync(res.entryPath, "utf8"))
    console.log(`\n✅ Exported VIDEO.md v1 package for "${target}"`)
    console.log(`   Directory: ${res.outDir}`)
    console.log(`   Shots:     ${res.shots}`)
    console.log(`   Files:     ${res.filesWritten.length}`)
    console.log(`   VIDEO.md:  ~${entryTokens} tokens (validated 0 errors)`)
    return
  }

  if (cmd === "import") {
    if (!target) {
      throw new Error("Missing <pkgDir>. Usage: bun run videomd import <pkgDir> [options]")
    }
    const pkgDir = resolve(target)
    const validationErrors = validateVideoMdPackage(pkgDir)
    if (validationErrors.length > 0) {
      console.warn(`⚠️  VIDEO.md warnings in ${pkgDir}:`)
      for (const err of validationErrors) console.warn(`   - ${err}`)
    }
    const res = importVideoMdToProject({
      repoRoot,
      pkgDir,
      id: typeof flags.id === "string" ? flags.id : undefined,
      style: typeof flags.style === "string" ? flags.style : undefined,
      lang: flags.lang === "th" || flags.lang === "en" ? flags.lang : undefined,
      format: flags.format === "ad" ? "ad" : "explainer",
      voiceEngine: typeof flags["voice-engine"] === "string" ? flags["voice-engine"] : undefined,
      outDir: typeof flags.out === "string" ? flags.out : undefined,
      force: Boolean(flags.force),
      register: !Boolean(flags["no-register"]),
    })
    console.log(`\n✅ Imported VIDEO.md package -> code-motion project "${res.id}"`)
    console.log(`   Folder:     ${res.projectDir}`)
    console.log(`   Style:      ${res.blueprint.style} (${res.blueprint.lang}, ${res.blueprint.format})`)
    console.log(`   Beats:      ${res.blueprint.beats.length} (${res.blueprint.beats.reduce((s, b) => s + b.dur, 0).toFixed(1)}s)`)
    console.log(`   Registered: ${res.registered ? "projects/index.ts" : "no"}`)
    console.log(`\nNext steps:`)
    console.log(`   bun run voiceover-beats ${res.id}`)
    console.log(`   bun run lint-stills ${res.id}`)
    console.log(`   bun run render ${res.id}`)
    return
  }

  if (cmd === "check") {
    if (!target) {
      throw new Error("Missing <pkgDir>. Usage: bun run videomd check <pkgDir>")
    }
    const pkgDir = resolve(target)
    const errors = validateVideoMdPackage(pkgDir)
    if (errors.length === 0) {
      console.log(`OK: ${pkgDir} conforms to VIDEO.md v1`)
      return
    }
    console.error(`❌ ${errors.length} VIDEO.md v1 validation error(s) in ${pkgDir}:`)
    for (const err of errors) console.error(`  - ${err}`)
    process.exit(1)
  }

  if (cmd === "inspect") {
    if (!target) {
      throw new Error("Missing <pkgDir>. Usage: bun run videomd inspect <pkgDir> [--json]")
    }
    const pkg = readVideoMdPackage(resolve(target))
    if (flags.json) {
      console.log(JSON.stringify(pkg, null, 2))
      return
    }
    console.log(`\nVIDEO.md v${pkg.card.videomd}: ${pkg.card.name} (${pkg.card.lang})`)
    console.log(`Description: ${pkg.card.description}`)
    console.log(
      `Source:      ${pkg.card.source.file} (${pkg.card.source.duration}s${pkg.card.source.size ? `, ${pkg.card.source.size}` : ""}${pkg.card.source.fps ? ` @ ${pkg.card.source.fps}fps` : ""})`
    )
    if (pkg.card.made_mix) {
      console.log(`Made mix:    ${JSON.stringify(pkg.card.made_mix)}`)
    }
    console.log(`\nMap (${pkg.map.length} entries):`)
    for (const entry of pkg.map) {
      console.log(`  - ${entry.path} | ${entry.tokens ?? "-"} tok | ${entry.about}`)
    }
    console.log(`\nTimeline (${pkg.timeline.length} shots):`)
    for (const s of pkg.timeline) {
      const label = s.fields.story || s.fields.seen || "(no summary)"
      const made = s.fields.made ? ` [${s.fields.made}]` : ""
      console.log(`  #${String(s.shot).padStart(2, "0")} ${s.start.toFixed(2)}-${s.end.toFixed(2)}s${made} · ${label}`)
    }
    return
  }

  throw new Error(`Unknown subcommand "${cmd}". Run with --help to see usage.`)
}

try {
  main()
} catch (err) {
  console.error(`\n❌ [ERROR] ${(err as Error).message}`)
  process.exit(1)
}
