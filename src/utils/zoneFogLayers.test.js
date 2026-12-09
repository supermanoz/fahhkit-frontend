import { describe, expect, it, vi } from 'vitest'
import {
  ALL_CLOUD_GROUPS,
  CLOUD_GROUPS,
  CLOUD_MAX_ZOOM,
  CLOUD_MIN_ZOOM,
  MIST_LAYER,
  FADE_IN_START,
  LOCK_MAX_ZOOM,
  RIM_GLOW_LAYER,
  RIM_LAYER,
  TINT_LAYER,
  ZONE_LABEL_LAYER,
  ZONE_LABEL_MIN_ZOOM,
  ZONE_LOCK_LAYER,
  ZONE_LOCK_SOURCE,
  ZONE_SOURCE,
  addZoneFog,
  addZoneLabel,
  addZoneLockLabel,
  setZoneTheme,
  updateZoneFog,
  zoneFogLayerSpecs,
} from './zoneFogLayers'
import { buildZoneOverlay } from './territoryZoneOverlay'
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec'
import { CLOUD_SPRITE_PX, PX_SCALE } from './cloudField'
import { GLOBE_EXIT_ZOOM, ZONE_OVERLAY_MIN_ZOOM } from './globeZoom'
import {
  CLOUD_THEMES,
  WANTED_LOOK,
  createBadgePill,
  createCloudSprite,
  rgbCss,
} from './cloudSprites'
import { applyChain } from './cssFilterMath'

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
    setPaintProperty: vi.fn(),
    setLayoutProperty: vi.fn(),
    getStyle: () => ({
      layers: [{ type: 'symbol', layout: { 'text-font': fonts } }],
    }),
  }
}

