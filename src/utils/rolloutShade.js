import polygonClipping from 'polygon-clipping'
import { destinationPoint, hasZones } from './territoryZone'

// A light grey-black shade over everything OUTSIDE the rolled-out zone, drawn
// as ONE MapLibre fill layer on the base map (no SVG/DOM/canvas, no extra
// WebGL context). Rolled-out ground is a hole in the shade, so it is never
// touched. Same zone rule as utils/territoryZone.js: every point within
// matchRadiusMeters of any listed city centre.

export const SHADE_SOURCE_ID = 'rollout-shade'
export const SHADE_FILL_ID = 'rollout-shade-fill'
export const SHADE_LINE_ID = 'rollout-shade-line'

const CIRCLE_STEPS = 64
// Web-mercator's usable latitude range.
const WORLD_RING = [
  [-180, -85.0511],
  [180, -85.0511],
  [180, 85.0511],
  [-180, 85.0511],
  [-180, -85.0511],
]

// Fully clear at MapLibre zoom 4, full strength from 5 (the world view,
// where a shade is just noise).
const FADE = (full) => ['interpolate', ['linear'], ['zoom'], 4, 0, 5, full]
const FILL_OPACITY = 0.2
const LINE_OPACITY = 0.4

const EMPTY = { type: 'FeatureCollection', features: [] }

function circleRing(lat, lng, meters) {
  const ring = []
  for (let i = 0; i < CIRCLE_STEPS; i++) {
    const p = destinationPoint(lat, lng, (i * 360) / CIRCLE_STEPS, meters)
    ring.push([p.lng, p.lat])
  }
  ring.push(ring[0])
  return ring
}

// Cheap identity for "did the zones actually change?" - the store hands back
// the same object on a 304, but a changed list must rebuild.
export function zonesSignature(zones) {
  if (!hasZones(zones)) return ''
  return `${zones.matchRadiusMeters}|${zones.cities
    .map((c) => `${c.latitude},${c.longitude}`)
    .join(';')}`
}

// -> GeoJSON FeatureCollection: [] when there is nothing to shade, else ONE
// polygon feature: the world rectangle minus the union of every city circle.
// The union comes first so overlapping circles never become overlapping holes
// (disjoint cities still leave one hole each - that is the union's shape).
export function buildShadeGeoJSON(zones) {
  if (!hasZones(zones)) return EMPTY
  const circles = zones.cities
    .filter((c) => Number.isFinite(c.latitude) && Number.isFinite(c.longitude))
    .map((c) => [circleRing(c.latitude, c.longitude, zones.matchRadiusMeters)])
  if (circles.length === 0) return EMPTY
  const union = polygonClipping.union(...circles)
  const shade = polygonClipping.difference([WORLD_RING], union)
  if (!shade.length) return EMPTY
  return {
    type: 'FeatureCollection',
    features: shade.map((coordinates) => ({
      type: 'Feature',
      properties: {},
      geometry: { type: 'Polygon', coordinates },
    })),
  }
}

// Keeps the shade on `glMap` in step with the zones. Every MapLibre call is
// guarded: a failure means "no shade", never a crash.
export function createRolloutShade(glMap) {
  let signature = null // last signature drawn
  let data = EMPTY
  let disposed = false

  const present = () => {
    try {
      return Boolean(glMap.getSource(SHADE_SOURCE_ID))
    } catch {
      return false
    }
  }

  // Adds the source + layers when missing (first draw, or after a style swap
  // wiped them) and fills them with the current data.
  const ensure = () => {
    if (disposed || present()) return
    try {
      glMap.addSource(SHADE_SOURCE_ID, { type: 'geojson', data })
      glMap.addLayer({
        id: SHADE_FILL_ID,
        type: 'fill',
        source: SHADE_SOURCE_ID,
        paint: {
          'fill-color': '#1a1c20',
          'fill-opacity': FADE(FILL_OPACITY),
          'fill-antialias': false,
        },
      })
      glMap.addLayer({
        id: SHADE_LINE_ID,
        type: 'line',
        source: SHADE_SOURCE_ID,
        paint: {
          'line-color': '#c8ccd2',
          'line-width': 1.5,
          'line-opacity': FADE(LINE_OPACITY),
        },
      })
    } catch {
      // Style not ready (or swapped mid-call): the next styledata retries.
      try {
        if (glMap.getLayer(SHADE_LINE_ID)) glMap.removeLayer(SHADE_LINE_ID)
        if (glMap.getLayer(SHADE_FILL_ID)) glMap.removeLayer(SHADE_FILL_ID)
        if (glMap.getSource(SHADE_SOURCE_ID))
          glMap.removeSource(SHADE_SOURCE_ID)
      } catch {
        // Nothing more to clean up.
      }
    }
  }

  const onStyle = () => ensure()
  glMap.on('styledata', onStyle)

  return {
    update(zones) {
      if (disposed) return
      try {
        const next = zonesSignature(zones)
        if (next === signature) return
        data = buildShadeGeoJSON(zones)
        signature = next
        if (present()) glMap.getSource(SHADE_SOURCE_ID).setData(data)
        else ensure()
      } catch {
        signature = null // retry on the next update
      }
    },
    dispose() {
      disposed = true
      try {
        glMap.off('styledata', onStyle)
        if (glMap.getLayer(SHADE_LINE_ID)) glMap.removeLayer(SHADE_LINE_ID)
        if (glMap.getLayer(SHADE_FILL_ID)) glMap.removeLayer(SHADE_FILL_ID)
        if (glMap.getSource(SHADE_SOURCE_ID))
          glMap.removeSource(SHADE_SOURCE_ID)
      } catch {
        // The map is already gone.
      }
    },
  }
}
