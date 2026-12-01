import { describe, expect, it } from 'vitest'
import { angleDiff, createHeadingFusion } from './headingFusion'

const fix = (t, o = {}) => ({
  lat: 27.7,
  lng: 85.3,
  accuracy: 5,
  speed: 0,
  heading: null,
  t,
  ...o,
})

// Run `fn` once per `stepMs` from t0 up to t1 (inclusive).
const every = (t0, t1, stepMs, fn) => {
  for (let t = t0; t <= t1; t += stepMs) fn(t)
}

describe('heading fusion: source switching', () => {
  it('stopped: follows the compass', () => {
    const f = createHeadingFusion()
    f.pushFix(fix(0, { speed: 0 }))
    f.pushCompass(200, null, 100)
    expect(f.poll(100)).toBeCloseTo(200, 0)
    expect(f.debug(100).source).toBe('compass')
  })

  it('moving: switches to the GPS course only after enterMs, and ignores the compass then', () => {
    const f = createHeadingFusion()
    f.pushCompass(200, null, 0)
    f.poll(0)
    // running east (course 90) at 3 m/s; compass says 200 the whole time
    every(0, 1500, 500, (t) => {
      f.pushFix(fix(t, { speed: 3, heading: 90 }))
      f.pushCompass(200, null, t)
      f.poll(t)
    })
    expect(f.debug(1500).source).toBe('compass') // still inside the 2 s window
    every(2000, 6000, 250, (t) => {
      f.pushFix(fix(t, { speed: 3, heading: 90 }))
      f.pushCompass(200, null, t)
      f.poll(t)
    })
    expect(f.debug(6000).source).toBe('gps')
    expect(Math.abs(angleDiff(f.current(), 90))).toBeLessThan(5)
  })

  it('does not flip back and forth around the thresholds', () => {
    const f = createHeadingFusion()
    // 1.2 / 0.8 m/s alternating: above leave (0.6) so it never drops out
    every(0, 12000, 1000, (t) => {
      f.pushFix(fix(t, { speed: t % 2000 === 0 ? 1.2 : 0.8, heading: 90 }))
      f.poll(t)
    })
    const src = f.debug(12000).source
    expect(src).toBe('compass') // never held >= 1.0 m/s for 2 s in a row
    // enter at 1.2 steady, then wobble between 0.7 and 1.2: stays gps
    const g = createHeadingFusion()
    every(0, 4000, 500, (t) => g.pushFix(fix(t, { speed: 1.2, heading: 90 })))
    g.poll(4000)
    expect(g.debug(4000).source).toBe('gps')
    every(4500, 12000, 500, (t) => {
      g.pushFix(fix(t, { speed: t % 1000 === 0 ? 0.7 : 1.2, heading: 90 }))
      g.poll(t)
    })
    expect(g.debug(12000).source).toBe('gps')
  })

  it('stopping: back to the compass after leaveMs, not before', () => {
    const f = createHeadingFusion()
    every(0, 4000, 500, (t) => f.pushFix(fix(t, { speed: 3, heading: 90 })))
    f.poll(4000)
    expect(f.debug(4000).source).toBe('gps')
    f.pushFix(fix(4500, { speed: 0, heading: 90 }))
    f.poll(6500)
    expect(f.debug(6500).source).toBe('gps')
    f.pushFix(fix(7000, { speed: 0, heading: 90 }))
    f.poll(7600)
    expect(f.debug(7600).source).toBe('compass')
  })

  it('moving but the device gives no course: uses the compass (path course only when the path is long enough)', () => {
    const f = createHeadingFusion()
    every(0, 5000, 1000, (t) =>
      f.pushFix(fix(t, { speed: 2, heading: null, lat: 27.7, lng: 85.3 }))
    )
    expect(f.debug(5000).source).toBe('compass')
  })

  it('a stale fix counts as stopped', () => {
    const f = createHeadingFusion()
    every(0, 4000, 500, (t) => f.pushFix(fix(t, { speed: 3, heading: 90 })))
    f.poll(4000)
    expect(f.debug(4000).source).toBe('gps')
    f.poll(8500) // no fixes for 4+ s: counts as stopped, leave timer starts
    f.poll(11600)
    expect(f.debug(11600).source).toBe('compass')
  })
})

describe('heading fusion: smoothing', () => {
  it('goes the short way across 359 -> 0', () => {
    const f = createHeadingFusion()
    f.pushCompass(350, null, 0)
    f.poll(0)
    const seen = [f.current()]
    for (let t = 100; t <= 1500; t += 100) {
      f.pushCompass(10, null, t)
      const out = f.poll(t)
      if (out !== null) seen.push(out)
    }
    // never passes through the 180 side
    for (const d of seen) expect(d > 300 || d < 60).toBe(true)
    expect(Math.abs(angleDiff(f.current(), 10))).toBeLessThan(6)
  })

  it('stays silent inside the dead zone', () => {
    const f = createHeadingFusion()
    f.pushCompass(100, null, 0)
    expect(f.poll(0)).toBeCloseTo(100, 0)
    let emitted = 0
    for (let t = 100; t <= 3000; t += 100) {
      f.pushCompass(100 + (t % 200 === 0 ? 2.5 : -2.5), null, t)
      if (f.poll(t) !== null) emitted += 1
    }
    expect(emitted).toBe(0)
  })

  it('reports at most ~12 times a second', () => {
    const f = createHeadingFusion()
    let n = 0
    for (let t = 0; t < 1000; t += 10) {
      f.pushCompass(t * 0.2, null, t) // steady turn, sample every 10 ms
      if (f.poll(t) !== null) n += 1
    }
    expect(n).toBeLessThanOrEqual(13)
    expect(n).toBeGreaterThan(5)
  })
})

describe('heading fusion: poor / missing compass', () => {
  it('ignores a compass with poor accuracy and holds the last heading', () => {
    const f = createHeadingFusion()
    f.pushCompass(100, 10, 0)
    f.poll(0)
    f.pushCompass(250, 45, 500)
    expect(f.poll(500)).toBeNull()
    expect(f.current()).toBeCloseTo(100, 0)
    expect(f.debug(500).compassPoor).toBe(true)
  })

  it('no compass at all: stopped keeps the last GPS heading', () => {
    const f = createHeadingFusion()
    every(0, 4000, 500, (t) => {
      f.pushFix(fix(t, { speed: 3, heading: 45 }))
      f.poll(t)
    })
    const before = f.current()
    f.pushFix(fix(5000, { speed: 0, heading: 45 }))
    f.poll(9000)
    expect(f.current()).toBe(before)
  })

  it('ignores fixes with bad accuracy', () => {
    const f = createHeadingFusion()
    f.pushFix(fix(0, { speed: 3, heading: 90, accuracy: 80 }))
    expect(f.debug(0).speed).toBe(0)
  })
})
