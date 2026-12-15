// Hex cells for the territory reveal animation. Pure geometry (no Leaflet, no
// React) so it is unit-tested (territoryHexReveal.test.js).
//
// A pointy-top hex grid is laid over the territory in local metres, every cell
// is clipped to the polygon (holes respected), and each cell is tagged with its
// distance from the tap point (0 = at the tap, 1 = farthest) so the animation
// can spread outward. Cell size scales with the polygon area, and the count is
// capped so a huge territory stays as cheap as a small one.
import polygonClipping from 'polygon-clipping'

export const MAX_CELLS = 300
export const MIN_CELLS = 12
// Never go finer than this hex side (m): smaller reads as noise on a phone.
const MIN_SIDE_M = 4
const HEX_AREA_FACTOR = (3 * Math.sqrt(3)) / 2 // area = factor * side^2
const M_PER_DEG_LAT = 111_320

function makeProjector(points) {
  let minLat = Infinity
  let maxLat = -Infinity
  let minLng = Infinity
  let maxLng = -Infinity
  for (const p of points) {
    minLat = Math.min(minLat, p.lat)
    maxLat = Math.max(maxLat, p.lat)
    minLng = Math.min(minLng, p.lng)
    maxLng = Math.max(maxLng, p.lng)
  }
  const lat0 = (minLat + maxLat) / 2
  const lng0 = (minLng + maxLng) / 2
  const mx = M_PER_DEG_LAT * Math.cos((lat0 * Math.PI) / 180)
  return {
    toXY: (p) => [(p.lng - lng0) * mx, (p.lat - lat0) * M_PER_DEG_LAT],
    toLatLng: ([x, y]) => [lat0 + y / M_PER_DEG_LAT, lng0 + x / mx],
  }
}

function ringArea(ring) {
  let a = 0
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i]
    const [x2, y2] = ring[(i + 1) % ring.length]
    a += x1 * y2 - x2 * y1
  }
  return Math.abs(a) / 2
}

function inRing(x, y, ring) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside
    }
  }
  return inside
}

function inPolygon(x, y, rings) {
  if (!inRing(x, y, rings[0])) return false
  for (let i = 1; i < rings.length; i++)
    if (inRing(x, y, rings[i])) return false
  return true
}

function hexVertices(cx, cy, side) {
  const v = []
  for (let k = 0; k < 6; k++) {
    const ang = (Math.PI / 180) * (60 * k - 30)
    v.push([cx + side * Math.cos(ang), cy + side * Math.sin(ang)])
  }
  return v
}

function bounds(ring) {
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const [x, y] of ring) {
    minX = Math.min(minX, x)
    maxX = Math.max(maxX, x)
    minY = Math.min(minY, y)
    maxY = Math.max(maxY, y)
  }
  return { minX, maxX, minY, maxY }
}

// Hex side for a territory of `areaSqM`: aims for area / cell-area cells,
// clamped to [MIN_CELLS, MAX_CELLS].
export function hexSideFor(areaSqM, maxCells = MAX_CELLS) {
  const target = Math.min(
    maxCells,
    Math.max(
      MIN_CELLS,
      Math.round(areaSqM / (HEX_AREA_FACTOR * MIN_SIDE_M ** 2))
    )
  )
  return Math.sqrt(areaSqM / (HEX_AREA_FACTOR * target))
}

// Douglas-Peucker: a ring with thousands of GPS vertices is far finer than any
// hex cell, and polygon-clipping cost grows with vertex count.
function simplifyRing(ring, tol) {
  if (ring.length <= 12) return ring
  const keep = new Uint8Array(ring.length)
  keep[0] = 1
  keep[ring.length - 1] = 1
  const stack = [[0, ring.length - 1]]
  while (stack.length) {
    const [lo, hi] = stack.pop()
    const [ax, ay] = ring[lo]
    const [bx, by] = ring[hi]
    const dx = bx - ax
    const dy = by - ay
    const len = Math.hypot(dx, dy) || 1
    let worst = 0
    let idx = -1
    for (let i = lo + 1; i < hi; i++) {
      const d = Math.abs(dy * (ring[i][0] - ax) - dx * (ring[i][1] - ay)) / len
      if (d > worst) {
        worst = d
        idx = i
      }
    }
    if (worst > tol && idx > 0) {
      keep[idx] = 1
      stack.push([lo, idx], [idx, hi])
    }
  }
  const out = ring.filter((_, i) => keep[i])
  return out.length >= 3 ? out : ring
}

