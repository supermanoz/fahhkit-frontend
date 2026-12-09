import { ZONE_OVERLAY_MIN_ZOOM } from './globeZoom'
import {
  FILL_FADE_IN,
  FILL_LAYERS,
  FILL_MAX_ZOOM,
  FILL_FADE_OUT_FROM,
  FILL_MIN_ZOOM,
  ZONE_FILL_SOURCE,
  fillLayerId,
} from './cloudFill'
import {
  CLOUD_FADE_IN,
  CLOUD_FADE_OUT_FROM,
  CLOUD_GROUPS,
  CLOUD_MAX_ZOOM,
  CLOUD_MIN_ZOOM,
  PX_FADE,
  PX_GROUPS,
  PX_SCALE,
  PX_TIERS,
} from './cloudField'
export { CLOUD_GROUPS, CLOUD_MAX_ZOOM, CLOUD_MIN_ZOOM, PX_GROUPS }
export { ZONE_FILL_SOURCE, fillLayerId }
// every cloud layer, back to front: low-zoom fixed-size tiers, then the bank
export const ALL_CLOUD_GROUPS = [...PX_GROUPS, ...CLOUD_GROUPS]
import {
  BADGE_IMAGE_ID,
  BADGE_IMAGE_OPTIONS,
  CLOUD_THEMES,
  SPARKLE_IMAGE_ID,
  badgeImage,
  cloudImages,
  rgbCss,
  sparkleImage,
} from './cloudSprites'

// The cartoon "not rolled out" shade on the flat basemap's MapLibre map. ONE
// overlay, ONE GeoJSON source (territory-zone), every layer picks its features
// by the `k` property:
//
//   tint      k 'tint'   the world minus the UNION of all zone circles (one
//                        merged hole, never overlapping holes) - white-lavender
//   mist      k 'mist'   14 stacked low-opacity bands: the union grown outward
//                        by up to 25% of the zone radius, minus the union - a
//                        smooth fade from the edge. Fills, not a blurred line:
//                        a line-offset on the merged outline cuts straight
//                        wedges at the seams between circles
//   clouds    k 'c'      sprite icons, FIXED ~60-110 px, anchored on the edge
//                        and offset outward in px; four density tiers by zoom,
//                        each tier one layer with outer/mid/front rows
//   sparkles  k 'sp'     a few twinkles on the front wall
//   rim       k 'edge'   thin white-cyan line on the true boundary + a glow copy
//
// No SVG, no DOM per cloud, no per-frame JS. Everything fades in from zoom 4.5
// to 5.5 and the globe never gets any of it. Layer ids all start with
// `territory-zone` - hideSymbolLayers in TerritoryMap.jsx leaves those alone.
// The flat basemap lives in Leaflet's tile pane, so all of this is
// automatically UNDER parcels, trails (overlay pane) and the labels canvas.

export const ZONE_SOURCE = 'territory-zone'
export const ZONE_EDGE_SOURCE = 'territory-zone-edge' // labels canvas only
export const ZONE_LOCK_SOURCE = 'territory-zone-lock' // labels canvas only
export const ZONE_LABEL_LAYER = 'territory-zone-label'
export const ZONE_LOCK_LAYER = 'territory-zone-lock'
export const ZONE_LABEL_MIN_ZOOM = 14
// MapLibre zooms (Leaflet's are one higher). Clouds appear at Leaflet 8 and
// fade out in close.
export const FADE_IN_START = ZONE_OVERLAY_MIN_ZOOM
export const FADE_IN_END = FADE_IN_START + 1
export const SPARKLE_MIN_ZOOM = 9
export const LOCK_MIN_ZOOM = 7
export const LOCK_MAX_ZOOM = 11
export const SPARKLE_PHASES = [0, 1]
export const cloudLayerId = (g) => `territory-zone-cloud-${g}`
export const sparkleLayerId = (ph) => `territory-zone-sparkle-${ph}`
export const MIST_LAYER = 'territory-zone-mist'
export const TINT_LAYER = 'territory-zone-tint'
export const RIM_GLOW_LAYER = 'territory-zone-glow'
export const RIM_LAYER = 'territory-zone-edge'
// Debug switches for bisecting a crash on a device, read from localStorage
// 'zoneFogDebug' (comma list): off = no overlay at all, nocloud = tint, mist
// and rim only, noglobe = never mount the globe (read in TerritoryMap.jsx).
export function readZoneFogFlags() {
  try {
    const raw = globalThis.localStorage?.getItem('zoneFogDebug') || ''
    return new Set(
      raw
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean)
    )
  } catch {
    return new Set()
  }
}

