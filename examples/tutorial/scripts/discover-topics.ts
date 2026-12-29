// bun run discover [options]
// Fetches trending tech topics from somkiat.cc, Hacker News, Hugging Face Daily Papers,
// GitHub Trending repos, Cloudflare Engineering Blog, and custom RSS/Atom feeds,
// optionally refines hooks/facts/polls with an LLM (AiPASS/Gemini/Anthropic/OpenAI),
// and writes a pipeline-ready JSON queue (default: projects/queue.json).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import {
  callOpenAiCompatibleChat,
  type LlmProvider,
  resolveActiveLlmProvider,
} from "../../../studio/lib/llm"
import {
  getStudioDataPath,
  loadStudioData,
  saveStudioData,
  upsertProjectOverride,
  withStudioDataLock,
} from "../../../studio/lib/store"
import type { PlatformCode as StudioPlatformCode } from "../../../studio/lib/types"
import { slugifyTopic, STYLE_PALETTES } from "./generate-project"
import type { AspectMode, RawQueueFile } from "./pipeline-lib"
import { type PlatformCode, resolveTargetPlatforms } from "./schedule-social"
import { loadSocialEnv, parseArgs } from "./social-utils"

const tutorialRoot = join(import.meta.dir, "..")
const repoRoot = join(tutorialRoot, "..", "..")
const DEFAULT_OUT_PATH = join(repoRoot, "projects", "queue.json")
const USER_AGENT = "code-motion-discover/1.0 (+https://github.com/code-motion-skill)"

export type BuiltinSourceId = "somkiat" | "hn" | "hf" | "github" | "cloudflare"
export type DiscoverProvider = "auto" | LlmProvider | "none"
export type DiscoverLangMode = "auto" | "en" | "th"

export interface BuiltinSourceMeta {
  id: BuiltinSourceId
  name: string
  url: string
  kind: "rss" | "hn" | "hf" | "github"
  defaultLang: "en" | "th"
  description: string
}

export const BUILTIN_SOURCES: Record<BuiltinSourceId, BuiltinSourceMeta> = {
  somkiat: {
    id: "somkiat",
    name: "somkiat.cc",
    url: "https://www.somkiat.cc/feed/",
    kind: "rss",
    defaultLang: "th",
    description: "Thai/EN software engineering, AI agents, architecture, DevOps & database deep dives",
  },
  hn: {
    id: "hn",
    name: "Hacker News",
    url: "https://hn.algolia.com/api/v1/search?tags=front_page",
    kind: "hn",
    defaultLang: "en",
    description: "Hacker News front-page stories sorted by points & discussion velocity",
  },
  hf: {
    id: "hf",
    name: "Hugging Face Daily Papers",
    url: "https://huggingface.co/api/daily_papers",
    kind: "hf",
    defaultLang: "en",
    description: "Upvoted daily AI/ML research papers with abstracts and community votes",
  },
  github: {
    id: "github",
    name: "GitHub Trending (30d)",
    url: "https://api.github.com/search/repositories",
    kind: "github",
    defaultLang: "en",
    description: "Fast-rising open-source repositories created in the last 30 days",
  },
  cloudflare: {
    id: "cloudflare",
    name: "Cloudflare Blog",
    url: "https://blog.cloudflare.com/rss/",
    kind: "rss",
    defaultLang: "en",
    description: "Systems engineering, networking, security, and internet-scale postmortems",
  },
}

export const ALL_BUILTIN_SOURCE_IDS: BuiltinSourceId[] = [
  "somkiat",
  "hn",
  "hf",
  "github",
  "cloudflare",
]

export interface RawSourceItem {
  sourceId: string
  sourceName: string
  title: string
  url: string
  publishedAt?: string
  summary: string
  content?: string
  tags: string[]
  score?: number
  langHint?: "en" | "th"
}

export interface DiscoveredQueueItem {
  id: string
  topic: string
  style: string
  lang: "en" | "th"
  episode?: number
  nextTitle?: string
  facts: string[]
  tags: string[]
  pollQuestion: string
  pollOptions: [string, string]
  enabled: boolean
  sourceId: string
  sourceName: string
  sourceUrl: string
  publishedAt?: string
}

export interface LlmEnrichedTopic {
  topic: string
  facts: string[]
  tags?: string[]
  style?: string
  pollQuestion?: string
  pollOptions?: [string, string]
}

export interface DiscoverOptions {
  sources?: string[]
  rssUrls?: string[]
  perSource?: number
  limit?: number
  lang?: DiscoverLangMode
  provider?: DiscoverProvider
  series?: string
  episodeStart?: number
  aspect?: AspectMode
  platforms?: PlatformCode[]
  query?: string
  enabled?: boolean
  timeoutMs?: number
  fetchImpl?: typeof fetch
  now?: Date
  env?: NodeJS.ProcessEnv
}

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const cp = parseInt(hex, 16)
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : ""
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const cp = parseInt(dec, 10)
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : ""
    })
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;|&rsquo;|&lsquo;/gi, "'")
    .replace(/&ldquo;|&rdquo;/gi, '"')
    .replace(/&mdash;/gi, "—")
    .replace(/&ndash;/gi, "–")
    .replace(/&hellip;/gi, "...")
}

export function stripHtml(html: string): string {
  const withoutBlocks = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<pre[\s\S]*?<\/pre>/gi, " ")
    .replace(/<(?:br|\/p|\/div|\/li|\/h[1-6]|\/tr)\b[^>]*>/gi, "\n")
    .replace(/<li\b[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, " ")
  return decodeHtmlEntities(withoutBlocks)
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .trim()
}

function unwrapCdata(raw: string): string {
  const trimmed = raw.trim()
  const cdata = trimmed.match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/)
  return (cdata ? cdata[1]! : trimmed).trim()
}

function extractTagText(block: string, tagNames: string[]): string {
  for (const tag of tagNames) {
    const escaped = tag.replace(":", "\\:")
    const re = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, "i")
    const m = block.match(re)
    if (m?.[1]) {
      return unwrapCdata(m[1])
    }
  }
  return ""
}

