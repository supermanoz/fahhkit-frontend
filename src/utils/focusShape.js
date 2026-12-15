// The geometry the territory view (fill, outline, hex reveal) draws for a
// tapped territory: EVERY piece with its holes, plus any other parcel lying
// wholly inside a piece that is NOT already a hole (legacy overlapping data;
// the backend normally cuts those holes itself). One function, so the outline,
// the honeycomb and the fill always describe the same shape.
import { scanNested } from './territoryPicker'
import { logEvent } from './crashLog'
import { markTap } from './focusTiming'

const lngLat = (ring) => ring.map((p) => [p.lng, p.lat])

export function focusShapeOf(territory, others) {
  markTap()
  const scan = scanNested(territory, others)
  const { polygons } = scan
  const holeCount = polygons.reduce((n, p) => n + p.holes.length, 0)
  // Counts only (no coordinates). `nestedAdded>0` = overlapping legacy data;
  // `dupSkipped` = rings the old rule would have drawn on top of a hole.
  const line =
    `shape pieces=${polygons.length} holes=${holeCount} ` +
    `outerVerts=${polygons.reduce((n, p) => n + p.outer.length, 0)} ` +
    `nestedAdded=${scan.added} dupSkipped=${scan.skipped} ` +
    `nestedMs=${scan.ms.toFixed(1)} scanned=${others?.length ?? 0}`
  logEvent('focus', line)
  if (typeof window !== 'undefined' && window.__territoryDebug)
    console.info('[focus]', line)
  return {
    outline: lngLat(polygons[0].outer),
    // Every outer ring (the map fits and draws all of them).
    parts: polygons.map((p) => lngLat(p.outer)),
    holes: polygons.flatMap((p) => p.holes.map(lngLat)),
    // {lat,lng} pieces for the hex reveal (per-piece grid, holes clipped).
    polygons,
  }
}
