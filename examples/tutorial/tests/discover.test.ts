import { describe, expect, it } from "bun:test"
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { scanAllProjects } from "../../../studio/lib/scanner"
import { getStudioDataPath, loadStudioData } from "../../../studio/lib/store"
import {
  BUILTIN_SOURCES,
  buildDraftQueueItem,
  decodeHtmlEntities,
  deriveSlug,
  discoverTopics,
  extractGroundedFacts,
  filterByQuery,
  formatDraftNotes,
  inferStyleForItem,
  interleaveBySource,
  mergeQueueFiles,
  parseRssOrAtom,
  type RawSourceItem,
  saveTopicsAsStudioDrafts,
} from "../scripts/discover-topics"
import { loadQueueFile } from "../scripts/pipeline-lib"

const SAMPLE_SOMKIAT_RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/">
<channel>
  <title>cc :: somkiat</title>
  <link>https://www.somkiat.cc</link>
  <item>
    <title>ทำความรู้จักกับ PG Proxy จาก Datadog</title>
    <link>https://www.somkiat.cc/hello-pg-proxy-from-datadog/</link>
    <pubDate>Sun, 06 Dec 2026 04:59:17 +0000</pubDate>
    <category><![CDATA[Architecture]]></category>
    <category><![CDATA[PostgreSQL]]></category>
    <category><![CDATA[pg-proxy]]></category>
    <description><![CDATA[<p>Datadog ได้ปล่อย PG Proxy แบบ open-source พัฒนาด้วยภาษา Go สำหรับจัดการ traffic ของ PostgreSQL</p>]]></description>
    <content:encoded><![CDATA[
      <p>Datadog ได้ปล่อย PG Proxy แบบ open-source พัฒนาด้วยภาษา Go สำหรับจัดการ traffic ของ PostgreSQL ในระดับ production</p>
      <p>ตัว proxy ทำหน้าที่คั่นกลางระหว่าง application กับ PostgreSQL เพื่อทำ connection routing และ observability</p>
      <p>ช่วยลดปัญหา connection storm และเพิ่มความเสถียรให้ระบบ database ขนาดใหญ่โดยไม่ต้องแก้โค้ดแอป</p>
    ]]></content:encoded>
  </item>
  <item>
    <title>สรุปแนวทางการเตรียมตัวสำหรับ Post-Quantum Cryptography &amp; Security</title>
    <link>https://www.somkiat.cc/prepare-for-post-quantum-cryptography/</link>
    <pubDate>Fri, 04 Dec 2026 05:04:06 +0000</pubDate>
    <category><![CDATA[Security]]></category>
    <category><![CDATA[Post-Quantum-Cryptography]]></category>
    <description><![CDATA[<p>แนวทางการรับมือ Post-Quantum Cryptography เพื่อป้องกันการโจมตีแบบ harvest now, decrypt later</p>]]></description>
  </item>
</channel>
</rss>`

const SAMPLE_ATOM = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Custom Eng Feed</title>
  <entry>
    <title>Zero-Downtime Schema Migrations at Scale</title>
    <link rel="alternate" href="https://example.dev/blog/zero-downtime-schema-migrations" />
    <updated>2026-12-05T10:00:00Z</updated>
    <category term="database" />
    <category term="architecture" />
    <summary>Dual-write and shadow tables let teams migrate billion-row tables safely without locking reads or writes.</summary>
  </entry>
</feed>`

