// What the map actually draws: territories inside the padded viewport, capped,
// with their outlines simplified for the zoom. The server hands over everything
// within 15 km; drawing all of it (every vertex) at zoom 11-13 is the heaviest
// thing a zoom-out used to ask of the SVG renderer.

import { boundsOfPolygons } from './parcelGeometry'

export const MAX_VISIBLE_TERRITORIES = 300
// In a run, below this zoom only the player's own territory is drawn.
export const RUN_OWN_ONLY_BELOW_ZOOM = 14
// From this zoom in, outlines are drawn as received.
export const FULL_DETAIL_ZOOM = 16
// Simplification tolerance, in screen pixels.
const SIMPLIFY_PX = 1.5

// A territory the map can safely hand to Leaflet: an object with an array of
// >= 3 points whose lat/lng are all finite numbers (Leaflet's L.latLng THROWS
// on NaN / undefined, and that throw happens during render). Cached per object.
const drawableCache = new WeakMap()
export function isDrawableTerritory(t) {
  if (!t || typeof t !== 'object') return false
  let ok = drawableCache.get(t)
  if (ok === undefined) {
    const pts = t.points
    ok = Array.isArray(pts) && pts.length >= 3
    for (let i = 0; ok && i < pts.length; i += 1) {
      const p = pts[i]
      ok = Boolean(p) && Number.isFinite(p.lat) && Number.isFinite(p.lng)
    }
    drawableCache.set(t, ok)
  }
  return ok
}

const bboxCache = new WeakMap()
export function territoryBBox(t) {
  let b = bboxCache.get(t)
  if (!b) {
    // Every piece of a multi-part territory, so panning to a far piece still
    // draws it (a bbox of the main piece alone culled the rest).
    b = boundsOfPolygons(
      t.polygons?.length ? t.polygons : [{ outer: t.points }]
    )
    bboxCache.set(t, b)
  }
  return b
}

const intersects = (a, b) =>
  a.s <= b.n && a.n >= b.s && a.w <= b.e && a.e >= b.w

// Douglas-Peucker on a closed ring, in local metres. Never returns fewer than 4
// points (3 + closing); too-small rings come back unchanged.
export function simplifyRing(points, toleranceMeters) {
  const n = points.length
  if (n <= 5 || !(toleranceMeters > 0)) return points
  const closed =
    points[0].lat === points[n - 1].lat && points[0].lng === points[n - 1].lng
  const ring = closed ? points.slice(0, -1) : points
  const lat0 = ring[0].lat
  const kx = 111320 * Math.cos((lat0 * Math.PI) / 180)
  const ky = 110540
  const xs = ring.map((p) => p.lng * kx)
  const ys = ring.map((p) => p.lat * ky)
  const keep = new Uint8Array(ring.length)
  // Anchors: the first point and the point farthest from it.
  let far = 0
  let farD = -1
  for (let i = 1; i < ring.length; i += 1) {
    const d = (xs[i] - xs[0]) ** 2 + (ys[i] - ys[0]) ** 2
    if (d > farD) {
      farD = d
      far = i
    }
  }
  keep[0] = 1
  keep[far] = 1
  const tol2 = toleranceMeters ** 2
  const stack = [
    [0, far],
    [far, ring.length],
  ]
  while (stack.length) {
    const [a, b] = stack.pop()
    const ia = a
    const ib = b % ring.length
    const dx = xs[ib] - xs[ia]
    const dy = ys[ib] - ys[ia]
    const len2 = dx * dx + dy * dy
    let worst = -1
    let worstD = tol2
    for (let i = a + 1; i < b; i += 1) {
      let d
      if (len2 === 0) {
        d = (xs[i] - xs[ia]) ** 2 + (ys[i] - ys[ia]) ** 2
      } else {
        const t = Math.max(
          0,
          Math.min(1, ((xs[i] - xs[ia]) * dx + (ys[i] - ys[ia]) * dy) / len2)
        )
        d = (xs[i] - xs[ia] - t * dx) ** 2 + (ys[i] - ys[ia] - t * dy) ** 2
      }
      if (d > worstD) {
        worstD = d
        worst = i
      }
    }
    if (worst > 0) {
      keep[worst] = 1
      stack.push([a, worst], [worst, b])
    }
  }
  const out = ring.filter((_, i) => keep[i])
  if (out.length < 3) return points
  out.push(out[0])
  return out
}

