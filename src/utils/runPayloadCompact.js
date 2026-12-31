// Shrinks a POST /v1/run body at SEND time, without changing its format.
// The outbox keeps the original payload untouched, so a run already queued
// benefits too and nothing is lost if this ever needs to change.
//
//  1. Each point keeps only the fields the backend reads (RunPointRequest:
//     lat, lng, timestamp, accuracy, speed, elevation). `heading` and nulls
//     are dropped (Jackson reads a missing field as null - same result).
//  2. lat/lng are rounded to 6 decimals (~11 cm), accuracy/elevation to 0.1,
//     speed to 0.01 - far below GPS noise.
//  3. Only when the points are still bigger than the budget: straight
//     stretches are thinned (Douglas-Peucker). Turns, the first and last
//     point are kept, and kept points are never further apart than
//     MAX_GAP_MS / MAX_GAP_M, so loop detection and the server's speed checks
//     still see a continuous track. The tolerance grows until it fits.
//  4. Distance guard: the server recomputes distance and pace from these
//     points, so a thinned track is only used if its length stays within
//     MAX_DISTANCE_LOSS of the full one. Thinning a jittery GPS track would
//     shorten it (lower distance, slower pace), so then every point is sent
//     (rounded only) - unless that is still over budget, then:
//  5. Last resort: thinned to fit whatever it does to the distance (coarser
//     tolerances, then evenly), and never more points than the server takes.

import { MAX_RUN_POINTS, thinPoints } from './runPayload'

export const COMPACT_BUDGET_BYTES = 700_000
export const SIMPLIFY_TOLERANCES_M = [2, 3, 5, 8, 12]
export const MAX_GAP_MS = 15_000
export const MAX_GAP_M = 50
export const MAX_DISTANCE_LOSS = 0.005 // 0.5 %
export const LAST_RESORT_TOLERANCES_M = [12, 20, 30, 50]
const DP_WINDOW = 500

const RAD = Math.PI / 180
// Track length in metres (haversine), as the server measures it.
export function pathLengthM(points) {
  let total = 0
  for (let i = 1; i < (points?.length ?? 0); i++) {
    const a = points[i - 1]
    const b = points[i]
    const dLat = (b.lat - a.lat) * RAD
    const dLng = (b.lng - a.lng) * RAD
    const h =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLng / 2) ** 2
    const d = 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)))
    if (Number.isFinite(d)) total += d
  }
  return total
}

const round = (v, d) => {
  const n = Number(v)
  if (v == null || !Number.isFinite(n)) return undefined
  const f = 10 ** d
  return Math.round(n * f) / f
}

export function compactPoint(p) {
  const out = { lat: round(p?.lat, 6), lng: round(p?.lng, 6) }
  if (p?.timestamp != null) out.timestamp = p.timestamp
  const accuracy = round(p?.accuracy, 1)
  if (accuracy !== undefined) out.accuracy = accuracy
  const speed = round(p?.speed, 2)
  if (speed !== undefined) out.speed = speed
  const elevation = round(p?.elevation, 1)
  if (elevation !== undefined) out.elevation = elevation
  return out
}

// Local flat projection in metres (plenty accurate over a run's extent).
function project(points) {
  const lat0 = (points[0].lat * Math.PI) / 180
  const kx = 111_320 * Math.cos(lat0)
  const ky = 110_574
  return points.map((p) => [p.lng * kx, p.lat * ky])
}

function segDist([px, py], [ax, ay], [bx, by]) {
  const dx = bx - ax
  const dy = by - ay
  const len2 = dx * dx + dy * dy
  let t = len2 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0
  t = Math.max(0, Math.min(1, t))
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])