describe("discover-topics utilities", () => {
  it("registers somkiat.cc as a first-class built-in source", () => {
    expect(BUILTIN_SOURCES.somkiat.url).toBe("https://www.somkiat.cc/feed/")
    expect(BUILTIN_SOURCES.somkiat.defaultLang).toBe("th")
  })

  it("decodes HTML entities and parses RSS 2.0 (somkiat.cc) and Atom feeds", () => {
    expect(decodeHtmlEntities("A &amp; B &mdash; &#x27;ok&#x27;")).toBe("A & B — 'ok'")

    const rssItems = parseRssOrAtom(SAMPLE_SOMKIAT_RSS, "somkiat", "somkiat.cc", "th")
    expect(rssItems.length).toBe(2)
    expect(rssItems[0]!.title).toBe("ทำความรู้จักกับ PG Proxy จาก Datadog")
    expect(rssItems[0]!.url).toBe("https://www.somkiat.cc/hello-pg-proxy-from-datadog/")
    expect(rssItems[0]!.langHint).toBe("th")
    expect(rssItems[0]!.tags).toContain("postgresql")
    expect(rssItems[1]!.title).toContain("& Security")

    const atomItems = parseRssOrAtom(SAMPLE_ATOM, "example-dev", "Custom Eng Feed", "en")
    expect(atomItems.length).toBe(1)
    expect(atomItems[0]!.url).toBe("https://example.dev/blog/zero-downtime-schema-migrations")
    expect(atomItems[0]!.tags).toEqual(["database", "architecture"])
  })

  it("derives clean ASCII slugs from URLs for Thai titles", () => {
    expect(
      deriveSlug("ทำความรู้จักกับ PG Proxy จาก Datadog", "https://www.somkiat.cc/hello-pg-proxy-from-datadog/")
    ).toBe("hello-pg-proxy-from-datadog")
    expect(deriveSlug("Why DNS Finds Any Website in 20ms", "https://example.com/p/123")).toBe(
      "why-dns-finds-any-website-in-20ms"
    )
  })

  it("infers matching code-motion styles from topic keywords", () => {
    const base: RawSourceItem = {
      sourceId: "somkiat",
      sourceName: "somkiat.cc",
      title: "",
      url: "https://www.somkiat.cc/post/",
      summary: "",
      tags: [],
    }
    expect(inferStyleForItem({ ...base, title: "Post-Quantum Cryptography Security", tags: ["security"] })).toBe(
      "film-noir"
    )
    expect(inferStyleForItem({ ...base, title: "PG Proxy for PostgreSQL", tags: ["database", "architecture"] })).toBe(
      "wireframe"
    )
    expect(inferStyleForItem({ ...base, sourceId: "hf", title: "Fast Attention Scaling Laws" })).toBe("chalkboard-math")
    expect(inferStyleForItem({ ...base, title: "Building a CLI in Rust", tags: ["rust", "cli"] })).toBe("retro-crt")
  })

  it("extracts grounded facts and respects language mode", () => {
    const rssItems = parseRssOrAtom(SAMPLE_SOMKIAT_RSS, "somkiat", "somkiat.cc", "th")
    const facts = extractGroundedFacts(rssItems[0]!, "th")
    expect(facts.length).toBe(3)
    expect(facts[0]).toContain("PG Proxy")

    const draft = buildDraftQueueItem(rssItems[0]!, { langMode: "auto", episode: 1 })
    expect(draft.id).toBe("hello-pg-proxy-from-datadog")
    expect(draft.lang).toBe("th")
    expect(draft.style).toBe("wireframe")
    expect(draft.sourceUrl).toBe("https://www.somkiat.cc/hello-pg-proxy-from-datadog/")
  })

  it("interleaves sources, filters by query, and merges queues without duplicates", () => {
    const a1: RawSourceItem = { sourceId: "somkiat", sourceName: "somkiat.cc", title: "PG Proxy", url: "https://a/1", summary: "postgres", tags: ["postgres"] }
    const a2: RawSourceItem = { sourceId: "somkiat", sourceName: "somkiat.cc", title: "Laravel Rust", url: "https://a/2", summary: "rust", tags: ["rust"] }
    const b1: RawSourceItem = { sourceId: "hn", sourceName: "HN", title: "SQLite Internals", url: "https://b/1", summary: "database", tags: ["sql"] }

    const interleaved = interleaveBySource([[a1, a2], [b1]], 3)
    expect(interleaved.map((i) => i.url)).toEqual(["https://a/1", "https://b/1", "https://a/2"])

    expect(filterByQuery(interleaved, "rust").map((i) => i.url)).toEqual(["https://a/2"])

    const d1 = buildDraftQueueItem(a1, { langMode: "en", episode: 1 })
    const d2 = buildDraftQueueItem(b1, { langMode: "en", episode: 2 })
    const merged = mergeQueueFiles(
      { defaults: { style: "tech-glow" }, items: [d1] },
      [d1, d2],
      { style: "tech-glow" }
    )
    expect(merged.items.length).toBe(2)
    expect(merged.items[1]!.episode).toBe(2)
  })

  it("discovers from mocked sources and writes a queue valid for loadQueueFile", async () => {
    const mockFetch = (async (input: string | URL) => {
      const url = String(input)
      if (url.includes("somkiat.cc")) {
        return new Response(SAMPLE_SOMKIAT_RSS, { status: 200 })
      }
      if (url.includes("hn.algolia.com")) {
        return new Response(
          JSON.stringify({
            hits: [
              {
                objectID: "999",
                title: "How Cloudflare Mitigated a 5 Tbps DDoS Attack",
                url: "https://blog.cloudflare.com/ddos-mitigation",
                points: 420,
                num_comments: 150,
                created_at: "2026-12-06T01:00:00Z",
              },
            ],
          }),
          { status: 200 }
        )
      }
      if (url.includes("huggingface.co")) {
        return new Response(
          JSON.stringify([
            {
              paper: {
                id: "2612.00001",
                title: "Speculative Decoding with 4x Throughput",
                summary:
                  "Speculative decoding accelerates autoregressive LLM inference by verifying draft tokens in parallel. Benchmarks show up to 4x lower latency without changing output distributions.",
                upvotes: 88,
                ai_keywords: ["llm", "inference"],
                publishedAt: "2026-12-06T00:00:00Z",
              },
            },
          ]),
          { status: 200 }
        )
      }
      if (url.includes("example.dev")) {
        return new Response(SAMPLE_ATOM, { status: 200 })
      }
      return new Response("Not Found", { status: 404 })
    }) as unknown as typeof fetch

    const res = await discoverTopics({
      sources: ["somkiat", "hn", "hf"],
      rssUrls: ["https://example.dev/feed.xml"],
      perSource: 2,
      limit: 5,
      lang: "auto",
      provider: "none",
      fetchImpl: mockFetch,
    })

    expect(res.warnings).toEqual([])
    expect(res.queue.items.length).toBe(5)
    expect(res.queue.items.some((i) => (i as { sourceId?: string }).sourceId === "somkiat")).toBe(true)
    expect(res.queue.items[0]!.episode).toBe(1)
    expect(res.queue.items[0]!.nextTitle).toBe(res.queue.items[1]!.topic)

    // Verify full compatibility with pipeline-lib's loadQueueFile
    const dir = mkdtempSync(join(tmpdir(), "cm-discover-"))
    const qPath = join(dir, "queue.json")
    writeFileSync(qPath, JSON.stringify(res.queue, null, 2))
    const loaded = loadQueueFile(qPath)
    expect(loaded.length).toBe(5)
    expect(loaded[0]!.facts?.length).toBe(3)
  })

  it("saves discovered topics as Studio draft cards and protects existing project folders", async () => {
    const tempRoot = mkdtempSync(join(tmpdir(), "cm-studio-drafts-"))
    mkdirSync(join(tempRoot, "projects", "existing-proj"), { recursive: true })

    const rssItems = parseRssOrAtom(SAMPLE_SOMKIAT_RSS, "somkiat", "somkiat.cc", "th")
    const draft1 = buildDraftQueueItem(rssItems[0]!, { langMode: "auto", episode: 1 })
    const draft2 = { ...buildDraftQueueItem(rssItems[1]!, { langMode: "auto", episode: 2 }), id: "existing-proj" }

    const res = await saveTopicsAsStudioDrafts([draft1, draft2], {
      repoRootPath: tempRoot,
      series: "Tech Stories",
      platforms: ["yt", "tt", "ig"],
    })

    expect(res.created).toEqual(["hello-pg-proxy-from-datadog"])
    expect(res.skippedExisting).toEqual(["existing-proj"])
    expect(formatDraftNotes(draft1)).toContain("https://www.somkiat.cc/hello-pg-proxy-from-datadog/")

    const studioData = loadStudioData(getStudioDataPath(tempRoot))
    const scanned = scanAllProjects(tempRoot, studioData)
    const found = scanned.find((p) => p.id === "hello-pg-proxy-from-datadog")
    expect(found).toBeDefined()
    expect(found!.status).toBe("draft")
    expect(found!.source).toBe("draft-only")
    expect(found!.lang).toBe("th")
    expect(found!.style).toBe("wireframe")
  })
})
