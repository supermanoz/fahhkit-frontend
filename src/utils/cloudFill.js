import { signedDistanceToZone } from './territoryZone'
import { CLOUD_SPRITE_PX } from './cloudField'

// The drifting cloud FILL: clouds over the whole outside of the zones, on a
// regular GEOGRAPHIC GRID over the viewport plus a margin, regenerated (debounced)
// on moveend / zoomend and whenever the zones change. Pure; the controller at
// the bottom only wires it to the map.
//
// The grid is anchored to the globe (column i sits at lng = (i + rowShift) * D),
// so regenerating for a new viewport never moves an existing cloud. Within a
// row every cloud is IDENTICAL (same y, size, variant) and the columns repeat
// exactly every D in x, so sliding the whole layer right by exactly D is
// indistinguishable from the start: the loop is seamless. Only the per-row
// y jitter, size and row shift vary (by row, never by x).
//
// Three depths, each with its own spacing so a 20 s loop of one spacing gives
// it its own speed (front 1x, mid 0.75x, back 0.5x):
//   back   small, 60% opacity, slow
//   mid    medium
//   front  biggest, opaque
// No cloud is placed within M of a zone edge, M > the layer's own drift
// distance + the cloud's extent, so a drifting cloud cannot enter a zone before
// it wraps. (The static bank hugging the edge is cloudField.js.)

export const BASE_D_M = 2200
export const BASE_ROW_M = 1600
export const LOOP_S = 20
// Filling a phone screen with ~60 px columns takes ~1,000 sprites, so the cap
// is 1,200 (not 600): below that the grid coarsens until nothing reads as a fill.
export const FILL_MAX = 1200
export const FILL_MIN_ZOOM = 7
export const FILL_FADE_IN = 0.8
export const FILL_FADE_OUT_FROM = 13
export const FILL_MAX_ZOOM = 14.5
export const FILL_LAYERS = [
  { key: 'back', kind: 's', dx: 0.5, dy: 1.2, w: 0.62, op: 0.6 },
  { key: 'mid', kind: 'm', dx: 0.75, dy: 0.95, w: 1.0, op: 0.9 },
  { key: 'front', kind: 'l', dx: 1.0, dy: 1.0, w: 1.25, op: 1 },
]
export const fillLayerId = (key) => `territory-zone-fill-${key}`
export const ZONE_FILL_SOURCE = 'territory-zone-fill'

const KY = 110574
const kxAt = (lat) => 111320 * Math.cos((lat * Math.PI) / 180)
const r5 = (x) => Math.round(x * 1e5) / 1e5

// Deterministic 0..1 hash of (string, int)
function hash01(s, n) {
  let h = 2166136261 ^ n
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  h ^= h >>> 13
  h = Math.imul(h, 0x5bd1e995)
  h ^= h >>> 15
  return (h >>> 0) / 4294967296
}

// Reference latitude the grid is laid out at (fixed per zones, not per view).
export function gridRefLat(zones) {
  const cs = (zones?.cities ?? []).filter((c) => Number.isFinite(c?.latitude))
  return cs.length ? cs.reduce((a, c) => a + c.latitude, 0) / cs.length : 0
}

// Grid scale k (D = BASE_D_M * k). On screen a column should be about
// TARGET_COL_PX apart (so a zoomed-out view is not left with a few giant
// clouds), never finer than BASE_D_M; then the grid is coarsened in quarter-
// octave steps until the (padded) viewport holds <= FILL_MAX cells.
export const TARGET_COL_PX = 60
export function fillScale(bounds, refLat, zoom, pad = 0.1) {
  const mpp = (78271.517 * Math.cos((refLat * Math.PI) / 180)) / 2 ** zoom
  let k = Math.max(1, (TARGET_COL_PX * mpp) / BASE_D_M)
  // cells in the rebuilt area (the viewport plus `pad` of its size on every
  // side and two columns each way), counted the way buildCloudFill walks them
  const wM = (bounds.east - bounds.west) * (1 + 2 * pad) * kxAt(refLat)
  const hM = (bounds.north - bounds.south) * (1 + 2 * pad) * KY
  const cells = (kk) =>
    FILL_LAYERS.reduce(
      (a, l) =>
        a +
        (Math.ceil((wM + 2 * BASE_D_M * kk) / (BASE_D_M * kk * l.dx)) + 2) *
          (Math.ceil(hM / (BASE_ROW_M * kk * l.dy)) + 2),
      0
    )
  while (cells(k) > FILL_MAX && k < 4096) k *= 2 ** 0.25
  return k
}