const empty = () => ({ type: 'FeatureCollection', features: [] })
export const zoneSourceData = (overlay) => overlay?.source ?? empty()
export const edgeData = (overlay) =>
  overlay?.edge
    ? { type: 'FeatureCollection', features: [overlay.edge] }
    : empty()
export const lockData = (overlay) => overlay?.locks ?? empty()

// icon-size that makes a sprite span its real width on the ground: zoom
// interpolated, base 2, so it DOUBLES per zoom level and the bank stays dense
// and touching at every zoom (`m` = ground width / sprite css width).
const metersPerPxAt0 = 78271.517
const sizeAt = (z) => ['*', ['get', 'm'], 2 ** z / metersPerPxAt0]
const ICON_SIZE = [
  'interpolate',
  ['exponential', 2],
  ['zoom'],
  5,
  sizeAt(5),
  15,
  sizeAt(15),
]
// opacity: 0 below the overlay's start zoom, full from FADE_IN_END.
const fadeIn = (v) => [
  'interpolate',
  ['linear'],
  ['zoom'],
  FADE_IN_START,
  0,
  FADE_IN_END,
  v,
]
// clouds: fade in over CLOUD_FADE_IN levels from CLOUD_MIN_ZOOM (where a cloud
// is a few px), fade out as they swell close in. Per-feature `op` (the
// see-through rows).
const cloudFade = [
  'interpolate',
  ['linear'],
  ['zoom'],
  CLOUD_MIN_ZOOM,
  0,
  CLOUD_MIN_ZOOM + CLOUD_FADE_IN,
  ['get', 'op'],
  CLOUD_FADE_OUT_FROM,
  ['get', 'op'],
  CLOUD_MAX_ZOOM,
  0,
]
const fadeInGet = (prop) => [
  'interpolate',
  ['linear'],
  ['zoom'],
  FADE_IN_START,
  0,
  FADE_IN_END,
  ['get', prop],
]
const is = (k) => ['==', ['get', 'k'], k]

// Low-zoom fixed-size tier layer: ~50-70 px sprites, pushed outward from the
// rim by icon-offset (px), fading in/out over PX_FADE zoom levels.
function pxCloudLayer(group, image) {
  const { from, to } = PX_TIERS[Number(group.slice(1))]
  return {
    id: cloudLayerId(group),
    type: 'symbol',
    source: ZONE_SOURCE,
    minzoom: from - PX_FADE,
    maxzoom: to + PX_FADE,
    filter: ['all', is('c'), ['==', ['get', 'g'], group]],
    layout: {
      'icon-image': image,
      'icon-size': ['*', ['get', 'sc'], PX_SCALE],
      'icon-offset': ['get', 'off'],
      'icon-rotation-alignment': 'map',
      'icon-pitch-alignment': 'map',
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
      'symbol-sort-key': ['get', 'z'],
    },
    paint: {
      'icon-opacity': [
        'interpolate',
        ['linear'],
        ['zoom'],
        from - PX_FADE,
        0,
        from,
        ['get', 'op'],
        to,
        ['get', 'op'],
        to + PX_FADE,
        0,
      ],
      'icon-translate': [0, 0],
    },
  }
}

