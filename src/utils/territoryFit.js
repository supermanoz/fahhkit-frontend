// Pure helpers for the territory view's camera fit (TerritoryFocusLayer).

export const FIT_MAX_ZOOM = 17
export const FIT_SIDE_PADDING = 24
export const FIT_EDGE_GAP = 16

// Outer rings only, as [{lat,lng}] lists. `rings` (multipart) wins over a
// single `points` ring; holes are never passed in, so they can't affect fit.
export function focusRings(focus) {
  const src =
    Array.isArray(focus?.rings) && focus.rings.length
      ? focus.rings
      : [focus?.points ?? []]
  return src
    .map((r) =>
      (r || []).filter(
        (p) => Number.isFinite(p?.lat) && Number.isFinite(p?.lng)
      )
    )
    .filter((r) => r.length >= 3)
}

// A shape that crosses the antimeridian has lngs near both +180 and -180;
// drawn/fitted as-is it spans the whole world. Shift the western half by 360
// (Leaflet happily works with lng > 180) when the raw spread exceeds 180.
export function unwrapRings(rings) {
  let min = Infinity
  let max = -Infinity
  for (const r of rings)
    for (const p of r) {
      if (p.lng < min) min = p.lng
      if (p.lng > max) max = p.lng
    }
  if (!(max - min > 180)) return rings
  return rings.map((r) =>
    r.map((p) => (p.lng < 0 ? { lat: p.lat, lng: p.lng + 360 } : p))
  )
}

// [[south, west], [north, east]] over every vertex of every ring, or null.
export function ringsBounds(rings) {
  const flat = unwrapRings(rings).flat()
  if (!flat.length) return null
  let s = Infinity
  let n = -Infinity
  let w = Infinity
  let e = -Infinity
  for (const p of flat) {
    s = Math.min(s, p.lat)
    n = Math.max(n, p.lat)
    w = Math.min(w, p.lng)
    e = Math.max(e, p.lng)
  }
  return [
    [s, w],
    [n, e],
  ]
}

// Stable string for "did the geometry change" (late-arriving shape -> refit once).
export function ringsSignature(rings) {
  return rings
    .map((r) => {
      const a = r[0]
      const b = r[r.length - 1]
      return `${r.length}:${a.lat},${a.lng}:${b.lat},${b.lng}`
    })
    .join('|')
}

// UI-aware padding in px. top = top bar bottom + gap, bottom = safe area +
// gap, sides fixed. Shrunk proportionally if top+bottom would eat most of a
// short map (landscape / keyboard open) so a usable fit area always remains.
export function fitPadding({ topBarBottom, safeBottom, mapWidth, mapHeight }) {
  let top = Math.max(0, topBarBottom) + FIT_EDGE_GAP
  let bottom = Math.max(0, safeBottom) + FIT_EDGE_GAP
  let side = FIT_SIDE_PADDING
  if (mapHeight > 0 && top + bottom > mapHeight * 0.6) {
    const k = (mapHeight * 0.6) / (top + bottom)
    top *= k
    bottom *= k
  }
  if (mapWidth > 0 && side * 2 > mapWidth * 0.4) side = mapWidth * 0.2
  return { top, bottom, left: side, right: side }
}
