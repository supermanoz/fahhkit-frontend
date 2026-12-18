import { describe, expect, it } from 'vitest'
import { createDistanceFilter, FilterState } from './distanceFilter'

const M = 1 / 111_320
const fix = (north, t, accuracy = 6, speed = null) => ({
  lat: 27.7 + north * M,
  lng: 85.3,
  timestamp: 1_700_000_000_000 + t * 1000,
  accuracy,
  speed,
})

// A 3 m/s runner, then a signal gap that starts while MOVING.
function runThenGap(gapS, speed) {
  const f = createDistanceFilter()
  f.process(fix(0, 0, 6, speed))
  for (let i = 1; i <= 20; i += 1) f.process(fix(i * 9, i * 3, 6, speed))
  expect(f.getState()).toBe(FilterState.MOVING)
  return f.process(fix(180 + 3 * gapS, 60 + gapS, 6, speed)).meters
}

describe('gap credit at the last moving speed (20-60 s)', () => {
  it('credits ~3 m/s x gap with a chip speed, not 1.5 m/s', () => {
    const m = runThenGap(40, 3)
    expect(m).toBeGreaterThan(1.5 * 40 + 20)
    expect(m).toBeLessThanOrEqual(3 * 40 + 0.5)
  })
  it('never credits more than the straight line', () => {
    const f = createDistanceFilter()
    f.process(fix(0, 0, 6, 3))
    for (let i = 1; i <= 20; i += 1) f.process(fix(i * 9, i * 3, 6, 3))
    expect(f.process(fix(180 + 10, 100, 6, 3)).meters).toBeLessThanOrEqual(10.5)
  })
  it('a gap over 60 s still credits only 1.5 m/s x dt', () => {
    expect(runThenGap(90, 3)).toBeLessThanOrEqual(1.5 * 90 + 0.01)
  })
})
