// bun run localize:yt <projectId> [--langs en,th,es,pt,ja,id,ko] [--with-srt] [--provider auto|aipass|gemini|openai|anthropic] [--force] [--dry-run]
// Generates multi-language YouTube title/description localizations (and optional translated .srt CC tracks)
// and merges them into projects/<id>/social.json so `bun run upload:yt` unlocks worldwide YouTube Search & CTR.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import {
  callOpenAiCompatibleChat,
  type LlmProvider,
  resolveActiveLlmProvider,
} from "../../../studio/lib/llm"
import {
  getProjectPaths,
  loadSocialEnv,
  parseArgs,
  resolveContentLanguage,
  type SocialConfig,
} from "./social-utils"
import {
  captionLanguageDisplayName,
  looksLikeLanguageCode,
  mergeYouTubeLocalizations,
  normalizeCaptionLanguage,
  safeSlice,
  type YouTubeLocalizationsMap,
} from "./youtube-meta"

const tutorialRoot = join(import.meta.dir, "..")
const repoRoot = join(tutorialRoot, "..", "..")
loadSocialEnv(tutorialRoot)

export const GLOBAL_GROWTH_LANGS = ["en", "th", "es", "pt", "ja", "id", "ko"] as const

export interface SrtCue {
  index: number
  timing: string
  text: string
}

export function buildDefaultTargetLangs(defaultLang: string, explicitLangs?: string): string[] {
  const basePrimary = normalizeCaptionLanguage(defaultLang).toLowerCase().split("-")[0]!
  const rawList = explicitLangs?.trim()
    ? explicitLangs.split(",").map((s) => s.trim()).filter(Boolean)
    : [...GLOBAL_GROWTH_LANGS]
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of rawList) {
    if (/[\\/]|\.\./.test(raw)) {
      throw new Error(`Invalid language code "${raw}": path characters are not allowed.`)
    }
    const norm = normalizeCaptionLanguage(raw)
    if (!looksLikeLanguageCode(norm)) {
      throw new Error(`Invalid BCP-47 language code "${raw}". Example: en, th, es, pt-BR, ja, zh-Hans.`)
    }
    const primary = norm.toLowerCase().split("-")[0]!
    if (primary === basePrimary) continue
    if (!seen.has(norm.toLowerCase())) {
      seen.add(norm.toLowerCase())
      out.push(norm)
    }
  }
  return out
}

export function parseSrtCues(srtContent: string): SrtCue[] {
  const blocks = srtContent.replace(/\r\n/g, "\n").trim().split(/\n{2,}/)
  const cues: SrtCue[] = []
  for (const block of blocks) {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean)
    if (lines.length < 3) continue
    const timingIdx = lines.findIndex((l) => l.includes("-->"))
    if (timingIdx === -1) continue
    const index = Number(lines[timingIdx - 1]) || cues.length + 1
    const timing = lines[timingIdx]!
    const text = lines.slice(timingIdx + 1).join("\n")
    cues.push({ index, timing, text })
  }
  return cues
}

export function serializeSrtCues(cues: SrtCue[]): string {
  return (
    cues
      .map((c, idx) => `${idx + 1}\n${c.timing}\n${c.text.trim()}`)
      .join("\n\n") + "\n"
  )
}

export function extractJsonObject<T = Record<string, unknown>>(rawText: string): T {
  const trimmed = rawText.trim()
  const tryParseSlice = (text: string): T | null => {
    const firstBrace = text.indexOf("{")
    const lastBrace = text.lastIndexOf("}")
    if (firstBrace === -1 || lastBrace === -1 || lastBrace < firstBrace) return null
    try {
      return JSON.parse(text.slice(firstBrace, lastBrace + 1)) as T
    } catch {
      return null
    }
  }

  // Try outermost JSON first (safe even if translated descriptions contain ``` code blocks)
  const outer = tryParseSlice(trimmed)
  if (outer !== null) return outer

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
  if (fenced) {
    const inner = tryParseSlice(fenced[1]!.trim())
    if (inner !== null) return inner
  }

  throw new Error(`LLM response did not contain a valid JSON object: ${trimmed.slice(0, 200)}`)
}

const SUPPORTED_LLM_PROVIDERS = new Set(["auto", "aipass", "gemini", "openai", "anthropic"])

