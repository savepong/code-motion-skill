import { describe, expect, test } from "bun:test"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  buildTemplateBlueprint,
  compileNarrationJson,
  compileScoreJs,
  compileSocialJson,
  compileTimingJs,
  compileVisualsJs,
  detectAvailableLlmProvider,
  generateProject,
  registerProjectInIndex,
  slugifyTopic,
} from "../scripts/generate-project"
import {
  computeDailySchedulePlan,
  computeOptimalSchedulePlan,
  computeOptimalSlot,
  formatSchedulePlanTable,
  parseAudienceRegion,
  parseDailyTime,
  parseFixedTimeZone,
  resolveAudience,
  resolveSchedulePlan,
} from "../scripts/optimal-schedule"
import {
  auditPipelineEnv,
  computeStaggeredSchedule,
  loadPipelineState,
  loadQueueFile,
  recordStep,
  recordUpload,
  savePipelineState,
  shouldRunStep,
  shouldUploadPlatform,
} from "../scripts/pipeline-lib"
import { buildPlatformArgs, resolveTargetPlatforms } from "../scripts/schedule-social"
import { appendBrandFooter, parseArgs, truncateForX } from "../scripts/social-utils"
import { buildLinkedInPostPayload, isOrganizationUrn } from "../scripts/upload-linkedin"
import { buildOAuth1Header, planByteChunks, resolveXAuth } from "../scripts/upload-x"

