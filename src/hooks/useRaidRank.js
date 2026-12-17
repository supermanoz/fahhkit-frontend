import { useEffect, useState } from 'react'
import { getMyRaidRank } from '../api/raid'

// The leaderboard lags a freshly saved run: the first answers can still be the
// old numbers (or none). Ask a few times, spaced out, and stop as soon as the
// answer includes this run's damage.
export const RANK_RETRY_MS = [0, 2500, 6000, 12000, 20000]
// The server's damage and the leaderboard's are both rounded floats.
const DAMAGE_EPSILON = 0.05

// -> { status: 'loading' | 'ready' | 'unavailable', me }
//   me = { rank, damage, shareOfTarget, totalParticipants }
// `expectedDamage` (number|null): the damage this run was given. When known,
// an answer counts as final only once the leaderboard has caught up with it;
// the last answer is still shown if it never does (better than nothing).
export function useRaidRank(
  eventId,
  { enabled = true, expectedDamage = null } = {}
) {
  const [state, setState] = useState({ status: 'loading', me: null })

  useEffect(() => {
    if (!enabled || !eventId) return undefined
    let cancelled = false
    const timers = []
    let last = null
    setState({ status: 'loading', me: null })

    const caughtUp = (me) =>
      me?.rank > 0 &&
      (expectedDamage == null ||
        Number(me.damage) >= expectedDamage - DAMAGE_EPSILON)

    function attempt(i) {
      getMyRaidRank(eventId)
        .then((me) => {
          if (cancelled) return
          if (me?.rank > 0) last = me
          if (caughtUp(me)) {
            setState({ status: 'ready', me })
            return
          }
          next(i)
        })
        .catch(() => {
          if (!cancelled) next(i)
        })
    }
    function next(i) {
      if (i + 1 < RANK_RETRY_MS.length) {
        timers.push(
          setTimeout(
            () => attempt(i + 1),
            RANK_RETRY_MS[i + 1] - RANK_RETRY_MS[i]
          )
        )
        return
      }
      setState(
        last
          ? { status: 'ready', me: last }
          : { status: 'unavailable', me: null }
      )
    }
    timers.push(setTimeout(() => attempt(0), RANK_RETRY_MS[0]))
    return () => {
      cancelled = true
      timers.forEach(clearTimeout)
    }
  }, [eventId, enabled, expectedDamage])

  return state
}
