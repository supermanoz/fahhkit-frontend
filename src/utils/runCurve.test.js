import { describe, expect, it } from 'vitest'
import { createRunCurve } from './runCurve'

// 1 fix per second at `speed` m/s for `secs` seconds, starting at t0.
function feed(m, t0, secs, speed) {
  for (let i = 1; i <= secs; i++) m.addFix(t0 + i * 1000, speed)
  return t0 + secs * 1000
}

describe('createRunCurve', () => {
  it('lumpy credit (0 m hops between 2 hops of 2x) still counts as moving', () => {
    // The filter credits in lumps: every other hop is 0 m. Runner is at 3 m/s.
    const m = createRunCurve()
    m.addFix(0, 0)
    for (let i = 1; i <= 200; i++) m.addFix(i * 3000, i % 2 ? 0 : 18)
    expect(m.movingSeconds()).toBeGreaterThan(590)
    expect(m.avgPaceMinPerKm()).toBeCloseTo(600 / 60 / (m.distance() / 1000), 0)
  })

  it('splits sum to the total distance and moving time', () => {
    const m = createRunCurve()
    m.addFix(0, 0)
    let t = feed(m, 0, 400, 3) // 1200 m
    t = feed(m, t, 30, 0) // stopped: not moving time
    t = feed(m, t, 300, 2.7) // 810 m
    feed(m, t, 77, 3.3)
    const splits = m.splits()
    const sumM = splits.reduce((s, x) => s + x.meters, 0)
    const sumS = splits.reduce((s, x) => s + x.seconds, 0)
    expect(sumM).toBeCloseTo(m.distance(), 6)
    expect(sumS).toBeCloseTo(m.movingSeconds(), 6)
    expect(
      splits.slice(0, -1).every((s) => Math.abs(s.meters - 1000) < 1e-6)
    ).toBe(true)
    expect(splits[splits.length - 1].partial).toBe(true)
  })

  it('excludes standing time from moving time and pace', () => {
    const m = createRunCurve()
    m.addFix(0, 0)
    const t = feed(m, 0, 100, 4) // 400 m in 100 s
    feed(m, t, 60, 0.1) // below 0.5 m/s: auto-paused
    // Moving is judged over a 10 s window, so the edges blur by a few seconds.
    expect(Math.abs(m.movingSeconds() - 100)).toBeLessThanOrEqual(6)
    // The slow hops still credit 0.1 m/s x 60 s = 6 m of distance.
    expect(m.distance()).toBeCloseTo(406, 6)
    expect(m.avgPaceMinPerKm()).toBeCloseTo(m.movingSeconds() / 60 / 0.406, 6)
  })

  it('a pause / signal gap (hop > 20 s) is never moving time', () => {
    const m = createRunCurve()
    m.addFix(0, 0)
    let t = feed(m, 0, 60, 3) // 180 m, 60 s
    m.addFix(t + 120_000, 40) // 2 min later (pause), 40 m credited across it
    t = t + 120_000
    feed(m, t, 60, 3)
    expect(m.movingSeconds()).toBeLessThanOrEqual(121)
    expect(m.movingSeconds()).toBeGreaterThanOrEqual(115)
    const s = m.splits()
    expect(s.reduce((a, x) => a + x.meters, 0)).toBeCloseTo(m.distance(), 6)
    expect(s.reduce((a, x) => a + x.seconds, 0)).toBeCloseTo(
      m.movingSeconds(),
      6
    )
  })

  it('stays consistent after a reclaim', () => {
    const m = createRunCurve()
    m.addFix(0, 0)
    feed(m, 0, 500, 3) // 1500 m
    m.reclaim(600)
    expect(m.distance()).toBeCloseTo(900, 6)
    const splits = m.splits()
    expect(splits.reduce((s, x) => s + x.meters, 0)).toBeCloseTo(900, 6)
    expect(splits).toHaveLength(1)
  })

  it('exact multiple of the split length leaves no partial split', () => {
    const m = createRunCurve()
    m.addFix(0, 0)
    feed(m, 0, 500, 2) // 1000 m
    const s = m.splits()
    expect(s).toHaveLength(1)
    expect(s[0].partial).toBe(false)
  })

  it('observe() follows a running total, reclaims, and amends the last point', () => {
    const m = createRunCurve()
    m.observe(0, 0)
    m.observe(10_000, 30)
    m.observe(20_000, 60)
    expect(m.distance()).toBe(60)
    m.observe(20_000, 66) // end-of-run tail at the same timestamp
    expect(m.distance()).toBe(66)
    m.observe(30_000, 50) // vehicle reclaim: the total went down
    expect(m.distance()).toBe(50)
    const sum = m.splits().reduce((s, x) => s + x.meters, 0)
    expect(sum).toBeCloseTo(m.distance(), 6)
  })

  it('seed() carries moving time over a reload', () => {
    const m = createRunCurve()
    m.seed(0, 500, 120_000)
    feed(m, 0, 10, 3)
    expect(m.distance()).toBeCloseTo(530, 6)
    expect(m.movingSeconds()).toBeCloseTo(130, 6)
  })

  it('ignores duplicate / out-of-order fixes', () => {
    const m = createRunCurve()
    m.addFix(1000, 0)
    m.addFix(2000, 5)
    m.addFix(2000, 5)
    m.addFix(1500, 5)
    expect(m.distance()).toBe(5)
  })
})
