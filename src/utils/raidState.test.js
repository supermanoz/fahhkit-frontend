import { describe, expect, it } from 'vitest'
import {
  RAID_ACTION,
  estimateDamage,
  formatDamage,
  formatShareOfBoss,
  hasAttackTomorrow,
  nextAttackAt,
  hpPhase,
  hpRemainingFraction,
  isAttackedToday,
  isChipVisible,
  isRaidLive,
  localDayKey,
  mergeLiveRaid,
  msUntilLocalMidnight,
  optimisticScore,
  paceScore,
  raidAction,
  raidDamageOf,
  raidMsLeft,
  startedToday,
} from './raidState'

const NOW = Date.parse('2026-12-16T10:00:00Z')
const future = '2026-12-18T10:00:00Z'
const past = '2026-12-15T10:00:00Z'
const raid = (o = {}) => ({
  eventId: 'e1',
  targetScore: 5000,
  currentScore: 2000,
  endsAt: future,
  defeated: false,
  iAmRegistered: true,
  iHaveFought: false,
  ...o,
})

describe('isRaidLive / raidMsLeft', () => {
  it('live = not defeated and not past endsAt', () => {
    expect(isRaidLive(raid(), NOW)).toBe(true)
    expect(isRaidLive(raid({ defeated: true }), NOW)).toBe(false)
    expect(isRaidLive(raid({ endsAt: past }), NOW)).toBe(false)
    expect(isRaidLive(raid({ endsAt: 'junk' }), NOW)).toBe(false)
    expect(isRaidLive(null, NOW)).toBe(false)
  })
  it('time left is never negative', () => {
    expect(raidMsLeft(raid(), NOW)).toBe(2 * 24 * 3600 * 1000)
    expect(raidMsLeft(raid({ endsAt: past }), NOW)).toBe(0)
    expect(raidMsLeft(null, NOW)).toBe(0)
  })
})

describe('one attack per local day', () => {
  const noon = new Date(2026, 11, 16, 12, 0, 0).getTime()
  it('localDayKey is the local date', () => {
    expect(localDayKey(new Date(2026, 11, 16, 0, 0, 1).getTime())).toBe(
      localDayKey(new Date(2026, 11, 16, 23, 59, 59).getTime())
    )
    expect(localDayKey(new Date(2026, 11, 16, 23, 59, 59).getTime())).not.toBe(
      localDayKey(new Date(2026, 11, 17, 0, 0, 1).getTime())
    )
  })
  it('startedToday: today yes, yesterday no, junk no', () => {
    expect(startedToday(new Date(2026, 11, 16, 6).toISOString(), noon)).toBe(
      true
    )
    expect(
      startedToday(new Date(2026, 11, 15, 23, 59).toISOString(), noon)
    ).toBe(false)
    expect(startedToday(new Date(2026, 11, 16, 1), noon)).toBe(true) // a Date
    expect(startedToday(null, noon)).toBe(false)
    expect(startedToday('nope', noon)).toBe(false)
  })
  it('msUntilLocalMidnight counts down to the next local midnight', () => {
    expect(msUntilLocalMidnight(noon)).toBe(12 * 3600e3)
    expect(
      msUntilLocalMidnight(new Date(2026, 11, 16, 23, 59, 0).getTime())
    ).toBe(60e3)
  })
  it('isAttackedToday: only a true flag, and only for the day it was read', () => {
    expect(isAttackedToday(null, noon)).toBe(false)
    expect(isAttackedToday({ attackedToday: false }, noon)).toBe(false)
    expect(isAttackedToday({ iHaveFought: true }, noon)).toBe(false)
    expect(isAttackedToday({ attackedToday: true }, noon)).toBe(true)
    expect(
      isAttackedToday(
        { attackedToday: true, attackedDay: localDayKey(noon) },
        noon
      )
    ).toBe(true)
    // read yesterday: stale after midnight
    expect(
      isAttackedToday(
        { attackedToday: true, attackedDay: localDayKey(noon) },
        noon + 24 * 3600e3
      )
    ).toBe(false)
  })
})

