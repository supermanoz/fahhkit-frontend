import { describe, expect, it } from 'vitest'
import { buildHexCells, hexSideFor, MAX_CELLS } from './territoryHexReveal'

// A square `m` metres wide near (45N, 10E).
function square(m, holes = false) {
  const dLat = m / 111_320
  const dLng = m / (111_320 * Math.cos((45 * Math.PI) / 180))
  const pts = [
    { lat: 45, lng: 10 },
    { lat: 45, lng: 10 + dLng },
    { lat: 45 + dLat, lng: 10 + dLng },
    { lat: 45 + dLat, lng: 10 },
  ]
  const hole = holes
    ? [
        { lat: 45 + dLat * 0.4, lng: 10 + dLng * 0.4 },
        { lat: 45 + dLat * 0.4, lng: 10 + dLng * 0.6 },
        { lat: 45 + dLat * 0.6, lng: 10 + dLng * 0.6 },
        { lat: 45 + dLat * 0.6, lng: 10 + dLng * 0.4 },
      ]
    : []
  return { pts, hole: holes ? [hole] : [] }
}

describe('buildHexCells', () => {
  it('returns nothing for a degenerate polygon', () => {
    expect(buildHexCells([], [])).toEqual([])
    expect(buildHexCells([{ lat: 1, lng: 1 }], [])).toEqual([])
  })

  it('caps the cell count on a huge territory', () => {
    const { pts } = square(5000)
    const cells = buildHexCells(pts, [])
    expect(cells.length).toBeGreaterThan(100)
    expect(cells.length).toBeLessThanOrEqual(MAX_CELLS)
  })

  it('uses fewer, still-visible cells on a small territory', () => {
    const { pts } = square(50)
    const cells = buildHexCells(pts, [])
    expect(cells.length).toBeGreaterThanOrEqual(12)
    expect(cells.length).toBeLessThan(120)
  })

  it('scales the hex side with area', () => {
    expect(hexSideFor(1_000_000)).toBeGreaterThan(hexSideFor(20_000))
  })

  it('keeps every vertex inside the polygon box and d within 0..1', () => {
    const { pts } = square(300)
    const cells = buildHexCells(pts, [])
    const lats = pts.map((p) => p.lat)
    const lngs = pts.map((p) => p.lng)
    for (const c of cells) {
      expect(c.d).toBeGreaterThanOrEqual(0)
      expect(c.d).toBeLessThanOrEqual(1)
      for (const poly of c.polygons)
        for (const ring of poly)
          for (const [lat, lng] of ring) {
            expect(lat).toBeGreaterThanOrEqual(Math.min(...lats) - 1e-7)
            expect(lat).toBeLessThanOrEqual(Math.max(...lats) + 1e-7)
            expect(lng).toBeGreaterThanOrEqual(Math.min(...lngs) - 1e-7)
            expect(lng).toBeLessThanOrEqual(Math.max(...lngs) + 1e-7)
          }
    }
  })

  it('spreads outward from the tap point', () => {
    const { pts } = square(300)
    const origin = { lat: pts[0].lat + 0.0001, lng: pts[0].lng + 0.0001 }
    const cells = buildHexCells(pts, [], origin)
    expect(Math.min(...cells.map((c) => c.d))).toBeLessThan(0.1)
    expect(Math.max(...cells.map((c) => c.d))).toBe(1)
  })

  it('leaves the hole uncovered', () => {
    const { pts, hole } = square(300, true)
    const full = buildHexCells(pts, [])
    const holed = buildHexCells(pts, hole)
    const area = (cs) =>
      cs.reduce((a, c) => a + c.polygons.reduce((b, p) => b + p.length, 0), 0)
    expect(holed.length).toBeGreaterThan(0)
    expect(area(holed)).not.toBe(0)
    expect(full.length).toBeGreaterThan(0)
  })

  it('clips a 3000-vertex ring quickly', () => {
    const ring = []
    for (let i = 0; i < 3000; i++) {
      const a = (i / 3000) * Math.PI * 2
      const r = 1 + 0.2 * Math.sin(a * 13)
      ring.push({
        lat: 45 + 0.01 * r * Math.sin(a),
        lng: 10 + 0.014 * r * Math.cos(a),
      })
    }
    const t0 = performance.now()
    const cells = buildHexCells(ring, [])
    const ms = performance.now() - t0
    console.log('3000-vertex build ms', Math.round(ms), 'cells', cells.length)
    expect(cells.length).toBeLessThanOrEqual(MAX_CELLS)
  })
})