describe('zone shade layers', () => {
  it('draw order: tint, one smooth mist layer, low-zoom tiers, three drifting fill depths, the static bank, sparkles, rim glow, rim', () => {
    expect(zoneFogLayerSpecs().map((l) => l.id)).toEqual([
      'territory-zone-tint',
      'territory-zone-mist',
      'territory-zone-cloud-p0',
      'territory-zone-cloud-p1',
      'territory-zone-fill-back',
      'territory-zone-fill-mid',
      'territory-zone-fill-front',
      'territory-zone-cloud-m',
      'territory-zone-cloud-f',
      'territory-zone-sparkle-0',
      'territory-zone-sparkle-1',
      'territory-zone-glow',
      'territory-zone-edge',
    ])
  })

  it('ONE overlay on ONE source: every layer reads territory-zone and picks its features by k', () => {
    for (const l of zoneFogLayerSpecs()) {
      // everything on one source, except the drifting fill (its own source,
      // rebuilt on moveend without re-tiling the zone shapes)
      expect(l.source).toBe(
        l.id.includes('-fill-') ? 'territory-zone-fill' : ZONE_SOURCE
      )
      expect(l.id.startsWith('territory-zone')).toBe(true)
      expect(JSON.stringify(l.filter)).toMatch(/"k"/)
    }
    const all = JSON.stringify(zoneFogLayerSpecs())
    expect(all).not.toMatch(/hatch|fill-pattern|circle|line-offset/)
  })

  it('the shade is flat fills only (tint ~30% white-lavender, mist bands) - no blurred offset line anywhere', () => {
    const fills = zoneFogLayerSpecs().filter((l) => l.type === 'fill')
    expect(fills).toHaveLength(2) // tint + mist
    const tint = fills.find((l) => l.id === TINT_LAYER)
    // opacity is a zoom fade up to the theme value
    expect(tint.paint['fill-opacity'].at(-1)).toBeCloseTo(0.4, 1)
    for (const l of zoneFogLayerSpecs().filter((x) => x.type === 'line')) {
      expect(l.paint['line-offset']).toBeUndefined()
    }
  })

  it('light and dark variants: dark clouds are softer, never pure white', () => {
    expect(CLOUD_THEMES.light.fill).toEqual([255, 255, 255])
    expect(Math.min(...CLOUD_THEMES.dark.fill)).toBeLessThan(255)
    const dark = zoneFogLayerSpecs({ theme: 'dark' }).find(
      (l) => l.id === TINT_LAYER
    )
    expect(dark.paint['fill-color']).toBe(rgbCss(CLOUD_THEMES.dark.tint))
    const sprite = zoneFogLayerSpecs({ theme: 'dark' }).find((l) =>
      l.id.endsWith('cloud-f')
    )
    expect(JSON.stringify(sprite.layout['icon-image'])).toContain('dark')
  })

  it('FADES OUT BELOW ZOOM 5: nothing is drawn under 4.5, everything ramps in by 5.5, clouds start at 7', () => {
    expect(ZONE_OVERLAY_MIN_ZOOM).toBe(4.5)
    // the globe's MapLibre zoom tops out at GLOBE_EXIT_ZOOM - 1
    expect(ZONE_OVERLAY_MIN_ZOOM).toBeGreaterThan(GLOBE_EXIT_ZOOM - 1)
    for (const l of zoneFogLayerSpecs()) {
      expect(l.minzoom).toBeGreaterThanOrEqual(ZONE_OVERLAY_MIN_ZOOM)
      const op = l.paint['fill-opacity'] ?? l.paint['line-opacity']
      if (op && l.type !== 'symbol') {
        expect(op.slice(0, 5)).toEqual([
          'interpolate',
          ['linear'],
          ['zoom'],
          FADE_IN_START,
          0,
        ])
      }
    }
    const clouds = zoneFogLayerSpecs().filter((x) => x.type === 'symbol')
    for (const l of clouds) {
      expect(l.minzoom).toBeGreaterThanOrEqual(7)
      expect(l.maxzoom).toBeGreaterThan(l.minzoom)
    }
    expect(CLOUD_MIN_ZOOM).toBeGreaterThanOrEqual(7)
    expect(CLOUD_MAX_ZOOM).toBeGreaterThan(CLOUD_MIN_ZOOM)
  })

  it('low-zoom tiers: fixed px size (not ground metres), outward icon-offset, cross-fade into the bank', () => {
    const p1 = zoneFogLayerSpecs().find((l) => l.id.endsWith('cloud-p1'))
    expect(JSON.stringify(p1.layout['icon-size'])).not.toContain('zoom')
    expect(p1.layout['icon-offset']).toEqual(['get', 'off'])
    const lrg = (CLOUD_SPRITE_PX.l / 2) * PX_SCALE
    expect(lrg * 1.1).toBeGreaterThanOrEqual(50)
    expect(lrg * 1.1).toBeLessThanOrEqual(110)
    // the last tier is still shown while the bank is fading in
    expect(p1.maxzoom).toBeGreaterThan(CLOUD_MIN_ZOOM + 0.6)
    // the bank itself starts only where a 2.5 km cloud is a real sprite
    const f = zoneFogLayerSpecs().find((l) => l.id.endsWith('cloud-f'))
    expect(f.minzoom).toBe(CLOUD_MIN_ZOOM)
    expect(CLOUD_MIN_ZOOM).toBeGreaterThanOrEqual(10)
  })

  it('clouds are sized by GEOGRAPHY: icon-size interpolates exponentially (doubles per zoom level)', () => {
    const size = zoneFogLayerSpecs().find((l) => l.id.endsWith('cloud-f'))
      .layout['icon-size']
    expect(size.slice(0, 3)).toEqual([
      'interpolate',
      ['exponential', 2],
      ['zoom'],
    ])
    const at = (z) => size[size.indexOf(z) + 1]
    expect(at(15)[2] / at(5)[2]).toBeCloseTo(2 ** 10, 6)
  })

  it('the ground-sized bank fades in from zoom 10 and out close in; low-zoom tiers are fixed-size px and hand over to it', () => {
    for (const g of CLOUD_GROUPS) {
      const l = zoneFogLayerSpecs().find(
        (x) => x.id === `territory-zone-cloud-${g}`
      )
      expect(l.minzoom).toBe(CLOUD_MIN_ZOOM)
      expect(l.maxzoom).toBe(CLOUD_MAX_ZOOM)
      const op = l.paint['icon-opacity']
      expect(op.slice(0, 3)).toEqual(['interpolate', ['linear'], ['zoom']])
      expect(op[4]).toBe(0)
      expect(JSON.stringify(op)).toContain('"op"')
    }
  })

  it("EVERY layer passes MapLibre's own style validation (an invalid layer is silently not drawn)", () => {
    const style = {
      version: 8,
      sources: {
        [ZONE_SOURCE]: {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        },
        'territory-zone-fill': {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        },
      },
      glyphs: 'x/{fontstack}/{range}.pbf',
      layers: [
        ...zoneFogLayerSpecs({ theme: 'light' }),
        ...zoneFogLayerSpecs({ theme: 'dark' }).map((l) => ({
          ...l,
          id: `${l.id}-d`,
        })),
      ],
    }
    expect(validateStyleMin(style).map((e) => e.message)).toEqual([])
  })

  it('addZoneFog puts everything on the one source, once, with the images (safe to repeat)', () => {
    const map = fakeMap()
    addZoneFog(map, overlay)
    const n = map.layers.length
    addZoneFog(map, overlay)
    expect(map.layers).toHaveLength(n)
    expect(map.addSource).toHaveBeenCalledTimes(2) // zone + drifting fill
    const data = map.sources[ZONE_SOURCE].data
    const kinds = new Set(data.features.map((f) => f.properties.k))
    expect([...kinds].sort()).toEqual(['c', 'edge', 'mist', 'sp', 'tint'])
    // 6 clouds + sparkle, shadows are baked in
    expect(map.addImage).toHaveBeenCalledTimes(6 + 1)
    expect(map.layers.some((l) => l.id.includes('shadow'))).toBe(false)
  })

  it('no zones: the layers exist but hold nothing (never a world-wide tint)', () => {
    const map = fakeMap()
    addZoneFog(map, null)
    expect(map.sources[ZONE_SOURCE].data.features).toEqual([])
  })

  it('a zones update (new ETag) only swaps data - one setData, no layers re-added', () => {
    const map = fakeMap()
    addZoneFog(map, null)
    const added = map.addLayer.mock.calls.length
    updateZoneFog(map, overlay)
    expect(map.addLayer.mock.calls.length).toBe(added)
    expect(map.sources[ZONE_SOURCE].setData).toHaveBeenCalledTimes(1)
    expect(
      map.sources[ZONE_SOURCE].setData.mock.calls[0][0].features.length
    ).toBeGreaterThan(100)
  })

  it('theme switch recolours the tint and mist and repoints clouds and sparkles, no re-add', () => {
    const map = fakeMap()
    addZoneFog(map, overlay)
    const added = map.addLayer.mock.calls.length
    setZoneTheme(map, 'dark')
    expect(map.addLayer.mock.calls.length).toBe(added)
    expect(map.setPaintProperty).toHaveBeenCalledWith(
      TINT_LAYER,
      'fill-color',
      rgbCss(CLOUD_THEMES.dark.tint)
    )
    expect(map.setPaintProperty).toHaveBeenCalledWith(
      MIST_LAYER,
      'fill-color',
      rgbCss(CLOUD_THEMES.dark.mist)
    )
    expect(map.setLayoutProperty).toHaveBeenCalledTimes(
      ALL_CLOUD_GROUPS.length + 3 + 2
    )
  })

  it('debug flags: nocloud leaves tint, mist and rim only', () => {
    const ids = zoneFogLayerSpecs({ flags: new Set(['nocloud']) }).map(
      (l) => l.id
    )
    expect(ids.some((i) => i.includes('cloud') || i.includes('sparkle'))).toBe(
      false
    )
    expect(ids).toContain(TINT_LAYER)
    expect(ids).toContain(RIM_LAYER)
    expect(RIM_GLOW_LAYER).toBeTruthy()
  })

  it('the edge label is high-zoom only and borrows the style font', () => {
    const map = fakeMap({ fonts: ['Fancy Bold'] })
    addZoneLabel(map, overlay)
    addZoneLabel(map, overlay)
    expect(map.layers).toHaveLength(1)
    const label = map.layers[0]
    expect(label.id).toBe(ZONE_LABEL_LAYER)
    expect(label.minzoom).toBe(ZONE_LABEL_MIN_ZOOM)
    expect(label.layout['text-font']).toEqual(['Fancy Bold'])
  })

  it('"Not rolled out yet" badge: ONE point, mid zoom only (8-11), gone when zoomed in close', () => {
    const map = fakeMap({ fonts: ['Fancy Bold'] })
    addZoneLockLabel(map, overlay)
    addZoneLockLabel(map, overlay)
    const lock = map.layers.filter((l) => l.id === ZONE_LOCK_LAYER)
    expect(lock).toHaveLength(1)
    expect(lock[0].layout['text-field']).toBe('Not rolled out yet')
    expect(lock[0].minzoom).toBe(7) // MapLibre 7 = Leaflet 8
    expect(lock[0].maxzoom).toBe(LOCK_MAX_ZOOM) // MapLibre 11 = Leaflet 12
    expect(lock[0].layout['text-font']).toEqual(['Fancy Bold'])
    expect(lock[0].layout['icon-text-fit']).toBe('width')
    expect(map.sources[ZONE_LOCK_SOURCE].data.features).toHaveLength(1)
  })
})