describe('isChipVisible', () => {
  it('hidden with no raid', () => {
    expect(isChipVisible(null, NOW)).toBe(false)
  })
  it('shown while live, fought or not', () => {
    expect(isChipVisible(raid(), NOW)).toBe(true)
    expect(isChipVisible(raid({ iHaveFought: true }), NOW)).toBe(true)
  })
  it('after the end: only for a player who fought', () => {
    expect(isChipVisible(raid({ endsAt: past }), NOW)).toBe(false)
    expect(isChipVisible(raid({ defeated: true }), NOW)).toBe(false)
    expect(isChipVisible(raid({ endsAt: past, iHaveFought: true }), NOW)).toBe(
      true
    )
    expect(
      isChipVisible(raid({ defeated: true, iHaveFought: true }), NOW)
    ).toBe(true)
  })
  it('hidden for a registered player who never fought an ended raid', () => {
    expect(
      isChipVisible(raid({ defeated: true, iAmRegistered: true }), NOW)
    ).toBe(false)
  })
})

describe('raidAction', () => {
  it('no raid -> null', () => {
    expect(raidAction(null)).toBeNull()
  })
  it('not registered: Join (free) or Pay (entry fee)', () => {
    const r = raid({ iAmRegistered: false })
    expect(raidAction(r, { now: NOW })).toBe(RAID_ACTION.JOIN)
    expect(raidAction(r, { entryFee: 0, now: NOW })).toBe(RAID_ACTION.JOIN)
    expect(raidAction(r, { entryFee: 100, now: NOW })).toBe(RAID_ACTION.PAY)
  })
  it('registered and not fought: Fight', () => {
    expect(raidAction(raid(), { now: NOW })).toBe(RAID_ACTION.FIGHT)
  })
  it('fought on an earlier day (iHaveFought): Fight again - it is once a day', () => {
    expect(raidAction(raid({ iHaveFought: true }), { now: NOW })).toBe(
      RAID_ACTION.FIGHT
    )
  })
  it('attacked today (server flag, or the caller says so): Attacked, not Fight', () => {
    expect(raidAction(raid({ attackedToday: true }), { now: NOW })).toBe(
      RAID_ACTION.ATTACKED
    )
    expect(raidAction(raid(), { now: NOW, attackedToday: true })).toBe(
      RAID_ACTION.ATTACKED
    )
    // the caller's answer is preferred over the raid's field
    expect(
      raidAction(raid({ attackedToday: true }), {
        now: NOW,
        attackedToday: false,
      })
    ).toBe(RAID_ACTION.FIGHT)
  })
  it('over (defeated or ended) beats everything', () => {
    for (const o of [{ defeated: true }, { endsAt: past }]) {
      for (const p of [
        { iAmRegistered: false },
        { iHaveFought: true },
        { iHaveFought: false },
      ]) {
        expect(
          raidAction(raid({ ...o, ...p }), { entryFee: 50, now: NOW })
        ).toBe(RAID_ACTION.DEFEATED)
      }
    }
  })
})

describe('boss HP', () => {
  it('remaining fraction, clamped', () => {
    expect(hpRemainingFraction(0, 5000)).toBe(1)
    expect(hpRemainingFraction(2000, 5000)).toBeCloseTo(0.6)
    expect(hpRemainingFraction(9999, 5000)).toBe(0)
    expect(hpRemainingFraction(-5, 5000)).toBe(1)
    expect(hpRemainingFraction(10, 0)).toBe(1)
    expect(hpRemainingFraction(undefined, 5000)).toBe(1)
  })
  it('cracks and reddens below 25% only', () => {
    expect(hpPhase(1)).toBe('normal')
    expect(hpPhase(0.25)).toBe('normal')
    expect(hpPhase(0.2499)).toBe('critical')
    expect(hpPhase(0)).toBe('critical')
  })
})

