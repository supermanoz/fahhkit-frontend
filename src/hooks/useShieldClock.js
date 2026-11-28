import { useEffect, useState } from 'react'
import { visibleInterval } from '../utils/visibleInterval'
import { shieldRemainingMs } from '../utils/shield'

// Re-renders once a minute (no requests) while `active`; the clock behind
// every shield countdown and the map's shield markers.
export function useMinuteNow(active = true) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return undefined
    setNow(Date.now())
    return visibleInterval(() => setNow(Date.now()), 60_000, 'shield-clock')
  }, [active])
  return now
}

// ms left until `untilMs` (0 = no shield / expired). Ticks every minute and
// fires once exactly at expiry, so an open popup flips off the moment the
// shield runs out instead of up to a minute later.
export function useShieldRemaining(untilMs) {
  const now = useMinuteNow(Boolean(untilMs))
  const [, force] = useState(0)
  useEffect(() => {
    const left = shieldRemainingMs(untilMs)
    if (!left) return undefined
    const id = setTimeout(
      () => force((n) => n + 1),
      Math.min(left + 50, 2 ** 31 - 1)
    )
    return () => clearTimeout(id)
  }, [untilMs])
  return shieldRemainingMs(untilMs, Math.max(now, Date.now()))
}
