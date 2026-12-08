import { describe, expect, it } from 'vitest'
import {
  fitPadding,
  focusRings,
  ringsBounds,
  ringsSignature,
  unwrapRings,
} from './territoryFit'

const sq = (lat, lng, d) => [
  { lat, lng },
  { lat, lng: lng + d },
  { lat: lat + d, lng: lng + d },
  { lat: lat + d, lng },
]

describe('territoryFit', () => {
  it('bounds cover every part of a multipart territory', () => {
    const rings = [sq(27, 85, 0.01), sq(27.5, 85.4, 0.01)]
    const [[s0, w0], [n0, e0]] = ringsBounds(rings)
    expect([s0, w0]).toEqual([27, 85])
    expect(n0).toBeCloseTo(27.51)
    expect(e0).toBeCloseTo(85.41)
  })

  it('huge (30+ km2) and tiny territories both produce bounds', () => {
    expect(ringsBounds([sq(27, 85, 0.07)])[1][0]).toBeCloseTo(27.07)
    expect(ringsBounds([sq(27, 85, 0.0001)])[1][1]).toBeCloseTo(85.0001)
  })

  it('unwraps an antimeridian-crossing ring to a narrow span', () => {
    const ring = [
      { lat: 0, lng: 179.99 },
      { lat: 0, lng: -179.99 },
      { lat: 0.01, lng: -179.99 },
      { lat: 0.01, lng: 179.99 },
    ]
    const [[, w], [, e]] = ringsBounds([ring])
    expect(e - w).toBeCloseTo(0.02)
    expect(unwrapRings([ring])[0][1].lng).toBeCloseTo(180.01)
  })

  it('uses outer rings only (holes never passed) and drops degenerate rings', () => {
    expect(focusRings({ points: sq(1, 1, 1) })).toHaveLength(1)
    expect(
      focusRings({ points: [], rings: [sq(1, 1, 1), [{ lat: 1, lng: 1 }]] })
    ).toHaveLength(1)
    expect(focusRings(null)).toEqual([])
  })

  it('signature changes when geometry changes', () => {
    expect(ringsSignature([sq(1, 1, 1)])).not.toBe(
      ringsSignature([sq(1, 1, 1), sq(5, 5, 1)])
    )
  })

  it('padding: top = bar + 16, bottom = safe + 16, sides 24', () => {
    expect(
      fitPadding({
        topBarBottom: 100,
        safeBottom: 34,
        mapWidth: 360,
        mapHeight: 740,
      })
    ).toEqual({ top: 116, bottom: 50, left: 24, right: 24 })
  })

  it('padding shrinks on a very short map', () => {
    const p = fitPadding({
      topBarBottom: 100,
      safeBottom: 0,
      mapWidth: 360,
      mapHeight: 200,
    })
    expect(p.top + p.bottom).toBeLessThanOrEqual(120.001)
  })
})
