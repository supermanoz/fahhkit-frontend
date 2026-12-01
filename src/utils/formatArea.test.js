import { describe, expect, it } from 'vitest'
import { formatArea } from './formatArea'

describe('formatArea (backend m² -> km²)', () => {
  it('zero / null / junk', () => {
    for (const v of [0, null, undefined, NaN, 'abc'])
      expect(formatArea(v)).toBe('0 km²')
  })
  it('under 0.01 km² -> 4 decimals', () => {
    expect(formatArea(2776)).toBe('0.0028 km²')
    expect(formatArea(2000)).toBe('0.0020 km²')
    expect(formatArea(9000)).toBe('0.0090 km²')
  })
  it('0.01 to under 1 km² -> 3 decimals', () => {
    expect(formatArea(465_000)).toBe('0.465 km²')
    expect(formatArea(10_000)).toBe('0.010 km²')
  })
  it('1 km² and up -> 2 decimals with separators', () => {
    expect(formatArea(1_000_000)).toBe('1.00 km²')
    expect(formatArea(1_250_000)).toBe('1.25 km²')
    expect(formatArea(1_250_000_000)).toBe('1,250.00 km²')
    expect(formatArea(999_999)).toBe('1.00 km²')
  })
  it('rounds, never truncates; non-zero never shows 0.00', () => {
    expect(formatArea(2_775.5)).toBe('0.0028 km²')
    expect(formatArea(10)).toBe('<0.0001 km²')
    expect(formatArea(60)).toBe('0.0001 km²')
  })
  it('signed deltas keep their sign', () => {
    expect(formatArea(2776, { signed: true })).toBe('+0.0028 km²')
    expect(formatArea(-465_000, { signed: true })).toBe('−0.465 km²')
    expect(formatArea(0, { signed: true })).toBe('0 km²')
  })
})
