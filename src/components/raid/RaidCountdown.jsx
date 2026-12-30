/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useEffect, useState } from 'react'
import { formatTimeLeft, serverMs } from '../../utils/raidState'

// Time to the raid's start, then to its end (both from the event).
export default function RaidCountdown({ startsAt, endsAt }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(t)
  }, [])
  const ends = endsAt ? serverMs(endsAt) : NaN
  if (!Number.isFinite(ends)) return null
  const starts = startsAt ? serverMs(startsAt) : NaN
  let text = 'Raid over'
  if (starts > now) text = `Starts in ${formatTimeLeft(starts - now)}`
  else if (ends > now) text = `Ends in ${formatTimeLeft(ends - now)}`
  return <p className="event-raid-note">{text}</p>
}