function extractAtomLink(block: string): string {
  const alt =
    block.match(/<link[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["'][^>]*\/?>/i)?.[1] ??
    block.match(/<link[^>]*href=["']([^"']+)["'][^>]*rel=["']alternate["'][^>]*\/?>/i)?.[1] ??
    block.match(/<link[^>]*href=["']([^"']+)["'][^>]*\/?>/i)?.[1]
  return alt ? decodeHtmlEntities(alt.trim()) : ""
}

export function detectTextLang(text: string, fallback: "en" | "th" = "en"): "en" | "th" {
  if (/[\u0E00-\u0E7F]/.test(text)) return "th"
  return fallback
}

export function parseRssOrAtom(
  xml: string,
  sourceId: string,
  sourceName: string,
  defaultLang: "en" | "th" = "en"
): RawSourceItem[] {
  const results: RawSourceItem[] = []

  // RSS 2.0 <item>
  const rssItems = [...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)]
  for (const match of rssItems) {
    const block = match[1] ?? ""
    const title = decodeHtmlEntities(extractTagText(block, ["title"])).replace(/\s+/g, " ").trim()
    const url = decodeHtmlEntities(extractTagText(block, ["link", "guid"])).trim()
    if (!title || !url) continue

    const pubDateRaw = extractTagText(block, ["pubDate", "dc:date", "published", "updated"])
    const publishedAt = toIsoDateOrUndefined(pubDateRaw)
    const rawDesc = extractTagText(block, ["description", "summary"])
    const rawContent = extractTagText(block, ["content:encoded", "content"])
    const summary = stripHtml(rawDesc || rawContent)
    const content = rawContent ? stripHtml(rawContent) : summary

    const catMatches = [...block.matchAll(/<category\b[^>]*>([\s\S]*?)<\/category>/gi)]
    const tags = [
      ...new Set(
        catMatches
          .map((m) => decodeHtmlEntities(unwrapCdata(m[1] ?? "")).trim().toLowerCase())
          .filter((t) => t.length > 1 && t.length <= 32)
      ),
    ]

    results.push({
      sourceId,
      sourceName,
      title,
      url,
      publishedAt,
      summary: summary.slice(0, 800),
      content: content.slice(0, 3500),
      tags,
      langHint: detectTextLang(`${title} ${summary}`, defaultLang),
    })
  }

  if (results.length > 0) return results

  // Atom <entry>
  const atomEntries = [...xml.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi)]
  for (const match of atomEntries) {
    const block = match[1] ?? ""
    const title = decodeHtmlEntities(extractTagText(block, ["title"])).replace(/\s+/g, " ").trim()
    const url = extractAtomLink(block) || decodeHtmlEntities(extractTagText(block, ["id"])).trim()
    if (!title || !url) continue

    const pubDateRaw = extractTagText(block, ["published", "updated"])
    const publishedAt = toIsoDateOrUndefined(pubDateRaw)
    const rawSummary = extractTagText(block, ["summary"])
    const rawContent = extractTagText(block, ["content"])
    const summary = stripHtml(rawSummary || rawContent)
    const content = rawContent ? stripHtml(rawContent) : summary

    const catAttrs = [...block.matchAll(/<category\b[^>]*term=["']([^"']+)["'][^>]*\/?>/gi)]
    const tags = [
      ...new Set(
        catAttrs
          .map((m) => decodeHtmlEntities(m[1] ?? "").trim().toLowerCase())
          .filter((t) => t.length > 1 && t.length <= 32)
      ),
    ]

    results.push({
      sourceId,
      sourceName,
      title,
      url,
      publishedAt,
      summary: summary.slice(0, 800),
      content: content.slice(0, 3500),
      tags,
      langHint: detectTextLang(`${title} ${summary}`, defaultLang),
    })
  }

  return results
}

function toIsoDateOrUndefined(raw: string): string | undefined {
  if (!raw.trim()) return undefined
  const ms = Date.parse(raw)
  if (!Number.isFinite(ms)) return undefined
  return new Date(ms).toISOString()
}

export function deriveSlug(title: string, url?: string, maxLen = 42): string {
  const hasThai = /[\u0E00-\u0E7F]/.test(title)
  if (url) {
    try {
      const parsed = new URL(url)
      const segments = parsed.pathname
        .split("/")
        .map((s) => s.trim())
        .filter((s) => s && !/^\d{4}$/.test(s) && !/^\d{2}$/.test(s) && s !== "papers" && s !== "blog")
      const candidate = segments[segments.length - 1]?.replace(/\.[a-z0-9]+$/i, "") ?? ""
      const urlSlug = candidate
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, maxLen)
        .replace(/-+$/, "")

      // Prefer clean descriptive URL slug when title is Thai/non-ASCII or starts with non-Latin chars
      if (urlSlug.length >= 4 && (hasThai || !/[a-z0-9]{4,}/i.test(title))) {
        return urlSlug
      }
    } catch {
      // Ignore invalid URL and fall back to title
    }
  }

  const fromTitle = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, maxLen)
    .replace(/-+$/, "")

  if (fromTitle.length >= 3) return fromTitle
  return slugifyTopic(title, maxLen)
}

export function inferStyleForItem(item: RawSourceItem): string {
  const haystack = `${item.title} ${item.tags.join(" ")} ${item.summary.slice(0, 260)}`.toLowerCase()

  if (
    /\b(outage|incident|breach|hack|cve|zero-day|ransomware|postmortem|post-quantum|quantum|cryptography|security|vulnerability|ddos|attack)\b/.test(
      haystack
    )
  ) {
    return "film-noir"
  }
  if (
    /\b(math|theorem|proof|algorithm|benchmark|paper|arxiv|neural|transformer|attention|diffusion|nlp|tokenizer|matrix)\b/.test(
      haystack
    ) ||
    item.sourceId === "hf"
  ) {
    return "chalkboard-math"
  }
  if (
    /\b(dns|tcp|http|bgp|proxy|postgres|postgresql|database|sql|architecture|distributed|microservice|kubernetes|k8s|diagram|system design|network|cloud|cdn|vector)\b/.test(
      haystack
    )
  ) {
    return "wireframe"
  }
  if (/\b(rust|go|golang|linux|kernel|cli|terminal|compiler|c\+\+|zig|wasm|shell|bash|vim|git|docker)\b/.test(haystack)) {
    return "retro-crt"
  }
  if (/\b(chip|gpu|cpu|hardware|physics|satellite|quantum|battery|silicon|memory|ssd)\b/.test(haystack)) {
    return "flat-science"
  }
  if (/\b(blueprint|spec|rfc|protocol|schema|infra|terraform)\b/.test(haystack)) {
    return "blueprint"
  }
  return "tech-glow"
}

function cleanFactLine(line: string, maxLen = 190): string {
  const cleaned = line
    .replace(/^[\s•\-*–—\d.)]+/, "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\s+/g, " ")
    .trim()
  if (cleaned.length <= maxLen) return cleaned
  const cut = cleaned.slice(0, maxLen - 1)
  const lastSpace = cut.lastIndexOf(" ")
  return `${(lastSpace > maxLen * 0.6 ? cut.slice(0, lastSpace) : cut).trim()}…`
}

export function extractGroundedFacts(item: RawSourceItem, lang: "en" | "th"): string[] {
  const body = (item.content || item.summary || "").trim()
  const candidates: string[] = []

  if (body) {
    // Split on newlines and sentence boundaries (preserving Thai lines & English sentences)
    const chunks = body
      .split(/\n+|(?<=[.!?])\s+/)
      .map((c) => cleanFactLine(c))
      .filter((c) => {
        if (c.length < 28) return false
        if (/^(read more|continue reading|source:|comments|share|posted by|the post .* appeared first)/i.test(c)) {
          return false
        }
        return true
      })

    for (const chunk of chunks) {
      const normalized = chunk.toLowerCase()
      if (candidates.some((existing) => existing.toLowerCase().includes(normalized.slice(0, 32)))) {
        continue
      }
      candidates.push(chunk)
      if (candidates.length >= 3) break
    }
  }

  const facts = [...candidates]

  if (facts.length < 3) {
    const tagText = item.tags.slice(0, 4).join(", ")
    if (lang === "th") {
      if (facts.length === 0) {
        facts.push(`สรุปประเด็นสำคัญจาก ${item.sourceName}: ${item.title}`)
      }
      if (facts.length < 2 && tagText) {
        facts.push(`หัวข้อและเทคโนโลยีที่เกี่ยวข้องโดยตรง: ${tagText}`)
      }
      if (facts.length < 3) {
        facts.push(`อ้างอิงบทความต้นฉบับจาก ${item.sourceName} เพื่อเจาะลึกรายละเอียดการใช้งานจริง`)
      }
    } else {
      if (facts.length === 0) {
        facts.push(`Featured on ${item.sourceName}: ${item.title}.`)
      }
      if (facts.length < 2 && typeof item.score === "number" && item.score > 0) {
        const unit = item.sourceId === "github" ? "stars" : item.sourceId === "hf" ? "upvotes" : "points"
        facts.push(`Gained ${item.score.toLocaleString()} ${unit} on ${item.sourceName} for its practical engineering impact.`)
      }
      if (facts.length < 3 && tagText) {
        facts.push(`Key technical focus areas include ${tagText}.`)
      }
      if (facts.length < 3) {
        facts.push(`Primary source reference published on ${item.sourceName}.`)
      }
    }
  }

  return facts.slice(0, 3)
}

function buildDefaultPoll(item: RawSourceItem, lang: "en" | "th"): { question: string; options: [string, string] } {
  if (lang === "th") {
    return {
      question: "คุณอยากลองนำเทคนิคนี้ไปใช้ในโปรเจกต์จริงไหม? คอมเมนต์ A หรือ B!",
      options: ["A: ลองใช้เลยในงานจริง", "B: รอดูเคส Production ก่อน"],
    }
  }
  return {
    question: "Would you adopt this in production today? Comment A or B!",
    options: ["A: Ship it now", "B: Wait for maturity"],
  }
}

export function buildDraftQueueItem(
  item: RawSourceItem,
  opts: {
    langMode: DiscoverLangMode
    episode?: number
    enabled?: boolean
    enriched?: LlmEnrichedTopic
  }
): DiscoveredQueueItem {
  const lang: "en" | "th" =
    opts.langMode === "auto" ? detectTextLang(`${item.title} ${item.summary}`, item.langHint ?? "en") : opts.langMode
  const enriched = opts.enriched
  const topic = (enriched?.topic?.trim() || item.title).replace(/\s+/g, " ").trim()
  const validStyle =
    enriched?.style && STYLE_PALETTES[enriched.style.trim().toLowerCase()]
      ? enriched.style.trim().toLowerCase()
      : inferStyleForItem(item)

  const facts =
    enriched?.facts && enriched.facts.filter((f) => f.trim().length > 10).length >= 2
      ? enriched.facts.map((f) => cleanFactLine(f, 200)).slice(0, 4)
      : extractGroundedFacts(item, lang)

  const rawTags = [
    ...(enriched?.tags ?? []),
    ...item.tags,
    item.sourceId === "somkiat" ? "somkiat" : item.sourceId,
    "tech",
    "shorts",
  ]
  const tags = [
    ...new Set(
      rawTags
        .map((t) => t.trim().toLowerCase().replace(/^#+/, ""))
        .filter((t) => t.length >= 2 && t.length <= 28)
    ),
  ].slice(0, 8)

  const fallbackPoll = buildDefaultPoll(item, lang)
  const pollQuestion = enriched?.pollQuestion?.trim() || fallbackPoll.question
  const pollOptions: [string, string] =
    Array.isArray(enriched?.pollOptions) &&
    enriched.pollOptions.length === 2 &&
    enriched.pollOptions[0]?.trim() &&
    enriched.pollOptions[1]?.trim()
      ? [enriched.pollOptions[0].trim(), enriched.pollOptions[1].trim()]
      : fallbackPoll.options

  return {
    id: deriveSlug(topic, item.url),
    topic,
    style: validStyle,
    lang,
    episode: opts.episode,
    facts,
    tags,
    pollQuestion,
    pollOptions,
    enabled: opts.enabled !== false,
    sourceId: item.sourceId,
    sourceName: item.sourceName,
    sourceUrl: item.url,
    publishedAt: item.publishedAt,
  }
}

async function fetchWithTimeout(
  url: string,
  fetchImpl: typeof fetch,
  timeoutMs: number,
  headers: Record<string, string> = {}
): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetchImpl(url, {
      headers: {
        "User-Agent": USER_AGENT,
        ...headers,
      },
      signal: controller.signal,
    })
  } finally {
    clearTimeout(timer)
  }
}

export async function fetchBuiltinSource(
  sourceId: BuiltinSourceId,
  opts: { perSource: number; timeoutMs: number; fetchImpl: typeof fetch; now: Date }
): Promise<RawSourceItem[]> {
  const meta = BUILTIN_SOURCES[sourceId]

  if (meta.kind === "rss") {
    const res = await fetchWithTimeout(meta.url, opts.fetchImpl, opts.timeoutMs, {
      Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml",
    })
    if (!res.ok) throw new Error(`${meta.name} returned HTTP ${res.status}`)
    const xml = await res.text()
    return parseRssOrAtom(xml, meta.id, meta.name, meta.defaultLang).slice(0, opts.perSource)
  }

  if (meta.kind === "hn") {
    const url = `${meta.url}&hitsPerPage=${Math.max(opts.perSource * 2, 10)}`
    const res = await fetchWithTimeout(url, opts.fetchImpl, opts.timeoutMs, { Accept: "application/json" })
    if (!res.ok) throw new Error(`Hacker News returned HTTP ${res.status}`)
    const data = (await res.json()) as {
      hits?: Array<{
        objectID?: string
        title?: string
        url?: string
        points?: number
        num_comments?: number
        created_at?: string
        story_text?: string
      }>
    }
    return (data.hits ?? [])
      .filter((h) => h.title && (h.url || h.objectID))
      .sort((a, b) => (b.points ?? 0) - (a.points ?? 0))
      .slice(0, opts.perSource)
      .map((h) => {
        const targetUrl = h.url || `https://news.ycombinator.com/item?id=${h.objectID}`
        const host = safeHostname(targetUrl)
        const storyBody = h.story_text ? stripHtml(h.story_text) : ""
        const summary =
          storyBody ||
          `Trending on Hacker News with ${h.points ?? 0} points and ${h.num_comments ?? 0} developer comments${host ? ` (from ${host})` : ""}.`
        return {
          sourceId: "hn",
          sourceName: "Hacker News",
          title: h.title!.trim(),
          url: targetUrl,
          publishedAt: h.created_at,
          summary,
          content: storyBody || summary,
          tags: ["hackernews", "engineering", ...(host ? [host.split(".")[0]!] : [])].filter(Boolean),
          score: h.points ?? 0,
          langHint: "en",
        }
      })
  }

  if (meta.kind === "hf") {
    const url = `${meta.url}?limit=${Math.max(opts.perSource * 2, 10)}`
    const res = await fetchWithTimeout(url, opts.fetchImpl, opts.timeoutMs, { Accept: "application/json" })
    if (!res.ok) throw new Error(`Hugging Face Papers returned HTTP ${res.status}`)
    const data = (await res.json()) as Array<{
      publishedAt?: string
      title?: string
      summary?: string
      paper?: {
        id?: string
        title?: string
        summary?: string
        upvotes?: number
        ai_keywords?: string[]
        publishedAt?: string
      }
    }>
    return (Array.isArray(data) ? data : [])
      .map((entry) => {
        const paper = entry.paper ?? {}
        const title = (paper.title || entry.title || "").replace(/\s+/g, " ").trim()
        const id = paper.id || ""
        const summary = (paper.summary || entry.summary || "").replace(/\s+/g, " ").trim()
        return {
          sourceId: "hf",
          sourceName: "Hugging Face Daily Papers",
          title,
          url: id ? `https://huggingface.co/papers/${id}` : "https://huggingface.co/papers",
          publishedAt: paper.publishedAt || entry.publishedAt,
          summary: summary.slice(0, 900),
          content: summary.slice(0, 2500),
          tags: ["ai", "papers", ...(paper.ai_keywords ?? []).slice(0, 4).map((k) => k.toLowerCase())],
          score: paper.upvotes ?? 0,
          langHint: "en" as const,
        }
      })
      .filter((item) => item.title.length > 0)
      .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
      .slice(0, opts.perSource)
  }

  // GitHub trending recent repositories (created within last 30 days, sorted by stars)
  const sinceDate = new Date(opts.now.getTime() - 30 * 24 * 3600_000).toISOString().slice(0, 10)
  const query = encodeURIComponent(`created:>${sinceDate} stars:>100`)
  const url = `${meta.url}?q=${query}&sort=stars&order=desc&per_page=${Math.max(opts.perSource * 2, 10)}`
  const res = await fetchWithTimeout(url, opts.fetchImpl, opts.timeoutMs, {
    Accept: "application/vnd.github+json",
  })
  if (!res.ok) throw new Error(`GitHub Search API returned HTTP ${res.status}`)
  const data = (await res.json()) as {
    items?: Array<{
      full_name?: string
      name?: string
      html_url?: string
      description?: string
      stargazers_count?: number
      language?: string
      topics?: string[]
      created_at?: string
    }>
  }
  return (data.items ?? [])
    .filter((repo) => repo.name && repo.html_url)
    .slice(0, opts.perSource)
    .map((repo) => {
      const desc = (repo.description || "").trim()
      const langTag = repo.language ? repo.language.toLowerCase() : ""
      const summary = [
        desc ? `${repo.full_name}: ${desc}` : `${repo.full_name} is a fast-growing open-source repository on GitHub.`,
        `Reached ${(repo.stargazers_count ?? 0).toLocaleString()} GitHub stars within 30 days of launch${repo.language ? ` (written in ${repo.language})` : ""}.`,
      ].join(" ")
      const shortDesc = desc ? cleanFactLine(desc, 72).replace(/…$/, "") : ""
      return {
        sourceId: "github",
        sourceName: "GitHub Trending",
        title: shortDesc ? `${repo.name}: ${shortDesc}` : `${repo.full_name} (Open Source)`,
        url: repo.html_url!,
        publishedAt: repo.created_at,
        summary,
        content: summary,
        tags: ["opensource", "github", ...(langTag ? [langTag] : []), ...(repo.topics ?? []).slice(0, 4)],
        score: repo.stargazers_count ?? 0,
        langHint: "en",
      }
    })
}

export async function fetchCustomRssSource(
  feedUrl: string,
  opts: { perSource: number; timeoutMs: number; fetchImpl: typeof fetch }
): Promise<RawSourceItem[]> {
  const host = safeHostname(feedUrl) || "rss"
  const sourceId = slugifyTopic(host.replace(/^www\./, ""), 24)
  const res = await fetchWithTimeout(feedUrl, opts.fetchImpl, opts.timeoutMs, {
    Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml",
  })
  if (!res.ok) throw new Error(`RSS ${feedUrl} returned HTTP ${res.status}`)
  const xml = await res.text()
  const channelTitle = decodeHtmlEntities(extractTagText(xml, ["title"])).replace(/\s+/g, " ").trim()
  return parseRssOrAtom(xml, sourceId, channelTitle || host, "en").slice(0, opts.perSource)
}

function safeHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "")
  } catch {
    return ""
  }
}

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim()
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidate = (fenced ? fenced[1]! : trimmed).trim()
  const start = candidate.indexOf("{")
  const end = candidate.lastIndexOf("}")
  if (start === -1 || end <= start) {
    throw new Error("LLM response did not contain a JSON object")
  }
  return JSON.parse(candidate.slice(start, end + 1))
}

