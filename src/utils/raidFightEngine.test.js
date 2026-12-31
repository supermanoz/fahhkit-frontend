import { describe, expect, it, vi } from 'vitest'
import { estimateDamage } from './raidState'
import {
  CRITICAL_BELOW,
  DAMAGE_POOL_SIZE,
  DamagePool,
  HP_TICKS,
  HURT_BELOW,
  LOST_WINDOW_MS,
  PHASE,
  createFightEngine,
  fightPhase,
} from './raidFightEngine'

const T0 = 1_000_000
const make = (o = {}) =>
  createFightEngine({ targetScore: 1000, serverScore: 0, now: T0, ...o })
// distance in metres, moving time as a pace in min/km
const at = (km, pace) => ({
  distance: km * 1000,
  movingSeconds: km * pace * 60,
})

describe('phases', () => {
  it.each([
    [1, PHASE.FULL],
    [0.99, PHASE.FULL],
    [0.58, PHASE.FULL],
    [0.5799, PHASE.HURT],
    [0.4, PHASE.HURT],
    [0.25, PHASE.HURT],
    [0.2499, PHASE.CRITICAL],
    [0.01, PHASE.CRITICAL],
    [0, PHASE.CRITICAL],
  ])('%s of HP left -> %s', (remaining, phase) => {
    expect(fightPhase(remaining)).toBe(phase)
  })
  it('unknown HP is the full look, never a crash', () => {
    expect(fightPhase(NaN)).toBe(PHASE.FULL)
    expect(fightPhase(undefined)).toBe(PHASE.FULL)
  })
  it('the thresholds and the bar marks', () => {
    expect(HURT_BELOW).toBe(0.58)
    expect(CRITICAL_BELOW).toBe(0.25)
    expect(HP_TICKS).toEqual([0.25, 0.5, 0.75])
  })
  it('the engine starts in the phase of the server HP', () => {
    expect(make().getPhase()).toBe('full')
    expect(make({ serverScore: 500 }).getPhase()).toBe('hurt')
    expect(make({ serverScore: 800 }).getPhase()).toBe('critical')
  })
  it('phase listeners fire ONLY when the phase changes', () => {
    const e = make({ serverScore: 300 })
    const onPhase = vi.fn()
    e.subscribePhase(onPhase)
    // 600 s of ordinary sampling that does not cross 58%.
    for (let s = 1; s <= 600; s++) e.sample(at(s / 300, 6), T0 + s * 1000)
    expect(onPhase).not.toHaveBeenCalled()
    e.setServer({ currentScore: 350 }, T0 + 700_000)
    expect(onPhase).not.toHaveBeenCalled()
    e.setServer({ currentScore: 500 }, T0 + 701_000) // ~48% left -> hurt
    expect(onPhase).toHaveBeenCalledTimes(1)
    expect(e.getPhase()).toBe('hurt')
    e.setServer({ currentScore: 760 }, T0 + 702_000) // 24% -> critical
    expect(onPhase).toHaveBeenCalledTimes(2)
    expect(e.getPhase()).toBe('critical')
  })
})

describe('the damage-number pool', () => {
  it('hands out 3 slots in turn and then recycles', () => {
    expect(DAMAGE_POOL_SIZE).toBe(3)
    const p = new DamagePool()
    expect([...Array(7)].map(() => p.next())).toEqual([0, 1, 2, 0, 1, 2, 0])
    expect(p.uses).toBe(7)
  })
  it('never hands out a slot outside the pool, however many hits', () => {
    const p = new DamagePool(3)
    for (let i = 0; i < 1000; i++) {
      const s = p.next()
      expect(s).toBeGreaterThanOrEqual(0)
      expect(s).toBeLessThan(3)
    }
  })
})

