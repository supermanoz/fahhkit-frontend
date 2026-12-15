import { describe, it, expect } from 'vitest'
import { scanNested, nestedRings } from './territoryPicker'
import { dedupeRings, drawPolygons, ringCoveredBy } from './parcelGeometry'
import {
  buildHexCells,
  buildRevealCells,
  cellBudgets,
  clearRevealCache,
} from './territoryHexReveal'

const LAT = 27.66
const LNG = 85.3
const M = 111320
const mLng = M * Math.cos((LAT * Math.PI) / 180)
const sq = (x0, y0, x1, y1) =>
  [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ].map(([x, y]) => ({ lat: LAT + y / M, lng: LNG + x / mLng }))
const parcel = (id, points, holes = [], extra = {}) => ({
  id,
  sourceIds: [id],
  points,
  holes,
  ...extra,
})

// even-odd: filled iff an odd number of rings contain the point
const inRing = (p, ring) => {
  let ins = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]
    const b = ring[j]
    if (
      a.lat > p.lat !== b.lat > p.lat &&
      p.lng < ((b.lng - a.lng) * (p.lat - a.lat)) / (b.lat - a.lat) + a.lng
    )
      ins = !ins
  }
  return ins
}
const filled = (p, rings) => rings.filter((r) => inRing(p, r)).length % 2 === 1

describe('nested scan does not duplicate an existing hole', () => {
  const inner = sq(400, 400, 600, 600)
  const outer = sq(0, 0, 1000, 1000)
  const centre = { lat: LAT + 500 / M, lng: LNG + 500 / mLng }

  it('adds nothing when the hole is already cut (same ring)', () => {
    const big = parcel('A', outer, [inner])
    const scan = scanNested(big, [big, parcel('B', inner)])
    expect(scan.added).toBe(0)
    expect(scan.skipped).toBe(1)
  })

  it('adds nothing for a hole that differs by < 1e-7 deg, rotated/reversed', () => {
    const wobble = inner.map((p) => ({
      lat: p.lat + 5e-8,
      lng: p.lng - 5e-8,
    }))
    const reversed = [...inner].reverse()
    const rotated = [...reversed.slice(1), reversed[0]]
    const big = parcel('A', outer, [wobble])
    expect(scanNested(big, [parcel('B', rotated)]).added).toBe(0)
  })

  it('the final fill keeps the inner parcel EMPTY (even-odd)', () => {
    const big = parcel('A', outer, [inner])
    const pieces = scanNested(big, [parcel('B', inner)]).polygons
    const rings = [pieces[0].outer, ...pieces[0].holes]
    expect(filled(centre, rings)).toBe(false)
    // the old rule stacked a second identical ring: even-odd filled it again
    expect(filled(centre, [...rings, inner])).toBe(true)
  })

  it('still cuts out a parcel that has NO hole (legacy overlap)', () => {
    const big = parcel('A', outer)
    const scan = scanNested(big, [parcel('B', inner)])
    expect(scan.added).toBe(1)
    expect(nestedRings(big, [parcel('B', inner)])).toHaveLength(1)
  })

  it('does not stack two identical nested parcels', () => {
    const big = parcel('A', outer)
    const scan = scanNested(big, [parcel('B', inner), parcel('C', inner)])
    expect(scan.added).toBe(1)
  })
})

describe('ring helpers', () => {
  it('dedupeRings drops coincident rings in any start/direction', () => {
    const a = sq(0, 0, 10, 10)
    const b = [...a].reverse()
    const c = [...a.slice(2), ...a.slice(0, 2)]
    expect(dedupeRings([a, b, c, sq(20, 20, 30, 30)])).toHaveLength(2)
  })
  it('dedupeRings accepts [lng,lat] rings', () => {
    const a = sq(0, 0, 10, 10).map((p) => [p.lng, p.lat])
    expect(dedupeRings([a, [...a].reverse()])).toHaveLength(1)
  })
  it('ringCoveredBy is an area test', () => {
    const hole = sq(0, 0, 100, 100)
    expect(ringCoveredBy(sq(1, 1, 99, 99), [hole])).toBe(true)
    expect(ringCoveredBy(sq(50, 50, 150, 150), [hole])).toBe(false)
  })
  it('drawPolygons removes coincident holes from the data', () => {
    const h = sq(10, 10, 20, 20)
    const out = drawPolygons(parcel('A', sq(0, 0, 100, 100), [h, [...h]]))
    expect(out[0].holes).toHaveLength(1)
  })
})

describe('hex region = outer minus each hole', () => {
  const outer = sq(0, 0, 1000, 1000)
  it('survives duplicate, touching and overlapping holes (no throw)', () => {
    const h1 = sq(300, 300, 500, 500)
    const holes = [
      h1,
      [...h1], // duplicate
      sq(500, 300, 700, 500), // touches h1
      sq(400, 400, 600, 600), // overlaps both
    ]
    const cells = buildHexCells(outer, holes, null, { maxCells: 120 })
    expect(cells.length).toBeGreaterThan(20)
    // no cell polygon covers the middle of a hole
    for (const probe of [
      { lat: LAT + 400 / M, lng: LNG + 400 / mLng },
      { lat: LAT + 450 / M, lng: LNG + 600 / mLng },
    ]) {
      const hit = cells.some((c) =>
        c.polygons.some((poly) =>
          inRing(
            probe,
            poly[0].map(([lat, lng]) => ({ lat, lng }))
          )
        )
      )
      expect(hit).toBe(false)
    }
  })

  it('handles 12 holes', () => {
    const holes = Array.from({ length: 12 }, (_, i) =>
      sq(50 + i * 70, 400, 90 + i * 70, 440)
    )
    expect(() => buildHexCells(outer, holes)).not.toThrow()
  })
})

describe('reveal cells: budget + cache', () => {
  it('splits ONE budget across pieces by area (not 300 per piece)', () => {
    const pieces = Array.from({ length: 8 }, (_, i) => ({
      outer: sq(i * 1200, 0, i * 1200 + 1000, 1000),
      holes: [],
    }))
    const budgets = cellBudgets(pieces)
    expect(budgets.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(310)
    clearRevealCache()
    const r = buildRevealCells(pieces)
    expect(r.cells.length).toBeLessThanOrEqual(420)
    expect(r.failed).toEqual([])
  })
  it('caches by geometry', () => {
    clearRevealCache()
    const pieces = [{ outer: sq(0, 0, 500, 500), holes: [] }]
    const a = buildRevealCells(pieces)
    const b = buildRevealCells([{ outer: sq(0, 0, 500, 500), holes: [] }])
    expect(a.cached).toBe(false)
    expect(b.cached).toBe(true)
    expect(b.cells).toBe(a.cells)
  })
})
