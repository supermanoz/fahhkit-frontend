// Camera rules for the run map, in one place.
//
// The map is a Leaflet map with a CSS "rotor" for heading-up (see
// components/MapRotation.jsx). There is no MapLibre pitch: "pitch" here is a
// CSS rotateX on the rotor.

// Pitch of the run camera, degrees. 0 = flat, top-down. ONE constant so it can
// be changed later; it is never animated (see MapRotationController.write) and
// markers stay billboards (they counter-rotate with `rotate: var(--map-counter)`).
export const RUN_PITCH = 0

// Longest ease the camera is allowed for a recenter / mode switch. The run
// START and a run END use no animation at all.
export const RECENTER_MAX_MS = 250

// A raw GPS fix this fresh beats the recorder's (throttled, filtered) last point.
const FRESH_FIX_MS = 10_000

// Where "recenter" goes: the newest fix of the running GPS watcher (utils/
// gpsFeed publishes every raw fix), else the caller's own last known location.
// Never starts a new GPS request.
export function latestRunPosition(fallback, lastFix, now = Date.now()) {
  if (
    lastFix &&
    Number.isFinite(lastFix.lat) &&
    Number.isFinite(lastFix.lng) &&
    Number.isFinite(lastFix.t) &&
    now - lastFix.t <= FRESH_FIX_MS
  ) {
    return { lat: lastFix.lat, lng: lastFix.lng }
  }
  if (
    fallback &&
    Number.isFinite(fallback.lat) &&
    Number.isFinite(fallback.lng)
  ) {
    return { lat: fallback.lat, lng: fallback.lng }
  }
  return null
}

// Jump to `target` at the CURRENT zoom (a recenter never zooms) with no
// animation: no flyTo, no in-between frames, nothing to blank.
export function jumpToPlayer(map, target) {
  if (!map || !target) return false
  map.setView([target.lat, target.lng], map.getZoom(), { animate: false })
  return true
}