describe('hits', () => {
  it('the pace hit comes once, when the run first deals pace damage', () => {
    const e = make()
    // 300 m at a 14 min/km crawl: slower than 12:00, no pace damage.
    expect(e.sample(at(0.3, 14), T0 + 1000)).toEqual([])
    // Faster: the run average beats 12:00.
    const hits = e.sample(at(0.5, 10), T0 + 2000)
    expect(hits).toEqual([{ kind: 'pace', amount: 5 }])
    // Never again, in or out of the band.
    expect(e.sample(at(0.6, 6), T0 + 3000)).toEqual([])
    expect(e.sample(at(0.7, 15), T0 + 4000)).toEqual([])
    expect(e.sample(at(0.8, 6), T0 + 5000)).toEqual([])
  })
  it('no pace hit on the first few metres (the average is not real yet)', () => {
    const e = make()
    expect(e.sample({ distance: 40, movingSeconds: 20 }, T0 + 1000)).toEqual([])
    expect(e.sample({ distance: 125, movingSeconds: 60 }, T0 + 2000)).toEqual([
      { kind: 'pace', amount: 10 },
    ])
  })
  it('hero multipliers scale the hits', () => {
    const e = make({ heroPaceMult: 1.5, heroBaseEffortMult: 2 })
    expect(e.sample(at(1, 6), T0 + 1000)).toEqual([
      { kind: 'pace', amount: 22.5 },
      { kind: 'km', amount: 4, km: 1 },
    ])
  })
  it('a +2.0 hit per completed km', () => {
    const e = make()
    expect(
      e.sample(at(0.99, 6), T0 + 1000).filter((h) => h.kind === 'km')
    ).toEqual([])
    const first = e
      .sample(at(1.01, 6), T0 + 2000)
      .filter((h) => h.kind === 'km')
    expect(first).toEqual([{ kind: 'km', amount: 2, km: 1 }])
    expect(
      e.sample(at(1.9, 6), T0 + 3000).filter((h) => h.kind === 'km')
    ).toEqual([])
    expect(
      e.sample(at(2.0, 6), T0 + 4000).filter((h) => h.kind === 'km')
    ).toEqual([{ kind: 'km', amount: 2, km: 2 }])
  })
  it('a GPS jump over several km gives each km its hit', () => {
    const e = make()
    e.sample(at(0.2, 6), T0)
    const hits = e.sample(at(3.1, 6), T0 + 1000).filter((h) => h.kind === 'km')
    expect(hits.map((h) => h.km)).toEqual([1, 2, 3])
  })
  it('keeps hitting past 10 km: the boss formula has no distance cap', () => {
    const e = make()
    const hits = e.sample(at(12.5, 6), T0).filter((h) => h.kind === 'km')
    expect(hits).toHaveLength(12)
    expect(hits.at(-1).km).toBe(12)
  })
  it('the counter is the estimate, one decimal', () => {
    const e = make()
    e.sample(at(5, 6), T0 + 1000)
    // 15 pace + 2*5 effort
    expect(e.getView(T0 + 1000).damageText).toBe('25.0')
  })
  it('the counter drops with the estimate, but the boss never heals on screen', () => {
    const e = make({ targetScore: 100 })
    e.sample(at(5, 6), T0 + 1000) // 25 dmg
    const hpAfterGood = e.getView(T0 + 1000).remaining
    expect(hpAfterGood).toBeCloseTo(0.75)
    e.sample(at(5.001, 20), T0 + 2000) // pace collapses -> lower estimate
    expect(e.getView(T0 + 2000).damage).toBeLessThan(25)
    expect(e.getView(T0 + 2000).remaining).toBeCloseTo(0.75)
  })
})

describe('boss HP = server score + my estimate', () => {
  it('adds my estimate on top of the server number', () => {
    const e = make({ targetScore: 1000, serverScore: 400 })
    e.sample(at(5, 6), T0 + 1000)
    expect(e.getView(T0 + 1000).remaining).toBeCloseTo(1 - 425 / 1000)
    expect(e.getView(T0 + 1000).hpLeft).toBe(575)
  })
  it('drops my estimate once the server number holds my run', () => {
    const e = make({ targetScore: 1000, serverScore: 400 })
    e.sample(at(5, 6), T0 + 1000)
    e.setMyRunCounted(true, T0 + 2000)
    expect(e.getView(T0 + 2000).remaining).toBeCloseTo(0.6)
    e.setMyRunCounted(false, T0 + 3000)
    expect(e.getView(T0 + 3000).remaining).toBeCloseTo(0.575)
  })
  it('a run already in the number at the start adds nothing', () => {
    const e = make({ serverScore: 400, myRunCounted: true })
    e.sample(at(5, 6), T0 + 1000)
    expect(e.getView(T0 + 1000).remaining).toBeCloseTo(0.6)
  })
  it('server pushes only ever lower HP and a defeat sticks', () => {
    const e = make({ serverScore: 300 })
    e.setServer({ currentScore: 200 }, T0 + 1000) // stale push
    expect(e.getView(T0 + 1000).remaining).toBeCloseTo(0.7)
    e.setServer({ currentScore: 1000, defeated: true }, T0 + 2000)
    expect(e.getView(T0 + 2000).remaining).toBe(0)
    e.setServer({ currentScore: 10, defeated: false }, T0 + 3000)
    expect(e.getView(T0 + 3000).remaining).toBe(0)
  })
  it('never below zero HP, never above the target', () => {
    const e = make({ targetScore: 50, serverScore: 40 })
    e.sample(at(10, 6), T0)
    expect(e.getView(T0).remaining).toBe(0)
    expect(e.getView(T0).hpLeft).toBe(0)
  })
})

