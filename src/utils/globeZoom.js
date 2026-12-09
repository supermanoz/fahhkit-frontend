import { platform } from './geo'
import { getDebugFlag } from './mapDebugFlags'

// Zoom thresholds for the flat-map <-> globe handoff. All are LEAFLET zoom
// levels; MapLibre's 512px tiles put its own zoom one level lower.
export const GLOBE_ENTER_ZOOM = 4
export const GLOBE_EXIT_ZOOM = 5
// During a run the flat map may not go below this: one level ABOVE the globe's
// enter zoom, so a run can never reach the globe (the zoom-out crash).
export const GLOBE_RUN_MIN_ZOOM = GLOBE_ENTER_ZOOM + 1
// The globe does not exist until the player first reaches GLOBE_ENTER_ZOOM, and
// is destroyed (map.remove(), WebGL context released) as soon as it is hidden
// again, so no second WebGL context is alive at any other zoom.
export const GLOBE_FADE_MS = 500
// MapLibre zoom below which the zone overlay is not drawn at all (it fades in
// over the next level). The globe's whole range (its max is GLOBE_EXIT_ZOOM - 1)
// is below it, and the globe never gets any of the overlay.
export const ZONE_OVERLAY_MIN_ZOOM = 4.5
// Cheap caps for the globe's WebGL context.
export const GLOBE_MAX_PIXEL_RATIO = 1.5
export const GLOBE_TILE_CACHE = 24

// Master switch for the globe. On everywhere by default. If the crash still
// reproduces on iPhone with every other fix in, set GLOBE_ON_IOS to false (one
// line, no other change): iOS then stays on the flat map and never creates a
// second WebGL context. VITE_GLOBE=false turns it off for any build.
export const GLOBE_ON_IOS = true
export const GLOBE_ENABLED =
  import.meta.env?.VITE_GLOBE !== 'false' &&
  (platform !== 'ios' || GLOBE_ON_IOS)

// Build switch AND the hidden debug toggle ("Globe" in Diagnostics).
export function isGlobeAllowed() {
  return GLOBE_ENABLED && getDebugFlag('globe')
}
