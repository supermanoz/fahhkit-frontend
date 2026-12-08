import { describe, expect, it, vi } from 'vitest'
import {
  ZONE_HATCH_IMAGE,
  ZONE_LABEL_LAYER,
  ZONE_LABEL_MIN_ZOOM,
  addZoneFog,
  addZoneLabel,
  createHatchImage,
  updateZoneFog,
  zoneFogLayerSpecs,
} from './zoneFogLayers'
import { buildZoneOverlay } from './territoryZoneOverlay'

const overlay = buildZoneOverlay({
  matchRadiusMeters: 15000,
  cities: [{ latitude: 27.7172, longitude: 85.324 }],
})

// Just enough of a MapLibre map to record what is added, in order.
function fakeMap({ fonts = ['Noto Sans Regular'] } = {}) {
  const sources = {}
  const layers = []
  const images = new Set()
  return {
    sources,
    layers,
    images,
    getSource: (id) => sources[id],
    addSource: vi.fn((id, def) => {
      sources[id] = { ...def, setData: vi.fn() }
    }),
    getLayer: (id) => layers.find((l) => l.id === id),
    addLayer: vi.fn((l) => layers.push(l)),
    hasImage: (id) => images.has(id),
    addImage: vi.fn((id) => images.add(id)),
    getStyle: () => ({
      layers: [{ type: 'symbol', layout: { 'text-font': fonts } }],
    }),
  }
}

describe('zone fog layers', () => {
  it('draw order: fog masks, then hatch, then glow, then the crisp edge', () => {
    const ids = zoneFogLayerSpecs().map((l) => l.id)
    expect(ids).toEqual([
      'territory-zone-fog-0',
      'territory-zone-fog-1',
      'territory-zone-fog-2',
      'territory-zone-fog-3',
      'territory-zone-fog-4',
      'territory-zone-hatch',
      'territory-zone-glow',
      'territory-zone-edge',
    ])
  })

  it('every layer is ours (prefix keeps hideSymbolLayers away from it)', () => {
    for (const l of zoneFogLayerSpecs()) {
      expect(l.id.startsWith('territory-zone')).toBe(true)
    }
  })

  it('fog opacities rise outward, no animation properties anywhere', () => {
    const fog = zoneFogLayerSpecs().filter((l) => l.id.includes('fog'))
    const opacities = fog.map((l) => l.paint['fill-opacity'])
    expect(opacities[0]).toBeCloseTo(0.15, 2)
    expect(opacities.every((o) => o > 0 && o < 1)).toBe(true)
    expect(JSON.stringify(zoneFogLayerSpecs())).not.toMatch(
      /transition|animat|shimmer/i
    )
  })

  it('the hatch texture sits on the outermost mask only', () => {
    const hatch = zoneFogLayerSpecs().find((l) => l.id.endsWith('hatch'))
    expect(hatch.filter).toEqual(['==', ['get', 'step'], 4])
    expect(hatch.paint['fill-pattern']).toBe(ZONE_HATCH_IMAGE)
  })

  it('addZoneFog adds sources, the image and the layers once (safe to repeat)', () => {
    const map = fakeMap()
    addZoneFog(map, overlay)
    addZoneFog(map, overlay)
    expect(map.layers.map((l) => l.id)).toEqual(
      zoneFogLayerSpecs().map((l) => l.id)
    )
    expect(map.addSource).toHaveBeenCalledTimes(2)
    expect(map.addImage).toHaveBeenCalledTimes(1)
    expect(map.sources['territory-zone'].data.features).toHaveLength(5)
  })

  it('no zones: the layers exist but hold nothing (never a world-wide gray)', () => {
    const map = fakeMap()
    addZoneFog(map, null)
    expect(map.sources['territory-zone'].data.features).toEqual([])
    expect(map.sources['territory-zone-edge'].data.features).toEqual([])
  })

  it('a zones update only swaps data - no layers re-added', () => {
    const map = fakeMap()
    addZoneFog(map, null)
    const added = map.addLayer.mock.calls.length
    updateZoneFog(map, overlay)
    expect(map.addLayer.mock.calls.length).toBe(added)
    expect(map.sources['territory-zone'].setData).toHaveBeenCalledTimes(1)
    expect(
      map.sources['territory-zone'].setData.mock.calls[0][0].features
    ).toHaveLength(5)
  })

  it('the edge label is high-zoom only and borrows the style font', () => {
    const map = fakeMap({ fonts: ['Fancy Bold'] })
    addZoneLabel(map, overlay)
    addZoneLabel(map, overlay)
    expect(map.layers).toHaveLength(1)
    const label = map.layers[0]
    expect(label.id).toBe(ZONE_LABEL_LAYER)
    expect(label.minzoom).toBe(ZONE_LABEL_MIN_ZOOM)
    expect(label.minzoom).toBeGreaterThanOrEqual(14)
    expect(label.layout['text-field']).toBe('Territory zone edge')
    expect(label.layout['symbol-placement']).toBe('line')
    expect(label.layout['text-font']).toEqual(['Fancy Bold'])
  })

  it('hatch image is a small seamless RGBA tile', () => {
    const { width, height, data } = createHatchImage()
    expect(data).toHaveLength(width * height * 4)
    expect(width).toBeLessThanOrEqual(16)
    const alpha = (x, y) => data[(y * width + x) * 4 + 3]
    // Diagonal: (0,0) and (1,width-1) are on the line; wraps seamlessly.
    expect(alpha(0, 0)).toBe(255)
    expect(alpha(1, width - 1)).toBe(255)
    expect(alpha(3, 0)).toBe(0)
  })
})