export function metersPerPixelAt(zoom, lat = 0) {
  return (156543.03 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom
}

// One simplified copy per (territory, zoom level), so React sees the same
// object while the player pans at a zoom and the polygon is not rebuilt.
const simplified = new WeakMap()
export function territoryForZoom(t, zoom) {
  const level = Math.floor(zoom)
  if (level >= FULL_DETAIL_ZOOM) return t
  let perLevel = simplified.get(t)
  if (!perLevel) {
    perLevel = new Map()
    simplified.set(t, perLevel)
  }
  let s = perLevel.get(level)
  if (!s) {
    try {
      const lat = t.points[0]?.lat ?? 0
      const pts = simplifyRing(
        t.points,
        SIMPLIFY_PX * metersPerPixelAt(level, lat)
      )
      s = pts === t.points ? t : { ...t, points: pts }
    } catch {
      // Simplifying is only an optimisation: draw the outline as received.
      s = t
    }
    perLevel.set(level, s)
  }
  return s
}

const finiteArea = (t) => (Number.isFinite(t.area) ? t.area : 0)

// territories: merged territory objects ({ points, ownerId, ... }).
// view: { bounds: {s,w,n,e}, zoom, center: {lat,lng} } (null = no viewport yet).
export function selectTerritories(
  territories,
  {
    view,
    runActive = false,
    currentUserId = null,
    max = MAX_VISIBLE_TERRITORIES,
    onSkip = null,
    // Always drawn (never culled by the viewport or the cap): the parcel the
    // territory view is flying to. `view` is the OLD viewport until the fly
    // ends and the zoom settles (~0.8 s), so it would otherwise be culled.
    keep = null,
  }
) {
  // Bad territories (no / short / NaN geometry) are skipped, never thrown on:
  // one of them must not take the whole layer (or the app) down.
  let list = Array.isArray(territories)
    ? territories.filter(isDrawableTerritory)
    : []
  if (onSkip && Array.isArray(territories) && list.length < territories.length)
    onSkip(territories.length - list.length)
  const kept = keep ? list.filter(keep) : []
  if (kept.length) list = list.filter((t) => !keep(t))
  if (view) {
    const zoom = view.zoom
    const ownOnly = runActive && zoom < RUN_OWN_ONLY_BELOW_ZOOM
    list = list.filter(
      (t) =>
        (!ownOnly || (currentUserId && t.ownerId === currentUserId)) &&
        intersects(territoryBBox(t), view.bounds)
    )
  }
  if (list.length > max) {
    const c =
      view?.center &&
      Number.isFinite(view.center.lat) &&
      Number.isFinite(view.center.lng)
        ? view.center
        : null
    const mine = (t) => (currentUserId && t.ownerId === currentUserId ? 0 : 1)
    const dist = (t) => {
      if (!c) return 0
      const b = territoryBBox(t)
      return ((b.s + b.n) / 2 - c.lat) ** 2 + ((b.w + b.e) / 2 - c.lng) ** 2
    }
    // Own first, then nearest the centre.
    list = [...list]
      .sort((a, b) => mine(a) - mine(b) || dist(a) - dist(b))
      .slice(0, max)
    // Keep the largest-first paint order (a small one must stay on top).
    list.sort((a, b) => finiteArea(b) - finiteArea(a))
  }
  if (kept.length) {
    // Back into the largest-first paint order.
    list = [...list, ...kept].sort((a, b) => finiteArea(b) - finiteArea(a))
  }
  return view ? list.map((t) => territoryForZoom(t, view.zoom)) : list
}