export async function enrichItemsWithLlm(
  items: RawSourceItem[],
  opts: {
    provider: LlmProvider
    langMode: DiscoverLangMode
    env: NodeJS.ProcessEnv
    fetchImpl?: typeof fetch
  }
): Promise<Map<string, LlmEnrichedTopic>> {
  const results = new Map<string, LlmEnrichedTopic>()
  if (items.length === 0) return results

  const validStyles = Object.keys(STYLE_PALETTES).join(", ")
  const payload = items.map((item, idx) => ({
    index: idx,
    source: item.sourceName,
    lang: opts.langMode === "auto" ? detectTextLang(`${item.title} ${item.summary}`, item.langHint ?? "en") : opts.langMode,
    title: item.title,
    url: item.url,
    tags: item.tags.slice(0, 6),
    excerpt: (item.content || item.summary).slice(0, 900),
  }))

  const prompt = `You are a tech video producer curating short-form explainer scripts for code-motion-skill.
Transform each source item below into a punchy, accurate short-form video queue entry.
Rules:
- Keep every fact strictly grounded in the provided title/excerpt (do not invent fake stats).
- Match each item's requested "lang" ("th" -> natural Thai with technical terms kept in English; "en" -> crisp English).
- Choose "style" ONLY from: ${validStyles}.
- Produce exactly 3 concise spoken-ready facts per item and a 2-option A/B audience poll.

Source items:
${JSON.stringify(payload, null, 2)}

Return ONLY valid JSON matching:
{
  "items": [
    {
      "index": 0,
      "topic": "Catchy 45-70 char video hook title",
      "style": "wireframe",
      "facts": ["Fact 1", "Fact 2", "Fact 3"],
      "tags": ["tag1", "tag2", "tag3", "tag4"],
      "pollQuestion": "Short A/B question?",
      "pollOptions": ["A: ...", "B: ..."]
    }
  ]
}`

  let rawText = ""
  const fetchFn = opts.fetchImpl ?? fetch

  if (opts.provider === "aipass" || opts.provider === "openai") {
    const res = await callOpenAiCompatibleChat({
      provider: opts.provider,
      messages: [
        { role: "system", content: "Return strictly valid JSON only." },
        { role: "user", content: prompt },
      ],
      jsonMode: true,
      temperature: 0.4,
      repoRoot,
      stage: "discover",
      env: opts.env,
      fetchImpl: fetchFn,
    })
    rawText = res.text
  } else if (opts.provider === "gemini") {
    const apiKey = opts.env.GEMINI_API_KEY?.trim()
    if (!apiKey) throw new Error("GEMINI_API_KEY is not set.")
    const model = opts.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash"
    const res = await fetchFn(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json", temperature: 0.4 },
        }),
      }
    )
    if (!res.ok) throw new Error(`Gemini API error (${res.status}): ${(await res.text()).slice(0, 240)}`)
    const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] }
    rawText = data.candidates?.[0]?.content?.parts?.[0]?.text ?? ""
  } else if (opts.provider === "anthropic") {
    const apiKey = opts.env.ANTHROPIC_API_KEY?.trim()
    if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not set.")
    const model = opts.env.ANTHROPIC_MODEL?.trim() || "claude-sonnet-4-20250514"
    const res = await fetchFn("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        max_tokens: 3000,
        messages: [{ role: "user", content: prompt }],
      }),
    })
    if (!res.ok) throw new Error(`Anthropic API error (${res.status}): ${(await res.text()).slice(0, 240)}`)
    const data = (await res.json()) as { content?: { text?: string }[] }
    rawText = data.content?.map((c) => c.text ?? "").join("\n") ?? ""
  }

  const parsed = extractJsonObject(rawText) as { items?: Array<LlmEnrichedTopic & { index?: number }> }
  for (const entry of parsed.items ?? []) {
    if (typeof entry.index === "number" && items[entry.index]) {
      results.set(items[entry.index]!.url, entry)
    }
  }
  return results
}

