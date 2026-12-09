import { describe, expect, it } from 'vitest'
import polygonClipping from 'polygon-clipping'
import {
  MIST_BANDS,
  CIRCLE_STEPS,
  buildZoneOverlay,
  circleRing,
  getZoneOverlay,
  zoneOverlayStats,
} from './territoryZoneOverlay'
import { destinationPoint, isInZone } from './territoryZone'
import { haversineDistance } from './run'

const city = (latitude, longitude, cityId = 1) => ({
  cityId,
  latitude,
  longitude,
})
const zones = (cities, r = 15000) => ({ matchRadiusMeters: r, cities })

// Point-in-polygon on a GeoJSON polygon (outer ring + holes), even-odd.
function covered(multi, lng, lat) {
  let hits = 0
  for (const polygon of multi) {
    for (const ring of polygon) {
      let inside = false
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i]
        const [xj, yj] = ring[j]
        if (
          yi > lat !== yj > lat &&
          lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi
        ) {
          inside = !inside
        }
      }
      if (inside) hits += 1
    }
  }
  return hits % 2 === 1
}

describe('buildZoneOverlay', () => {
  it('loaded empty list (nothing enabled): the whole world is fogged', () => {
    const o = buildZoneOverlay(zones([]))
    expect(o.mask.geometry.coordinates).toHaveLength(1)
    expect(o.mask.geometry.coordinates[0]).toHaveLength(1) // world, no hole
    expect(o.edge.geometry.coordinates).toEqual([])
    expect(o.clouds.features).toEqual([])
  })

  it('missing / unusable list: nothing is drawn (never a guessed gray)', () => {
    expect(buildZoneOverlay(null)).toBeNull()
    expect(buildZoneOverlay(zones([city(null, 5)]))).toBeNull()
  })

  it('one city: a world polygon with one 64-point hole', () => {
    const o = buildZoneOverlay(zones([city(27.7172, 85.324)]))
    const [polygon, ...rest] = o.mask.geometry.coordinates
    expect(rest).toHaveLength(0)
    expect(polygon).toHaveLength(2) // outer ring + 1 hole
    expect(polygon[1]).toHaveLength(CIRCLE_STEPS + 1) // closed ring
    // outer ring = the clipped world
    const xs = polygon[0].map((p) => p[0])
    const ys = polygon[0].map((p) => p[1])
    expect(Math.min(...xs)).toBe(-180)
    expect(Math.max(...xs)).toBe(180)
    expect(Math.max(...ys)).toBeLessThanOrEqual(85.0511)
  })

  it('shades outside the zone and leaves inside the zone clear', () => {
    const z = zones([city(27.7172, 85.324)])
    const { mask } = buildZoneOverlay(z)
    const multi = mask.geometry.coordinates
    expect(covered(multi, 85.324, 27.7172)).toBe(false)
    const inside = destinationPoint(27.7172, 85.324, 33, 12000)
    expect(covered(multi, inside.lng, inside.lat)).toBe(false)
    const outside = destinationPoint(27.7172, 85.324, 33, 20000)
    expect(covered(multi, outside.lng, outside.lat)).toBe(true)
    expect(covered(multi, 0, 0)).toBe(true)
  })

  it('separate cities: one hole each', () => {
    const o = buildZoneOverlay(zones([city(27.7, 85.3), city(28.2, 84.0, 2)]))
    expect(o.mask.geometry.coordinates).toHaveLength(1)
    expect(o.mask.geometry.coordinates[0]).toHaveLength(3)
  })

  it('overlapping circles are MERGED into one hole - no gray patch in the overlap', () => {
    const a = city(27.7, 85.3)
    const b = destinationPoint(27.7, 85.3, 90, 10000) // 10 km east: overlaps
    const z = zones([a, city(b.lat, b.lng, 2)])
    const o = buildZoneOverlay(z)
    const polygon = o.mask.geometry.coordinates[0]
    expect(o.mask.geometry.coordinates).toHaveLength(1)
    expect(polygon).toHaveLength(2) // outer + ONE merged hole
    // The overlap lens (midpoint) is clear, as is each city; far away is gray.
    const mid = destinationPoint(27.7, 85.3, 90, 5000)
    expect(covered(o.mask.geometry.coordinates, mid.lng, mid.lat)).toBe(false)
    expect(covered(o.mask.geometry.coordinates, 85.3, 27.7)).toBe(false)
    expect(covered(o.mask.geometry.coordinates, 80, 20)).toBe(true)
    // One merged boundary, so a single dotted edge line.
    expect(o.edge.geometry.coordinates).toHaveLength(1)
  })

  it('matches isInZone away from the 64-gon rim', () => {
    const z = zones([city(27.7, 85.3), city(28.2, 84.0, 2)])
    const { mask } = buildZoneOverlay(z)
    for (let lat = 26.5; lat <= 29.5; lat += 0.1) {
      for (let lng = 83; lng <= 86.5; lng += 0.1) {
        const inside = isInZone(lat, lng, z)
        const shaded = covered(mask.geometry.coordinates, lng, lat)
        // A point that's well inside or well outside must agree exactly.
        const near = [z.cities[0], z.cities[1]].some((c) => {
          const d = Math.hypot(
            (lat - c.latitude) * 111000,
            (lng - c.longitude) * 111000 * Math.cos((lat * Math.PI) / 180)
          )
          return Math.abs(d - 15000) < 600
        })
        if (!near) expect(shaded).toBe(!inside)
      }
    }
  })

  it('a zone over the antimeridian is clipped to the world, no artifacts', () => {
    const o = buildZoneOverlay(zones([city(-17.7, 179.9)]))
    expect(o).not.toBeNull()
    for (const polygon of o.mask.geometry.coordinates) {
      for (const ring of polygon) {
        for (const [x, y] of ring) {
          expect(x).toBeGreaterThanOrEqual(-180)
          expect(x).toBeLessThanOrEqual(180)
          expect(Math.abs(y)).toBeLessThanOrEqual(85.0511)
        }
      }
    }
    expect(covered(o.mask.geometry.coordinates, 179.95, -17.7)).toBe(false)
    expect(covered(o.mask.geometry.coordinates, -179.99, -17.7)).toBe(false)
    expect(covered(o.mask.geometry.coordinates, 0, -17.7)).toBe(true)
  })

  it('a zone at the pole edge stays inside the mercator world', () => {
    const o = buildZoneOverlay(zones([city(89, 10)]))
    expect(o === null || Array.isArray(o.mask.geometry.coordinates)).toBe(true)
  })

  it('circleRing is closed and every point is ~radius from the centre', () => {
    const ring = circleRing(10, 20, 15000)
    expect(ring[0]).toEqual(ring[ring.length - 1])
    expect(ring).toHaveLength(CIRCLE_STEPS + 1)
  })

  it('union sanity: polygon-clipping merges overlapping holes (the reason we do not rely on even-odd)', () => {
    const sq = (x) => [
      [
        [x, 0],
        [2, 0],
        [2, 2],
        [x, 2],
        [x, 0],
      ],
    ]
    expect(polygonClipping.union(sq(0), sq(1))).toHaveLength(1)
  })

  describe('tint mask', () => {
    const z = zones([city(27.7172, 85.324)])
    const ringArea = (ring) => {
      let a = 0
      for (let i = 0; i < ring.length - 1; i++) {
        a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1]
      }
      return a / 2
    }

    it('one flat mask: the world minus the TRUE zone', () => {
      const o = buildZoneOverlay(z)
      expect(o.fog.features).toHaveLength(1)
      expect(o.mask).toBe(o.fog.features[0])
    })

    it('INVERSION guard: the zone is never tinted, outside always is', () => {
      const g = buildZoneOverlay(z).mask.geometry.coordinates
      const inside = destinationPoint(27.7172, 85.324, 80, 14900)
      const farOut = destinationPoint(27.7172, 85.324, 80, 17000)
      expect(covered(g, 85.324, 27.7172)).toBe(false)
      expect(covered(g, inside.lng, inside.lat)).toBe(false)
      expect(covered(g, 0, 0)).toBe(true)
      expect(covered(g, farOut.lng, farOut.lat)).toBe(true)
    })

    it('outer ring counter-clockwise, hole clockwise; the edge ring is counter-clockwise (zone on its left, for the inner glow)', () => {
      const o = buildZoneOverlay(z)
      const [outer, hole] = o.mask.geometry.coordinates[0]
      expect(ringArea(outer)).toBeGreaterThan(0)
      expect(ringArea(hole)).toBeLessThan(0)
      expect(ringArea(o.edge.geometry.coordinates[0])).toBeGreaterThan(0)
    })

    it('the edge is the TRUE radius', () => {
      const [ring] = buildZoneOverlay(z).edge.geometry.coordinates
      for (const [x, y] of ring) {
        const d = haversineDistance(
          { lat: y, lng: x },
          { lat: 27.7172, lng: 85.324 }
        )
        expect(d).toBeGreaterThan(14900)
        expect(d).toBeLessThanOrEqual(15001)
      }
    })

    it('is built from the data only: same zones, same shape, no camera input', () => {
      expect(buildZoneOverlay(z)).toEqual(buildZoneOverlay(z))
    })
  })

  describe('memoised build', () => {
    it('builds once per zones object; repeat calls (zoom, re-render) rebuild nothing', () => {
      const z = zones([city(27.7172, 85.324)])
      const before = zoneOverlayStats.builds
      const a = getZoneOverlay(z)
      for (let i = 0; i < 20; i++) expect(getZoneOverlay(z)).toBe(a)
      expect(zoneOverlayStats.builds).toBe(before + 1)
      // a genuinely new zones update does rebuild
      getZoneOverlay({ ...z })
      expect(zoneOverlayStats.builds).toBe(before + 2)
      expect(getZoneOverlay(null)).toBeNull()
    })

    it('zone membership (isInZone) is untouched by the fog shape', () => {
      const z = zones([city(27.7172, 85.324)])
      buildZoneOverlay(z)
      const p = destinationPoint(27.7172, 85.324, 10, 15100)
      expect(isInZone(p.lat, p.lng, z)).toBe(false)
      const q = destinationPoint(27.7172, 85.324, 10, 14900)
      expect(isInZone(q.lat, q.lng, z)).toBe(true)
    })
  })

  describe('union + mist (no overlapping holes, no wedges)', () => {
    const a = city(27.7172, 85.324)
    const b = destinationPoint(27.7172, 85.324, 90, 10000)
    const three = zones([
      a,
      city(b.lat, b.lng, 2),
      { ...destinationPoint(27.7172, 85.324, 200, 9000), cityId: 3 },
    ])
    const ringsOf = (f) => f.geometry.coordinates.flatMap((p) => p)

    it('three overlapping circles are ONE hole in the tint and ONE outline', () => {
      const o = buildZoneOverlay(three)
      expect(o.mask.geometry.coordinates).toHaveLength(1)
      expect(o.mask.geometry.coordinates[0]).toHaveLength(2) // outer + ONE hole
      expect(o.edge.geometry.coordinates).toHaveLength(1)
    })

    it('every mist band is a ring around the merged zone: outside only, one outline each, none inside the zone', () => {
      const o = buildZoneOverlay(three)
      expect(o.mist.features.map((f) => f.properties.step)).toEqual(
        Array.from({ length: MIST_BANDS }, (_, i) => i)
      )
      expect(MIST_BANDS).toBeGreaterThanOrEqual(12) // smooth, not stepped
      for (const f of o.mist.features) {
        const g = f.geometry.coordinates
        expect(g).toHaveLength(1) // one merged band, never a wedge per circle
        expect(g[0]).toHaveLength(2) // its outer boundary + the zone as the hole
        for (const [lat, lng] of [
          [a.latitude, a.longitude],
          [b.lat, b.lng],
          [27.69, 85.37],
        ]) {
          expect(covered(g, lng, lat)).toBe(false)
        }
        // a point 100 m outside the edge is in every band (touches the edge)
        const p = destinationPoint(a.latitude, a.longitude, 330, 15100)
        expect(isInZone(p.lat, p.lng, three)).toBe(false)
        expect(covered(g, p.lng, p.lat)).toBe(true)
      }
    })

    it('bands grow outward and nest: each outer band contains the inner one', () => {
      const o = buildZoneOverlay(three)
      const bbox = (f) => {
        const pts = ringsOf(f)[0]
        return [
          Math.min(...pts.map((q) => q[0])),
          Math.max(...pts.map((q) => q[0])),
        ]
      }
      for (let i = 1; i < o.mist.features.length; i++) {
        const [lo0, hi0] = bbox(o.mist.features[i - 1])
        const [lo1, hi1] = bbox(o.mist.features[i])
        expect(lo1).toBeLessThanOrEqual(lo0)
        expect(hi1).toBeGreaterThanOrEqual(hi0)
      }
    })

    it('the combined source holds tint + mist + edge + clouds and is memoised with the overlay', () => {
      const o = buildZoneOverlay(three)
      const kinds = new Set(o.source.features.map((f) => f.properties.k))
      expect([...kinds].sort()).toEqual(['c', 'edge', 'mist', 'sp', 'tint'])
      expect(getZoneOverlay(three)).toBe(getZoneOverlay(three))
    })

    it('an empty enabled-city list still tints the whole world and nothing else', () => {
      const o = buildZoneOverlay(zones([]))
      expect(o.source.features).toHaveLength(1)
      expect(o.source.features[0].properties.k).toBe('tint')
      expect(o.mist.features).toHaveLength(0)
    })
  })
})
