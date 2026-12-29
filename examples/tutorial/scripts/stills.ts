// bun run stills <id> <t1> <t2> ... [--aspect 16:9|9:16|1:1 | --square] [--hook <id>] [--lang <code>] [--props <json>] [--suffix <name>]
// One PNG per time (seconds), for storyboards and checks: <outDir>/<id>[-<suffix>]-<t>.png
import { mkdirSync } from "node:fs"
import { join } from "node:path"
import { bundle } from "@remotion/bundler"
import { ensureBrowser, openBrowser, renderStill, selectComposition } from "@remotion/renderer"
import { brandEnvVariables } from "./brand-env"
import { variantMedia } from "./narration"
import { resolveProjectDir, syncProjectAssetsToPublic } from "./project-paths"
import { loadSocialEnv } from "./social-utils"
import { parseVariantArgs } from "./variant-args"

const root = join(import.meta.dir, "..")
loadSocialEnv(root)
const { positional, variant, suffix, mediaSuffix, dimensions, aiPlatform, aiPlatformProp, key } = parseVariantArgs(
  process.argv.slice(2)
)
const [id, ...rawTimes] = positional
const times = rawTimes.map((t) => ({ label: t, sec: Number(t) }))

if (!id || times.length === 0 || times.some((t) => Number.isNaN(t.sec) || t.sec < 0)) {
  throw new Error(
    "Usage: bun run stills <id> <t1> <t2> ... [--aspect 16:9|9:16|1:1 | --square] [--hook <id>] [--lang <code>] [--ai-platform <id|none>] [--props <json>] [--suffix <name>]"
  )
}

if (aiPlatformProp && !process.env.REMOTION_AI_PLATFORM) {
  process.env.REMOTION_AI_PLATFORM = aiPlatformProp
}
if (aiPlatform) {
  console.log(`[brand] AI platform badge: ${aiPlatform.name} (${aiPlatform.hashtag}) [${aiPlatform.source ?? "auto"}]`)
}
const projectDir = resolveProjectDir(root, id)
if (projectDir) {
  syncProjectAssetsToPublic(root, projectDir)
}
const outDir = projectDir ? join(projectDir, "out") : join(root, "out")
mkdirSync(outDir, { recursive: true })

const name = suffix ? `${id}-${suffix}` : id
const timeoutInMilliseconds = 10 * 60 * 1000
const envVariables = brandEnvVariables()
const { captionsFile } = variantMedia(id, key, mediaSuffix, false) as { captionsFile?: string }
const inputProps = {
  id,
  withAudio: false,
  variant,
  ...(aiPlatformProp ? { aiPlatform: aiPlatformProp } : {}),
  ...(dimensions ?? {}),
  ...(captionsFile ? { captionsFile } : {}),
}
const serveUrl = await bundle({ entryPoint: join(root, "src/index.ts"), symlinkPublicDir: true })

await ensureBrowser()
const puppeteerInstance = await openBrowser("chrome")
try {
  const composition = await selectComposition({
    serveUrl,
    id,
    inputProps,
    puppeteerInstance,
    envVariables,
    timeoutInMilliseconds,
  })
  for (const t of times) {
    const frame = Math.min(composition.durationInFrames - 1, Math.round(t.sec * composition.fps))
    const output = join(outDir, `${name}-${t.label}.png`)
    await renderStill({
      serveUrl,
      composition,
      frame,
      output,
      inputProps,
      puppeteerInstance,
      envVariables,
      timeoutInMilliseconds,
    })
    console.log(output)
  }
} finally {
  await puppeteerInstance.close({ silent: false })
}