// -> { data: FeatureCollection, spacingDeg: {back, mid, front}, scale }
export function buildCloudFill(zones, bounds, { pad = 0.1, zoom = 11 } = {}) {
  const refLat = gridRefLat(zones)
  const kx = kxAt(refLat)
  const scale = fillScale(bounds, refLat, zoom, pad)
  const D = BASE_D_M * scale
  const R = BASE_ROW_M * scale
  const west = bounds.west - (bounds.east - bounds.west) * pad - (2 * D) / kx
  const east = bounds.east + (bounds.east - bounds.west) * pad + (2 * D) / kx
  const south = bounds.south - (bounds.north - bounds.south) * pad
  const north = bounds.north + (bounds.north - bounds.south) * pad
  const hasZone = (zones?.cities ?? []).length > 0
  const features = []
  const spacingDeg = {}
  for (const L of FILL_LAYERS) {
    const dxDeg = (D * L.dx) / kx
    spacingDeg[L.key] = dxDeg
    const ryDeg = (R * L.dy) / KY
    const w = D * L.w
    // clearance: its own drift distance (one column) + the cloud's half-width
    const clearance = D * L.dx + 0.55 * w
    const css = CLOUD_SPRITE_PX[L.kind] / 2
    for (
      let j = Math.floor(south / ryDeg);
      j <= Math.ceil(north / ryDeg);
      j++
    ) {
      const shift = hash01(L.key + 'x', j) // per-ROW x shift, never per cloud
      const lat = (j + (hash01(L.key + 'y', j) - 0.5) * 0.6) * ryDeg // per-row y jitter
      if (lat < -84 || lat > 84) continue
      const sc = 0.88 + hash01(L.key + 's', j) * 0.24
      const ww = w * sc
      const variant = hash01(L.key + 'v', j) < 0.5 ? 'a' : 'b'
      const m =
        Math.round((ww / (css * Math.cos((lat * Math.PI) / 180))) * 1000) / 1000
      for (
        let i = Math.floor(west / dxDeg);
        i <= Math.ceil(east / dxDeg);
        i++
      ) {
        const lng = (i + shift) * dxDeg
        if (lng < -180 || lng > 180) continue
        if (hasZone) {
          const d = signedDistanceToZone(lat, lng, zones)
          if (d !== null && d < clearance) continue
        }
        features.push({
          type: 'Feature',
          properties: {
            k: 'c',
            g: L.key,
            img: `${L.kind}${variant}`,
            m,
            w: Math.round(ww),
            op: L.op,
            z: 90 - lat,
          },
          geometry: { type: 'Point', coordinates: [r5(lng), r5(lat)] },
        })
      }
    }
  }
  return {
    data: { type: 'FeatureCollection', features },
    spacingDeg,
    scale,
  }
}

const emptyData = { type: 'FeatureCollection', features: [] }

// Keeps the fill source in step with the view: a debounced rebuild on
// moveend / zoomend, and refresh() when the zones change. Never rebuilds from a
// move or zoom frame - only after the gesture ends.
export function createCloudFill(
  glMap,
  {
    getZones = () => null,
    debounceMs = 180,
    setTimer = (fn, ms) => globalThis.setTimeout(fn, ms),
    clearTimer = (id) => globalThis.clearTimeout(id),
  } = {}
) {
  let timer = null
  let spacingDeg = null
  let active = false
  const rebuild = () => {
    timer = null
    const src = glMap.getSource?.(ZONE_FILL_SOURCE)
    if (!src) return
    const zones = getZones()
    const zoom = glMap.getZoom()
    if (!zones || zoom < FILL_MIN_ZOOM - 0.5) {
      if (spacingDeg) src.setData(emptyData)
      spacingDeg = null
      return
    }
    const b = glMap.getBounds()
    const out = buildCloudFill(
      zones,
      {
        west: b.getWest(),
        east: b.getEast(),
        south: b.getSouth(),
        north: b.getNorth(),
      },
      { zoom }
    )
    spacingDeg = out.spacingDeg
    src.setData(out.data)
  }
  const schedule = () => {
    if (!active) return
    if (timer !== null) clearTimer(timer)
    timer = setTimer(rebuild, debounceMs)
  }
  return {
    start() {
      if (active) return
      active = true
      glMap.on('moveend', schedule)
      glMap.on('zoomend', schedule)
      schedule()
    },
    refresh: schedule,
    rebuildNow: rebuild,
    stop() {
      if (!active) return
      active = false
      if (timer !== null) clearTimer(timer)
      timer = null
      glMap.off('moveend', schedule)
      glMap.off('zoomend', schedule)
    },
    getSpacingDeg: () => spacingDeg,
  }
}
