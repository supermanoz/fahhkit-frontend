import { describe, expect, it } from 'vitest'
import { outlineAreaSqMeters, outlineLengthMeters } from './outlineLength'

describe('outlineLengthMeters', () => {
  it('measures a square at the equator (~111.32 m per 0.001 deg)', () => {
    const sq = [
      { lat: 0, lng: 0 },
      { lat: 0, lng: 0.001 },
      { lat: 0.001, lng: 0.001 },
      { lat: 0.001, lng: 0 },
    ]
    expect(outlineLengthMeters(sq)).toBeCloseTo(4 * 111.32, 0)
  })
  it('shrinks east-west edges with latitude', () => {
    const at = (lat) => [
      { lat, lng: 0 },
      { lat, lng: 0.01 },
      { lat: lat + 0.0001, lng: 0.005 },
    ]
    expect(outlineLengthMeters(at(60))).toBeLessThan(outlineLengthMeters(at(0)))
  })
  it('is the same open or closed', () => {
    const ring = [
      { lat: 1, lng: 1 },
      { lat: 1, lng: 1.001 },
      { lat: 1.001, lng: 1 },
    ]
    expect(outlineLengthMeters([...ring, ring[0]])).toBeCloseTo(
      outlineLengthMeters(ring),
      6
    )
  })
  it.each([[null], [undefined], [[]], [[{ lat: 1, lng: 1 }]], [[{}, {}, {}]]])(
    'returns null for unusable input %#',
    (v) => expect(outlineLengthMeters(v)).toBeNull()
  )
})

describe('outlineAreaSqMeters', () => {
  it('is ~111.32 m squared for a 0.001 deg square at the equator', () => {
    const sq = [
      { lat: 0, lng: 0 },
      { lat: 0, lng: 0.001 },
      { lat: 0.001, lng: 0.001 },
      { lat: 0.001, lng: 0 },
    ]
    expect(outlineAreaSqMeters(sq)).toBeCloseTo(111.32 * 111.32, 0)
  })
  it('null for unusable input', () => {
    expect(outlineAreaSqMeters(null)).toBeNull()
    expect(outlineAreaSqMeters([{ lat: 1, lng: 1 }])).toBeNull()
  })
})
