// bun run social <id> [--hook <id>] [--lang <code>] [--ai-platform <id|auto|none>]
// Writes <outDir>/<id>[-<variant>].social.json: title, description, tags and YouTube chapters for one rendered
// variant, ready to paste or hand to an uploader. Nothing is uploaded or posted.
// Text comes from narration.json's `social` block (a translation's own block wins); chapters come from
// beats that have a `chapter` title.
import { existsSync, mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { detectAiPlatform } from "../src/lib/aiPlatform"
import { baseLang, loadSpec, root, variantFiles, variantName } from "./narration"
import { detectContentLanguage, loadSocialEnv } from "./social-utils"
import { parseFlags } from "./variant-args"
import { injectProvenanceIntoDescription, resolveSyntheticMediaDisclosure } from "./youtube-policy"

loadSocialEnv(root)
const { flags, positional } = parseFlags(process.argv.slice(2))
const id = positional[0]
if (!id) {
  console.log("Usage: bun run social <id> [--hook <id>] [--lang <code>] [--ai-platform <id|auto|none>]")
  process.exit(1)
}
const key = { hook: flags.hook, lang: flags.lang }
const spec = loadSpec(id, key)
const base = loadSpec(id)
const files = variantFiles(id, variantName(id, key))
const social = { ...base.social, ...spec.social }
const warnings: string[] = []

const stamp = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`
// YouTube only shows chapters when the first starts at 0:00, there are at least three, and each lasts 10s+.
const marked = spec.beats.filter((b) => b.chapter)
let chapters: { start: number; title: string }[] = marked.map((b, i) => ({ start: i === 0 ? 0 : b.start, title: b.chapter! }))
if (chapters.length) {
  const short = chapters.find((c, i) => (chapters[i + 1]?.start ?? spec.duration) - c.start < 10)
  if (chapters.length < 3) warnings.push(`only ${chapters.length} chapter(s); YouTube needs at least 3`)
  if (short) warnings.push(`chapter "${short.title}" is under 10s; YouTube needs 10s each`)
  if (chapters.length < 3 || short) chapters = []
}

const aiPlatform = detectAiPlatform({ override: flags["ai-platform"], cwd: process.cwd() })
const baseTags = social.tags ?? []
const tags =
  aiPlatform && !baseTags.some((t) => t.toLowerCase() === aiPlatform.tag)
    ? [...baseTags, aiPlatform.tag]
    : baseTags
const hashtagList = baseTags
  .slice(0, 3)
  .map((t) => `#${t.replace(/[^\p{L}\p{M}\p{N}]/gu, "")}`)
  .filter((h) => h.length > 1)
if (aiPlatform && !hashtagList.some((h) => h.toLowerCase() === aiPlatform.hashtag.toLowerCase())) {
  hashtagList.push(aiPlatform.hashtag)
}
const hashtags = hashtagList.join(" ")
const baseDescription = [
  social.description ?? "",
  chapters.length ? chapters.map((c) => `${stamp(c.start)} ${c.title}`).join("\n") : "",
  hashtags,
]
  .filter(Boolean)
  .join("\n\n")

const synthetic = resolveSyntheticMediaDisclosure({
  configValue: social.containsSyntheticMedia,
  description: baseDescription,
  tags,
})
const detectedLang = detectContentLanguage(
  `${social.title ?? ""} ${baseDescription} ${spec.beats.map((b) => b.text).join(" ")}`,
  spec.locale ?? spec.voice
)
const provenanceResult = injectProvenanceIntoDescription(baseDescription, {
  channel: flags.channel ?? social.channel ?? process.env.REMOTION_YOUTUBE_CHANNEL ?? "default",
  lang: detectedLang,
  provenance: social.provenance,
})
const description = provenanceResult.description

if (!social.title) warnings.push("no social.title in narration.json")
if (key.lang && key.lang !== baseLang(base)) {
  for (const field of ["title", "description"] as const) {
    if (base.social?.[field] && !spec.social?.[field]) warnings.push(`${field} isn't translated; using narration.json's`)
  }
}
if ((social.title ?? "").length > 100) warnings.push("title is over YouTube's 100 characters")
if (description.length > 5000) warnings.push("description is over YouTube's 5000 characters")
if (!existsSync(files.mp4)) warnings.push(`${files.mp4} hasn't been rendered yet`)

mkdirSync(files.outDir, { recursive: true })
const out = join(files.outDir, `${files.stem}.social.json`)
const manifest = {
  video: files.mp4,
  variant: key,
  locale: spec.locale ?? spec.voice?.slice(0, 5),
  duration: spec.duration,
  title: social.title ?? "",
  description,
  tags,
  chapters,
  containsSyntheticMedia: synthetic.containsSyntheticMedia,
  hook: key.hook ? spec.beats[0]!.text : undefined,
}
writeFileSync(out, JSON.stringify(manifest, null, 2))
console.log(`Wrote ${out}`)
for (const w of warnings) console.warn(`  warning: ${w}`)