describe('sprites', () => {
  const opaque = (s) => {
    let n = 0
    for (let i = 3; i < s.data.length; i += 4) if (s.data[i] > 200) n++
    return n / (s.width * s.height)
  }
  it.each(['s', 'm', 'l'])(
    '%s cloud: flat body, outline and underside band',
    (k) => {
      const sprite = createCloudSprite(k, 'a', 'light')
      expect(sprite.data).toHaveLength(sprite.width * sprite.height * 4)
      expect(opaque(sprite)).toBeGreaterThan(0.2)
      const colors = new Set()
      for (let i = 0; i < sprite.data.length; i += 4) {
        if (sprite.data[i + 3] === 255) {
          colors.add(
            `${sprite.data[i]},${sprite.data[i + 1]},${sprite.data[i + 2]}`
          )
        }
      }
      expect(colors.has('255,255,255')).toBe(true) // white fill
      expect(colors.has(CLOUD_THEMES.light.under.join(','))).toBe(true) // underside
      expect(colors.has(CLOUD_THEMES.light.outline.join(','))).toBe(true) // outline
    }
  )

  it('the mirrored variant is a real mirror, not a copy', () => {
    const a = createCloudSprite('l', 'a')
    const b = createCloudSprite('l', 'b')
    expect(a.data).not.toEqual(b.data)
    const W = a.width
    const y = Math.floor(a.height * 0.4)
    for (const x of [10, 100, 200]) {
      expect(b.data[(y * W + x) * 4 + 3]).toBe(
        a.data[(y * W + (W - 1 - x)) * 4 + 3]
      )
    }
  })

  it('badge pill: flat sprite with a stretchable middle and a padlock cap', () => {
    const pill = createBadgePill('light')
    expect(pill.data).toHaveLength(pill.width * pill.height * 4)
    expect(opaque(pill)).toBeGreaterThan(0.4)
    // amber lock body somewhere in the left cap
    let amber = 0
    for (let y = 0; y < pill.height; y++) {
      for (let x = 0; x < 36; x++) {
        const i = (y * pill.width + x) * 4
        if (
          pill.data[i] > 230 &&
          pill.data[i + 1] > 150 &&
          pill.data[i + 2] < 40
        )
          amber++
      }
    }
    expect(amber).toBeGreaterThan(30)
  })
})

