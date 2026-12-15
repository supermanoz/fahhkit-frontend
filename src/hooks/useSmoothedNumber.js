import { useEffect, useRef, useState } from 'react'

// DISPLAY ONLY: eases a number towards its latest target over `durationMs`
// instead of jumping (the run card's distance / pace refresh in steps every
// few seconds). Never feeds back into what is credited or uploaded.
//   monotonic  never shows a value below the one already on screen, until
//              `resetKey` changes (e.g. a new run starts) - then it snaps.
//   null target -> null (shown as "--") and the animation state is cleared.
export function useSmoothedNumber(
  target,
  { durationMs = 400, monotonic = false, resetKey } = {}
) {
  const [shown, setShown] = useState(target)
  const shownRef = useRef(target)
  const rafRef = useRef(0)
  const lastKeyRef = useRef(resetKey)

  useEffect(() => {
    cancelAnimationFrame(rafRef.current)
    const keyChanged = lastKeyRef.current !== resetKey
    lastKeyRef.current = resetKey
    const from = shownRef.current
    const set = (v) => {
      shownRef.current = v
      setShown(v)
    }
    if (target == null || !Number.isFinite(target)) {
      set(target ?? null)
      return undefined
    }
    if (keyChanged || from == null || !Number.isFinite(from)) {
      set(target)
      return undefined
    }
    const to = monotonic ? Math.max(from, target) : target
    if (to === from) return undefined
    const start = performance.now()
    const tick = (now) => {
      const p = Math.min(1, (now - start) / durationMs)
      const eased = 1 - (1 - p) * (1 - p)
      const v = from + (to - from) * eased
      set(monotonic ? Math.max(shownRef.current, v) : v)
      if (p < 1) rafRef.current = requestAnimationFrame(tick)
    }
    rafRef.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafRef.current)
  }, [target, durationMs, monotonic, resetKey])

  return shown
}
