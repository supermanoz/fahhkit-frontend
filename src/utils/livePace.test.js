import { describe, expect, it } from 'vitest'
import { createLivePace, livePaceLabel } from './livePace'

// Feed a point every 2.5 s at `speed` m/s for `seconds`, reading every 5 s.
function run(lp, t, d, speed, seconds) {
  const out = []
  const end = t + seconds * 1000
  let nextRead = t + 5000
  while (t < end) {
    t += 2500
    d += speed * 2.5
    lp.addPoint(t, d)
    if (t >= nextRead) {
      out.push(lp.read(t))
      nextRead += 5000
    }
  }
  return { t, d, out }
}
const T0 = 1_700_000_000_000
const pace = (ms) => 1000 / ms / 60 // min/km

describe('livePace', () => {
  it('steady pace reads the steady value, "--" for the first 15 s', () => {
    const lp = createLivePace()
    lp.addPoint(T0, 0)
    const { out } = run(lp, T0, 0, 3, 60) // 3 m/s = 5:33 /km
    expect(out[0]).toBeNull() // 5 s
    expect(out[1]).toBeNull() // 10 s
    expect(out[2]).not.toBeNull() // 15 s
    for (const p of out.slice(2)) expect(p).toBeCloseTo(pace(3), 1)
  })

  it('speed-up moves toward the new pace without jumping past the 40% cap', () => {
    const lp = createLivePace()
    lp.addPoint(T0, 0)
    const a = run(lp, T0, 0, 2.5, 60) // 6:40 /km
    const before = a.out.at(-1)
    const b = run(lp, a.t, a.d, 5, 60) // 3:20 /km
    expect(b.out[0]).toBeGreaterThanOrEqual(before * 0.6 - 1e-9)
    for (let i = 1; i < b.out.length; i++) {
      expect(b.out[i]).toBeGreaterThanOrEqual(b.out[i - 1] * 0.6 - 1e-9)
      expect(b.out[i]).toBeLessThanOrEqual(b.out[i - 1] + 1e-9)
    }
    expect(b.out.at(-1)).toBeLessThan(before * 0.75)
    expect(b.out.at(-1)).toBeCloseTo(pace(5), 0)
  })

  it('stop gives "--", and a restart works', () => {
    const lp = createLivePace()
    lp.addPoint(T0, 0)
    const a = run(lp, T0, 0, 3, 40)
    expect(a.out.at(-1)).not.toBeNull()
    const b = run(lp, a.t, a.d, 0, 30) // standing still
    expect(b.out.at(-1)).toBeNull()
    const c = run(lp, b.t, b.d, 3, 30)
    expect(c.out.at(-1)).toBeCloseTo(pace(3), 0)
  })

  it('one bad GPS point cannot spike the pace', () => {
    const lp = createLivePace()
    lp.addPoint(T0, 0)
    const a = run(lp, T0, 0, 3, 60)
    const steady = a.out.at(-1)
    // a 60 m GPS jump in one hop, then back to normal
    const t = a.t + 2500
    lp.addPoint(t, a.d + 60)
    const spike = lp.read(t + 2500)
    expect(spike).toBeGreaterThanOrEqual(steady * 0.6 - 1e-9)
    // each refresh stays within 40% of the last one, and once the bad point
    // leaves the window the pace is back to steady
    const b = run(lp, t, a.d + 60, 3, 90)
    let prev = spike
    for (const p of b.out) {
      expect(p).toBeGreaterThanOrEqual(prev * 0.6 - 1e-9)
      expect(p).toBeLessThanOrEqual(prev * 1.4 + 1e-9)
      prev = p
    }
    expect(b.out.at(-1)).toBeCloseTo(steady, 0)
  })

  it('"--" when slower than 20 min/km', () => {
    const lp = createLivePace()
    lp.addPoint(T0, 0)
    const { out } = run(lp, T0, 0, 0.7, 60) // 23:50 /km
    expect(out.at(-1)).toBeNull()
  })

  it('formats the notification label', () => {
    expect(livePaceLabel(5.5)).toBe('5:30')
    expect(livePaceLabel(null)).toBeNull()
  })
})
