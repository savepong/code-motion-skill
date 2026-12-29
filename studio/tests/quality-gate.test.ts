import { describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { StudioAutoSyncController, StudioEventBus } from "../lib/auto-sync"
import {
  getQualityGateStatus,
  isScheduledBlockedByQualityGate,
  REVIEW_CHECKLIST_ITEMS,
  validateStatusTransition,
} from "../lib/quality-gate"
import { DEFAULT_STUDIO_DATA, loadStudioData, saveStudioData, upsertProjectOverride } from "../lib/store"
import type { ReviewChecklist } from "../lib/types"
import type { StudioContext } from "../routes/context"
import { handleProjectRoutes } from "../routes/projects"

const ALL_PASS_CHECKLIST: ReviewChecklist = {
  hook3s: true,
  lintClean: true,
  audioNormalized: true,
  captionsSynced: true,
  thumbnailReady: true,
  ctaAndSeries: true,
  syntheticDisclosureReviewed: true,
  originalVoiceAndScript: true,
  channelUnique: true,
}

function makeTempContext(repoRoot: string): StudioContext {
  const dataPath = join(repoRoot, "studio", ".studio-data.json")
  mkdirSync(join(repoRoot, "studio"), { recursive: true })
  mkdirSync(join(repoRoot, "projects"), { recursive: true })
  mkdirSync(join(repoRoot, "examples", "tutorial", "public"), { recursive: true })
  mkdirSync(join(repoRoot, "examples", "tutorial", "src", "videos"), { recursive: true })

  return {
    studioDir: join(repoRoot, "studio"),
    repoRoot,
    tutorialRoot: join(repoRoot, "examples", "tutorial"),
    publicDir: join(repoRoot, "examples", "tutorial", "public"),
    fontsDir: join(repoRoot, "examples", "tutorial", "public"),
    dataPath,
    host: "127.0.0.1",
    port: 4310,
    getClientJs: async () => "",
    getTikTokRedirectUri: () => "http://127.0.0.1:4310/api/oauth/tiktok/callback",
    getGoogleDriveRedirectUri: () => "http://127.0.0.1:4310/api/oauth/google-drive/callback",
    getMetaRedirectUri: () => "http://127.0.0.1:4310/api/meta/callback",
    eventBus: {} as StudioEventBus,
    autoSync: {
      getStatus: () => ({
        sseClients: 0,
        workspaceWatch: { enabled: false, running: false, watchedDirs: 0 },
        socialSync: { enabled: false, running: false },
        creditsSync: { enabled: false, running: false },
        cloudPull: { enabled: false, running: false },
      }),
      notifyStateChanged: () => {},
    } as unknown as StudioAutoSyncController,
  }
}

async function patchProject(ctx: StudioContext, projectId: string, body: Record<string, unknown>) {
  const url = new URL(`http://127.0.0.1:4310/api/projects/${projectId}`)
  const req = new Request(url.toString(), {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      "X-Studio-Request": "1",
    },
    body: JSON.stringify(body),
  })
  const res = await handleProjectRoutes(req, url, ctx)
  if (!res) throw new Error("Expected handleProjectRoutes to handle PATCH /api/projects/:id")
  return { status: res.status, data: (await res.json()) as Record<string, any> }
}