export function interleaveBySource(buckets: RawSourceItem[][], limit: number): RawSourceItem[] {
  const out: RawSourceItem[] = []
  const seenUrls = new Set<string>()
  let round = 0
  while (out.length < limit) {
    let addedInRound = false
    for (const bucket of buckets) {
      const candidate = bucket[round]
      if (!candidate) continue
      const key = candidate.url.toLowerCase()
      if (seenUrls.has(key)) continue
      seenUrls.add(key)
      out.push(candidate)
      addedInRound = true
      if (out.length >= limit) break
    }
    if (!addedInRound) break
    round++
  }
  return out
}

export function filterByQuery(items: RawSourceItem[], query?: string): RawSourceItem[] {
  if (!query?.trim()) return items
  const terms = query
    .split(/[,\s]+/)
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean)
  if (terms.length === 0) return items
  return items.filter((item) => {
    const hay = `${item.title} ${item.summary} ${item.tags.join(" ")}`.toLowerCase()
    return terms.some((term) => hay.includes(term))
  })
}

export function chainEpisodes(items: DiscoveredQueueItem[], startEpisode = 1): DiscoveredQueueItem[] {
  return items.map((item, idx) => ({
    ...item,
    episode: startEpisode + idx,
    nextTitle: items[idx + 1]?.topic,
  }))
}

