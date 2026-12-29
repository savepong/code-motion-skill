/**
 * The four fields that say whether, and how, a detected post is linked to a project. Shared by
 * syncs, manual links and imports so a link is always set and cleared the same way.
 */
export interface LinkFields {
  matchedProjectId?: string
  matchConfidence: number
  matchReason?: string
  linkedManually?: boolean
}

/** No link. Clearing always clears the reason too, so no stale "Manual link" label survives. */
export const UNLINKED: Readonly<LinkFields> = Object.freeze({
  matchedProjectId: undefined,
  matchConfidence: 0,
  matchReason: undefined,
  linkedManually: false,
})

export const MANUAL_LINK_REASON = "Manual link"

/** A link the user chose (or an import made); syncs keep it. */
export function manualLinkTo(projectId: string, reason: string = MANUAL_LINK_REASON): LinkFields {
  return { matchedProjectId: projectId, matchConfidence: 1, matchReason: reason, linkedManually: true }
}

/** The link fields of any detected post or video. */
export function linkFieldsOf(post: LinkFields): LinkFields {
  return {
    matchedProjectId: post.matchedProjectId,
    matchConfidence: post.matchConfidence,
    matchReason: post.matchReason,
    linkedManually: post.linkedManually,
  }
}
