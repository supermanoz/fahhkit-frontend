// Zoom thresholds for the flat-map <-> globe handoff. All are LEAFLET zoom
// levels; MapLibre's 512px tiles put its own zoom one level lower.
export const GLOBE_ENTER_ZOOM = 4
export const GLOBE_EXIT_ZOOM = 5
// The globe only exists (hidden, tracking Leaflet's camera) from this zoom out.
// It is created on the way out and disposed (map.remove()) on the way back in,
// so no second WebGL context stays alive at street level.
export const GLOBE_WARM_ZOOM = GLOBE_ENTER_ZOOM + 1
// MapLibre zoom below which the zone overlay is not drawn at all (it fades in
// over the next level). The globe's whole range (its max is GLOBE_EXIT_ZOOM - 1)
// is below it, and the globe never gets any of the overlay.
export const ZONE_OVERLAY_MIN_ZOOM = 4.5
// Cheap caps for the globe's WebGL context.
export const GLOBE_MAX_PIXEL_RATIO = 1.5
export const GLOBE_TILE_CACHE = 24