export function mergeQueueFiles(
  existing: RawQueueFile | null,
  incoming: DiscoveredQueueItem[],
  defaults: RawQueueFile["defaults"]
): RawQueueFile {
  const existingItems = Array.isArray(existing?.items) ? existing!.items : []
  const seenIds = new Set(existingItems.map((it) => it.id).filter(Boolean))
  const seenUrls = new Set(
    existingItems
      .map((it) => (it as { sourceUrl?: string }).sourceUrl?.toLowerCase())
      .filter(Boolean)
  )

  const maxEpisode = existingItems.reduce((max, it) => Math.max(max, typeof it.episode === "number" ? it.episode : 0), 0)
  const fresh: DiscoveredQueueItem[] = []
  for (const item of incoming) {
    if (seenIds.has(item.id) || seenUrls.has(item.sourceUrl.toLowerCase())) continue
    seenIds.add(item.id)
    seenUrls.add(item.sourceUrl.toLowerCase())
    fresh.push(item)
  }

  const renumbered = chainEpisodes(fresh, maxEpisode + 1)
  return {
    defaults: existing?.defaults ?? defaults,
    items: [...existingItems, ...renumbered],
  }
}

export async function discoverTopics(opts: DiscoverOptions = {}): Promise<{
  queue: RawQueueFile
  rawItems: RawSourceItem[]
  warnings: string[]
  llmUsed: string | null
}> {
  const env = opts.env ?? process.env
  const fetchImpl = opts.fetchImpl ?? fetch
  const now = opts.now ?? new Date()
  const timeoutMs = opts.timeoutMs ?? 12_000
  const perSource = Math.max(1, opts.perSource ?? 4)
  const limit = Math.max(1, opts.limit ?? 10)
  const langMode: DiscoverLangMode = opts.lang ?? "auto"
  const aspect: AspectMode = opts.aspect ?? "both"
  const platforms = opts.platforms ?? resolveTargetPlatforms("yt,ig,tt,x,li", env)
  const series = opts.series ?? (process.env.REMOTION_DEFAULT_SERIES?.trim() || "Series")
  const episodeStart = Math.max(1, opts.episodeStart ?? 1)

  const requestedSources =
    opts.sources && opts.sources.length > 0 ? opts.sources : ALL_BUILTIN_SOURCE_IDS
  const builtinIds = requestedSources
    .flatMap((s) => (s === "all" ? ALL_BUILTIN_SOURCE_IDS : [s]))
    .filter((s): s is BuiltinSourceId => s in BUILTIN_SOURCES)
  const customRssUrls = (opts.rssUrls ?? []).map((u) => u.trim()).filter(Boolean)

  const warnings: string[] = []
  const buckets: RawSourceItem[][] = []

  const tasks: Array<Promise<{ label: string; items: RawSourceItem[] }>> = [
    ...builtinIds.map(async (id) => ({
      label: BUILTIN_SOURCES[id].name,
      items: await fetchBuiltinSource(id, { perSource, timeoutMs, fetchImpl, now }),
    })),
    ...customRssUrls.map(async (url) => ({
      label: url,
      items: await fetchCustomRssSource(url, { perSource, timeoutMs, fetchImpl }),
    })),
  ]

  const settled = await Promise.allSettled(tasks)
  for (const res of settled) {
    if (res.status === "fulfilled") {
      const filtered = filterByQuery(res.value.items, opts.query)
      if (filtered.length > 0) buckets.push(filtered)
    } else {
      warnings.push(res.reason instanceof Error ? res.reason.message : String(res.reason))
    }
  }

  const selectedRaw = interleaveBySource(buckets, limit)

  let llmUsed: string | null = null
  let enrichedMap = new Map<string, LlmEnrichedTopic>()
  const requestedProvider: DiscoverProvider = opts.provider ?? "auto"
  const resolvedProvider: LlmProvider | null =
    requestedProvider === "none"
      ? null
      : requestedProvider === "auto"
        ? resolveActiveLlmProvider(env, { repoRoot, now })
        : requestedProvider

  if (resolvedProvider && selectedRaw.length > 0) {
    try {
      enrichedMap = await enrichItemsWithLlm(selectedRaw, {
        provider: resolvedProvider,
        langMode,
        env,
        fetchImpl,
      })
      if (enrichedMap.size > 0) llmUsed = resolvedProvider
    } catch (err) {
      warnings.push(
        `LLM enrichment (${resolvedProvider}) skipped: ${err instanceof Error ? err.message : String(err)}`
      )
    }
  }

  const usedIds = new Set<string>()
  const drafted = selectedRaw.map((raw) => {
    const item = buildDraftQueueItem(raw, {
      langMode,
      enabled: opts.enabled,
      enriched: enrichedMap.get(raw.url),
    })
    let uniqueId = item.id
    let suffix = 2
    while (usedIds.has(uniqueId)) {
      uniqueId = `${item.id}-${suffix++}`
    }
    usedIds.add(uniqueId)
    return { ...item, id: uniqueId }
  })

  const chained = chainEpisodes(drafted, episodeStart)
  const defaults: RawQueueFile["defaults"] = {
    style: "tech-glow",
    lang: langMode === "auto" ? undefined : langMode,
    voiceEngine: env.LOCAL_TTS_URL?.trim() ? "local" : "edge",
    aspect,
    platforms,
    audience: "auto",
    scheduleAt: "auto",
    provider: "auto",
    series,
  }

  return {
    queue: { defaults, items: chained },
    rawItems: selectedRaw,
    warnings,
    llmUsed,
  }
}

