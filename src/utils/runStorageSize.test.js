// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { __setDbForTests, createMemoryDb } from './offlineDb'
import {
  clearActiveRun,
  flushActiveRun,
  loadActiveRun,
  packRun,
  saveActiveRun,
  slowdownMs,
} from './run'

// A 12-hour run at one point per ~0.72 s = 60k points. As objects the record
// is ~9 MB (over the ~5 MB localStorage quota); packed it must fit with room
// to spare and survive a save -> load round trip.
const N = 60_000
function points(n) {
  let lat = 27.7172
  let lng = 85.324
  return Array.from({ length: n }, (_, i) => {
    lat += 0.000009 * Math.cos(i / 300)
    lng += 0.000009 * Math.sin(i / 300)
    return {
      lat,
      lng,
      accuracy: 4.800000190734863,
      timestamp: 1_760_000_000_000 + i * 720,
      speed: 2.9100000858306885,
      elevation: 1312.4000244140625 + (i % 7),
      heading: (i * 3) % 360,
    }
  })
}

describe('active run storage after a 12 h run (60k points)', () => {
  beforeEach(() => {
    localStorage.clear()
    __setDbForTests(createMemoryDb())
    clearActiveRun()
  })

  it('packed record stays well under the localStorage quota', () => {
    const rec = {
      startedAt: new Date().toISOString(),
      clientRunId: 'size-test',
      points: points(N),
      distance: 43000,
    }
    const asObjects = JSON.stringify(rec).length
    const packed = JSON.stringify(packRun(rec)).length
    console.log(
      `60k points: objects ${(asObjects / 1e6).toFixed(2)} MB -> packed ${(packed / 1e6).toFixed(2)} MB`
    )
    expect(packed).toBeLessThan(asObjects * 0.6)
    expect(packed).toBeLessThan(4_000_000)
  })

  it('round-trips through save/load (positions kept to ~1 cm)', () => {
    const pts = points(2000)
    saveActiveRun({
      startedAt: new Date().toISOString(),
      clientRunId: 'rt',
      points: pts,
      distance: 1,
    })
    flushActiveRun()
    const back = loadActiveRun()
    expect(back.points).toHaveLength(2000)
    expect(Math.abs(back.points[1999].lat - pts[1999].lat)).toBeLessThan(1e-7)
    expect(back.points[1999].timestamp).toBe(pts[1999].timestamp)
  })

  it('a record with unknown point fields is stored untouched', () => {
    const rec = { points: [{ lat: 1, lng: 2, extra: 'x' }] }
    expect(packRun(rec)).toBe(rec)
  })

  it('rewrites slow down as the run grows, and are capped', () => {
    expect(slowdownMs({ points: new Array(100) }, 0.3, 20_000)).toBe(0)
    const big = { points: { length: N } }
    expect(slowdownMs(big, 0.3, 20_000)).toBeCloseTo(16_500, -2)
    expect(slowdownMs({ points: { length: 10_000_000 } }, 0.3, 20_000)).toBe(
      20_000
    )
    vi.restoreAllMocks()
  })
})