describe("Automated Generation & Multi-Platform Social Pipeline", () => {
  test("X & LinkedIn social helpers enforce X 280-char limit and build valid API payloads", () => {
    const longText = "A".repeat(260) + " extra words that exceed two hundred eighty characters easily"
    const truncated = truncateForX(longText, 280)
    expect(truncated.length).toBeLessThanOrEqual(280)
    expect(truncated.endsWith("…")).toBe(true)

    const withFooter = appendBrandFooter("Quick 30s explainer on DNS routing #tech", "x", {
      copyrightOwner: "Demo Studio",
      copyrightYear: "2026",
      socialHandle: "@demostudio",
      lang: "en",
    })
    expect(withFooter.length).toBeLessThanOrEqual(280)
    expect(withFooter).toContain("Follow @demostudio")

    const chunks = planByteChunks(10 * 1024 * 1024, 4 * 1024 * 1024)
    expect(chunks).toEqual([
      { segmentIndex: 0, offset: 0, length: 4 * 1024 * 1024 },
      { segmentIndex: 1, offset: 4 * 1024 * 1024, length: 4 * 1024 * 1024 },
      { segmentIndex: 2, offset: 8 * 1024 * 1024, length: 2 * 1024 * 1024 },
    ])

    const oauthHeader = buildOAuth1Header(
      "POST",
      "https://api.x.com/2/tweets",
      { apiKey: "k", apiSecret: "s", token: "t", tokenSecret: "ts" },
      {},
      "fixednonce",
      "1700000000"
    )
    expect(oauthHeader).toContain('OAuth oauth_consumer_key="k"')
    expect(oauthHeader).toContain('oauth_signature_method="HMAC-SHA1"')
    expect(oauthHeader).toContain('oauth_signature="')

    expect(resolveXAuth({ X_ACCESS_TOKEN: "tok" })).toEqual({ type: "oauth2", accessToken: "tok" })
    expect(resolveXAuth({})).toEqual({ type: "none" })

    expect(isOrganizationUrn("urn:li:organization:12345")).toBe(true)
    expect(isOrganizationUrn("urn:li:person:abc")).toBe(false)

    const liPayload = buildLinkedInPostPayload({
      authorUrn: "urn:li:organization:99",
      videoUrn: "urn:li:video:777",
      commentary: "Hello LinkedIn",
      title: "Demo Title",
      visibility: "PUBLIC",
      lifecycleState: "DRAFT",
    })
    expect(liPayload.lifecycleState).toBe("DRAFT")
    expect(liPayload.content.media.id).toBe("urn:li:video:777")
  })

  test("schedule-social resolves all 6 platforms and safe vs --publish flags", () => {
    expect(resolveTargetPlatforms("all", {})).toEqual(["yt", "ig", "tt", "x", "li"])
    expect(resolveTargetPlatforms("all", { FACEBOOK_PAGE_ID: "123" })).toEqual(["yt", "ig", "tt", "x", "li", "fb"])
    expect(resolveTargetPlatforms("youtube,twitter,linkedin,tiktok", {})).toEqual(["yt", "x", "li", "tt"])
    expect(() => resolveTargetPlatforms("unknownplat", {})).toThrow()

    expect(buildPlatformArgs("yt", { dryRun: true, schedule: "2026-12-10T12:00:00Z" })).toEqual([
      "--dry-run",
      "--schedule",
      "2026-12-10T12:00:00Z",
    ])
    expect(buildPlatformArgs("x", { publish: true, landscape: true })).toEqual(["--publish", "--landscape"])
    expect(buildPlatformArgs("tt", { exportKit: true, inbox: true })).toEqual(["--export-kit", "--inbox"])

    const parsed = parseArgs(["--publish", "--skip-render", "knight-capital-bug-v2"])
    expect(parsed.flags.publish).toBe(true)
    expect(parsed.flags["skip-render"]).toBe(true)
    expect(parsed.positional).toEqual(["knight-capital-bug-v2"])
  })

  test("generate-project compiles deterministic, lint-safe code and registers idempotently", async () => {
    expect(slugifyTopic("Why GPS Needs Einstein's Relativity!")).toBe("why-gps-needs-einstein-s-relativity")
    expect(detectAvailableLlmProvider({})).toBe("template")
    expect(detectAvailableLlmProvider({ GEMINI_API_KEY: "abc" })).toBe("gemini")

    const bp = buildTemplateBlueprint({
      topic: "How DNS Works in 20ms",
      style: "wireframe",
      facts: ["Resolver cache hits in 1ms", "Anycast routes to nearest root node"],
      series: "Tech Stories",
      episode: 5,
    })
    expect(bp.beats.length).toBe(6)
    expect(bp.social.x.text.length).toBeLessThanOrEqual(280)

    const timingSrc = compileTimingJs(bp)
    const visualsSrc = compileVisualsJs(bp)
    const scoreSrc = compileScoreJs(bp)
    const narrationJson = JSON.parse(compileNarrationJson(bp))
    const socialJson = JSON.parse(compileSocialJson(bp))

    // Enforce code-motion determinism rules (no Math.random or Date.now in visuals/score/timing)
    for (const src of [timingSrc, visualsSrc, scoreSrc]) {
      expect(src).not.toMatch(/Math\.random|Date\.now/)
    }
    expect(narrationJson.beats.length).toBe(6)
    expect(socialJson.x.text.length).toBeLessThanOrEqual(280)
    expect(socialJson.linkedin.commentary).toContain("How DNS Works in 20ms")

    // Test real filesystem generation & idempotent projects/index.ts registration in temp dir
    const tmpRoot = mkdtempSync(join(tmpdir(), "cm-gen-"))
    try {
      mkdirSync(join(tmpRoot, "projects"), { recursive: true })
      writeFileSync(join(tmpRoot, "projects", "index.ts"), "// test index\n")

      const res = await generateProject(tmpRoot, { topic: "How DNS Works in 20ms", provider: "template", style: "tech-glow" })
      expect(existsSync(join(res.projectDir, "visuals.js"))).toBe(true)
      expect(existsSync(join(res.projectDir, "social.json"))).toBe(true)

      const indexOnce = readFileSync(join(tmpRoot, "projects", "index.ts"), "utf8")
      expect(indexOnce).toContain(`import "./${res.id}/timing.js"`)
      expect(indexOnce).toContain(`import "./${res.id}/visuals.js"`)
      expect(indexOnce).toContain(`import "./${res.id}/score.js"`)

      // Re-registering must be idempotent
      const addedAgain = registerProjectInIndex(tmpRoot, res.id)
      expect(addedAgain).toBe(false)
      expect(readFileSync(join(tmpRoot, "projects", "index.ts"), "utf8")).toBe(indexOnce)
    } finally {
      rmSync(tmpRoot, { recursive: true, force: true })
    }
  })

  test("pipeline queue loader, staggered schedule, state persistence, and anti-double-post guards", () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "cm-pipe-"))
    try {
      const queuePath = join(tmpDir, "queue.json")
      writeFileSync(
        queuePath,
        JSON.stringify({
          defaults: { style: "flat-science", aspect: "9:16", platforms: ["yt", "x", "li"] },
          items: [
            { topic: "Quantum Tunneling in Flash Memory" },
            { projectId: "knight-capital-bug-v2", enabled: true },
            { topic: "Disabled Topic", enabled: false },
          ],
        })
      )

      const items = loadQueueFile(queuePath, {})
      expect(items.length).toBe(3)
      expect(items[0]!.id).toBe("quantum-tunneling-in-flash-memory")
      expect(items[0]!.platforms).toEqual(["yt", "x", "li"])
      expect(items[1]!.id).toBe("knight-capital-bug-v2")
      expect(items[2]!.enabled).toBe(false)

      // Staggered schedule math
      expect(computeStaggeredSchedule("2026-12-10T14:00:00.000Z", 0, 24)).toBe("2026-12-10T14:00:00.000Z")
      expect(computeStaggeredSchedule("2026-12-10T14:00:00.000Z", 2, 24)).toBe("2026-12-12T14:00:00.000Z")

      // State checkpoints & idempotency
      const statePath = join(tmpDir, ".pipeline-state.json")
      const state = loadPipelineState(statePath)
      expect(shouldRunStep(state, "demo", "render")).toBe(true)
      recordStep(state, "demo", "render", "done")
      expect(shouldRunStep(state, "demo", "render")).toBe(false)
      expect(shouldRunStep(state, "demo", "render", { force: true })).toBe(true)

      // Draft -> skip on safe re-run, allow upgrade on --publish
      recordUpload(state, "demo", "x", { status: "draft", mode: "safe" })
      expect(shouldUploadPlatform(state, "demo", "x").run).toBe(false)
      expect(shouldUploadPlatform(state, "demo", "x", { publish: true }).run).toBe(true)

      // Published -> never double-post unless --force
      recordUpload(state, "demo", "yt", { status: "published", mode: "publish" })
      expect(shouldUploadPlatform(state, "demo", "yt", { publish: true }).run).toBe(false)
      expect(shouldUploadPlatform(state, "demo", "yt", { publish: true, force: true }).run).toBe(true)

      // Failed -> skip by default, allow retry only with --retry-failed or --force
      recordUpload(state, "demo", "ig", { status: "failed", mode: "safe", error: "401" })
      expect(shouldUploadPlatform(state, "demo", "ig").run).toBe(false)
      expect(shouldUploadPlatform(state, "demo", "ig", { retryFailed: true }).run).toBe(true)
      expect(shouldUploadPlatform(state, "demo", "ig", { force: true }).run).toBe(true)

      savePipelineState(statePath, state)
      const reloaded = loadPipelineState(statePath)
      expect(reloaded.projects.demo?.uploads.yt?.status).toBe("published")

      const audit = auditPipelineEnv(tmpDir, {
        GEMINI_API_KEY: "test",
        X_ACCESS_TOKEN: "tok",
        TIKTOK_CLIENT_KEY: "tt-key",
        TIKTOK_CLIENT_SECRET: "tt-sec",
      })
      expect(audit.find((r) => r.service.startsWith("X / Twitter"))?.configured).toBe(true)
      expect(audit.find((r) => r.service.startsWith("AI Script"))?.configured).toBe(true)
      expect(audit.find((r) => r.service.startsWith("TikTok"))?.configured).toBe(true)
      expect(audit.find((r) => r.service.startsWith("YouTube"))?.configured).toBe(false)

      // Also detects .tiktok-token.json when env keys are absent
      writeFileSync(join(tmpDir, ".tiktok-token.json"), JSON.stringify({ access_token: "act.123" }))
      const auditWithFile = auditPipelineEnv(tmpDir, {})
      expect(auditWithFile.find((r) => r.service.startsWith("TikTok"))?.configured).toBe(true)
      expect(auditWithFile.find((r) => r.service.startsWith("TikTok"))?.detail).toContain(".tiktok-token.json")
    } finally {
      rmSync(tmpDir, { recursive: true, force: true })
    }
  })

  test("daily schedule posts every platform at one fixed local time with no skipped weekdays", () => {
    expect(parseDailyTime("19:30")).toEqual({ hour: 19, minute: 30 })
    expect(() => parseDailyTime("7:30pm")).toThrow()
    expect(() => parseDailyTime("24:00")).toThrow()
    expect(parseFixedTimeZone("ict").offsetMinutes).toBe(420)
    expect(parseFixedTimeZone("+07:00")).toEqual({ offsetMinutes: 420, label: "UTC+07:00" })
    expect(parseFixedTimeZone("UTC-5").offsetMinutes).toBe(-300)
    expect(() => parseFixedTimeZone("Mars/Base")).toThrow()

    // Fri 2026-12-11 09:00 ICT -> today 19:30 ICT on every platform (incl. LinkedIn, which auto would push to Tue)
    const friMorning = new Date("2026-12-11T02:00:00.000Z")
    const platforms = ["yt", "ig", "fb", "tt", "x", "li"] as const
    const day1 = computeDailySchedulePlan([...platforms], { audience: "th", now: friMorning })
    for (const p of platforms) expect(day1[p].iso).toBe("2026-12-11T12:30:00.000Z")
    expect(day1.yt.bangkokLabel).toContain("19:30 ICT")
    expect(day1.yt.reason).toBe("Fixed daily series slot 19:30 ICT")

    // Episodes 2..4 land on Sat, Sun, Mon — weekends and Mondays are not skipped
    const isos = [1, 2, 3].map(
      (dayOffset) => computeDailySchedulePlan(["yt", "x"], { audience: "th", now: friMorning, dayOffset }).yt.iso
    )
    expect(isos).toEqual(["2026-12-12T12:30:00.000Z", "2026-12-13T12:30:00.000Z", "2026-12-14T12:30:00.000Z"])

    // Past today's slot (or inside the 30m lead) -> starts tomorrow
    const friEvening = new Date("2026-12-11T12:10:00.000Z") // 19:10 ICT
    expect(computeDailySchedulePlan(["tt"], { audience: "th", now: friEvening }).tt.iso).toBe("2026-12-12T12:30:00.000Z")

    // Local midnight boundary: 23:00 ICT Fri (16:00Z) -> next 08:00 ICT is Sat 01:00Z
    const friLate = new Date("2026-12-11T16:00:00.000Z")
    expect(computeDailySchedulePlan(["yt"], { audience: "th", at: "08:00", now: friLate }).yt.iso).toBe(
      "2026-12-12T01:00:00.000Z"
    )

    // Keyword routing shared by `schedule` and `pipeline`
    expect(resolveSchedulePlan("2026-12-10T15:00:00Z", ["yt"], { audience: "th" })).toBeNull()
    expect(resolveSchedulePlan(undefined, ["yt"], { audience: "th" })).toBeNull()
    const daily = resolveSchedulePlan("Daily", ["yt", "li"], { audience: "th", now: friMorning })
    expect(daily?.mode).toBe("daily")
    expect(daily?.plan.li.iso).toBe("2026-12-11T12:30:00.000Z")
    expect(daily?.title).toContain("19:30 ICT")
    expect(resolveSchedulePlan("auto", ["li"], { audience: "th", now: friMorning })?.plan.li.iso).not.toBe(
      "2026-12-11T12:30:00.000Z"
    )
    expect(computeStaggeredSchedule("daily", 3, 24)).toBe("daily")
  })

  test("optimal-schedule picks per-platform global/regional UTC peaks, skips LinkedIn weekends, and enforces lead time", () => {
    expect(parseAudienceRegion("auto")).toBe("auto")
    expect(parseAudienceRegion("Thailand")).toBe("th")
    expect(parseAudienceRegion("europe")).toBe("eu")
    expect(() => parseAudienceRegion("mars")).toThrow()

    expect(resolveAudience("auto", "th")).toBe("th")
    expect(resolveAudience("auto", "en")).toBe("global")
    expect(resolveAudience("us", "th")).toBe("us")

    // Saturday 2026-12-05 10:00 UTC -> LinkedIn must skip Sat/Sun/Mon and land on Tue Dec 8 at 14:00Z (global)
    const satMorning = new Date("2026-12-05T10:00:00.000Z")
    const liGlobal = computeOptimalSlot("li", { audience: "global", now: satMorning })
    expect(liGlobal.iso).toBe("2026-12-08T14:00:00.000Z")
    expect(liGlobal.bangkokLabel).toContain("21:00 ICT")

    // YouTube global on Sat 10:00Z -> same day Sat 16:00Z (preferredDays includes Sat)
    const ytGlobal = computeOptimalSlot("yt", { audience: "global", now: satMorning })
    expect(ytGlobal.iso).toBe("2026-12-05T16:00:00.000Z")

    // Lead time guard: Sat 15:45Z is only 15m before 16:00Z (< 30m default lead) -> must advance to next valid day (Tue)
    const satLate = new Date("2026-12-05T15:45:00.000Z")
    const ytNext = computeOptimalSlot("yt", { audience: "global", now: satLate })
    expect(Date.parse(ytNext.iso)).toBeGreaterThan(satLate.getTime() + 30 * 60 * 1000)

    // Thai audience plan on Wed 2026-12-09 01:00Z
    const wedEarly = new Date("2026-12-09T01:00:00.000Z")
    const thPlan = computeOptimalSchedulePlan(["yt", "ig", "tt", "x", "li"], {
      audience: "auto",
      contentLang: "th",
      now: wedEarly,
    })
    expect(thPlan.yt.iso).toBe("2026-12-09T11:30:00.000Z") // 18:30 ICT
    expect(thPlan.ig.iso).toBe("2026-12-09T12:00:00.000Z") // 19:00 ICT
    expect(thPlan.tt.iso).toBe("2026-12-09T12:30:00.000Z") // 19:30 ICT
    expect(thPlan.li.iso).toBe("2026-12-09T02:30:00.000Z") // 09:30 ICT

    const table = formatSchedulePlanTable(thPlan, {
      yt: { label: "YouTube" },
      ig: { label: "Instagram" },
      fb: { label: "Facebook" },
      tt: { label: "TikTok" },
      x: { label: "X" },
      li: { label: "LinkedIn" },
    })
    expect(table).toContain("18:30 ICT")
    expect(table).toContain("09:30 ICT")

    // Staggering "auto" preserves "auto" sentinel for day-offset calculation
    expect(computeStaggeredSchedule("auto", 2, 24)).toBe("auto")
  })
})