describe('"Boss lost N HP in the last 5 min"', () => {
  it('is empty until the server number moves', () => {
    const e = make({ serverScore: 100 })
    expect(e.getView(T0).lostText).toBe('')
    e.sample(at(1, 6), T0 + 1000)
    expect(e.getView(T0 + 1000).lostText).toBe('')
  })
  it('the socket delta since the number of 5 minutes ago', () => {
    const e = make({ serverScore: 100 })
    e.setServer({ currentScore: 350 }, T0 + 60_000)
    expect(e.getView(T0 + 60_000).lostText).toBe(
      'Boss lost 250 HP in the last 5 min'
    )
    expect(e.getView(T0 + 60_000).lost).toBe(250)
  })
  it('thousands are grouped and an old delta ages out of the window', () => {
    const e = make({ targetScore: 100000, serverScore: 1000 })
    e.setServer({ currentScore: 3500 }, T0 + 60_000)
    expect(e.getView(T0 + 60_000).lostText).toMatch(/2.500 HP/)
    // Five minutes on, with no newer push, the loss has left the window.
    e.setServer({ currentScore: 3500 }, T0 + 60_000 + LOST_WINDOW_MS + 1000)
    expect(e.getView(T0 + 60_000 + LOST_WINDOW_MS + 1000).lostText).toBe('')
  })
  it('two pushes inside the window add up', () => {
    const e = make({ targetScore: 100000, serverScore: 0 })
    e.setServer({ currentScore: 100 }, T0 + 10_000)
    e.setServer({ currentScore: 400 }, T0 + 20_000)
    expect(e.getView(T0 + 20_000).lost).toBe(400)
  })
  it('a repeated or lower number is not a loss', () => {
    const e = make({ serverScore: 100 })
    e.setServer({ currentScore: 100 }, T0 + 1000)
    e.setServer({ currentScore: 50 }, T0 + 2000)
    expect(e.getView(T0 + 2000).lostText).toBe('')
  })
})

describe('subscribers', () => {
  it('get the view and the hits, and can stop listening', () => {
    const e = make()
    const fn = vi.fn()
    const off = e.subscribe(fn)
    e.sample(at(1, 6), T0 + 1000)
    expect(fn).toHaveBeenCalledTimes(1)
    const [view, events] = fn.mock.calls[0]
    expect(view.damageText).toBe('17.0')
    expect(events.map((x) => x.kind)).toEqual(['pace', 'km'])
    off()
    e.sample(at(1.5, 6), T0 + 2000)
    expect(fn).toHaveBeenCalledTimes(1)
  })
  it('garbage samples are treated as zero', () => {
    const e = make()
    expect(() =>
      e.sample({ distance: NaN, movingSeconds: -5 }, T0)
    ).not.toThrow()
    expect(() => e.sample(undefined, T0)).not.toThrow()
    expect(e.getView(T0).damageText).toBe('0.0')
  })
})