// Cells that touch the polygon, before any (expensive) clipping.
function candidates(rings, side) {
  const outer = bounds(rings[0])
  const holeBoxes = rings.slice(1).map(bounds)
  const w = Math.sqrt(3) * side
  const rowH = 1.5 * side
  const out = []
  const rowMin = Math.floor((outer.minY - side) / rowH)
  const rowMax = Math.ceil((outer.maxY + side) / rowH)
  for (let r = rowMin; r <= rowMax; r++) {
    const cy = r * rowH
    const shift = Math.abs(r % 2) ? w / 2 : 0
    const colMin = Math.floor((outer.minX - w - shift) / w)
    const colMax = Math.ceil((outer.maxX + w - shift) / w)
    for (let c = colMin; c <= colMax; c++) {
      const cx = c * w + shift
      const verts = hexVertices(cx, cy, side)
      const inside = verts.map(([x, y]) => inPolygon(x, y, rings))
      const centerIn = inPolygon(cx, cy, rings)
      if (!centerIn && !inside.some(Boolean)) continue
      // A cell is taken whole only when every corner is inside AND no hole's
      // box touches it (a small hole can hide inside one).
      const cb = bounds(verts)
      const allIn =
        inside.every(Boolean) &&
        holeBoxes.every(
          (h) =>
            h.maxX < cb.minX ||
            h.minX > cb.maxX ||
            h.maxY < cb.minY ||
            h.minY > cb.maxY
        )
      out.push({ cx, cy, verts, allIn })
    }
  }
  return out
}

// `region` is the polygon with every hole subtracted ONE AT A TIME
// (difference(outer, hole1, hole2, ...)), so touching, overlapping or
// duplicate holes can't confuse it the way one polygon with many rings can.
function clipCells(region, cands) {
  const cells = []
  for (const c of cands) {
    const pieces = c.allIn
      ? [[[...c.verts, c.verts[0]]]]
      : polygonClipping.intersection([c.verts], region)
    if (pieces.length) cells.push({ cx: c.cx, cy: c.cy, pieces })
  }
  return cells
}

// points/holes: [{lat,lng}] rings (as on a territory). origin: {lat,lng} or
// null (-> the polygon's centroid). Returns [{ polygons, d }], where polygons
// is a Leaflet multi-polygon ([[ring, ...holes], ...], rings of [lat,lng]).
// `maxCells` caps the grid (the caller splits a budget between pieces by
// area). THROWS if the clipping fails: the caller decides how to degrade, it is
// never swallowed here.
export function buildHexCells(
  points,
  holes = [],
  origin = null,
  { maxCells = MAX_CELLS } = {}
) {
  if (!points || points.length < 3) return []
  const { toXY, toLatLng } = makeProjector(points)
  let rings = [
    points.map(toXY),
    ...holes.filter((h) => h?.length >= 3).map((h) => h.map(toXY)),
  ]
  const area = ringArea(rings[0])
  if (!(area > 0)) return []

  let side = hexSideFor(area, maxCells)
  rings = rings.map((r, i) => (i === 0 ? simplifyRing(r, side * 0.15) : r))
  let cands = candidates(rings, side)
  // Partial edge cells push the count past the target; grow the cell until
  // the cap holds. Counting candidates is cheap - clipping happens once, after.
  for (let i = 0; cands.length > maxCells && i < 12; i++) {
    side *= Math.sqrt(cands.length / maxCells) * 1.02
    cands = candidates(rings, side)
  }
  const region =
    rings.length > 1
      ? polygonClipping.difference(
          [rings[0]],
          ...rings.slice(1).map((h) => [h])
        )
      : [[rings[0]]]
  if (!region.length) return []
  const cells = clipCells(region, cands)
  if (!cells.length) return []

  let ox = 0
  let oy = 0
  for (const [x, y] of rings[0]) {
    ox += x
    oy += y
  }
  ox /= rings[0].length
  oy /= rings[0].length
  if (origin) {
    const [tx, ty] = toXY(origin)
    if (inPolygon(tx, ty, rings)) {
      ox = tx
      oy = ty
    }
  }

  let maxD = 0
  const withD = cells.map((c) => {
    const d = Math.hypot(c.cx - ox, c.cy - oy)
    maxD = Math.max(maxD, d)
    return { c, d }
  })
  return withD.map(({ c, d }) => ({
    d: maxD ? d / maxD : 0,
    polygons: c.pieces.map((poly) =>
      poly.map((ring) => ring.slice(0, -1).map(toLatLng))
    ),
  }))
}

