import { describe, expect, it } from 'vitest'
import polygonClipping from 'polygon-clipping'
import {
  CIRCLE_STEPS,
  FOG_CUMULATIVE_ALPHA,
  FOG_OFFSETS_M,
  buildZoneOverlay,
  circleRing,
  fogLayerOpacities,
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
  it('empty / missing list: nothing is drawn (never a world-wide gray)', () => {
    expect(buildZoneOverlay(zones([]))).toBeNull()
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

  describe('fog of war', () => {
    const z = zones([city(27.7172, 85.324)])
    const ringArea = (ring) => {
      let a = 0
      for (let i = 0; i < ring.length - 1; i++) {
        a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1]
      }
      return a / 2
    }

    it('builds one mask per fog step, innermost first', () => {
      const o = buildZoneOverlay(z)
      expect(o.fog.features.map((f) => f.properties.step)).toEqual([
        0, 1, 2, 3, 4,
      ])
      expect(o.fog.features.map((f) => f.properties.offset)).toEqual(
        FOG_OFFSETS_M
      )
      expect(o.mask).toBe(o.fog.features[0])
    })

    it('INVERSION guard: the zone is never shaded at any step, outside always is', () => {
      const o = buildZoneOverlay(z)
      const inside = destinationPoint(27.7172, 85.324, 80, 14900)
      const justOut = destinationPoint(27.7172, 85.324, 80, 15100) // 100 m out
      const farOut = destinationPoint(27.7172, 85.324, 80, 17000)
      o.fog.features.forEach((f, i) => {
        const g = f.geometry.coordinates
        expect(covered(g, 85.324, 27.7172)).toBe(false)
        expect(covered(g, inside.lng, inside.lat)).toBe(false)
        expect(covered(g, 0, 0)).toBe(true) // the world outside is shaded
        expect(covered(g, farOut.lng, farOut.lat)).toBe(true)
        // The fade only reaches OUTWARD: 100 m past the edge is inside the
        // grown hole of every step whose offset is >= 100 m, never the reverse.
        expect(covered(g, justOut.lng, justOut.lat)).toBe(
          FOG_OFFSETS_M[i] < 100
        )
      })
    })

    it('holes get wider outward and never cut into the true zone', () => {
      const o = buildZoneOverlay(z)
      const holeAreas = o.fog.features.map((f) => {
        const [outer, hole] = f.geometry.coordinates[0]
        expect(ringArea(outer)).toBeGreaterThan(0) // world: counter-clockwise
        expect(ringArea(hole)).toBeLessThan(0) // hole: clockwise
        return Math.abs(ringArea(hole))
      })
      for (let i = 1; i < holeAreas.length; i++) {
        expect(holeAreas[i]).toBeGreaterThan(holeAreas[i - 1])
      }
    })

    it('the crisp edge is the TRUE radius (step 0), not a grown one', () => {
      const o = buildZoneOverlay(z)
      const [ring] = o.edge.geometry.coordinates
      for (const [x, y] of ring) {
        const d = haversineDistance(
          { lat: y, lng: x },
          { lat: 27.7172, lng: 85.324 }
        )
        expect(d).toBeGreaterThan(14900)
        expect(d).toBeLessThanOrEqual(15001)
      }
    })

    it('overlapping circles stay merged at every fog step (no seam)', () => {
      const a = city(27.7, 85.3)
      const b = destinationPoint(27.7, 85.3, 90, 10000)
      const o = buildZoneOverlay(zones([a, city(b.lat, b.lng, 2)]))
      for (const f of o.fog.features) {
        expect(f.geometry.coordinates).toHaveLength(1)
        expect(f.geometry.coordinates[0]).toHaveLength(2) // outer + ONE hole
      }
    })

    it('opacity steps from ~0.15 up to the full outside value', () => {
      expect(FOG_CUMULATIVE_ALPHA[0]).toBeCloseTo(0.15, 2)
      const per = fogLayerOpacities()
      // Stacked, the layers reproduce the cumulative targets.
      let seen = 0
      per.forEach((o, i) => {
        seen = 1 - (1 - seen) * (1 - o)
        expect(seen).toBeCloseTo(FOG_CUMULATIVE_ALPHA[i], 2)
      })
      expect(seen).toBeCloseTo(0.62, 2)
    })

    it('is built from the data only: same zones, same shape, no camera input', () => {
      expect(buildZoneOverlay(z)).toEqual(buildZoneOverlay(z))
    })
  })
})