async function callLlmJson(prompt: string, providerOverride?: string): Promise<{ text: string; provider: string }> {
  const normalizedOverride = providerOverride?.trim().toLowerCase()
  if (normalizedOverride && !SUPPORTED_LLM_PROVIDERS.has(normalizedOverride)) {
    throw new Error(
      `Unsupported --provider "${providerOverride}". Expected one of: auto, aipass, gemini, openai, anthropic.`
    )
  }
  const requested =
    normalizedOverride && normalizedOverride !== "auto"
      ? (normalizedOverride as LlmProvider)
      : undefined
  const provider = requested ?? resolveActiveLlmProvider(process.env, { repoRoot })
  if (!provider) {
    throw new Error(
      `No LLM API key configured. Set AIPASS_API_KEY, GEMINI_API_KEY, OPENAI_API_KEY, or ANTHROPIC_API_KEY in .env.`
    )
  }

  if (provider === "gemini") {
    const apiKey = process.env.GEMINI_API_KEY?.trim()
    if (!apiKey) throw new Error("GEMINI_API_KEY is not set.")
    const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash"
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`
    const payload = JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: "application/json", temperature: 0.3 },
    })
    for (let attempt = 1; attempt <= 4; attempt++) {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: payload,
        signal: AbortSignal.timeout(90_000),
      })
      if (res.ok) {
        const data = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
        }
        return { text: data.candidates?.[0]?.content?.parts?.[0]?.text || "", provider: `gemini:${model}` }
      }
      const errText = await res.text()
      if ((res.status === 429 || res.status >= 500) && attempt < 4) {
        const delayMatch = errText.match(/retry in\s+(\d+(?:\.\d+)?)s/i) || errText.match(/"retryDelay"\s*:\s*"(\d+)s"/i)
        const waitSec = delayMatch ? Math.min(Math.ceil(Number(delayMatch[1])) + 2, 65) : 15 * attempt
        console.warn(`   ⏳ Gemini ${res.status} rate limit (attempt ${attempt}/4); waiting ${waitSec}s...`)
        await new Promise((r) => setTimeout(r, waitSec * 1000))
        continue
      }
      throw new Error(`Gemini API error (${res.status}): ${errText}`)
    }
    throw new Error("Gemini API request failed after retries.")
  }

  if (provider === "anthropic") {
    const apiKey = process.env.ANTHROPIC_API_KEY?.trim()
    if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not set.")
    const model = process.env.ANTHROPIC_MODEL?.trim() || "claude-sonnet-4-20250514"
    const payload = JSON.stringify({
      model,
      max_tokens: 8192,
      messages: [{ role: "user", content: prompt }],
    })
    for (let attempt = 1; attempt <= 4; attempt++) {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
          "Content-Type": "application/json",
        },
        body: payload,
        signal: AbortSignal.timeout(90_000),
      })
      if (res.ok) {
        const data = (await res.json()) as { content?: Array<{ text?: string }> }
        return { text: data.content?.map((c) => c.text || "").join("\n") || "", provider: `anthropic:${model}` }
      }
      const errText = await res.text()
      if ((res.status === 429 || res.status >= 500) && attempt < 4) {
        const retryAfter = Number(res.headers.get("retry-after"))
        const waitSec = Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(Math.ceil(retryAfter) + 1, 65) : 15 * attempt
        console.warn(`   ⏳ Anthropic ${res.status} rate limit (attempt ${attempt}/4); waiting ${waitSec}s...`)
        await new Promise((r) => setTimeout(r, waitSec * 1000))
        continue
      }
      throw new Error(`Anthropic API error (${res.status}): ${errText}`)
    }
    throw new Error("Anthropic API request failed after retries.")
  }

  const res = await callOpenAiCompatibleChat({
    provider,
    messages: [{ role: "user", content: prompt }],
    jsonMode: true,
    repoRoot,
    stage: "generate",
  })
  return { text: res.text, provider: `${res.provider}:${res.model}` }
}

async function translateMetadataBatch(params: {
  sourceLang: string
  title: string
  description: string
  targetLangs: string[]
  provider?: string
}): Promise<{ localizations: YouTubeLocalizationsMap; providerUsed: string }> {
  const langList = params.targetLangs
    .map((l) => `"${l}" (${captionLanguageDisplayName(l)})`)
    .join(", ")

  const prompt = `You are a YouTube global growth localization specialist.
Translate the following YouTube video title and description from "${params.sourceLang}" into these target languages: ${langList}.

Rules:
1. Return ONLY a strict JSON object mapping each exact BCP-47 language code (${params.targetLangs.map((l) => `"${l}"`).join(", ")}) to { "title": "...", "description": "..." }.
2. Each localized "title" MUST be natural, high-CTR in the target language, and strictly <= 95 characters. Preserve "#shorts" if present in the source title.
3. Preserve all URLs, @handles (like @yourchannel, @yourhandle), numbers, timestamps (0:00, 1:30), and code/product names accurately.
4. Adapt hashtags cleanly into the target language where natural while keeping brand tags (#shorts, #buildwithgemini, etc.).

Source Title:
${params.title}

Source Description:
${params.description}

Return JSON only.`

  const { text, provider } = await callLlmJson(prompt, params.provider)
  const parsed = extractJsonObject<Record<string, { title?: string; description?: string }>>(text)

  const localizations: YouTubeLocalizationsMap = {}
  for (const lang of params.targetLangs) {
    const entry = parsed[lang] ?? parsed[lang.toLowerCase()]
    const cleanTitle = entry?.title?.replace(/[\r\n]+/g, " ").trim()
    if (cleanTitle) {
      localizations[lang] = {
        title: safeSlice(cleanTitle, 100),
        description: safeSlice((entry?.description ?? params.description).trim(), 5000),
      }
    }
  }
  if (params.targetLangs.length > 0 && Object.keys(localizations).length === 0) {
    throw new Error(
      `LLM (${provider}) returned 0 valid localized entries for targets: ${params.targetLangs.join(", ")}.`
    )
  }
  return { localizations, providerUsed: provider }
}

const SRT_BATCH_SIZE = 40

async function translateSrtChunk(params: {
  cues: SrtCue[]
  sourceLang: string
  targetLang: string
  provider?: string
}): Promise<SrtCue[]> {
  let lastError: Error | null = null
  for (let attempt = 1; attempt <= 2; attempt++) {
    const prompt = `Translate these subtitle lines from "${params.sourceLang}" to "${params.targetLang}" (${captionLanguageDisplayName(params.targetLang)}).
Keep each line concise and natural for YouTube Closed Captions.
Return ONLY a JSON object: { "lines": ["translated line 1", "translated line 2", ...] } with EXACTLY ${params.cues.length} items in the same order (do NOT merge or split items).

Input lines:
${JSON.stringify(params.cues.map((c) => c.text), null, 2)}`

    const { text } = await callLlmJson(prompt, params.provider)
    const parsed = extractJsonObject<{ lines?: string[] }>(text)
    if (Array.isArray(parsed.lines) && parsed.lines.length === params.cues.length) {
      return params.cues.map((cue, idx) => ({
        ...cue,
        text: String(parsed.lines![idx] ?? cue.text).trim(),
      }))
    }
    lastError = new Error(
      `Subtitle translation for "${params.targetLang}" returned ${parsed.lines?.length ?? 0} lines (expected ${params.cues.length}).`
    )
  }
  throw lastError!
}

async function translateSrtForLang(params: {
  cues: SrtCue[]
  sourceLang: string
  targetLang: string
  provider?: string
}): Promise<SrtCue[]> {
  const out: SrtCue[] = []
  for (let offset = 0; offset < params.cues.length; offset += SRT_BATCH_SIZE) {
    const chunk = params.cues.slice(offset, offset + SRT_BATCH_SIZE)
    const translated = await translateSrtChunk({
      cues: chunk,
      sourceLang: params.sourceLang,
      targetLang: params.targetLang,
      provider: params.provider,
    })
    out.push(...translated)
  }
  return out
}

async function main() {
  const { flags, positional } = parseArgs(process.argv.slice(2))
  const id = positional[0]
  if (!id || flags.help || flags.h) {
    console.log(`
Usage: bun run localize:yt <projectId> [options]

Options:
  --langs <list>       Target BCP-47 languages (default: global pack excluding source lang: en,th,es,pt,ja,id,ko)
  --with-srt           Also translate base .srt captions into out/<id>.<lang>.srt and register in social.json
  --provider <name>    auto | aipass | gemini | openai | anthropic (default: auto)
  --force              Overwrite existing language entries in social.json
  --dry-run            Preview target languages and paths without calling LLM or writing files

Examples:
  bun run localize:yt knight-capital-bug-v2 --langs th,es,pt,ja,id,ko --with-srt
  bun run localize:yt isan-ghost-ep01 --langs en,ja,es,id --dry-run
`)
    process.exit(id ? 0 : 1)
  }

  const { projectDir, socialJsonPath: socialPath } = getProjectPaths(tutorialRoot, id)
  if (!projectDir || !socialPath || !existsSync(socialPath)) {
    throw new Error(`Missing social.json for project "${id}". Create social.json first before localizing.`)
  }

  const socialConfig = JSON.parse(readFileSync(socialPath, "utf8")) as SocialConfig
  if (!socialConfig.youtube?.title) {
    throw new Error(`social.json for "${id}" is missing youtube.title.`)
  }

  const sourceLang = resolveContentLanguage(
    `${socialConfig.youtube.title} ${socialConfig.youtube.description ?? ""}`,
    socialConfig.youtube.defaultLanguage
  )
  const allTargets = buildDefaultTargetLangs(
    sourceLang,
    typeof flags.langs === "string" ? flags.langs : undefined
  )
  const existingLocs = socialConfig.youtube.localizations ?? {}
  const force = Boolean(flags.force)
  const pendingTargets = force
    ? allTargets
    : allTargets.filter((lang) => !existingLocs[lang] && !existingLocs[lang.toLowerCase()])

  console.log(`\n🌍 YouTube Global Localization: ${id}`)
  console.log(`   Source Language:  ${sourceLang}`)
  console.log(`   Target Languages: ${allTargets.join(", ") || "none"}`)
  console.log(`   Pending To Gen:   ${pendingTargets.join(", ") || "all already present (pass --force to regenerate)"}`)

  if (flags["dry-run"]) {
    console.log(`🔍 [DRY RUN] Would translate metadata${flags["with-srt"] ? " + .srt captions" : ""} and save to ${socialPath}.`)
    return
  }

  const provider = typeof flags.provider === "string" ? flags.provider : "auto"
  let didModify = false

  if (pendingTargets.length > 0) {
    console.log(`   Calling LLM (${provider}) to localize ${pendingTargets.length} languages...`)
    const { localizations, providerUsed } = await translateMetadataBatch({
      sourceLang,
      title: socialConfig.youtube.title,
      description: socialConfig.youtube.description ?? "",
      targetLangs: pendingTargets,
      provider,
    })
    socialConfig.youtube.localizations = mergeYouTubeLocalizations(existingLocs, localizations)
    socialConfig.youtube.defaultLanguage = socialConfig.youtube.defaultLanguage || sourceLang
    writeFileSync(socialPath, JSON.stringify(socialConfig, null, 2) + "\n")
    didModify = true
    console.log(`   ✅ Localized ${Object.keys(localizations).length} languages via ${providerUsed}:`)
    for (const [lang, entry] of Object.entries(localizations)) {
      console.log(`      • [${lang}] "${entry.title}"`)
    }
  }

  if (flags["with-srt"]) {
    const outDir = join(projectDir, "out")
    const baseSrtCandidates = [
      socialConfig.files?.srt ? join(projectDir, socialConfig.files.srt) : "",
      join(outDir, `${id}.${sourceLang}.srt`),
      join(outDir, `${id}.srt`),
    ].filter((p) => p && existsSync(p))

    const baseSrtPath = baseSrtCandidates[0]
    if (!baseSrtPath) {
      console.warn(`   ⚠️ --with-srt requested, but no base .srt found in ${outDir}. Run \`bun run captions ${id}\` first.`)
    } else {
      const cues = parseSrtCues(readFileSync(baseSrtPath, "utf8"))
      if (cues.length > 0) {
        mkdirSync(outDir, { recursive: true })
        socialConfig.files = socialConfig.files ?? {}
        socialConfig.files.captions = socialConfig.files.captions ?? {}
        for (const lang of allTargets) {
          const relSrt = `out/${id}.${lang}.srt`
          const absSrt = join(projectDir, relSrt)
          if (!force && existsSync(absSrt)) {
            if (socialConfig.files.captions[lang] !== relSrt) {
              socialConfig.files.captions[lang] = relSrt
              writeFileSync(socialPath, JSON.stringify(socialConfig, null, 2) + "\n")
              didModify = true
            }
            console.log(`   ⏭️ [${lang}] SRT already exists (${relSrt})`)
            continue
          }
          const translatedCues = await translateSrtForLang({
            cues,
            sourceLang,
            targetLang: lang,
            provider,
          })
          writeFileSync(absSrt, serializeSrtCues(translatedCues))
          socialConfig.files.captions[lang] = relSrt
          writeFileSync(socialPath, JSON.stringify(socialConfig, null, 2) + "\n")
          didModify = true
          console.log(`   ✅ [${lang}] Wrote ${relSrt} (${translatedCues.length} cues)`)
        }
      }
    }
  }

  if (didModify) {
    console.log(`\n💾 Saved localizations to ${socialPath}`)
  } else {
    console.log(`\n✅ Localizations already up to date in ${socialPath}`)
  }
  console.log(`   Next: \`bun run upload:yt ${id} --dry-run\` (or \`--update-localizations <videoId>\` for an already-live video)\n`)
}

if (import.meta.main) {
  main().catch((err) => {
    console.error(`❌ [localize:yt] ${err instanceof Error ? err.message : String(err)}`)
    process.exit(1)
  })
}