// ---- whole-territory reveal cells: budget, cache, timing -------------------

// Planar area proxy (deg^2) - pieces of one parcel share a latitude, so the
// ratio between them is what matters.
function ringAreaDeg(ring) {
  let a = 0
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]
    const q = ring[(i + 1) % ring.length]
    a += p.lng * q.lat - q.lng * p.lat
  }
  return Math.abs(a) / 2
}

// Split the cell budget between pieces by area. A piece too small for even
// MIN_PIECE_CELLS gets none (its outline and fill still play).
export const MIN_PIECE_CELLS = 4
export function cellBudgets(polygons, total = MAX_CELLS) {
  const areas = polygons.map((p) => ringAreaDeg(p.outer))
  const sum = areas.reduce((a, b) => a + b, 0)
  return areas.map((a) => {
    const n = sum > 0 ? Math.round((total * a) / sum) : 0
    return n >= MIN_PIECE_CELLS ? n : 0
  })
}

// 32-bit hash of the snapped geometry (+ origin): the cache key.
export function geometryHash(polygons, origin = null) {
  let h = 2166136261
  const mix = (v) => {
    h = Math.imul(h ^ (Math.round(v * 1e7) | 0), 16777619)
  }
  for (const p of polygons) {
    mix(p.outer.length)
    for (const q of p.outer) {
      mix(q.lat)
      mix(q.lng)
    }
    mix(p.holes.length)
    for (const hole of p.holes) {
      mix(hole.length)
      for (const q of hole) {
        mix(q.lat)
        mix(q.lng)
      }
    }
  }
  if (origin) {
    mix(origin.lat)
    mix(origin.lng)
  }
  return (h >>> 0).toString(36)
}

const CACHE_MAX = 24
const cache = new Map()

// Cells for every piece of a territory. Returns
//   { cells: [{ d, polygons, piece }], failed: [{ piece, error }],
//     perPiece: [n], ms, cached }
// A piece that throws is reported in `failed` (never swallowed here) so the
// caller can still play a plain fill for it; the others keep their hexes.
// Only fully successful results are cached (by geometry hash).
export function buildRevealCells(polygons, origin = null) {
  const key = geometryHash(polygons, origin)
  const hit = cache.get(key)
  if (hit) {
    cache.delete(key)
    cache.set(key, hit)
    return { ...hit, ms: 0, cached: true }
  }
  const t0 = performance.now()
  const budgets = cellBudgets(polygons)
  const cells = []
  const failed = []
  const perPiece = []
  polygons.forEach((pc, piece) => {
    if (!budgets[piece]) {
      perPiece.push(0)
      return
    }
    try {
      const built = buildHexCells(pc.outer, pc.holes || [], origin, {
        maxCells: budgets[piece],
      })
      perPiece.push(built.length)
      for (const c of built) cells.push({ ...c, piece })
    } catch (error) {
      perPiece.push(0)
      failed.push({ piece, error })
    }
  })
  const result = { cells, failed, perPiece, ms: performance.now() - t0 }
  if (!failed.length) {
    cache.set(key, result)
    if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value)
  }
  return { ...result, cached: false }
}

export function clearRevealCache() {
  cache.clear()
}