export interface SaveDraftsResult {
  created: string[]
  updated: string[]
  skippedExisting: string[]
  studioDataPath: string
}

export function formatDraftNotes(item: {
  sourceName?: string
  sourceUrl?: string
  facts?: string[]
  pollQuestion?: string
  pollOptions?: [string, string]
  nextTitle?: string
}): string {
  const lines: string[] = []
  if (item.sourceName || item.sourceUrl) {
    lines.push(`Source: ${[item.sourceName, item.sourceUrl].filter(Boolean).join(" — ")}`)
  }
  if (item.facts && item.facts.length > 0) {
    lines.push("Key facts:")
    for (const fact of item.facts) {
      lines.push(`• ${fact}`)
    }
  }
  if (item.pollQuestion) {
    const opts = item.pollOptions?.length === 2 ? ` (${item.pollOptions[0]} / ${item.pollOptions[1]})` : ""
    lines.push(`Poll: ${item.pollQuestion}${opts}`)
  }
  if (item.nextTitle) {
    lines.push(`Next episode: ${item.nextTitle}`)
  }
  return lines.join("\n")
}

export async function saveTopicsAsStudioDrafts(
  items: DiscoveredQueueItem[],
  opts: {
    repoRootPath?: string
    series?: string
    platforms?: PlatformCode[]
    priority?: "low" | "medium" | "high"
  } = {}
): Promise<SaveDraftsResult> {
  const root = opts.repoRootPath ?? repoRoot
  const studioDataPath = getStudioDataPath(root)
  const targetPlatforms: StudioPlatformCode[] = (opts.platforms?.length ? opts.platforms : ["yt", "tt", "ig"]) as StudioPlatformCode[]

  return withStudioDataLock(studioDataPath, () => {
    const studioData = loadStudioData(studioDataPath)
    const created: string[] = []
    const updated: string[] = []
    const skippedExisting: string[] = []

    for (const item of items) {
      const existingDir = join(root, "projects", item.id)
      const existingOv = studioData.overrides[item.id]

      // Never clobber a real generated project folder or a promoted/published override
      if (existsSync(existingDir) || (existingOv && existingOv.isDraftOnly === false)) {
        skippedExisting.push(item.id)
        continue
      }

      const wasExistingDraft = Boolean(existingOv)
      upsertProjectOverride(studioData, item.id, {
        title: item.topic,
        topic: item.topic,
        status: existingOv?.status ?? "draft",
        style: item.style || "tech-glow",
        lang: item.lang || "en",
        series: opts.series,
        episode: item.episode,
        hookText: item.facts[0] ?? item.topic,
        notes: formatDraftNotes(item),
        priority: opts.priority ?? "high",
        targetPlatforms,
        tags: item.tags,
        isDraftOnly: true,
      })

      if (wasExistingDraft) {
        updated.push(item.id)
      } else {
        created.push(item.id)
      }
    }

    saveStudioData(studioDataPath, studioData)
    return { created, updated, skippedExisting, studioDataPath }
  })
}

