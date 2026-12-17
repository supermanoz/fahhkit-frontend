// One reading of a parcel's GeoJSON-style geometry, shared by everything that
// draws it (fill, outline, hex reveal, tap picking), so they can never disagree
// about which pieces exist. Pure: no Leaflet, no React.
//
// The API sends rings of [lng, lat]:
//   Polygon      -> [ring, ...holes]
//   MultiPolygon -> [[ring, ...holes], ...]
// Anything we draw is a list of polygons: { outer, holes } of {lat, lng}.
import polygonClipping from 'polygon-clipping'

const isPosition = (v) =>
  Array.isArray(v) && Number.isFinite(v[0]) && Number.isFinite(v[1])

const toRing = (ring) =>
  Array.isArray(ring)
    ? ring.filter(isPosition).map(([lng, lat]) => ({ lat, lng }))
    : []

const ringAreaDeg = (ring) => {
  let s = 0
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]
    const b = ring[(i + 1) % ring.length]
    s += a.lng * b.lat - b.lng * a.lat
  }
  return Math.abs(s / 2)
}

// 'Polygon' | 'MultiPolygon' | null (empty / unrecognised).
export function geometryKind(geometry) {
  if (!Array.isArray(geometry) || !geometry.length) return null
  if (isPosition(geometry[0]?.[0])) return 'Polygon'
  if (isPosition(geometry[0]?.[0]?.[0])) return 'MultiPolygon'
  return null
}

// Every polygon (outer ring >= 3 points), largest first. Never only the first.
export function parsePolygons(geometry) {
  const kind = geometryKind(geometry)
  if (!kind) return []
  const polys = kind === 'Polygon' ? [geometry] : geometry
  return polys
    .map((rings) => ({
      outer: toRing(rings?.[0]),
      holes: (rings || [])
        .slice(1)
        .map(toRing)
        .filter((h) => h.length >= 3),
    }))
    .filter((p) => p.outer.length >= 3)
    .sort((a, b) => ringAreaDeg(b.outer) - ringAreaDeg(a.outer))
}

function segsCross(a, b, c, d) {
  const o = (p, q, r) =>
    (q.lng - p.lng) * (r.lat - p.lat) - (q.lat - p.lat) * (r.lng - p.lng)
  const d1 = o(a, b, c)
  const d2 = o(a, b, d)
  const d3 = o(c, d, a)
  const d4 = o(c, d, b)
  return d1 * d2 < 0 && d3 * d4 < 0
}

const MAX_CHECK_VERTS = 3000

// True when a ring crosses itself (a "bow-tie"). O(n^2), so very long rings are
// not checked (returns false = left as received).
export function ringSelfIntersects(ring) {
  const n = ring.length
  if (n < 4 || n > MAX_CHECK_VERTS) return false
  for (let i = 0; i < n; i++) {
    const a = ring[i]
    const b = ring[(i + 1) % n]
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue
      if (segsCross(a, b, ring[j], ring[(j + 1) % n])) return true
    }
  }
  return false
}

export function isValidPolygons(polys) {
  return !polys.some(
    (p) => ringSelfIntersects(p.outer) || p.holes.some(ringSelfIntersects)
  )
}

const toPos = (ring) => ring.map((p) => [p.lng, p.lat])
const fromPos = (ring) => ring.map(([lng, lat]) => ({ lat, lng }))

// Unkink: a union of the shape with itself re-noded and even-odd resolved, so
// a self-crossing ring becomes valid polygons. Only runs on shapes that ARE
// invalid; a valid shape (the normal case) is returned untouched. Any failure
// returns the input: repairing is never allowed to lose a parcel.
export function repairPolygons(polys) {
  if (isValidPolygons(polys)) return polys
  try {
    const out = polygonClipping.union(
      polys.map((p) => [toPos(p.outer), ...p.holes.map(toPos)])
    )
    const fixed = out
      .map((rings) => ({
        outer: fromPos(rings[0]),
        holes: rings.slice(1).map(fromPos),
      }))
      .filter((p) => p.outer.length >= 3)
      .sort((a, b) => ringAreaDeg(b.outer) - ringAreaDeg(a.outer))
    return fixed.length ? fixed : polys
  } catch {
    return polys
  }
}

// ---- normalising: snap, drop coincident rings ------------------------------
// Even-odd fill toggles on EVERY ring, so two coincident hole rings (the
// backend's hole plus a nested ring we derived from the same parcel) would fill
// the hole back in. Everything that draws a parcel goes through these.
export const SNAP_DEG = 1e-7 // ~1 cm

const snapV = (v) => Math.round(v / SNAP_DEG) * SNAP_DEG

