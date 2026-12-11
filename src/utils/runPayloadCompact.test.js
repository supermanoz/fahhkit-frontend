import { describe, expect, it } from 'vitest'
import {
  COMPACT_BUDGET_BYTES,
  MAX_GAP_M,
  MAX_GAP_MS,
  compactPoint,
  compactRunPayload,
  simplifyPoints,
} from './runPayloadCompact'

const M_LAT = 1 / 110_574 // degrees per metre north

// A straight 1 fix/s line north, a 90° turn, then east. ~3 m/s.
function lShape(n = 600) {
  const pts = []
  for (let i = 0; i < n; i++) {
    const east = i >= n / 2
    const k = east ? i - n / 2 : i
    pts.push({
      lat: 27.7 + (east ? (n / 2) * 3 * M_LAT : k * 3 * M_LAT),
      lng:
        85.3 +
        (east ? (k * 3) / (111_320 * Math.cos((27.7 * Math.PI) / 180)) : 0),
      timestamp: 1_000_000 + i * 1000,
      accuracy: 4.123,
      speed: 3.0001,
      elevation: 1300.04,
      heading: 0,
    })
  }
  return pts
}

describe('compactPoint', () => {
  it('keeps only backend fields, rounds, drops nulls', () => {
    expect(
      compactPoint({
        lat: 1.23456789,
        lng: -2.98765432,
        timestamp: 5,
        accuracy: null,
        speed: 1.23456,
        elevation: undefined,
        heading: 90,
        extra: 'x',
      })
    ).toEqual({ lat: 1.234568, lng: -2.987654, timestamp: 5, speed: 1.23 })
  })
})

describe('simplifyPoints', () => {
  it('keeps first, last and the corner; respects the time and distance gaps', () => {
    const pts = lShape()
    const out = simplifyPoints(pts, 2)
    expect(out[0]).toBe(pts[0])
    expect(out.at(-1)).toBe(pts.at(-1))
    expect(out).toContain(pts[300]) // the turn
    expect(out.length).toBeLessThan(pts.length / 5)
    for (let i = 1; i < out.length; i++) {
      expect(out[i].timestamp - out[i - 1].timestamp).toBeLessThanOrEqual(
        MAX_GAP_MS
      )
      const dLat = (out[i].lat - out[i - 1].lat) / M_LAT
      expect(Math.abs(dLat)).toBeLessThanOrEqual(MAX_GAP_M + 1)
    }
  })
})

describe('compactRunPayload', () => {
  it('a small run keeps every point (rounding only)', () => {
    const pts = lShape(100)
    const { payload, stats } = compactRunPayload({
      clientRunId: 'r',
      points: pts,
    })
    expect(payload.points).toHaveLength(100)
    expect(stats.toleranceM).toBe(0)
    expect(payload.clientRunId).toBe('r')
  })

  it('a long run is brought under the byte budget', () => {
    const pts = lShape(28_000)
    const { payload, stats } = compactRunPayload({ points: pts })
    expect(JSON.stringify(payload.points).length).toBeLessThanOrEqual(
      COMPACT_BUDGET_BYTES
    )
    expect(stats).toMatchObject({
      pointsIn: 28_000,
      pointsOut: payload.points.length,
    })
    expect(payload.points[0].timestamp).toBe(pts[0].timestamp)
    expect(payload.points.at(-1).timestamp).toBe(pts.at(-1).timestamp)
  })

  it('a payload without points is passed through', () => {
    const p = { mode: 'TRAINING', distance: 1 }
    expect(compactRunPayload(p).payload).toBe(p)
  })
})
