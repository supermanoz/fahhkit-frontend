import { describe, expect, it } from 'vitest'
import {
  ZONE_EVENT,
  ZONE_EXIT_MARGIN_M,
  ZONE_REMINDER_MS,
  dismissZoneExit,
  initialZoneExit,
  stepZoneExit,
} from './zoneExitState'

const OUT = ZONE_EXIT_MARGIN_M + 50
function feed(state, fixes, t0 = 0, dt = 5000) {
  const events = []
  fixes.forEach((signedMeters, i) => {
    const r = stepZoneExit(state, { signedMeters, now: t0 + i * dt })
    state = r.state
    if (r.event) events.push(r.event)
  })
  return { state, events }
}

describe('stepZoneExit', () => {
  it('needs 3 consecutive fixes past the margin', () => {
    expect(feed(initialZoneExit, [OUT, OUT]).events).toEqual([])
    const r = feed(initialZoneExit, [OUT, OUT, OUT])
    expect(r.events).toEqual([ZONE_EVENT.LEFT])
    expect(r.state.visible).toBe(true)
  })

  it('a fix back inside the margin resets the streak', () => {
    const r = feed(initialZoneExit, [OUT, OUT, 10, OUT, OUT])
    expect(r.events).toEqual([])
    expect(feed(r.state, [OUT]).events).toEqual([ZONE_EVENT.LEFT])
  })

  it('jitter within the margin of the boundary never raises it (hysteresis)', () => {
    const jitter = [20, -20, 140, 100, 149, -5, 140, 140, 140, 140]
    expect(feed(initialZoneExit, jitter).events).toEqual([])
  })

  it('stays raised (no flicker) while hovering between the edge and the margin', () => {
    const left = feed(initialZoneExit, [OUT, OUT, OUT]).state
    const r = feed(left, [100, 120, 30, 140], 20000)
    expect(r.state.outside).toBe(true)
    expect(r.events).toEqual([])
  })

  it('clears when back inside the zone', () => {
    const left = feed(initialZoneExit, [OUT, OUT, OUT]).state
    const r = feed(left, [OUT, -10], 20000)
    expect(r.events).toEqual([ZONE_EVENT.BACK])
    expect(r.state).toEqual(initialZoneExit)
  })

  it('ignores a missing distance', () => {
    const r = stepZoneExit(initialZoneExit, { signedMeters: null, now: 0 })
    expect(r.state).toBe(initialZoneExit)
    expect(r.event).toBeNull()
  })
})

describe('reminders', () => {
  const left = feed(initialZoneExit, [OUT, OUT, OUT], 0).state
  const shownAt = left.lastShownAt

  it('stays up (no repeat) until dismissed', () => {
    const r = stepZoneExit(left, {
      signedMeters: OUT,
      now: shownAt + 10 * ZONE_REMINDER_MS,
    })
    expect(r.event).toBeNull()
  })

  it('reappears after dismissal, but at most every 2 minutes', () => {
    const dismissed = dismissZoneExit(left)
    expect(dismissed.visible).toBe(false)
    const early = stepZoneExit(dismissed, {
      signedMeters: OUT,
      now: shownAt + ZONE_REMINDER_MS - 1,
    })
    expect(early.event).toBeNull()
    expect(early.state.visible).toBe(false)
    const due = stepZoneExit(dismissed, {
      signedMeters: OUT,
      now: shownAt + ZONE_REMINDER_MS,
    })
    expect(due.event).toBe(ZONE_EVENT.REMIND)
    // Dismissed again right away: the next one is another 2 minutes out.
    const again = stepZoneExit(dismissZoneExit(due.state), {
      signedMeters: OUT,
      now: due.state.lastShownAt + 30000,
    })
    expect(again.event).toBeNull()
  })

  it('counts the 2 minutes from when it was last SHOWN, not from the dismissal', () => {
    const dismissed = dismissZoneExit(left)
    const r = stepZoneExit(dismissed, {
      signedMeters: OUT,
      now: shownAt + ZONE_REMINDER_MS + 1,
    })
    expect(r.event).toBe(ZONE_EVENT.REMIND)
  })
})
