import { useEffect, useRef, useSyncExternalStore } from 'react'
import {
  RECOVERED_EVENT,
  getServerStatus,
  setRunActive,
  subscribeServerStatus,
} from '../utils/serverStatus'

// { down, since, runActive } - re-renders when the server goes down / comes back.
export function useServerStatus() {
  return useSyncExternalStore(
    subscribeServerStatus,
    getServerStatus,
    getServerStatus
  )
}

// A screen that records a run calls this with true while it does, so the
// maintenance screen never covers it (a small notice is shown instead).
export function useReportRunActive(active) {
  useEffect(() => {
    setRunActive(active)
    return () => setRunActive(false)
  }, [active])
}

// Runs `onRecovered` each time the server comes back after downtime - the
// place to re-fetch what failed while it was away.
export function useOnServerRecovered(onRecovered) {
  const ref = useRef(onRecovered)
  ref.current = onRecovered
  useEffect(() => {
    const handler = () => ref.current()
    window.addEventListener(RECOVERED_EVENT, handler)
    return () => window.removeEventListener(RECOVERED_EVENT, handler)
  }, [])
}
