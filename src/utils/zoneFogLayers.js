import { FOG_OFFSETS_M, fogLayerOpacities } from './territoryZoneOverlay'

// Puts the zone fog on a MapLibre map (the flat basemap and the globe use the
// same code). MapLibre tessellates polygons-with-holes itself, so the holes
// stay holes at every zoom (the old Leaflet SVG path clipped each ring against
// the viewport separately). Layer ids all start with `territory-zone` -
// hideSymbolLayers in TerritoryMap.jsx leaves those alone.
//
// Order (bottom -> top): fog masks (outermost fade last), hatch texture, edge
// glow, crisp edge. The flat basemap lives in Leaflet's tile pane, so all of
// this is automatically UNDER parcels, trails (overlay pane) and the labels
// canvas (its own pane above them).

export const ZONE_SOURCE = 'territory-zone'
export const ZONE_EDGE_SOURCE = 'territory-zone-edge'
export const ZONE_HATCH_IMAGE = 'territory-zone-hatch'
export const ZONE_LABEL_LAYER = 'territory-zone-label'
export const FOG_COLOR = '#6b7280'
export const ZONE_LABEL_MIN_ZOOM = 14

const HATCH_SIZE = 8

// A tiny seamless diagonal hatch, generated in code (no asset, no canvas):
// RGBA, drawn at pixelRatio 2 so it reads as fine lines.
export function createHatchImage() {
  const data = new Uint8Array(HATCH_SIZE * HATCH_SIZE * 4)
  for (let y = 0; y < HATCH_SIZE; y++) {
    for (let x = 0; x < HATCH_SIZE; x++) {
      const d = (x + y) % HATCH_SIZE
      const alpha = d === 0 ? 255 : d === 1 ? 90 : 0
      const i = (y * HATCH_SIZE + x) * 4
      data[i] = 55
      data[i + 1] = 65
      data[i + 2] = 81
      data[i + 3] = alpha
    }
  }
  return { width: HATCH_SIZE, height: HATCH_SIZE, data }
}

const empty = () => ({ type: 'FeatureCollection', features: [] })
export const fogData = (overlay) => overlay?.fog ?? empty()
export const edgeData = (overlay) =>
  overlay ? { type: 'FeatureCollection', features: [overlay.edge] } : empty()

// Layer specs in draw order (also what the tests check).
export function zoneFogLayerSpecs() {
  const opacities = fogLayerOpacities()
  const last = FOG_OFFSETS_M.length - 1
  return [
    ...FOG_OFFSETS_M.map((_, i) => ({
      id: `territory-zone-fog-${i}`,
      type: 'fill',
      source: ZONE_SOURCE,
      filter: ['==', ['get', 'step'], i],
      paint: {
        'fill-color': FOG_COLOR,
        'fill-opacity': opacities[i],
        'fill-antialias': false,
      },
    })),
    {
      id: 'territory-zone-hatch',
      type: 'fill',
      source: ZONE_SOURCE,
      filter: ['==', ['get', 'step'], last],
      paint: {
        'fill-pattern': ZONE_HATCH_IMAGE,
        'fill-opacity': 0.35,
        'fill-antialias': false,
      },
    },
    {
      id: 'territory-zone-glow',
      type: 'line',
      source: ZONE_EDGE_SOURCE,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#fff3c4',
        'line-width': 7,
        'line-blur': 6,
        'line-opacity': 0.4,
      },
    },
    {
      id: 'territory-zone-edge',
      type: 'line',
      source: ZONE_EDGE_SOURCE,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#ffffff',
        'line-width': 1.5,
        'line-opacity': 0.9,
      },
    },
  ]
}

// Call on every style.load (a new style starts without our layers).
export function addZoneFog(glMap, overlay) {
  if (!glMap.getSource(ZONE_SOURCE)) {
    glMap.addSource(ZONE_SOURCE, { type: 'geojson', data: fogData(overlay) })
  }
  if (!glMap.getSource(ZONE_EDGE_SOURCE)) {
    glMap.addSource(ZONE_EDGE_SOURCE, {
      type: 'geojson',
      data: edgeData(overlay),
    })
  }
  if (!glMap.hasImage(ZONE_HATCH_IMAGE)) {
    glMap.addImage(ZONE_HATCH_IMAGE, createHatchImage(), { pixelRatio: 2 })
  }
  for (const spec of zoneFogLayerSpecs()) {
    if (!glMap.getLayer(spec.id)) glMap.addLayer(spec)
  }
}

// A later zones update: swap the data only (the layers stay).
export function updateZoneFog(glMap, overlay) {
  glMap.getSource(ZONE_SOURCE)?.setData(fogData(overlay))
  glMap.getSource(ZONE_EDGE_SOURCE)?.setData(edgeData(overlay))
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
}