// The drifting fill: three depth layers on their own source, rebuilt on
// moveend (cloudFill.js). Ground-sized, so they keep the bank dense and touching
// at every zoom; translate is animated by cloudMotion.js.
function fillLayer(L, image) {
  return {
    id: fillLayerId(L.key),
    type: 'symbol',
    source: ZONE_FILL_SOURCE,
    minzoom: FILL_MIN_ZOOM,
    maxzoom: FILL_MAX_ZOOM,
    filter: ['all', is('c'), ['==', ['get', 'g'], L.key]],
    layout: {
      'icon-image': image,
      'icon-size': ICON_SIZE,
      'icon-rotation-alignment': 'map',
      'icon-pitch-alignment': 'map',
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
      'symbol-sort-key': ['get', 'z'],
    },
    paint: {
      'icon-opacity': [
        'interpolate',
        ['linear'],
        ['zoom'],
        FILL_MIN_ZOOM,
        0,
        FILL_MIN_ZOOM + FILL_FADE_IN,
        ['get', 'op'],
        FILL_FADE_OUT_FROM,
        ['get', 'op'],
        FILL_MAX_ZOOM,
        0,
      ],
      'icon-translate': [0, 0],
    },
  }
}

function cloudLayer(group, image) {
  if (PX_GROUPS.includes(group)) return pxCloudLayer(group, image)
  return {
    id: cloudLayerId(group),
    type: 'symbol',
    source: ZONE_SOURCE,
    minzoom: CLOUD_MIN_ZOOM,
    maxzoom: CLOUD_MAX_ZOOM,
    filter: ['all', is('c'), ['==', ['get', 'g'], group]],
    layout: {
      'icon-image': image,
      'icon-size': ICON_SIZE,
      'icon-rotation-alignment': 'map',
      'icon-pitch-alignment': 'map',
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
      // southern clouds over the ones behind them
      'symbol-sort-key': ['get', 'z'],
    },
    paint: {
      'icon-opacity': cloudFade,
      'icon-translate': [0, 0],
    },
  }
}

// Layer specs in draw order (also what the tests check).
export function zoneFogLayerSpecs({ theme = 'light', flags } = {}) {
  const pal = CLOUD_THEMES[theme] ?? CLOUD_THEMES.light
  const f = flags ?? new Set()
  const out = [
    {
      id: TINT_LAYER,
      type: 'fill',
      source: ZONE_SOURCE,
      minzoom: ZONE_OVERLAY_MIN_ZOOM,
      filter: is('tint'),
      paint: {
        'fill-color': rgbCss(pal.tint),
        'fill-opacity': fadeIn(pal.tintOpacity),
        'fill-antialias': false,
      },
    },
    {
      // all bands in one layer; each feature carries its own low opacity and
      // they stack, so the shade is densest at the edge and fades outward
      id: MIST_LAYER,
      type: 'fill',
      source: ZONE_SOURCE,
      minzoom: ZONE_OVERLAY_MIN_ZOOM,
      filter: is('mist'),
      paint: {
        'fill-color': rgbCss(pal.mist),
        'fill-opacity': fadeInGet('op'),
        'fill-antialias': false,
      },
    },
  ]
  if (!f.has('nocloud')) {
    const image = ['concat', `tz-cloud-${theme}-`, ['get', 'img']]
    for (const g of PX_GROUPS) out.push(cloudLayer(g, image))
    for (const L of FILL_LAYERS) out.push(fillLayer(L, image))
    for (const g of CLOUD_GROUPS) out.push(cloudLayer(g, image))
    for (const ph of SPARKLE_PHASES) {
      out.push({
        id: sparkleLayerId(ph),
        type: 'symbol',
        source: ZONE_SOURCE,
        minzoom: SPARKLE_MIN_ZOOM,
        maxzoom: CLOUD_MAX_ZOOM,
        filter: ['all', is('sp'), ['==', ['get', 'ph'], ph]],
        layout: {
          'icon-image': SPARKLE_IMAGE_ID(theme),
          'icon-size': 0.5,
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
        paint: {
          'icon-opacity': 0.7,
          'icon-opacity-transition': { duration: 600, delay: 0 },
        },
      })
    }
  }
  out.push(
    {
      // The glowing rim: a blurred white-cyan copy of the edge...
      id: RIM_GLOW_LAYER,
      type: 'line',
      source: ZONE_SOURCE,
      minzoom: ZONE_OVERLAY_MIN_ZOOM,
      filter: is('edge'),
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': rgbCss(pal.rim),
        'line-width': 7,
        'line-blur': 5,
        'line-opacity': fadeIn(0.75),
      },
    },
    {
      // ...and the thin crisp line itself, on the true boundary.
      id: RIM_LAYER,
      type: 'line',
      source: ZONE_SOURCE,
      minzoom: ZONE_OVERLAY_MIN_ZOOM,
      filter: is('edge'),
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#ffffff',
        'line-width': 1.5,
        'line-opacity': fadeIn(0.95),
      },
    }
  )
  return out
}