describe('optimisticScore', () => {
  it('adds my estimate until my run is in the server number', () => {
    const o = { serverScore: 1000, targetScore: 5000, myEstimate: 24.8 }
    expect(optimisticScore(o)).toBeCloseTo(1024.8)
    expect(optimisticScore({ ...o, myRunCounted: true })).toBe(1000)
  })
  it('never passes the boss HP or goes below 0', () => {
    expect(
      optimisticScore({ serverScore: 4990, targetScore: 5000, myEstimate: 40 })
    ).toBe(5000)
    expect(
      optimisticScore({ serverScore: -3, targetScore: 5000, myEstimate: -9 })
    ).toBe(0)
  })
})

describe('mergeLiveRaid', () => {
  it('takes a newer push', () => {
    const next = mergeLiveRaid(raid(), {
      currentScore: 2600,
      targetScore: 5000,
    })
    expect(next.currentScore).toBe(2600)
  })
  it('HP never goes back up and a defeat is never undone', () => {
    const base = raid({ currentScore: 3000, defeated: true })
    const next = mergeLiveRaid(base, {
      currentScore: 100,
      targetScore: 5000,
      defeated: false,
    })
    expect(next).toBe(base)
  })
  it('records the defeat time', () => {
    const next = mergeLiveRaid(raid(), {
      currentScore: 5000,
      targetScore: 5000,
      defeated: true,
      defeatedAt: '2026-12-16T09:00:00Z',
    })
    expect(next.defeated).toBe(true)
    expect(next.defeatedAt).toBe('2026-12-16T09:00:00Z')
  })
  it('returns the SAME object when nothing changed (no re-render)', () => {
    const r = raid()
    expect(
      mergeLiveRaid(r, {
        currentScore: 2000,
        targetScore: 5000,
        defeated: false,
      })
    ).toBe(r)
    expect(mergeLiveRaid(r, null)).toBe(r)
    expect(mergeLiveRaid(null, { currentScore: 1 })).toBeNull()
  })
})

describe('paceScore', () => {
  it('1 inside the 4:00-12:00 band (edges included)', () => {
    for (const p of [4, 5.2, 8, 12]) expect(paceScore(p)).toBe(1)
  })
  it('falls off by 1/8 per min/km outside it', () => {
    expect(paceScore(3)).toBeCloseTo(0.875)
    expect(paceScore(14)).toBeCloseTo(0.75)
    expect(paceScore(20)).toBe(0)
    expect(paceScore(25)).toBe(0)
    expect(paceScore(0.5)).toBeCloseTo(0.5625)
  })
  it('unusable pace scores 0', () => {
    for (const p of [0, -1, NaN, null, undefined]) expect(paceScore(p)).toBe(0)
  })
})

describe('estimateDamage', () => {
  // 5 km in 25 min = 5:00/km: full pace hit 20 + 2*5 = 30
  it('full pace + effort', () => {
    const d = estimateDamage({ distanceMeters: 5000, movingSeconds: 1500 })
    expect(d.pace).toBeCloseTo(20)
    expect(d.effort).toBeCloseTo(10)
    expect(d.total).toBeCloseTo(30)
    expect(d.paceScore).toBe(1)
  })
  it('effort stops counting after 10 km (max about 40)', () => {
    const d = estimateDamage({ distanceMeters: 21000, movingSeconds: 6300 })
    expect(d.effort).toBeCloseTo(20)
    expect(d.total).toBeCloseTo(40)
  })
  it('a walk slower than 12 min/km loses pace damage, keeps effort', () => {
    // 1 km in 14 min
    const d = estimateDamage({ distanceMeters: 1000, movingSeconds: 840 })
    expect(d.pace).toBeCloseTo(15)
    expect(d.effort).toBeCloseTo(2)
  })
  it('hero multipliers scale their own part', () => {
    const d = estimateDamage({
      distanceMeters: 5000,
      movingSeconds: 1500,
      heroPaceMult: 1.5,
      heroBaseEffortMult: 2,
    })
    expect(d.pace).toBeCloseTo(30)
    expect(d.effort).toBeCloseTo(20)
  })
  it('zero distance is zero damage, not NaN', () => {
    expect(estimateDamage({ distanceMeters: 0, movingSeconds: 30 }).total).toBe(
      0
    )
    expect(estimateDamage({}).total).toBe(0)
  })
})