describe('night look (the map is under an invert + hue-rotate CSS filter)', () => {
  const close = (a, b, tol = 6) => a.every((v, i) => Math.abs(v - b[i]) <= tol)

  it('every dark-theme colour comes out, after the night filter, as the colour we wanted', () => {
    for (const [k, want] of Object.entries(WANTED_LOOK.dark)) {
      if (!Array.isArray(want)) continue
      // the amber padlock and near-black targets sit at the edge of what the
      // filter can reach (the painted colour clamps): looser there
      const tol = k.startsWith('lock')
        ? 60
        : k === 'tint' || k === 'shadow'
          ? 16
          : 6
      expect(close(applyChain(CLOUD_THEMES.dark[k]), want, tol), k).toBe(true)
    }
  })

  it('INVERSION guard: at night the clouds read light, the outside reads DIMMER than the clear zone, never lighter', () => {
    const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
    const lightMap = [243, 243, 240] // Positron land
    const zoneAtNight = applyChain(lightMap)
    const a = CLOUD_THEMES.dark.tintOpacity
    const blended = lightMap.map(
      (v, i) => v * (1 - a) + CLOUD_THEMES.dark.tint[i] * a
    )
    const outsideAtNight = applyChain(blended)
    expect(lum(outsideAtNight)).toBeLessThanOrEqual(lum(zoneAtNight))
    expect(lum(applyChain(CLOUD_THEMES.dark.fill))).toBeGreaterThan(200)
    // and by day: outside darker than the untouched zone
    const day = CLOUD_THEMES.light
    const dayOutside = lightMap.map(
      (v, i) => v * (1 - day.tintOpacity) + day.tint[i] * day.tintOpacity
    )
    expect(lum(dayOutside)).toBeLessThan(lum(lightMap))
  })

  it('the painted dark clouds are NOT the light ones (the old bug painted them as-is)', () => {
    expect(CLOUD_THEMES.dark.fill).not.toEqual(CLOUD_THEMES.light.fill)
    expect(CLOUD_THEMES.dark.fill[0]).toBeLessThan(100)
  })
})