// Coordinates snapped to SNAP_DEG, consecutive repeats and a repeated closing
// vertex removed.
export function snapRing(ring) {
  const out = []
  for (const p of ring || []) {
    // Accepts {lat,lng} or a GeoJSON-style [lng, lat].
    const q = Array.isArray(p)
      ? { lat: snapV(p[1]), lng: snapV(p[0]) }
      : { lat: snapV(p.lat), lng: snapV(p.lng) }
    const last = out[out.length - 1]
    if (last && last.lat === q.lat && last.lng === q.lng) continue
    out.push(q)
  }
  while (
    out.length > 1 &&
    out[0].lat === out[out.length - 1].lat &&
    out[0].lng === out[out.length - 1].lng
  )
    out.pop()
  return out
}

// Same vertex set (any start, either direction) after snapping.
function ringSignature(ring) {
  return ring
    .map(
      (p) => `${Math.round(p.lat / SNAP_DEG)},${Math.round(p.lng / SNAP_DEG)}`
    )
    .sort()
    .join('|')
}

// Rings with coincident ones removed (first one kept, order preserved).
export function dedupeRings(rings) {
  const seen = new Set()
  const out = []
  for (const r of rings) {
    if (!r || r.length < 3) continue
    const sig = ringSignature(snapRing(r))
    if (seen.has(sig)) continue
    seen.add(sig)
    out.push(r)
  }
  return out
}

const ringBox = (ring) => {
  const b = { s: Infinity, w: Infinity, n: -Infinity, e: -Infinity }
  for (const q of ring) {
    if (q.lat < b.s) b.s = q.lat
    if (q.lat > b.n) b.n = q.lat
    if (q.lng < b.w) b.w = q.lng
    if (q.lng > b.e) b.e = q.lng
  }
  return b
}
const boxesTouch = (a, b) =>
  a.w <= b.e && b.w <= a.e && a.s <= b.n && b.s <= a.n

// Area (deg^2) of a polygon-clipping multipolygon: outers minus holes.
const posArea = (multi) => {
  let t = 0
  for (const rings of multi)
    rings.forEach((r, i) => {
      let s = 0
      for (let k = 0; k < r.length; k++) {
        const a = r[k]
        const b = r[(k + 1) % r.length]
        s += a[0] * b[1] - b[0] * a[1]
      }
      t += (i === 0 ? 1 : -1) * Math.abs(s / 2)
    })
  return t
}

// AREA test (not a vertex test): is `ring` already covered by the union of
// `holes`? True when >= COVER_RATIO of its area lies inside them, so a hole the
// backend cut a hair differently (a few cm) still counts as the same hole.
export const COVER_RATIO = 0.98
export function ringCoveredBy(ring, holes) {
  const box = ringBox(ring)
  const near = holes.filter((h) => boxesTouch(box, ringBox(h)))
  if (!near.length) return false
  const mine = ringAreaDeg(ring)
  if (!(mine > 0)) return true // a degenerate sliver paints nothing anyway
  try {
    const inter = polygonClipping.intersection(
      [toPos(ring)],
      near.map((h) => [toPos(h)])
    )
    return posArea(inter) / mine >= COVER_RATIO
  } catch {
    return false
  }
}

// One polygon with snapped coordinates and no coincident hole rings.
function normalizePolygon(p) {
  const outer = snapRing(p.outer)
  const holes = dedupeRings((p.holes || []).map(snapRing)).filter(
    (h) => h.length >= 3
  )
  return { ...p, outer: outer.length >= 3 ? outer : p.outer, holes }
}

// What to draw for a territory: its polygons, with the primary (largest) one's
// outer ring taken from `t.points` (the zoom-simplified copy), so the simplified
// outline and the extra parts always agree. Falls back to points/holes for a
// territory with no `polygons` (history rows, tests). Coordinates are snapped
// and coincident holes removed, so fill, outline and hex clipping all start
// from the same clean rings.
export function drawPolygons(t) {
  const polys = t?.polygons
  const raw = !polys?.length
    ? [{ outer: t.points, holes: t.holes || [] }]
    : polys.map((p, i) => (i === 0 ? { ...p, outer: t.points } : p))
  return raw.map(normalizePolygon)
}

// Flat rings for one even-odd fill: every outer, then every hole.
export function flatRings(polys, extraHoles = []) {
  return [
    ...polys.map((p) => p.outer),
    ...polys.flatMap((p) => p.holes),
    ...extraHoles,
  ]
}

export function boundsOfPolygons(polys) {
  const b = { s: Infinity, w: Infinity, n: -Infinity, e: -Infinity }
  for (const p of polys)
    for (const q of p.outer) {
      if (q.lat < b.s) b.s = q.lat
      if (q.lat > b.n) b.n = q.lat
      if (q.lng < b.w) b.w = q.lng
      if (q.lng > b.e) b.e = q.lng
    }
  return b
}