describe("Pre-Publish Quality Gate (ready-to-review -> scheduled)", () => {
  test("getQualityGateStatus and validateStatusTransition enforce 9/9 checks for ready-to-review -> scheduled", () => {
    expect(REVIEW_CHECKLIST_ITEMS).toHaveLength(9)

    const fullGate = getQualityGateStatus(ALL_PASS_CHECKLIST)
    expect(fullGate).toEqual({
      passed: 9,
      total: 9,
      isComplete: true,
      missingKeys: [],
      missingLabels: [],
    })
    expect(isScheduledBlockedByQualityGate("ready-to-review", ALL_PASS_CHECKLIST)).toBe(false)
    expect(validateStatusTransition("ready-to-review", "scheduled", ALL_PASS_CHECKLIST)).toEqual({
      ok: true,
    })

    const eightOfNine: ReviewChecklist = {
      ...ALL_PASS_CHECKLIST,
      channelUnique: false,
    }
    const partialGate = getQualityGateStatus(eightOfNine)
    expect(partialGate.passed).toBe(8)
    expect(partialGate.total).toBe(9)
    expect(partialGate.isComplete).toBe(false)
    expect(partialGate.missingKeys).toEqual(["channelUnique"])
    expect(isScheduledBlockedByQualityGate("ready-to-review", eightOfNine)).toBe(true)

    const blocked = validateStatusTransition("ready-to-review", "scheduled", eightOfNine)
    expect(blocked.ok).toBe(false)
    if (!blocked.ok) {
      expect(blocked.error).toContain("9/9")
      expect(blocked.error).toContain("8/9")
      expect(blocked.gate.missingKeys).toEqual(["channelUnique"])
    }

    // Non-gated transitions remain allowed
    expect(validateStatusTransition("ready-to-review", "in-progress", eightOfNine).ok).toBe(true)
    expect(validateStatusTransition("scheduled", "scheduled", eightOfNine).ok).toBe(true)
    expect(validateStatusTransition("draft", "scheduled", eightOfNine).ok).toBe(true)
  })

  test("PATCH /api/projects/:id blocks ready-to-review -> scheduled unless 9/9 QA passed, and unlocks at 9/9", async () => {
    const tmp = mkdtempSync(join(tmpdir(), "cm-quality-gate-"))
    try {
      const ctx = makeTempContext(tmp)

      // 1. Explicit ready-to-review project with 8/9 checks
      const data = structuredClone(DEFAULT_STUDIO_DATA)
      upsertProjectOverride(data, "review-8-of-9", {
        title: "Almost Ready Video",
        status: "ready-to-review",
        isDraftOnly: true,
        checklist: {
          ...ALL_PASS_CHECKLIST,
          syntheticDisclosureReviewed: false,
        },
      })
      saveStudioData(ctx.dataPath, data)

      // Blocked at 8/9
      const blocked = await patchProject(ctx, "review-8-of-9", {
        status: "scheduled",
        scheduledAt: "2026-12-20T19:00:00+07:00",
        targetDate: "2026-12-20",
      })
      expect(blocked.status).toBe(400)
      expect(blocked.data.error).toContain("9/9")
      expect(blocked.data.qualityGate.passed).toBe(8)
      expect(blocked.data.qualityGate.missingKeys).toEqual(["syntheticDisclosureReviewed"])
      expect(loadStudioData(ctx.dataPath).overrides["review-8-of-9"]?.status).toBe("ready-to-review")

      // Saving a targetDate WITHOUT moving to scheduled still succeeds
      const targetOnly = await patchProject(ctx, "review-8-of-9", {
        targetDate: "2026-12-20",
        scheduledAt: "2026-12-20T19:00:00+07:00",
      })
      expect(targetOnly.status).toBe(200)
      expect(loadStudioData(ctx.dataPath).overrides["review-8-of-9"]?.status).toBe("ready-to-review")
      expect(loadStudioData(ctx.dataPath).overrides["review-8-of-9"]?.targetDate).toBe("2026-12-20")

      // Completing the 9th item in the same PATCH unlocks transition to scheduled
      const allowedSamePatch = await patchProject(ctx, "review-8-of-9", {
        status: "scheduled",
        checklist: { syntheticDisclosureReviewed: true },
        scheduledAt: "2026-12-20T19:00:00+07:00",
      })
      expect(allowedSamePatch.status).toBe(200)
      expect(loadStudioData(ctx.dataPath).overrides["review-8-of-9"]?.status).toBe("scheduled")

      // 2. Disk-inferred ready-to-review project (has rendered MP4, no manual status override yet)
      const diskProjDir = join(tmp, "projects", "disk-rendered")
      mkdirSync(join(diskProjDir, "out"), { recursive: true })
      writeFileSync(join(diskProjDir, "visuals.js"), "export const meta = { title: 'Disk Video' }\n")
      writeFileSync(join(diskProjDir, "out", "disk-rendered-vertical.mp4"), "fake-mp4")

      const blockedInferred = await patchProject(ctx, "disk-rendered", {
        status: "scheduled",
      })
      expect(blockedInferred.status).toBe(400)
      expect(blockedInferred.data.error).toContain("Pre-Publish Quality Gate")
      expect(blockedInferred.data.qualityGate.passed).toBeLessThan(9)
      expect(loadStudioData(ctx.dataPath).overrides["disk-rendered"]?.status).toBeUndefined()

      // Pass all 9 checklist items, then move to scheduled -> succeeds
      const passAll = await patchProject(ctx, "disk-rendered", {
        checklist: ALL_PASS_CHECKLIST,
      })
      expect(passAll.status).toBe(200)

      const scheduledInferred = await patchProject(ctx, "disk-rendered", {
        status: "scheduled",
        scheduledAt: "2026-12-22T19:00:00+07:00",
      })
      expect(scheduledInferred.status).toBe(200)
      expect(loadStudioData(ctx.dataPath).overrides["disk-rendered"]?.status).toBe("scheduled")
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })
})
