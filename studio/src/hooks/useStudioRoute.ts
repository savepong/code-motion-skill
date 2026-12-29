import type React from "react"
import { useCallback, useEffect, useState } from "react"
import {
  buildStudioPath,
  parseStudioRoute,
  STUDIO_LIST_VIEWS,
  type ProjectDetailTab,
  type StudioListView,
  type StudioRoute,
} from "../../lib/router"

interface StudioHistoryState {
  fromView?: StudioListView
}

function readFromView(raw: unknown): StudioListView | null {
  if (!raw || typeof raw !== "object") return null
  const candidate = (raw as StudioHistoryState).fromView
  return typeof candidate === "string" && (STUDIO_LIST_VIEWS as readonly string[]).includes(candidate)
    ? (candidate as StudioListView)
    : null
}

export function isPlainLeftClick(e: React.MouseEvent): boolean {
  return (
    e.button === 0 &&
    !e.metaKey &&
    !e.ctrlKey &&
    !e.shiftKey &&
    !e.altKey &&
    !e.defaultPrevented
  )
}

export function useStudioRoute() {
  const [route, setRoute] = useState<StudioRoute>(() => parseStudioRoute(window.location.pathname))
  const [returnView, setReturnView] = useState<StudioListView>(() => {
    const initial = parseStudioRoute(window.location.pathname)
    if (initial.kind === "view") return initial.view
    return readFromView(window.history.state) ?? "pipeline"
  })

  useEffect(() => {
    const onPopState = () => {
      const next = parseStudioRoute(window.location.pathname)
      setRoute(next)
      if (next.kind === "view") {
        setReturnView(next.view)
      } else {
        const stored = readFromView(window.history.state)
        if (stored) setReturnView(stored)
      }
    }
    window.addEventListener("popstate", onPopState)
    return () => window.removeEventListener("popstate", onPopState)
  }, [])

  const navigate = useCallback(
    (
      next: StudioRoute,
      opts?: { replace?: boolean; fromView?: StudioListView; preserveScroll?: boolean }
    ) => {
      const targetPath = buildStudioPath(next)
      const nextFromView =
        next.kind === "view"
          ? next.view
          : opts?.fromView ?? (route.kind === "view" ? route.view : returnView)

      const historyState: StudioHistoryState = { fromView: nextFromView }
      if (window.location.pathname !== targetPath) {
        if (opts?.replace) {
          window.history.replaceState(historyState, "", targetPath)
        } else {
          window.history.pushState(historyState, "", targetPath)
        }
      } else if (opts?.replace) {
        window.history.replaceState(historyState, "", targetPath)
      }

      setRoute(next)
      setReturnView(nextFromView)

      if (!opts?.preserveScroll) {
        window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior })
      }
    },
    [route, returnView]
  )

  const navigateToView = useCallback(
    (view: StudioListView, opts?: { replace?: boolean }) => {
      navigate({ kind: "view", view }, opts)
    },
    [navigate]
  )

  const navigateToProject = useCallback(
    (
      projectId: string,
      tab: ProjectDetailTab = "review",
      opts?: { replace?: boolean; fromView?: StudioListView; preserveScroll?: boolean }
    ) => {
      navigate({ kind: "project", projectId, tab }, opts)
    },
    [navigate]
  )

  const navigateBack = useCallback(() => {
    navigate({ kind: "view", view: returnView })
  }, [navigate, returnView])

  return {
    route,
    returnView,
    navigateToView,
    navigateToProject,
    navigateBack,
  }
}
