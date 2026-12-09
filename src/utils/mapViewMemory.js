// Remembers where the map was (center + zoom) so that when the OS restarts the
// WebView (render process killed, page reloaded) the player lands where they
// were instead of on the default view. Written on moveend (never per frame),
// read once when the map mounts. Stale after MAX_AGE_MS: a view from yesterday
// is not "where I was".
const KEY = 'fahhkit_map_view'
export const MAP_VIEW_MAX_AGE_MS = 30 * 60 * 1000

export function saveMapView(lat, lng, zoom, now = Date.now()) {
  if (![lat, lng, zoom].every(Number.isFinite)) return
  try {
    localStorage.setItem(KEY, JSON.stringify({ lat, lng, zoom, at: now }))
  } catch {
    // storage full / blocked - restoring is best effort
  }
}

export function loadMapView(now = Date.now()) {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null')
    if (!v || ![v.lat, v.lng, v.zoom, v.at].every(Number.isFinite)) return null
    if (now - v.at > MAP_VIEW_MAX_AGE_MS) return null
    return { lat: v.lat, lng: v.lng, zoom: v.zoom }
  } catch {
    return null
  }
}

export function clearMapView() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // ignore
  }
}
