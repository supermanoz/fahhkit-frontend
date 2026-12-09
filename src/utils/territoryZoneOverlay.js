import polygonClipping from 'polygon-clipping'
import { destinationPoint, hasZones } from './territoryZone'
import { buildCloudField } from './cloudField'

// Geometry for the cartoon "not rolled out" shade over everything OUTSIDE the
// rolled-out zone. Pure and cheap - callers build it once per zones update
// (getZoneOverlay memoises), never per frame and never from a camera handler.
//
// The zone itself stays the exact server rule (circle of matchRadiusMeters
// around each city). The tint is ONE mask: the world minus the TRUE zone, so
// nothing inside the real radius is ever shaded. Overlapping circles are
// MERGED (polygon union) before the hole is cut, so the overlap has no seam.
// The cloud sprites (cloudField.js) are visual only and sit outside it.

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

// The merged zone: every city's circle UNIONED into one geometry (never
// overlapping holes), clipped to the world. `grow` metres of extra radius give
// the same merged shape pushed outward - rounded, with no self-intersection at
// the seams where two circles meet (unlike a line-offset of the outline, which
// cuts straight wedges there).
function trueZone(cities, radius, steps, grow = 0) {
  const circles = []
  for (const c of cities) {
    const ring = circleRing(c.latitude, c.longitude, radius + grow, steps)
    for (const copy of wrapCopies(ring)) circles.push([copy])
  }
  return polygonClipping.intersection(polygonClipping.union(...circles), WORLD)
}

// The mist: MIST_BANDS stacked bands between the true edge and the zone grown
// outward by up to MIST_WIDTH_FRACTION of the zone radius, each at low opacity,
// so the shade is densest at the edge (no gap) and fades smoothly outward.
// They only ever lie OUTSIDE the zone.
export const MIST_BANDS = 14
export const MIST_WIDTH_FRACTION = 0.25
export const MIST_BAND_OPACITY = 0.055

const tintFeature = (coordinates) => ({
  type: 'Feature',
  properties: { step: 0, k: 'tint' },
  geometry: { type: 'MultiPolygon', coordinates },
})
const edgeFeature = (coordinates) => ({
  type: 'Feature',
  properties: { k: 'edge' },
  geometry: { type: 'MultiLineString', coordinates },
})

// The server answered "no city is enabled": a loaded list with a valid radius
// and cities: []. That is an ANSWER (everything is not rolled out), unlike
// null / a malformed list, which are UNKNOWN and draw nothing.
function isEmptyZoneList(zones) {
  return (
    Boolean(zones) &&
    Number.isFinite(zones.matchRadiusMeters) &&
    zones.matchRadiusMeters > 0 &&
    Array.isArray(zones.cities) &&
    zones.cities.length === 0
  )
}

// Whole world under the tint: no hole, no zone edge, no cloud bank (clouds
// ring a zone, there is none), no lock labels.
function buildAllFogOverlay(emptyZones) {
  const mask = tintFeature([WORLD])
  const none = { type: 'FeatureCollection', features: [] }
  return {
    fog: { type: 'FeatureCollection', features: [mask] },
    mask,
    mist: none,
    edge: edgeFeature([]),
    clouds: none,
    locks: none,
    source: { type: 'FeatureCollection', features: [mask] },
    zones: emptyZones,
  }
}

// -> null (no usable zones: draw NOTHING, never a world-wide tint) or
//    {
//      fog:    FeatureCollection - the one tint Feature (MultiPolygon, world
//              minus the true zone),
//      mask:   that same Feature,
//      mist:   FeatureCollection - MIST_BANDS outside-only bands (the zone grown
//              by up to 25% of its radius, minus the zone), { k, step, op },
//      edge:   Feature<MultiLineString> - the zone's true boundary,
//      clouds: FeatureCollection of cloud / sparkle points (cloudField.js),
//      locks:  FeatureCollection of the one "Not rolled out yet" badge point,
//      source: FeatureCollection - tint + mist + edge + clouds in ONE list,
//              the single GeoJSON source the map layers filter by `k`,
//    }
export function buildZoneOverlay(zones, steps = CIRCLE_STEPS) {
  if (isEmptyZoneList(zones)) return buildAllFogOverlay(zones)
  if (!hasZones(zones)) return null
  const cities = zones.cities.filter(
    (c) => Number.isFinite(c?.latitude) && Number.isFinite(c?.longitude)
  )
  if (cities.length === 0) return null

  const zone = trueZone(cities, zones.matchRadiusMeters, steps)
  if (zone.length === 0) return null
  const mask = tintFeature(polygonClipping.difference(WORLD, zone))
  const mist = Array.from({ length: MIST_BANDS }, (_, step) => ({
    type: 'Feature',
    properties: { k: 'mist', step, op: MIST_BAND_OPACITY },
    geometry: {
      type: 'MultiPolygon',
      coordinates: polygonClipping.difference(
        trueZone(
          cities,
          zones.matchRadiusMeters,
          steps,
          (zones.matchRadiusMeters * MIST_WIDTH_FRACTION * (step + 1)) /
            MIST_BANDS
        ),
        zone
      ),
    },
  }))
  const edge = edgeFeature(zone.flatMap((polygon) => polygon))
  const { clouds, locks } = buildCloudField(zones, cities, zone)
  return {
    fog: { type: 'FeatureCollection', features: [mask] },
    mask,
    mist: { type: 'FeatureCollection', features: mist },
    edge,
    clouds,
    locks,
    source: {
      type: 'FeatureCollection',
      features: [mask, ...mist, edge, ...clouds.features],
    },
    // the zones themselves: the cloud fill (cloudFill.js) is built from them
    zones,
  }
}

// Memoised per `zones` object (the store keeps the same object across a 304):
// the overlay is built once per zones update, never from a camera/zoom
// handler. `zoneOverlayStats.builds` counts real builds (tests, and a cheap
// way to confirm on a device that a zoom gesture builds nothing).
const overlayCache = new WeakMap()
export const zoneOverlayStats = { builds: 0 }
export function getZoneOverlay(zones) {
  if (!zones || typeof zones !== 'object') return null
  if (overlayCache.has(zones)) return overlayCache.get(zones)
  zoneOverlayStats.builds += 1
  const overlay = buildZoneOverlay(zones)
  overlayCache.set(zones, overlay)
  return overlay
}
