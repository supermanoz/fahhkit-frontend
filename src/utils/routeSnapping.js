// THE one pedestrian router for the app (draw a route / draw a territory, and
// anything else that needs a walking path between two points). Routes one
// segment at a time through the provider configured in config/mapProvider.js
// (VITE_ROUTING_PROVIDER / VITE_ROUTING_URL / VITE_ROUTING_API_KEY). The
// default is the FOSSGIS OSRM *foot* instance, which really runs a pedestrian
// profile: one-way streets do not apply and footpaths are used. (The public
// router.project-osrm.org demo only serves the car profile and silently
// ignores "foot" in the URL, so it must not be used here.)
//
// Routing is best-effort and never a failure: when the provider is disabled,
// offline, rate-limited, finds no walking route, or the route is an absurd
// detour, the caller gets a straight line between the two points
// (`snapped: false`) and the player keeps drawing.
//
// Request budget: each segment is routed once. Results (including "no walking
// route" answers) are cached by endpoints, so re-drawing, undo + redo, or
// re-routing after moving one point only hits the network for segments that
// actually changed. Identical in-flight requests share one fetch. Transient
// failures (offline, timeout, 5xx) are not cached so they retry next time.
import { mapConfig, withApiKey } from '../config/mapProvider'
import { DEBUG_INFO } from '../config/debugInfo'
import { haversineDistance } from './run'

export const WALKING_PROFILE = 'foot'
// A dead provider must not freeze drawing: give up on one request after this.
const REQUEST_TIMEOUT_MS = 6000
// A walking route longer than this vs the straight line is a detour (river,
// motorway, bad snap): draw the straight line instead.
const MAX_DETOUR_RATIO = 3
const MAX_DETOUR_SLACK_M = 150
const CACHE_MAX = 500

const cache = new Map() // key -> points[]
const inflight = new Map() // key -> Promise<result>

const r5 = (n) => Math.round(n * 1e5) / 1e5
const keyOf = (a, b, routing) =>
  `${routing.baseUrl}|${r5(a.lat)},${r5(a.lng)}|${r5(b.lat)},${r5(b.lng)}`

export function clearRouteCache() {
  cache.clear()
  inflight.clear()
}

function pathLength(points) {
  let total = 0
  for (let i = 0; i < points.length - 1; i++) {
    total += haversineDistance(points[i], points[i + 1])
  }
  return total
}

class Transient extends Error {}

async function fetchWalkingRoute(from, to, routing) {
  const url = withApiKey(
    `${routing.baseUrl}/${WALKING_PROFILE}/` +
      `${from.lng},${from.lat};${to.lng},${to.lat}` +
      `?overview=full&geometries=geojson&continue_straight=false`,
    routing.apiKey,
    routing.apiKeyParam
  )
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  let res
  try {
    res = await fetch(url, { signal: controller.signal })
  } catch (err) {
    throw new Transient(err?.message || 'network')
  } finally {
    clearTimeout(timer)
  }
  // 429 / 5xx: try again later, don't cache. Other 4xx (NoRoute etc.): final.
  if (res.status === 429 || res.status >= 500) {
    throw new Transient(`HTTP ${res.status}`)
  }
  let data = null
  try {
    data = await res.json()
  } catch {
    throw new Transient('bad json')
  }
  const coords = data?.routes?.[0]?.geometry?.coordinates
  if (data?.code !== 'Ok' || !Array.isArray(coords) || coords.length < 2) {
    return null // no walking route between these points - not an error
  }
  return coords.map(([lng, lat]) => ({ lat, lng }))
}

function straight(from, to, extra = {}) {
  return { points: [from, to], snapped: false, ...extra }
}

// Returns { points, snapped, disabled? }. `points` always starts at `from` and
// ends at `to`. `snapped: false` = straight line (disabled, offline, no
// walking route, or detour) - callers should NOT present that as an error.
export async function snapSegment(from, to, routing = mapConfig.routing) {
  if (!routing.enabled) return straight(from, to, { disabled: true })

  const key = keyOf(from, to, routing)
  const reverseKey = keyOf(to, from, routing)
  if (cache.has(key)) return finish(cache.get(key), from, to)
  if (cache.has(reverseKey)) {
    return finish(cache.get(reverseKey)?.slice().reverse() ?? null, from, to)
  }
  if (inflight.has(key)) return inflight.get(key)

  const job = (async () => {
    try {
      const pts = await fetchWalkingRoute(from, to, routing)
      if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value)
      cache.set(key, pts)
      return finish(pts, from, to)
    } catch (err) {
      if (DEBUG_INFO) {
        console.warn('[routeSnapping] straight line fallback:', err?.message)
      }
      return straight(from, to)
    } finally {
      inflight.delete(key)
    }
  })()
  inflight.set(key, job)
  return job
}

// Pins the ends to the tapped points and rejects detours.
function finish(pts, from, to) {
  if (!pts) return straight(from, to)
  const direct = haversineDistance(from, to)
  const routed = pathLength(pts)
  if (routed > direct * MAX_DETOUR_RATIO + MAX_DETOUR_SLACK_M) {
    return straight(from, to)
  }
  return { points: [from, ...pts.slice(1, -1), to], snapped: true }
}