// ---- smoothing and the hold on the HP bar ------------------------------------
describe('pace smoothing', () => {
  // distance (m) and moving seconds after `s` seconds at a steady `pace`
  const steady = (s, pace) => ({
    distance: (s / 60 / pace) * 1000,
    movingSeconds: s,
  })

  it('shows "--" (null pace) and the distance part only until 30 s or 50 m', () => {
    const e = make()
    e.sample({ distance: 30, movingSeconds: 20 }, T0 + 1000)
    const v = e.getView(T0 + 1000)
    expect(v.avgPace).toBeNull()
    expect(v.damage).toBeCloseTo(2 * 0.03) // 2 per km, no pace part
    // 30 s reached -> pace and the pace part appear
    e.sample({ distance: 80, movingSeconds: 30 }, T0 + 2000)
    expect(e.getView(T0 + 2000).avgPace).not.toBeNull()
    expect(e.getView(T0 + 2000).damage).toBeGreaterThan(5) // pace part is in
  })
  it('50 m alone also ends the warm-up', () => {
    const e = make()
    e.sample({ distance: 50, movingSeconds: 10 }, T0 + 1000)
    expect(e.getView(T0 + 1000).avgPace).not.toBeNull()
  })
  it('is a moving average of the last ~12 s, not the run average', () => {
    const e = make()
    // 2 minutes at 6:00/km, one sample a second ...
    for (let s = 1; s <= 120; s++) e.sample(steady(s, 6), T0 + s * 1000)
    expect(e.getView(T0 + 120000).avgPace).toBeCloseTo(6, 1)
    // ... then 15 s at 4:00/km: the display follows the last 12 s, not the average
    let d = steady(120, 6).distance
    let m = 120
    for (let s = 121; s <= 135; s++) {
      d += 1000 / 240 // 4 min/km = 4.17 m/s
      m += 1
      e.sample({ distance: d, movingSeconds: m }, T0 + s * 1000)
    }
    const p = e.getView(T0 + 135000).avgPace
    expect(p).toBeCloseTo(4, 0)
    const runAvg = m / 60 / (d / 1000)
    expect(runAvg).toBeGreaterThan(5) // the plain average would still say ~5.5
    expect(p).toBeLessThan(runAvg - 1)
  })
  it('one GPS wobble moves it by a fraction, not all of it', () => {
    const e = make()
    for (let s = 1; s <= 60; s++) e.sample(steady(s, 6), T0 + s * 1000)
    const before = e.getView(T0 + 60000).avgPace
    const base = steady(60, 6)
    // a 40 m jump in one second
    e.sample({ distance: base.distance + 40, movingSeconds: 61 }, T0 + 61000)
    const after = e.getView(T0 + 61000).avgPace
    // unsmoothed that second would read ~0:24 /km; the 12 s average stays near
    expect(after).toBeGreaterThan(before - 4)
    expect(after).toBeGreaterThan(2)
  })
  it('samples with a fix worse than 30 m are ignored (time and distance still show)', () => {
    const e = make()
    for (let s = 1; s <= 60; s++) e.sample(steady(s, 6), T0 + s * 1000)
    const good = e.getView(T0 + 60000)
    const events = e.sample(
      {
        distance: steady(61, 6).distance + 40,
        movingSeconds: 61,
        accuracy: 45,
      },
      T0 + 61000
    )
    const after = e.getView(T0 + 61000)
    expect(events).toEqual([])
    expect(after.avgPace).toBeCloseTo(good.avgPace, 5)
    expect(after.damage).toBeCloseTo(good.damage, 5)
    expect(after.movingSeconds).toBe(61)
    // a 30 m fix still counts
    e.sample(
      {
        distance: steady(62, 6).distance + 40,
        movingSeconds: 62,
        accuracy: 30,
      },
      T0 + 62000
    )
    // (its 40 m lump is in the window now, so the pace reads faster)
    expect(e.getView(T0 + 62000).avgPace).toBeLessThan(good.avgPace)
  })
  it('the damage is what the server will score: the run average, not the window', () => {
    const e = make()
    for (let s = 1; s <= 90; s++) e.sample(steady(s, 6), T0 + s * 1000)
    // a stretch so slow the 12 s pace leaves the band (16 min/km) ...
    let d = steady(90, 6).distance
    let m = 90
    for (let s = 91; s <= 110; s++) {
      d += 1000 / 960
      m = s
      e.sample({ distance: d, movingSeconds: s }, T0 + s * 1000)
    }
    const v = e.getView(T0 + 110000)
    expect(v.avgPace).toBeGreaterThan(12) // the shown pace follows the window
    // ... but the damage does not flicker: it is the final formula on the run
    const final = estimateDamage({ distanceMeters: d, movingSeconds: m })
    expect(v.damage).toBeCloseTo(final.total, 6)
    expect(v.damage).toBeGreaterThan(final.effort) // pace part still in
  })
  it('distance and moving time never go backwards, whatever the tracker says', () => {
    const e = make()
    e.sample({ distance: 120, movingSeconds: 40 }, T0 + 1000)
    e.sample({ distance: 118, movingSeconds: 38 }, T0 + 2000)
    const v = e.getView(T0 + 2000)
    expect(v.distance).toBe(120)
    expect(v.movingSeconds).toBe(40)
  })
  it('lumpy distance (credited every few seconds) does not move the damage down', () => {
    const e = make()
    let last = 0
    let d = 0
    for (let s = 1; s <= 200; s++) {
      if (s % 7 === 0) d += 8 // 1.2 m/s walk, credited in lumps
      e.sample({ distance: d, movingSeconds: s }, T0 + s * 1000)
      const dm = e.getView(T0 + s * 1000).damage
      expect(dm).toBeGreaterThanOrEqual(last - 1e-9)
      last = dm
    }
  })
})