// -> the points kept, in order. Iterative (no recursion depth on 30k points).
export function simplifyPoints(points, toleranceM) {
  const n = points?.length ?? 0
  if (n <= 2) return points ?? []
  const xy = project(points)
  const keep = new Uint8Array(n)
  // Windows of DP_WINDOW points with fixed ends: caps the worst case (a
  // zig-zag track, where every split keeps a point) at O(n * DP_WINDOW)
  // instead of O(n^2), so a long run never freezes the phone.
  const stack = []
  for (let a = 0; a < n - 1; a += DP_WINDOW) {
    const b = Math.min(a + DP_WINDOW, n - 1)
    keep[a] = 1
    keep[b] = 1
    stack.push([a, b])
  }
  while (stack.length) {
    const [a, b] = stack.pop()
    let maxD = -1
    let idx = -1
    for (let i = a + 1; i < b; i++) {
      const d = segDist(xy[i], xy[a], xy[b])
      if (d > maxD) {
        maxD = d
        idx = i
      }
    }
    if (idx !== -1 && maxD > toleranceM) {
      keep[idx] = 1
      stack.push([a, idx], [idx, b])
    }
  }
  // Never leave a gap longer than MAX_GAP_MS / MAX_GAP_M between kept points.
  let last = 0
  for (let i = 1; i < n - 1; i++) {
    if (keep[i]) {
      last = i
      continue
    }
    const tNext = Number(points[i + 1].timestamp)
    const tLast = Number(points[last].timestamp)
    const tooLong =
      Number.isFinite(tNext) && Number.isFinite(tLast)
        ? tNext - tLast > MAX_GAP_MS
        : false
    if (tooLong || dist(xy[last], xy[i + 1]) > MAX_GAP_M) {
      keep[i] = 1
      last = i
    }
  }
  return points.filter((_, i) => keep[i])
}

const jsonBytes = (v) => JSON.stringify(v).length // the body is ASCII

// -> { payload, stats: { pointsIn, pointsOut, toleranceM, pointBytes,
//      distanceGuard: 'n/a' | 'ok' | 'forced', lossPct } }
export function compactRunPayload(
  payload,
  { budgetBytes = COMPACT_BUDGET_BYTES } = {}
) {
  const src = Array.isArray(payload?.points) ? payload.points : null
  if (!src) {
    return {
      payload,
      stats: {
        pointsIn: 0,
        pointsOut: 0,
        toleranceM: 0,
        pointBytes: 0,
        distanceGuard: 'n/a',
      },
    }
  }
  let points = thinPoints(src.map(compactPoint), MAX_RUN_POINTS)
  let bytes = jsonBytes(points)
  let toleranceM = 0
  let distanceGuard = 'n/a'
  if (bytes > budgetBytes && points.length > 2) {
    const base = points
    const minLength = pathLengthM(base) * (1 - MAX_DISTANCE_LOSS)
    distanceGuard = 'kept-all'
    // Tolerances only grow, so a longer one never keeps more distance:
    // stop at the first that fits the budget or breaks the guard.
    for (const tol of SIMPLIFY_TOLERANCES_M) {
      const candidate = simplifyPoints(base, tol)
      if (pathLengthM(candidate) < minLength) break
      points = candidate
      bytes = jsonBytes(points)
      toleranceM = tol
      distanceGuard = 'ok'
      if (bytes <= budgetBytes) break
    }
    if (bytes > budgetBytes) {
      for (const tol of LAST_RESORT_TOLERANCES_M) {
        points = simplifyPoints(base, tol)
        bytes = jsonBytes(points)
        toleranceM = tol
        if (bytes <= budgetBytes) break
      }
      while (bytes > budgetBytes && points.length > 2) {
        const fit = Math.floor((points.length * budgetBytes) / bytes)
        points = thinPoints(points, Math.max(2, fit))
        bytes = jsonBytes(points)
      }
      distanceGuard = 'forced'
    }
  }
  const full = distanceGuard === 'forced' ? pathLengthM(src) : 0
  return {
    payload: { ...payload, points },
    stats: {
      pointsIn: src.length,
      pointsOut: points.length,
      toleranceM,
      pointBytes: bytes,
      distanceGuard,
      lossPct: full ? +((1 - pathLengthM(points) / full) * 100).toFixed(1) : 0,
    },
  }
}
