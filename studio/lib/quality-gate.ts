import type { ReviewChecklist, WorkflowStatus } from "./types"
import { REVIEW_CHECKLIST_COUNT, REVIEW_CHECKLIST_KEYS } from "./types"

export const REVIEW_CHECKLIST_ITEMS: ReadonlyArray<{
  key: keyof ReviewChecklist
  label: string
}> = [
  { key: "hook3s", label: "0–3s Visual & Spoken Hook" },
  { key: "lintClean", label: "Still Lint / Safe Zones Clean" },
  { key: "audioNormalized", label: "Audio & Voice Mix (-14 LUFS)" },
  { key: "captionsSynced", label: "Kinetic Captions / SRT Verified" },
  { key: "thumbnailReady", label: "Thumbnail & Vertical Cover Ready" },
  { key: "ctaAndSeries", label: "CTA, Poll & Series Cliffhanger" },
  { key: "syntheticDisclosureReviewed", label: "YT Synthetic Media Disclosure Checked" },
  { key: "originalVoiceAndScript", label: "Human Script & Non-Generic Voiceover" },
  { key: "channelUnique", label: "Unique to Target Channel (no cross-channel duplicate upload)" },
]

const CHECKLIST_LABEL_BY_KEY: Record<keyof ReviewChecklist, string> = REVIEW_CHECKLIST_ITEMS.reduce(
  (acc, item) => {
    acc[item.key] = item.label
    return acc
  },
  {} as Record<keyof ReviewChecklist, string>
)

export interface QualityGateStatus {
  passed: number
  total: number
  isComplete: boolean
  missingKeys: Array<keyof ReviewChecklist>
  missingLabels: string[]
}

export function getQualityGateStatus(checklist: ReviewChecklist): QualityGateStatus {
  const missingKeys = REVIEW_CHECKLIST_KEYS.filter((key) => !checklist[key])
  const passed = REVIEW_CHECKLIST_COUNT - missingKeys.length
  return {
    passed,
    total: REVIEW_CHECKLIST_COUNT,
    isComplete: missingKeys.length === 0,
    missingKeys,
    missingLabels: missingKeys.map((key) => CHECKLIST_LABEL_BY_KEY[key]),
  }
}

export function isScheduledBlockedByQualityGate(
  fromStatus: WorkflowStatus,
  checklist: ReviewChecklist
): boolean {
  return fromStatus === "ready-to-review" && !getQualityGateStatus(checklist).isComplete
}

export function validateStatusTransition(
  fromStatus: WorkflowStatus,
  toStatus: WorkflowStatus | undefined,
  checklist: ReviewChecklist
): { ok: true } | { ok: false; gate: QualityGateStatus; error: string } {
  if (fromStatus === "ready-to-review" && toStatus === "scheduled") {
    const gate = getQualityGateStatus(checklist)
    if (!gate.isComplete) {
      return {
        ok: false,
        gate,
        error: `Cannot move from Ready to Review to Scheduled: Pre-Publish Quality Gate requires ${gate.total}/${gate.total} checks passed (currently ${gate.passed}/${gate.total}; missing: ${gate.missingLabels.join(", ")}).`,
      }
    }
  }
  return { ok: true }
}
