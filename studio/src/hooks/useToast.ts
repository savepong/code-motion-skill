import { useCallback, useEffect, useRef, useState } from "react"

export interface ToastMessage {
  text: string
  isError?: boolean
}

export function useToast(durationMs = 3600) {
  const [toast, setToast] = useState<ToastMessage | null>(null)
  const timerRef = useRef<number | null>(null)

  const notify = useCallback(
    (text: string, isError = false) => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current)
      }
      setToast({ text, isError })
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null
        setToast((prev) => (prev?.text === text ? null : prev))
      }, durationMs)
    },
    [durationMs]
  )

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current)
      }
    }
  }, [])

  return { toast, notify }
}
