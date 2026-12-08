import polygonClipping from 'polygon-clipping'
import { destinationPoint, hasZones } from './territoryZone'

// Geometry for the "fog of war" over everything OUTSIDE the rolled-out zone.
// Pure and cheap - callers build it once per zones update, never per frame.
//
// The zone itself stays the exact server rule (circle of matchRadiusMeters
// around each city). The fog is a stack of FOG_OFFSETS_M.length masks: mask i
// is "the world minus the zone grown OUTWARD by FOG_OFFSETS_M[i]". Offset 0
// is the true edge, so nothing inside the real radius is ever shaded; the
// later masks start further out, so stacked they fade the gray in softly.
//
// Overlapping circles are MERGED (polygon union) before the hole is cut, at
// every offset, so the holes never overlap and the overlap has no seam.

export const CIRCLE_STEPS = 64
// Web-mercator's latitude limit - the world polygon stops there so the fill
// never runs off the map at any zoom.
const MAX_LAT = 85.0511
const WORLD = [
  [
    [-180, -MAX_LAT],
    [180, -MAX_LAT],
    [180, MAX_LAT],
    [-180, MAX_LAT],
    [-180, -MAX_LAT],
  ],
]

// How far past the true radius each mask's hole reaches (metres), and the
// TOTAL gray you see once you are beyond that mask (cumulative, 0..1). The
// last entry is the full outside value.
export const FOG_OFFSETS_M = [0, 250, 500, 800, 1200]
export const FOG_CUMULATIVE_ALPHA = [0.15, 0.28, 0.4, 0.52, 0.62]

// The masks are drawn on top of each other, so each layer's own opacity is
// what is left to add: 1-(1-a)(1-o) = cumulative. -> one opacity per layer.
export function fogLayerOpacities(cumulative = FOG_CUMULATIVE_ALPHA) {
  return cumulative.map((total, i) => {
    const before = i === 0 ? 0 : cumulative[i - 1]
    return Math.round((1 - (1 - total) / (1 - before)) * 1000) / 1000
  })
}

// One closed [lng, lat] ring of `steps` points, `radius` metres around the
// centre. Longitudes are unwrapped (continuous), so a circle over the
// antimeridian may run past +-180 - see wrapCopies.
export function circleRing(lat, lng, radius, steps = CIRCLE_STEPS) {
  const ring = []
  let prev = lng
  for (let i = 0; i < steps; i++) {
    const p = destinationPoint(lat, lng, (360 * i) / steps, radius)
    let x = p.lng
    while (x - prev > 180) x -= 360
    while (x - prev < -180) x += 360
    prev = x
    ring.push([x, Math.max(-MAX_LAT, Math.min(MAX_LAT, p.lat))])
  }
  ring.push(ring[0])
  return ring
}

// A circle crossing +-180 also appears 360 degrees over, so after clipping to
// the world it shows up on both sides of the seam.
function wrapCopies(ring) {
  const xs = ring.map((p) => p[0])
  if (Math.max(...xs) <= 180 && Math.min(...xs) >= -180) return [ring]
  return [-360, 0, 360].map((shift) => ring.map(([x, y]) => [x + shift, y]))
}

// The merged zone, grown by `offset` metres, clipped to the world.
function grownZone(cities, radius, offset, steps) {
  const circles = []
  for (const c of cities) {
    const ring = circleRing(c.latitude, c.longitude, radius + offset, steps)
    for (const copy of wrapCopies(ring)) circles.push([copy])
  }
  return polygonClipping.intersection(polygonClipping.union(...circles), WORLD)
}

// -> null (no usable zones: draw NOTHING, never a world-wide gray) or
//    {
//      fog:  FeatureCollection - one MultiPolygon Feature per fog mask, with
//            properties { step, offset } (world minus the grown zone),
//      mask: the step-0 Feature (world minus the TRUE zone),
//      edge: Feature<MultiLineString> - the zone's true boundary,
//    }
export function buildZoneOverlay(zones, steps = CIRCLE_STEPS) {
  if (!hasZones(zones)) return null
  const cities = zones.cities.filter(
    (c) => Number.isFinite(c?.latitude) && Number.isFinite(c?.longitude)
  )
  if (cities.length === 0) return null

  const fog = []
  let edgeRings = null
  for (let i = 0; i < FOG_OFFSETS_M.length; i++) {
    const offset = FOG_OFFSETS_M[i]
    const zone = grownZone(cities, zones.matchRadiusMeters, offset, steps)
    if (zone.length === 0) return null
    if (i === 0) edgeRings = zone.flatMap((polygon) => polygon)
    fog.push({
      type: 'Feature',
      properties: { step: i, offset },
      geometry: {
        type: 'MultiPolygon',
        coordinates: polygonClipping.difference(WORLD, zone),
      },
    })
  }

  return {
    fog: { type: 'FeatureCollection', features: fog },
    mask: fog[0],
    edge: {
      type: 'Feature',
      properties: {},
      geometry: { type: 'MultiLineString', coordinates: edgeRings },
    },
  }
}
