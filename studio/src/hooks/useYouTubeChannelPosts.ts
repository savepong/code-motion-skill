import { useCallback, useEffect, useState } from "react"
import { api } from "../api"
import type { DetectedChannelPost, YouTubeChannelSummary } from "../../lib/types"

/** The Channel Hub's YouTube video list for one channel profile. */
export type YouTubeChannelPostsView =
  | { kind: "loading"; profileId: string }
  | { kind: "error"; profileId: string; message: string }
  | { kind: "loaded"; profileId: string; posts: DetectedChannelPost[] }

export interface YouTubeChannelPosts {
  /** Undefined when Studio knows no YouTube channel (nothing to list). */
  view: YouTubeChannelPostsView | undefined
  selectProfile: (profileId: string) => void
  /** True when the listed channel is the active one (uploads and imports go there). */
  isActiveChannel: boolean
  /** Links (or with null, unlinks) one of the listed channel's videos. */
  linkPost: (externalId: string, projectId: string | null) => Promise<void>
}

interface Options {
  /** Fetch only while the YouTube tab is open. */
  enabled: boolean
  /** Any value that changes when Studio state changes (e.g. after an import), to refetch. */
  refreshKey?: unknown
  /** Called after a link is saved, to refresh the rest of Studio. */
  onLinked?: () => Promise<void>
}

/**
 * Which YouTube channel's videos the Channel Hub lists, for every channel including the active
 * one: videos are read and linked through the channel profile routes. Refetches after that
 * channel syncs or Studio state changes.
 */
export function useYouTubeChannelPosts(
  channels: YouTubeChannelSummary[],
  { enabled, refreshKey, onLinked }: Options
): YouTubeChannelPosts {
  const activeId = channels.find((c) => c.active)?.profileId ?? channels[0]?.profileId
  const [chosenId, setChosenId] = useState<string | undefined>(undefined)
  // A chosen channel that disappeared (e.g. its token was removed) falls back to the active one.
  const profileId = channels.some((c) => c.profileId === chosenId) ? chosenId : activeId
  const syncedAt = channels.find((c) => c.profileId === profileId)?.lastSyncedAt

  const [view, setView] = useState<YouTubeChannelPostsView | undefined>(undefined)

  useEffect(() => {
    if (!enabled || !profileId) {
      setView(undefined)
      return
    }
    let live = true
    setView((prev) => (prev?.profileId === profileId ? prev : { kind: "loading", profileId }))
    api
      .listYouTubeProfileVideos(profileId)
      .then((res) => {
        if (live) setView({ kind: "loaded", profileId: res.profileId, posts: res.posts })
      })
      .catch((err) => {
        if (live) setView({ kind: "error", profileId, message: err instanceof Error ? err.message : String(err) })
      })
    return () => {
      live = false
    }
  }, [enabled, profileId, syncedAt, refreshKey])

  const linkPost = useCallback(
    async (externalId: string, projectId: string | null) => {
      if (view?.kind !== "loaded") return
      const res = await api.linkYouTubeProfileVideo(view.profileId, externalId, projectId)
      setView({ kind: "loaded", profileId: res.profileId, posts: res.posts })
      await onLinked?.()
    },
    [view, onLinked]
  )

  return {
    view,
    selectProfile: setChosenId,
    isActiveChannel: !!view && view.profileId === channels.find((c) => c.active)?.profileId,
    linkPost,
  }
}