describe('formatDamage', () => {
  it('always one decimal; dash when unknown', () => {
    expect(formatDamage(20)).toBe('20.0')
    expect(formatDamage(2.449)).toBe('2.4')
    expect(formatDamage(0)).toBe('0.0')
    expect(formatDamage(null)).toBe('—')
    expect(formatDamage(undefined)).toBe('—')
    expect(formatDamage('x')).toBe('—')
  })
})

describe('raidDamageOf', () => {
  it('pace + base effort of the run score', () => {
    expect(
      raidDamageOf({
        paceComponent: 20,
        baseEffortComponent: 6.8,
        totalScore: 99,
      })
    ).toBeCloseTo(26.8)
  })
  it('one part missing counts as 0', () => {
    expect(raidDamageOf({ paceComponent: 20 })).toBe(20)
    expect(raidDamageOf({ baseEffortComponent: 2.4 })).toBe(2.4)
  })
  it('both parts 0 is 0 damage (an anti-cheat zero), not "unknown"', () => {
    expect(raidDamageOf({ paceComponent: 0, baseEffortComponent: 0 })).toBe(0)
  })
  it('falls back to the plain total, then to null while the score is missing', () => {
    expect(raidDamageOf({ totalScore: 31.5 })).toBe(31.5)
    expect(raidDamageOf({ totalScore: 0 })).toBe(0)
    expect(raidDamageOf({})).toBeNull()
    expect(raidDamageOf(null)).toBeNull()
    expect(raidDamageOf({ paceComponent: 'x', totalScore: null })).toBeNull()
  })
})

describe('formatShareOfBoss', () => {
  it('reads a 0..1 share as a percent', () => {
    expect(formatShareOfBoss(0.005)).toBe('0.5%')
    expect(formatShareOfBoss(0.0123)).toBe('1.2%')
    expect(formatShareOfBoss(0.25)).toBe('25%')
    expect(formatShareOfBoss(1)).toBe('100%')
  })
  it('tiny and zero', () => {
    expect(formatShareOfBoss(0.0004)).toBe('<0.1%')
    expect(formatShareOfBoss(0)).toBe('0%')
  })
  it('unknown / invalid is null', () => {
    for (const v of [null, undefined, 'x', -1, NaN]) {
      expect(formatShareOfBoss(v)).toBeNull()
    }
  })
})

describe('hasAttackTomorrow / nextAttackAt', () => {
  const now = new Date(2026, 11, 16, 15, 0, 0).getTime()
  const midnight = new Date(2026, 11, 17, 0, 0, 0).getTime()
  const live = (endsAtMs, o = {}) => ({
    endsAt: new Date(endsAtMs).toISOString(),
    defeated: false,
    ...o,
  })
  it('nextAttackAt is the next local midnight', () => {
    expect(nextAttackAt(now)).toBe(midnight)
  })
  it('a raid still live at midnight has another attack', () => {
    expect(hasAttackTomorrow(live(midnight + 1), now)).toBe(true)
    expect(hasAttackTomorrow(live(midnight + 3 * 24 * 3600e3), now)).toBe(true)
  })
  it('the boundary: ending exactly at midnight has none', () => {
    expect(hasAttackTomorrow(live(midnight), now)).toBe(false)
    expect(hasAttackTomorrow(live(midnight - 1), now)).toBe(false)
  })
  it('defeated, no raid or a bad end time: none', () => {
    expect(
      hasAttackTomorrow(live(midnight + 1e9, { defeated: true }), now)
    ).toBe(false)
    expect(hasAttackTomorrow(null, now)).toBe(false)
    expect(hasAttackTomorrow({ endsAt: 'nope' }, now)).toBe(false)
  })
})
