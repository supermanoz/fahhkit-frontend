import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { RAID_ENABLED } from '../config/features'
import {
  getRaidSnapshot,
  refreshRaid,
  resetRaid,
  subscribeRaid,
  takeRaidPaymentReturn,
} from '../state/raidStore'
import { isRaidLive, msUntilNepalMidnight } from '../utils/raidState'
import { fightableRaid, raidPhase } from '../utils/raidVisibility'
import { useRaidPending, withPending } from '../utils/raidPending'
import { visibleInterval } from '../utils/visibleInterval'
import { onAppActivityChange } from '../utils/appActivity'
import { pruneAttackMarkers } from '../utils/raidAttackMarker'

// The server tallies the boss's HP about every 5 minutes: asking more often
// only returns the same number.
export const RAID_POLL_MS = 5 * 60 * 1000
// Coming back to the app re-reads it, but not more than once a minute.
const RESUME_MIN_GAP_MS = 60 * 1000
// Back from paying the entry fee: the payment provider can take a moment to
// confirm, so a still-unpaid answer is asked again a couple of times.
export const PAYMENT_RETRY_MS = [4000, 10000]
// How fresh "Ends in 2d 5h" is kept on screen.
const CLOCK_MS = 30 * 1000

// Feeds the raid store: once when the game is ready, every 5 minutes while
// the app is visible, and on return to the app. Off (flag off, signed out):
// no request at all and the store is emptied.
//
//   const { raid, loaded, refresh } = useRaid(user?.id, gameReady)
//   refresh({ fresh: true }) -> the raid as of this moment (the Fight tap)
export function useRaid(userId, active = true) {
  const snap = useSyncExternalStore(subscribeRaid, getRaidSnapshot)
  const on = RAID_ENABLED && Boolean(userId) && active

  useEffect(() => {
    if (!RAID_ENABLED || !userId) {
      resetRaid()
      return undefined
    }
    if (!active) return undefined
    pruneAttackMarkers(userId)
    refreshRaid(userId)
    const stop = visibleInterval(
      () => refreshRaid(userId),
      RAID_POLL_MS,
      'raid-poll'
    )
    let lastResume = Date.now()
    const retries = new Set()
    const clearRetries = () => {
      retries.forEach(clearTimeout)
      retries.clear()
    }
    const off = onAppActivityChange((isActive) => {
      if (!isActive) return
      if (takeRaidPaymentReturn()) {
        // Back from the payment page: ask NOW (never a shared / cached read),
        // and again shortly if the server has not seen the payment yet.
        lastResume = Date.now()
        clearRetries()
        refreshRaid(userId, { fresh: true })
        PAYMENT_RETRY_MS.forEach((ms) => {
          const t = setTimeout(() => {
            retries.delete(t)
            if (getRaidSnapshot().raid?.iAmRegistered) return
            refreshRaid(userId, { fresh: true })
          }, ms)
          retries.add(t)
        })
        return
      }
      if (Date.now() - lastResume < RESUME_MIN_GAP_MS) return
      lastResume = Date.now()
      refreshRaid(userId, { history: true })
    })
    return () => {
      stop()
      off()
      clearRetries()
    }
  }, [userId, active])

  const refresh = useCallback(
    (opts) => (userId ? refreshRaid(userId, opts) : Promise.resolve(null)),
    [userId]
  )

  const mine = on && snap.userId === userId
  return {
    raid: mine ? snap.raid : null,
    claim: mine ? snap.claim : null,
    loaded: mine && snap.loaded,
    refresh,
  }
}

const visibility = (held) => {
  const phase = raidPhase(held)
  return {
    raid: phase ? held : null,
    phase,
    openRaid: fightableRaid(held),
  }
}

// THE gate every raid surface goes through (utils/raidVisibility.js):
//   raid      the raid to show (open, or closed under 24 h) or null
//   phase     'open' | 'grace' | null
//   openRaid  the raid a new run may be logged against, or null
//   claim     a raid with an unclaimed reward, whatever its age, or null
export function useRaidVisibility(userId, active = true) {
  const feed = useRaid(userId, active)
  // Re-render as time passes, so a window closing takes the UI with it.
  useRaidClock(Boolean(feed.raid))
  // Finished runs the server's HP does not show yet (utils/raidPending.js).
  const pending = useRaidPending(userId)
  return { ...feed, ...visibility(withPending(feed.raid, pending)) }
}

// The same answer for a website page that only needs to know: one read, no
// polling, never empties the store.
export function useRaidPeek(userId, enabled = true) {
  const snap = useSyncExternalStore(subscribeRaid, getRaidSnapshot)
  const on = RAID_ENABLED && enabled && Boolean(userId)
  useEffect(() => {
    if (on) refreshRaid(userId)
  }, [on, userId])
  return visibility(on && snap.userId === userId ? snap.raid : null)
}

// The raid worth a live socket topic: only while one is live (a finished raid
// never pushes again). Read straight from the store so useGameSocket can take
// it before the rest of the page has worked out what is on screen. null = no
// topic at all.
export function useRaidLiveEventId() {
  const snap = useSyncExternalStore(subscribeRaid, getRaidSnapshot)
  return RAID_ENABLED && isRaidLive(snap.raid) ? snap.raid.eventId : null
}

// "Now", ticking twice a minute while `active` and the app is in front. For
// countdown text only - never for a decision about the raid.
export function useRaidClock(active = true) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return undefined
    setNow(Date.now())
    const stop = visibleInterval(
      () => setNow(Date.now()),
      CLOCK_MS,
      'raid-clock'
    )
    // The local date changing flips the daily attack back on at once.
    let midnight
    const armMidnight = () => {
      midnight = setTimeout(() => {
        setNow(Date.now())
        armMidnight()
      }, msUntilNepalMidnight() + 250)
    }
    armMidnight()
    return () => {
      stop()
      clearTimeout(midnight)
    }
  }, [active])
  return now
}