function ensureImages(glMap, theme) {
  for (const { id, image } of [
    ...cloudImages(theme),
    { id: SPARKLE_IMAGE_ID(theme), image: sparkleImage(theme) },
  ]) {
    if (!glMap.hasImage(id)) glMap.addImage(id, image, { pixelRatio: 2 })
  }
}

// Call on every style.load (a new style starts without our layers). Only ever
// for the flat basemap - never the globe.
export function addZoneFog(glMap, overlay, { theme = 'light' } = {}) {
  const flags = readZoneFogFlags()
  if (flags.has('off')) return
  if (!glMap.getSource(ZONE_FILL_SOURCE)) {
    glMap.addSource(ZONE_FILL_SOURCE, {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    })
  }
  if (!glMap.getSource(ZONE_SOURCE)) {
    glMap.addSource(ZONE_SOURCE, {
      type: 'geojson',
      data: zoneSourceData(overlay),
    })
  }
  if (!flags.has('nocloud')) ensureImages(glMap, theme)
  for (const spec of zoneFogLayerSpecs({ theme, flags })) {
    if (!glMap.getLayer(spec.id)) glMap.addLayer(spec)
  }
}

// Light <-> dark map: recolour the tint, mist and rim, point the clouds and
// sparkles at the other sprite set, restyle the badge. Cheap property changes,
// no layers re-added. Works on the base canvas (tint, clouds) and on the labels
// canvas (badge); each part skips what is absent.
export function setZoneTheme(glMap, theme) {
  const pal = CLOUD_THEMES[theme] ?? CLOUD_THEMES.light
  if (glMap.getLayer(TINT_LAYER)) {
    glMap.setPaintProperty(TINT_LAYER, 'fill-color', rgbCss(pal.tint))
    glMap.setPaintProperty(TINT_LAYER, 'fill-opacity', fadeIn(pal.tintOpacity))
    glMap.setPaintProperty(MIST_LAYER, 'fill-color', rgbCss(pal.mist))
    glMap.setPaintProperty(RIM_GLOW_LAYER, 'line-color', rgbCss(pal.rim))
  }
  if (glMap.getLayer(cloudLayerId('f'))) {
    ensureImages(glMap, theme)
    for (const id of [
      ...ALL_CLOUD_GROUPS.map(cloudLayerId),
      ...FILL_LAYERS.map((L) => fillLayerId(L.key)),
    ]) {
      glMap.setLayoutProperty(id, 'icon-image', [
        'concat',
        `tz-cloud-${theme}-`,
        ['get', 'img'],
      ])
    }
    for (const ph of SPARKLE_PHASES) {
      glMap.setLayoutProperty(
        sparkleLayerId(ph),
        'icon-image',
        SPARKLE_IMAGE_ID(theme)
      )
    }
  }
  if (glMap.getLayer(ZONE_LOCK_LAYER)) {
    const id = BADGE_IMAGE_ID(theme)
    if (!glMap.hasImage(id)) {
      glMap.addImage(id, badgeImage(theme), BADGE_IMAGE_OPTIONS)
    }
    glMap.setLayoutProperty(ZONE_LOCK_LAYER, 'icon-image', id)
    glMap.setPaintProperty(ZONE_LOCK_LAYER, 'text-color', rgbCss(pal.text))
  }
}

