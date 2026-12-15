import { describe, expect, it } from 'vitest'
import {
  geometryKind,
  parsePolygons,
  repairPolygons,
  ringSelfIntersects,
} from './parcelGeometry'
import { toDisplayParcel } from './territoryGame'
import { buildPickIndex, pickTerritories } from './territoryPicker'
import { focusShapeOf } from './focusShape'

const sq = (x, y, s) => [
  [x, y],
  [x + s, y],
  [x + s, y + s],
  [x, y + s],
  [x, y],
]
const POLY = [sq(0, 0, 10), sq(4, 4, 2)] // outer + hole
const MULTI = [POLY, [sq(20, 0, 4)], [sq(0, 20, 3)]] // 3 pieces

describe('parcelGeometry', () => {
  it('tells Polygon from MultiPolygon and keeps every piece', () => {
    expect(geometryKind(POLY)).toBe('Polygon')
    expect(geometryKind(MULTI)).toBe('MultiPolygon')
    const polys = parsePolygons(MULTI)
    expect(polys).toHaveLength(3)
    expect(polys[0].holes).toHaveLength(1) // largest first, hole kept
  })

  it('unkinks a bow-tie and leaves a valid shape untouched', () => {
    const bow = [
      [
        [0, 0],
        [10, 10],
        [10, 0],
        [0, 10],
        [0, 0],
      ],
    ]
    const raw = parsePolygons(bow)
    expect(ringSelfIntersects(raw[0].outer)).toBe(true)
    const fixed = repairPolygons(raw)
    expect(fixed.length).toBeGreaterThan(0)
    expect(fixed.every((p) => !ringSelfIntersects(p.outer))).toBe(true)
    const ok = parsePolygons(POLY)
    expect(repairPolygons(ok)).toBe(ok)
  })

  it('toDisplayParcel no longer drops the extra pieces of a MultiPolygon', () => {
    const d = toDisplayParcel(
      { id: 'a', ownerId: 'o', geometry: MULTI, areaSqMeters: 5 },
      'me'
    )
    expect(d.geometryKind).toBe('MultiPolygon')
    expect(d.polygons).toHaveLength(3)
    expect(d.points.length).toBeGreaterThanOrEqual(4)
  })

  it('a tap on a far piece selects the parcel; a plain Polygon is unchanged', () => {
    const d = toDisplayParcel(
      { id: 'a', ownerId: 'o', geometry: MULTI, areaSqMeters: 5 },
      'me'
    )
    const hits = pickTerritories({ lat: 1.5, lng: 21.5 }, buildPickIndex([d]))
    expect(hits.map((h) => h.territory.id)).toEqual(['a'])
    const plain = toDisplayParcel(
      { id: 'p', ownerId: 'o', geometry: POLY, areaSqMeters: 5 },
      'me'
    )
    expect(plain.polygons).toHaveLength(1)
    expect(plain.holes).toHaveLength(1)
  })

  it('focus shape carries every outer ring and hole for fill, outline and hexes', () => {
    const d = toDisplayParcel(
      { id: 'a', ownerId: 'o', geometry: MULTI, areaSqMeters: 5 },
      'me'
    )
    const f = focusShapeOf(d, [d])
    expect(f.parts).toHaveLength(3)
    expect(f.holes).toHaveLength(1)
    expect(f.polygons).toHaveLength(3)
  })
})
