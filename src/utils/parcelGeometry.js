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

// What to draw for a territory: its polygons, with the primary (largest) one's
// outer ring taken from `t.points` (the zoom-simplified copy), so the simplified
// outline and the extra parts always agree. Falls back to points/holes for a
// territory with no `polygons` (history rows, tests).
export function drawPolygons(t) {
  const polys = t?.polygons
  if (!polys?.length) return [{ outer: t.points, holes: t.holes || [] }]
  return polys.map((p, i) => (i === 0 ? { ...p, outer: t.points } : p))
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