// A later zones update (the ETag changed): swap the data only, the layers stay.
export function updateZoneFog(glMap, overlay) {
  glMap.getSource(ZONE_SOURCE)?.setData(zoneSourceData(overlay))
}

// "Territory zone edge" along the boundary, high zoom only. Lives on the
// labels canvas (above parcels and trails, like place names). Borrows the
// style's own font stack so the glyphs always exist.
export function addZoneLabel(glMap, overlay) {
  if (!glMap.getSource(ZONE_EDGE_SOURCE)) {
    glMap.addSource(ZONE_EDGE_SOURCE, {
      type: 'geojson',
      data: edgeData(overlay),
    })
  }
  if (glMap.getLayer(ZONE_LABEL_LAYER)) return
  const font = glMap
    .getStyle()
    ?.layers?.find((l) => l.type === 'symbol' && l.layout?.['text-font'])
    ?.layout['text-font']
  glMap.addLayer({
    id: ZONE_LABEL_LAYER,
    type: 'symbol',
    source: ZONE_EDGE_SOURCE,
    minzoom: ZONE_LABEL_MIN_ZOOM,
    layout: {
      'symbol-placement': 'line',
      'symbol-spacing': 500,
      'text-field': 'Territory zone edge',
      'text-size': 12,
      'text-letter-spacing': 0.05,
      ...(font ? { 'text-font': font } : {}),
    },
    paint: {
      'text-color': '#4b5563',
      'text-halo-color': '#ffffff',
      'text-halo-width': 1.5,
      'text-opacity': 0.85,
    },
  })
}

export function updateZoneLabel(glMap, overlay) {
  glMap.getSource(ZONE_EDGE_SOURCE)?.setData(edgeData(overlay))
  glMap.getSource(ZONE_LOCK_SOURCE)?.setData(lockData(overlay))
}

// The "Not rolled out yet" padlock pill, mid zoom only (Leaflet 8-11), out in
// the big clouded areas. Labels canvas, like the edge label; the pill is a
// stretchable sprite that icon-text-fit sizes to the text, and the text borrows
// the style's font stack so the glyphs always exist.
export function addZoneLockLabel(glMap, overlay, theme = 'light') {
  if (!glMap.getSource(ZONE_LOCK_SOURCE)) {
    glMap.addSource(ZONE_LOCK_SOURCE, {
      type: 'geojson',
      data: lockData(overlay),
    })
  }
  const iconId = BADGE_IMAGE_ID(theme)
  if (!glMap.hasImage(iconId)) {
    glMap.addImage(iconId, badgeImage(theme), BADGE_IMAGE_OPTIONS)
  }
  if (glMap.getLayer(ZONE_LOCK_LAYER)) return
  const pal = CLOUD_THEMES[theme] ?? CLOUD_THEMES.light
  const font = glMap
    .getStyle()
    ?.layers?.find((l) => l.type === 'symbol' && l.layout?.['text-font'])
    ?.layout['text-font']
  const fade = ['interpolate', ['linear'], ['zoom'], 10, 1, LOCK_MAX_ZOOM, 0]
  glMap.addLayer({
    id: ZONE_LOCK_LAYER,
    type: 'symbol',
    source: ZONE_LOCK_SOURCE,
    minzoom: LOCK_MIN_ZOOM,
    maxzoom: LOCK_MAX_ZOOM,
    layout: {
      'icon-image': iconId,
      'icon-text-fit': 'width',
      'icon-text-fit-padding': [0, 0, 0, 0],
      'text-field': 'Not rolled out yet',
      'text-size': 13,
      'text-anchor': 'center',
      'text-max-width': 20,
      'text-padding': 6,
      ...(font ? { 'text-font': font } : {}),
    },
    paint: {
      'text-color': rgbCss(pal.text),
      'text-opacity': fade,
      'icon-opacity': fade,
    },
  })
}