function printHelp() {
  const sourceList = ALL_BUILTIN_SOURCE_IDS.map(
    (id) => `    - ${id.padEnd(11)} ${BUILTIN_SOURCES[id].description} (${BUILTIN_SOURCES[id].url})`
  ).join("\n")

  console.log(`
Usage: bun run discover [options]

Sources:
${sourceList}

Options:
  --sources <list>       Comma-separated built-in sources or "all" (default: somkiat,hn,hf,github,cloudflare)
  --rss <urls>           Comma-separated extra RSS/Atom feed URLs to include
  --per-source <N>       Max items fetched per source before interleaving (default: 4)
  --limit <N>            Total queue items to produce (default: 10)
  --query <keywords>     Optional comma/space-separated topic filter (e.g. "ai,postgres,rust")
  --lang <auto|en|th>    Language mode: auto keeps Thai for Thai blogs like somkiat.cc (default: auto)
  --provider <name>      auto | aipass | gemini | anthropic | openai | none (default: auto)
  --series <name>        Series label for episodic badges (default: REMOTION_DEFAULT_SERIES or "Series")
  --episode-start <N>    Starting episode number (default: 1)
  --aspect <mode>        9:16 | 16:9 | both (default: both)
  --platforms <list>     Default target platforms (default: yt,ig,tt,x,li)
  --out <path>           Output queue JSON path (default: projects/queue.json)
  --from-queue <path>    Load topics from an existing queue JSON instead of fetching live feeds
  --drafts               Also save discovered topics as Studio Draft cards (projects/.studio-data.json)
  --drafts-only          Save directly as Studio Draft cards without writing a queue JSON file
  --merge                Merge new items into existing --out file (deduplicated by id/sourceUrl)
  --disabled             Write items with "enabled": false for manual review before running pipeline
  --dry-run              Print discovered queue JSON to stdout without writing a file
  --help                 Show this help message

Examples:
  bun run discover --sources somkiat,hn,hf --limit 8
  bun run discover --sources somkiat --lang th --limit 5 --out ../../projects/somkiat.queue.json
  bun run discover --sources somkiat,github --rss https://stripe.com/blog/feed.rss --merge
  bun run pipeline --queue ../../projects/queue.json --dry-run
`)
}

