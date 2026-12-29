/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useEffect, useState } from 'react'
import './GpsLostBanner.css'

export const GPS_LOST_AFTER_MS = 30_000
export const GPS_LOST_COPY = 'GPS signal lost, keep the app open'

// Shown while a run is tracking and no point has arrived for 30 s. `active`
// is false when idle or paused, and the wait starts over when it turns on, so
// a resumed or restored run is not flagged for its old last point.
export default function GpsLostBanner({ active, lastPointAt }) {
  const [since, setSince] = useState(null)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return undefined
    setSince(Date.now())
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => {
      clearInterval(timer)
      setSince(null)
    }
  }, [active])

  if (!active || since == null) return null
  if (now - Math.max(since, lastPointAt ?? 0) < GPS_LOST_AFTER_MS) return null
  return (
    <div className="gps-lost-banner" role="status" data-testid="gps-lost">
      {GPS_LOST_COPY}
    </div>
  )
}
