// The geometry the territory view (fill, outline, hex reveal) draws for a
// tapped territory: EVERY piece with its holes, plus any other parcel lying
// wholly inside a piece (cut out so the fill never tints it). One function, so
// the outline, the honeycomb and the fill always describe the same shape.
import { polygonsWithNested } from './territoryPicker'

const lngLat = (ring) => ring.map((p) => [p.lng, p.lat])

export function focusShapeOf(territory, others) {
  const polygons = polygonsWithNested(territory, others)
  return {
    outline: lngLat(polygons[0].outer),
    // Every outer ring (the map fits and draws all of them).
    parts: polygons.map((p) => lngLat(p.outer)),
    holes: polygons.flatMap((p) => p.holes.map(lngLat)),
    // {lat,lng} pieces for the hex reveal (per-piece grid, holes clipped).
    polygons,
  }
}