async function main() {
  loadSocialEnv(tutorialRoot)
  const { flags } = parseArgs(
    process.argv.slice(2),
    new Set(["merge", "disabled", "dry-run", "drafts", "drafts-only", "help", "h"])
  )

  if (flags.help || flags.h) {
    printHelp()
    return
  }

  const sourcesRaw = typeof flags.sources === "string" ? flags.sources : "somkiat,hn,hf,github,cloudflare"
  const sources = sourcesRaw
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)

  const rssUrls =
    typeof flags.rss === "string"
      ? flags.rss
          .split(",")
          .map((u) => u.trim())
          .filter(Boolean)
      : []

  const perSource = typeof flags["per-source"] === "string" ? Number(flags["per-source"]) || 4 : 4
  const limit = typeof flags.limit === "string" ? Number(flags.limit) || 10 : 10
  const rawLang = typeof flags.lang === "string" ? flags.lang.toLowerCase() : "auto"
  const lang: DiscoverLangMode = rawLang === "en" || rawLang === "th" ? rawLang : "auto"
  const rawProvider = typeof flags.provider === "string" ? flags.provider.toLowerCase() : "auto"
  const provider: DiscoverProvider =
    rawProvider === "none" ||
    rawProvider === "aipass" ||
    rawProvider === "gemini" ||
    rawProvider === "anthropic" ||
    rawProvider === "openai"
      ? rawProvider
      : "auto"

  const rawAspect = typeof flags.aspect === "string" ? flags.aspect : "both"
  const aspect: AspectMode = rawAspect === "9:16" || rawAspect === "16:9" || rawAspect === "both" ? rawAspect : "both"
  const platforms = resolveTargetPlatforms(
    typeof flags.platforms === "string" ? flags.platforms : "yt,ig,tt,x,li",
    process.env
  )
  const series =
    typeof flags.series === "string"
      ? flags.series
      : process.env.REMOTION_DEFAULT_SERIES?.trim() || "Series"
  const episodeStart = typeof flags["episode-start"] === "string" ? Number(flags["episode-start"]) || 1 : 1
  const query = typeof flags.query === "string" ? flags.query : undefined
  const outPath = typeof flags.out === "string" ? resolve(process.cwd(), flags.out) : DEFAULT_OUT_PATH
  const shouldMerge = Boolean(flags.merge)
  const enabled = !Boolean(flags.disabled)
  const dryRun = Boolean(flags["dry-run"])
  const saveDrafts = Boolean(flags.drafts) || Boolean(flags["drafts-only"])
  const draftsOnly = Boolean(flags["drafts-only"])

  const fromQueue = typeof flags["from-queue"] === "string" ? resolve(process.cwd(), flags["from-queue"]) : undefined
  if (fromQueue) {
    if (!existsSync(fromQueue)) {
      throw new Error(`Queue file not found: ${fromQueue}`)
    }
    const loaded = JSON.parse(readFileSync(fromQueue, "utf8")) as RawQueueFile
    const items = (loaded.items ?? []) as DiscoveredQueueItem[]
    const qSeries = loaded.defaults?.series ?? series
    const qPlatforms = Array.isArray(loaded.defaults?.platforms)
      ? (loaded.defaults!.platforms as PlatformCode[])
      : platforms
    const draftRes = await saveTopicsAsStudioDrafts(items, {
      repoRootPath: repoRoot,
      series: qSeries,
      platforms: qPlatforms,
    })
    console.log(
      `\n📝 [Discover] Imported ${fromQueue} into Studio drafts -> ${draftRes.created.length} created, ${draftRes.updated.length} updated${draftRes.skippedExisting.length ? `, ${draftRes.skippedExisting.length} skipped (existing project)` : ""}`
    )
    console.log(`   Studio state: ${draftRes.studioDataPath}`)
    for (const item of items) {
      console.log(`   • [${item.lang}/${item.style}] ${item.id} — ${item.topic}`)
    }
    console.log(`\nNext step:\n  bun run ui  # review & scaffold drafts in the 01 / IDEA Draft column`)
    return
  }

  console.log(`🔎 [Discover] Fetching tech topics from: ${sources.join(", ")}${rssUrls.length ? ` + ${rssUrls.length} custom RSS` : ""}...`)
  const result = await discoverTopics({
    sources,
    rssUrls,
    perSource,
    limit,
    lang,
    provider,
    series,
    episodeStart,
    aspect,
    platforms,
    query,
    enabled,
  })

  for (const warn of result.warnings) {
    console.warn(`⚠️ [Discover] ${warn}`)
  }

  let finalQueue = result.queue
  if (shouldMerge && existsSync(outPath)) {
    const existing = JSON.parse(readFileSync(outPath, "utf8")) as RawQueueFile
    finalQueue = mergeQueueFiles(existing, result.queue.items as DiscoveredQueueItem[], result.queue.defaults)
  }

  if (dryRun) {
    console.log(JSON.stringify(finalQueue, null, 2))
    return
  }

  if (!draftsOnly) {
    mkdirSync(dirname(outPath), { recursive: true })
    writeFileSync(outPath, JSON.stringify(finalQueue, null, 2) + "\n", "utf8")
    console.log(`\n✅ [Discover] Wrote ${finalQueue.items.length} topics to ${outPath}`)
  }

  if (saveDrafts) {
    const draftRes = await saveTopicsAsStudioDrafts(result.queue.items as DiscoveredQueueItem[], {
      repoRootPath: repoRoot,
      series,
      platforms,
    })
    console.log(
      `\n📝 [Discover] Saved Studio drafts -> ${draftRes.created.length} created, ${draftRes.updated.length} updated${draftRes.skippedExisting.length ? `, ${draftRes.skippedExisting.length} skipped (existing project)` : ""}`
    )
    console.log(`   Studio state: ${draftRes.studioDataPath}`)
  }

  console.log(`   Enrichment: ${result.llmUsed ? `LLM (${result.llmUsed})` : "grounded source extractor (offline/free)"}`)
  for (const item of finalQueue.items as DiscoveredQueueItem[]) {
    console.log(`   • EP.${item.episode ?? "?"} [${item.lang}/${item.style}] (${item.sourceName}) ${item.topic}`)
  }
  if (!draftsOnly) {
    console.log(`\nNext step:\n  bun run pipeline --queue ${outPath} --dry-run`)
  } else {
    console.log(`\nNext step:\n  bun run ui  # review & scaffold drafts in the 01 / IDEA Draft column`)
  }
}

if (import.meta.main) {
  main().catch((err) => {
    console.error(`❌ [Discover] ${err instanceof Error ? err.message : String(err)}`)
    process.exit(1)
  })
}
