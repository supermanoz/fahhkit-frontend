// @vitest-environment jsdom
// Damage from a finished run stays on the bar until the server's HP holds it.
import { beforeEach, describe, expect, it } from 'vitest'
import {
  CONFIRMED_TTL_MS,
  addPending,
  confirmPending,
  dropPending,
  listPending,
  markPendingUploaded,
  reconcilePending,
  withPending,
} from './raidPending'
import { setRaidHeroMults } from './raidHero'

const raid = (currentScore, o = {}) => ({
  eventId: 'e1',
  targetScore: 5000,
  currentScore,
  defeated: false,
  ...o,
})
// What the store keeps on the phone: where the server's HP is read from.
const serverAt = (score) =>
  localStorage.setItem(
    'fahhkit:raid-state:u1',
    JSON.stringify({ raid: raid(score) })
  )
const shown = (score) =>
  withPending(raid(score), listPending('u1')).currentScore
// 5 km in 30 min: pace 6:00 = 15, distance 10.
const run = {
  id: 'c1',
  eventId: 'e1',
  distanceMeters: 5000,
  movingSeconds: 1800,
}
const upload = (now) =>
  markPendingUploaded('u1', { id: 'c1', runId: 'r1' }, now)

beforeEach(() => localStorage.clear())

describe('pending raid damage', () => {
  it('shows from the moment the run ends, with the hero bonus', () => {
    addPending('u1', run)
    expect(shown(1000)).toBeCloseTo(1025)
    expect(
      withPending(raid(1000), listPending('u1')).pendingDamage
    ).toBeCloseTo(25)
    localStorage.clear()
    setRaidHeroMults({ heroPaceMult: 1.05, heroBaseEffortMult: 1.15 })
    addPending('u1', run)
    expect(shown(1000)).toBeCloseTo(1000 + 15 * 1.05 + 10 * 1.15)
  })

  it('HP never goes back up between the upload and the server tally', () => {
    serverAt(1000)
    addPending('u1', run)
    upload()
    // Others' damage lands first; the bar holds at 1025.
    reconcilePending('u1', raid(1010))
    expect(shown(1010)).toBeCloseTo(1025)
    reconcilePending('u1', raid(1030))
    expect(listPending('u1')).toEqual([])
    expect(shown(1030)).toBe(1030)
  })

  it('takes the run score when it arrives, and waits for the total', () => {
    serverAt(1000)
    addPending('u1', run)
    upload()
    confirmPending('u1', 'r1', 30)
    expect(shown(1000)).toBeCloseTo(1030)
    expect(listPending('u1')).toHaveLength(1)
  })

  it('a second run stacks on the first', () => {
    serverAt(1000)
    addPending('u1', run)
    upload()
    addPending('u1', { ...run, id: 'c2' })
    expect(shown(1000)).toBeCloseTo(1050)
    expect(shown(1020)).toBeCloseTo(1050)
    markPendingUploaded('u1', { id: 'c2', runId: 'r2' })
    expect(shown(1000)).toBeCloseTo(1050)
  })

  it('cleared when rejected or scored as nothing', () => {
    addPending('u1', run)
    dropPending('u1', 'c1')
    expect(shown(1000)).toBe(1000)
    addPending('u1', run)
    upload()
    confirmPending('u1', 'r1', 0)
    expect(listPending('u1')).toEqual([])
  })

  it('a message with no damage number changes nothing', () => {
    addPending('u1', run)
    upload()
    confirmPending('u1', 'r1', null)
    expect(listPending('u1')).toHaveLength(1)
  })

  it('gives up if a scored run never reaches the total', () => {
    const t = Date.parse('2026-12-30T06:00:00Z')
    serverAt(1000)
    addPending('u1', run)
    upload(t)
    confirmPending('u1', 'r1', 25, t)
    reconcilePending('u1', raid(1001), t + CONFIRMED_TTL_MS + 1)
    expect(listPending('u1')).toEqual([])
  })

  it('never declares the boss dead, and ends with a defeat', () => {
    addPending('u1', run)
    expect(shown(4990)).toBe(4999)
    reconcilePending('u1', raid(5000, { defeated: true }))
    expect(listPending('u1')).toEqual([])
  })
})
