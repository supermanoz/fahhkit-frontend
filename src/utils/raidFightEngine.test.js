import { describe, expect, it, vi } from 'vitest'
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
  it('the +20.0 pace hit comes once, when the pace first enters 4-12 min/km', () => {
    const e = make()
    // 300 m at a 14 min/km crawl: outside the band, partial pace damage only.
    expect(e.sample(at(0.3, 14), T0 + 1000)).toEqual([])
    // Faster: the run average reaches the band.
    const hits = e.sample(at(0.5, 10), T0 + 2000)
    expect(hits).toEqual([{ kind: 'pace', amount: 20 }])
    // Never again, in or out of the band.
    expect(e.sample(at(0.6, 6), T0 + 3000)).toEqual([])
    expect(e.sample(at(0.7, 15), T0 + 4000)).toEqual([])
    expect(e.sample(at(0.8, 6), T0 + 5000)).toEqual([])
  })
  it('no pace hit on the first few metres (the average is not real yet)', () => {
    const e = make()
    expect(e.sample({ distance: 40, movingSeconds: 20 }, T0 + 1000)).toEqual([])
    expect(e.sample({ distance: 110, movingSeconds: 50 }, T0 + 2000)).toEqual([
      { kind: 'pace', amount: 20 },
    ])
  })
  it('hero multipliers scale the hits', () => {
    const e = make({ heroPaceMult: 1.5, heroBaseEffortMult: 2 })
    expect(e.sample(at(1, 6), T0 + 1000)).toEqual([
      { kind: 'pace', amount: 30 },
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
  it('nothing past the 10 km the damage formula counts', () => {
    const e = make()
    const hits = e.sample(at(12.5, 6), T0).filter((h) => h.kind === 'km')
    expect(hits).toHaveLength(10)
    expect(hits.at(-1).km).toBe(10)
  })
  it('the counter is the estimate, one decimal', () => {
    const e = make()
    e.sample(at(5, 6), T0 + 1000)
    // 20 pace + 2*5 effort
    expect(e.getView(T0 + 1000).damageText).toBe('30.0')
  })
  it('the counter drops with the estimate, but the boss never heals on screen', () => {
    const e = make({ targetScore: 100 })
    e.sample(at(5, 6), T0 + 1000) // 30 dmg
    const hpAfterGood = e.getView(T0 + 1000).remaining
    expect(hpAfterGood).toBeCloseTo(0.7)
    e.sample(at(5, 20), T0 + 2000) // pace collapses -> lower estimate
    expect(e.getView(T0 + 2000).damage).toBeLessThan(30)
    expect(e.getView(T0 + 2000).remaining).toBeCloseTo(0.7)
  })
})

describe('boss HP = server score + my estimate', () => {
  it('adds my estimate on top of the server number', () => {
    const e = make({ targetScore: 1000, serverScore: 400 })
    e.sample(at(5, 6), T0 + 1000)
    expect(e.getView(T0 + 1000).remaining).toBeCloseTo(1 - 430 / 1000)
    expect(e.getView(T0 + 1000).hpLeft).toBe(570)
  })
  it('drops my estimate once the server number holds my run', () => {
    const e = make({ targetScore: 1000, serverScore: 400 })
    e.sample(at(5, 6), T0 + 1000)
    e.setMyRunCounted(true, T0 + 2000)
    expect(e.getView(T0 + 2000).remaining).toBeCloseTo(0.6)
    e.setMyRunCounted(false, T0 + 3000)
    expect(e.getView(T0 + 3000).remaining).toBeCloseTo(0.57)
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
    expect(view.damageText).toBe('22.0')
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
