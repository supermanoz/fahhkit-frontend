import { describe, expect, it } from 'vitest'
import {
  formatSplitLabel,
  formatSplitPace,
  hasKmSplits,
  paceExtremes,
  splitBarFractions,
  splitRowPitch,
} from './kmSplits'

const full = (km, pace) => ({
  km,
  distanceMeters: 1000,
  durationSeconds: pace,
  paceSecPerKm: pace,
})
// The mockup run: km 5 fastest (5:49), km 4 slowest (6:20), 0.6 km partial.
const MOCK = [
  full(1, 358),
  full(2, 372),
  full(3, 365),
  full(4, 380),
  full(5, 349),
  {
    km: 6,
    distanceMeters: 600,
    durationSeconds: 218,
    paceSecPerKm: 363,
    partial: true,
  },
]

describe('formatSplitPace', () => {
  it('formats m:ss', () => {
    expect(formatSplitPace(358)).toBe('5:58')
    expect(formatSplitPace(369)).toBe('6:09')
    expect(formatSplitPace(3600)).toBe('60:00')
    expect(formatSplitPace(359.6)).toBe('6:00')
  })
  it('is -- for missing / bad values', () => {
    for (const v of [null, undefined, 0, -5, NaN]) {
      expect(formatSplitPace(v)).toBe('--')
    }
  })
})

describe('formatSplitLabel', () => {
  it('full km is its number, partial its distance', () => {
    expect(formatSplitLabel(MOCK[0])).toBe('1')
    expect(formatSplitLabel(MOCK[5])).toBe('0.6')
    expect(formatSplitLabel({ km: 3, distanceMeters: 20, partial: true })).toBe(
      '0.1'
    )
  })
})

describe('hasKmSplits', () => {
  it('null (old run) and [] (under 1 km) hide the slide', () => {
    expect(hasKmSplits(null)).toBe(false)
    expect(hasKmSplits(undefined)).toBe(false)
    expect(hasKmSplits([])).toBe(false)
    expect(hasKmSplits(MOCK)).toBe(true)
  })
})

describe('paceExtremes', () => {
  it('ignores the partial', () => {
    const splits = [
      full(1, 400),
      full(2, 380),
      { km: 3, distanceMeters: 50, paceSecPerKm: 200, partial: true },
    ]
    expect(paceExtremes(splits)).toEqual({ fastest: 1, slowest: 0 })
  })
})

describe('splitBarFractions', () => {
  const f = splitBarFractions(MOCK)
  it('fastest full km is 100%, slowest 62%', () => {
    expect(f[4]).toBeCloseTo(1)
    expect(f[3]).toBeCloseTo(0.62)
  })
  it('faster is longer', () => {
    expect(f[2]).toBeGreaterThan(f[1]) // 6:05 beats 6:12
    expect(f[0]).toBeGreaterThan(f[2]) // 5:58 beats 6:05
  })
  it('partial is 60% of its scaled width', () => {
    const scaled = 0.62 + 0.38 * ((380 - 363) / (380 - 349))
    expect(f[5]).toBeCloseTo(scaled * 0.6)
  })
  it('partial never stretches the range', () => {
    const s = [
      full(1, 400),
      full(2, 300),
      { km: 3, distanceMeters: 100, paceSecPerKm: 100, partial: true },
    ]
    expect(splitBarFractions(s)[2]).toBeCloseTo(0.6)
  })
  it('equal paces / a single full km are all 100%', () => {
    expect(splitBarFractions([full(1, 360), full(2, 360)])).toEqual([1, 1])
    expect(splitBarFractions([full(1, 360)])).toEqual([1])
  })
})

describe('splitRowPitch', () => {
  it('66 when it fits, shrinks, never below 30', () => {
    expect(splitRowPitch(11, 1200)).toBe(66)
    expect(splitRowPitch(30, 1200)).toBe(40)
    expect(splitRowPitch(80, 1200)).toBe(30)
  })
})