describe('the HP bar never moves backwards during a run', () => {
  const MIN = 60 * 1000
  const hp = (e, t) => e.getView(t).hpLeft
  it('holds the lowest HP shown when my estimate falls', () => {
    const e = make({ targetScore: 1000, serverScore: 400 })
    e.sample({ distance: 5000, movingSeconds: 1800 }, T0 + 1000) // 25 dmg
    const low = hp(e, T0 + 1000)
    expect(low).toBe(575)
    e.sample({ distance: 5001, movingSeconds: 6000 }, T0 + 2000) // pace collapses
    expect(e.getView(T0 + 2000).damage).toBeLessThan(25)
    expect(hp(e, T0 + 2000)).toBeLessThanOrEqual(low)
    expect(e.getView(T0 + 2000).remaining).toBeLessThanOrEqual(0.575 + 1e-9)
  })
  it('only ever goes down while held (every sample)', () => {
    const e = make({ targetScore: 1000, serverScore: 0 })
    let prev = Infinity
    const paces = [6, 6, 9, 20, 6, 14, 6, 6, 25, 6]
    let d = 0
    let m = 0
    paces.forEach((pace, i) => {
      d += 200
      m += (200 / 1000) * pace * 60
      e.sample({ distance: d, movingSeconds: m }, T0 + (i + 1) * 5000)
      const left = hp(e, T0 + (i + 1) * 5000)
      expect(left).toBeLessThanOrEqual(prev)
      prev = left
    })
  })
  it('released when the server score has risen by at least my estimate', () => {
    const e = make({ targetScore: 1000, serverScore: 400 })
    e.sample({ distance: 5000, movingSeconds: 1800 }, T0 + 1000) // 25 dmg -> 570
    e.sample({ distance: 5001, movingSeconds: 6000 }, T0 + 2000) // estimate falls
    const held = hp(e, T0 + 2000)
    // the server number moves, but by less than my estimate: still held
    e.setServer({ currentScore: 405 }, T0 + 3000)
    expect(hp(e, T0 + 3000)).toBeLessThanOrEqual(held)
    // it rises by at least my estimate: the hold releases and follows the number
    const est = e.getView(T0 + 3000).damage
    e.setServer({ currentScore: 400 + est + 1 }, T0 + 4000)
    expect(hp(e, T0 + 4000)).toBe(Math.round(1000 - (400 + est + 1 + est)))
  })
  it('released after 6 minutes, and holds again from there', () => {
    const e = make({ targetScore: 1000, serverScore: 400 })
    e.sample({ distance: 5000, movingSeconds: 1800 }, T0 + 1000) // 570 left
    e.sample({ distance: 5001, movingSeconds: 6000 }, T0 + 2000) // estimate falls
    const held = hp(e, T0 + 2000)
    expect(hp(e, T0 + 5 * MIN)).toBeLessThanOrEqual(held) // not yet
    e.sample({ distance: 5001, movingSeconds: 6000 }, T0 + 6 * MIN + 1000)
    const after = hp(e, T0 + 6 * MIN + 1000)
    expect(after).toBeGreaterThan(held) // released: follows the lower estimate
    // and it holds again: a further drop of the estimate cannot raise HP
    e.sample({ distance: 5002, movingSeconds: 9000 }, T0 + 6 * MIN + 2000)
    expect(hp(e, T0 + 6 * MIN + 2000)).toBeLessThanOrEqual(after)
  })
  it('exactly 6 minutes releases, just under does not', () => {
    const make2 = () => {
      const e = make({ targetScore: 1000, serverScore: 400 })
      e.sample({ distance: 5000, movingSeconds: 1800 }, T0 + 1000)
      e.sample({ distance: 5001, movingSeconds: 6000 }, T0 + 2000)
      return e
    }
    const a = make2()
    const heldA = hp(a, T0 + 2000)
    expect(hp(a, T0 + 6 * MIN - 1)).toBe(heldA)
    const b = make2()
    expect(hp(b, T0 + 6 * MIN)).toBeGreaterThan(heldA)
  })
})
