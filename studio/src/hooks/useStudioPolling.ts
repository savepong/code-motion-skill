import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react"
import { api, STUDIO_CLIENT_ID, type StudioStateResponse } from "../api"

interface UseStudioPollingParams {
  state: StudioStateResponse | null
  setState: Dispatch<SetStateAction<StudioStateResponse | null>>
  refresh: () => Promise<void>
  notify: (text: string, isError?: boolean) => void
}

interface LiveEventPayload {
  type?: string
  at?: string
  detail?: string
  notify?: boolean
  originClientId?: string
}

const FOCUS_REVALIDATE_MIN_GAP_MS = 8_000
const SSE_REFRESH_DEBOUNCE_MS = 350

export function useStudioPolling({
  state,
  setState,
  refresh,
  notify,
}: UseStudioPollingParams) {
  const [liveConnected, setLiveConnected] = useState(false)
  const lastRefreshAtRef = useRef<number>(Date.now())
  const refreshInFlightRef = useRef<boolean>(false)
  const pendingRefreshRef = useRef<boolean>(false)

  const refreshSafe = useRef(async () => {
    if (refreshInFlightRef.current) {
      pendingRefreshRef.current = true
      return
    }
    refreshInFlightRef.current = true
    try {
      do {
        pendingRefreshRef.current = false
        await refresh()
        lastRefreshAtRef.current = Date.now()
      } while (pendingRefreshRef.current)
    } finally {
      refreshInFlightRef.current = false
    }
  })

  useEffect(() => {
    refreshSafe.current = async () => {
      if (refreshInFlightRef.current) {
        pendingRefreshRef.current = true
        return
      }
      refreshInFlightRef.current = true
      try {
        do {
          pendingRefreshRef.current = false
          await refresh()
          lastRefreshAtRef.current = Date.now()
        } while (pendingRefreshRef.current)
      } finally {
        refreshInFlightRef.current = false
      }
    }
  }, [refresh])

  // Layer 1–4 Live Push: subscribe to Server-Sent Events (/api/events)
  useEffect(() => {
    if (typeof EventSource === "undefined") return
    let cancelled = false
    let debounceTimer: number | null = null
    let pendingNotice: string | null = null

    const scheduleRefresh = (detail?: string, shouldNotify?: boolean) => {
      if (shouldNotify && detail) {
        pendingNotice = detail
      }
      if (debounceTimer !== null) window.clearTimeout(debounceTimer)
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null
        if (cancelled) return
        const notice = pendingNotice
        pendingNotice = null
        void refreshSafe.current().then(() => {
          if (!cancelled && notice) {
            notify(notice)
          }
        })
      }, SSE_REFRESH_DEBOUNCE_MS)
    }

    const es = new EventSource("/api/events")

    const handleLiveEvent = (rawEvent: MessageEvent) => {
      if (cancelled) return
      let payload: LiveEventPayload = {}
      try {
        payload = JSON.parse(String(rawEvent.data || "{}")) as LiveEventPayload
      } catch {
        // Ignore malformed payload
      }
      // Skip self-originated state-changed echoes (this tab already received the updated state in its HTTP response)
      if (payload.type === "state-changed" && payload.originClientId === STUDIO_CLIENT_ID) {
        lastRefreshAtRef.current = Date.now()
        return
      }
      scheduleRefresh(payload.detail, Boolean(payload.notify))
    }

    es.addEventListener("connected", () => {
      if (!cancelled) setLiveConnected(true)
    })
    es.onopen = () => {
      if (!cancelled) setLiveConnected(true)
    }
    es.onerror = () => {
      if (!cancelled) setLiveConnected(false)
    }

    const eventNames = [
      "workspace-changed",
      "state-changed",
      "social-synced",
      "credits-synced",
      "cloud-pulled",
    ] as const
    for (const name of eventNames) {
      es.addEventListener(name, handleLiveEvent as EventListener)
    }

    return () => {
      cancelled = true
      if (debounceTimer !== null) window.clearTimeout(debounceTimer)
      es.close()
    }
  }, [notify])

  // SWR-style tab-focus & visibility revalidation
  useEffect(() => {
    const maybeRevalidate = () => {
      if (document.visibilityState === "hidden") return
      if (Date.now() - lastRefreshAtRef.current < FOCUS_REVALIDATE_MIN_GAP_MS) return
      void refreshSafe.current()
    }
    window.addEventListener("focus", maybeRevalidate)
    document.addEventListener("visibilitychange", maybeRevalidate)
    return () => {
      window.removeEventListener("focus", maybeRevalidate)
      document.removeEventListener("visibilitychange", maybeRevalidate)
    }
  }, [])

  const hasRunningJobs = useMemo(
    () => Boolean(state?.jobs.some((j) => j.status === "running")),
    [state?.jobs]
  )

  // Poll jobs while any engine action is running, with overlap & unmount guards
  useEffect(() => {
    if (!hasRunningJobs) return
    let cancelled = false
    let inFlight = false
    const timer = window.setInterval(async () => {
      if (inFlight || cancelled) return
      inFlight = true
      try {
        const { jobs } = await api.getJobs()
        if (cancelled) return
        const stillRunning = jobs.some((j) => j.status === "running")
        if (!stillRunning) {
          await refreshSafe.current()
          if (!cancelled) notify("Engine job finished — workspace rescanned.")
        } else {
          setState((prev) => (prev ? { ...prev, jobs } : prev))
        }
      } catch {
        // Ignore transient poll error
      } finally {
        inFlight = false
      }
    }, 900)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [hasRunningJobs, setState, notify])

  // Poll Remotion Studio status while starting
  const remotionStudioStatus = state?.remotionStudio?.status
  useEffect(() => {
    if (remotionStudioStatus !== "starting") return
    let cancelled = false
    let inFlight = false
    const timer = window.setInterval(async () => {
      if (inFlight || cancelled) return
      inFlight = true
      try {
        const { remotionStudio } = await api.getRemotionStudio()
        if (cancelled) return
        setState((prev) => (prev ? { ...prev, remotionStudio } : prev))
        if (remotionStudio.status === "running") {
          notify(`Remotion Studio ready at ${remotionStudio.url}`)
        }
      } catch {
        // Ignore transient poll error
      } finally {
        inFlight = false
      }
    }, 1000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [remotionStudioStatus, setState, notify])

  // Catch Local TTS startup auto-start completion shortly after initial mount
  const hasLoadedState = state !== null
  const autoStartLocalTtsCheckedRef = useRef(false)
  const autoStartLocalTtsEnabled = Boolean(state?.settings?.localTts?.autoStartWithStudio)
  const localTtsStatus = state?.localTts?.status

  useEffect(() => {
    if (!hasLoadedState || autoStartLocalTtsCheckedRef.current) return
    autoStartLocalTtsCheckedRef.current = true
    if (!autoStartLocalTtsEnabled || localTtsStatus !== "stopped") return
    let cancelled = false
    const timer = window.setTimeout(async () => {
      try {
        const { localTts } = await api.getLocalTts()
        if (cancelled) return
        setState((prev) => (prev ? { ...prev, localTts } : prev))
      } catch {
        // Ignore transient startup check errors
      }
    }, 1200)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [hasLoadedState, autoStartLocalTtsEnabled, localTtsStatus, setState])

  // Poll Local TTS while starting
  useEffect(() => {
    if (localTtsStatus !== "starting") return
    let cancelled = false
    let inFlight = false
    const timer = window.setInterval(async () => {
      if (inFlight || cancelled) return
      inFlight = true
      try {
        const { localTts } = await api.getLocalTts()
        if (cancelled) return
        setState((prev) => (prev ? { ...prev, localTts } : prev))
        if (localTts.status === "running") {
          notify(`Local TTS ready at ${localTts.url}`)
        } else if (localTts.status === "error") {
          notify(localTts.error || "Failed to start Local TTS", true)
        }
      } catch {
        // Ignore transient polling failures
      } finally {
        inFlight = false
      }
    }, 1500)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [localTtsStatus, setState, notify])

  return { liveConnected }
}
