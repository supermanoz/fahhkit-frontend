import { describe, expect, it, vi } from 'vitest'
import {
  BASE_D_M,
  FILL_LAYERS,
  FILL_MAX,
  LOOP_S,
  ZONE_FILL_SOURCE,
  buildCloudFill,
  createCloudFill,
  fillScale,
} from './cloudFill'
import { fillOffsetPx, lngDegToPx } from './cloudMotion'
import { isInZone, signedDistanceToZone } from './territoryZone'

const zones = {
  matchRadiusMeters: 15000,
  cities: [{ latitude: 27.7172, longitude: 85.324 }],
}
// ~40 x 50 km around the zone
const view = { west: 85.1, east: 85.55, south: 27.5, north: 27.95 }
const wide = { west: 84, east: 86.6, south: 26.5, north: 29 }
const byLayer = (data, g) => data.features.filter((f) => f.properties.g === g)

describe('cloud fill grid', () => {
  it('fills the outside, never inside a zone, and keeps a margin > its own drift from the edge', () => {
    const { data, scale } = buildCloudFill(zones, view)
    expect(data.features.length).toBeGreaterThan(150)
    for (const L of FILL_LAYERS) {
      const clearance = BASE_D_M * scale * L.dx // one column of drift
      for (const f of byLayer(data, L.key)) {
        const [lng, lat] = f.geometry.coordinates
        expect(isInZone(lat, lng, zones)).toBe(false)
        // M > D: a cloud can slide a full column right and still not touch the zone
        expect(signedDistanceToZone(lat, lng, zones)).toBeGreaterThan(
          clearance + f.properties.w * 0.5
        )
      }
    }
  })

  it('three depths: back small + 60% opacity, mid, front biggest + opaque', () => {
    const { data } = buildCloudFill(zones, view)
    const p = (g) => byLayer(data, g)[0].properties
    expect(p('back').op).toBe(0.6)
    expect(p('front').op).toBe(1)
    expect(p('back').w).toBeLessThan(p('mid').w)
    expect(p('mid').w).toBeLessThan(p('front').w)
    for (const L of FILL_LAYERS) {
      expect(byLayer(data, L.key).length).toBeGreaterThan(20)
    }
  })

  it('PERIODIC in x: columns sit exactly D apart and every cloud in a row is identical, so a slide of D loops seamlessly', () => {
    const { data, spacingDeg } = buildCloudFill(zones, wide)
    for (const L of FILL_LAYERS) {
      const rows = new Map()
      for (const f of byLayer(data, L.key)) {
        const [lng, lat] = f.geometry.coordinates
        if (!rows.has(lat)) rows.set(lat, [])
        rows.get(lat).push({ lng, p: f.properties })
      }
      let checked = 0
      for (const row of rows.values()) {
        row.sort((a, b) => a.lng - b.lng)
        for (let i = 1; i < row.length; i++) {
          // a gap where the zone margin removed clouds is not a neighbour
          if (
            Math.abs(row[i].lng - row[i - 1].lng - spacingDeg[L.key]) > 2e-4
          ) {
            continue
          }
          expect(row[i].p.img).toBe(row[i - 1].p.img)
          expect(row[i].p.m).toBe(row[i - 1].p.m)
          expect(row[i].p.op).toBe(row[i - 1].p.op)
          checked++
        }
      }
      expect(checked).toBeGreaterThan(50)
    }
  })

  it('only y, size and the row shift vary - by row, never by x', () => {
    const { data } = buildCloudFill(zones, view)
    const f = byLayer(data, 'front')
    const ys = new Set(f.map((c) => c.geometry.coordinates[1]))
    const sizes = new Set(f.map((c) => c.properties.m))
    expect(ys.size).toBeGreaterThan(5)
    expect(sizes.size).toBeGreaterThan(3)
    expect(sizes.size).toBeLessThanOrEqual(ys.size)
  })

  it('the grid is anchored to the globe: a shifted viewport gives the same clouds where they overlap', () => {
    const a = buildCloudFill(zones, view).data.features
    const b = buildCloudFill(zones, {
      ...view,
      west: view.west + 0.02,
      east: view.east + 0.02,
    }).data.features
    const key = (f) => f.geometry.coordinates.join() + f.properties.g
    const setB = new Set(b.map(key))
    const both = a.filter((f) => setB.has(key(f)))
    expect(both.length).toBeGreaterThan(a.length * 0.7)
  })

  it('caps the fill (about 1,200 sprites, culled to the padded view) by coarsening the grid as the view grows', () => {
    for (const v of [
      view,
      wide,
      { west: 70, east: 100, south: 15, north: 40 },
    ]) {
      expect(buildCloudFill(zones, v).data.features.length).toBeLessThanOrEqual(
        FILL_MAX * 1.05 // edge rows/columns aside, the cap is on the padded area
      )
    }
    expect(fillScale(wide, 27.7, 11)).toBeGreaterThan(fillScale(view, 27.7, 11))
    // zoomed out the 600 cap coarsens the grid, but a column stays a few hundred px at most
    const mpp = (z) => (78271.517 * Math.cos((27.7 * Math.PI) / 180)) / 2 ** z
    const k9 = fillScale(
      { west: 85.1, east: 85.55, south: 27.2, north: 28.3 },
      27.7,
      9
    )
    expect((BASE_D_M * k9) / mpp(9)).toBeLessThan(200)
  })

  it('is deterministic', () => {
    expect(buildCloudFill(zones, view)).toEqual(buildCloudFill(zones, view))
  })

  it('an empty enabled-city list: the whole view is filled (everything is not rolled out)', () => {
    const { data } = buildCloudFill(
      { matchRadiusMeters: 15000, cities: [] },
      view
    )
    expect(data.features.length).toBeGreaterThan(150)
  })

  it('layer speeds: back 0.5x, mid 0.75x, front 1x of one spacing per loop', () => {
    const { spacingDeg } = buildCloudFill(zones, view)
    expect(spacingDeg.back / spacingDeg.front).toBeCloseTo(0.5, 6)
    expect(spacingDeg.mid / spacingDeg.front).toBeCloseTo(0.75, 6)
    expect(LOOP_S).toBe(20)
  })
})

describe('fill drift', () => {
  it('slides right linearly from 0 to exactly one spacing (in px at the zoom), then wraps to 0', () => {
    const D = 0.026
    for (const zoom of [8, 10.5, 12]) {
      const full = lngDegToPx(D, zoom)
      expect(fillOffsetPx(D, 0, zoom)).toEqual([0, 0])
      expect(fillOffsetPx(D, LOOP_S / 2, zoom)[0]).toBeCloseTo(full / 2, 0)
      expect(fillOffsetPx(D, LOOP_S - 0.1, zoom)[0]).toBeCloseTo(
        full * 0.995,
        0
      )
      expect(fillOffsetPx(D, LOOP_S, zoom)).toEqual([0, 0]) // wrapped
      expect(fillOffsetPx(D, LOOP_S * 3 + 5, zoom)[0]).toBeCloseTo(full / 4, 0)
      expect(fillOffsetPx(D, 7, zoom)[1]).toBe(0) // only x
    }
  })

  it('px per degree doubles per zoom (web mercator): the loop length follows zoomend', () => {
    expect(lngDegToPx(1, 11) / lngDegToPx(1, 10)).toBeCloseTo(2, 9)
    expect(lngDegToPx(360, 0)).toBe(512)
  })
})

describe('fill controller', () => {
  const fakeGl = (zoom = 10) => {
    const handlers = {}
    const src = { setData: vi.fn() }
    return {
      handlers,
      src,
      getSource: (id) => (id === ZONE_FILL_SOURCE ? src : null),
      getZoom: () => zoom,
      getBounds: () => ({
        getWest: () => view.west,
        getEast: () => view.east,
        getSouth: () => view.south,
        getNorth: () => view.north,
      }),
      on: (e, fn) => (handlers[e] = fn),
      off: (e) => delete handlers[e],
    }
  }
  const timers = () => {
    let fn = null
    return {
      setTimer: (f) => ((fn = f), 1),
      clearTimer: vi.fn(() => {
        fn = null
      }),
      run: () => fn?.(),
    }
  }

  it('rebuilds only after a move/zoom ENDS (debounced), never per frame, and again when zones change', () => {
    const gl = fakeGl()
    const t = timers()
    const fill = createCloudFill(gl, { getZones: () => zones, ...t })
    fill.start()
    t.run() // initial build
    expect(gl.src.setData).toHaveBeenCalledTimes(1)
    gl.handlers.moveend()
    gl.handlers.moveend() // a burst coalesces into one rebuild
    expect(gl.src.setData).toHaveBeenCalledTimes(1)
    t.run()
    expect(gl.src.setData).toHaveBeenCalledTimes(2)
    fill.refresh() // zones changed
    t.run()
    expect(gl.src.setData).toHaveBeenCalledTimes(3)
    expect(fill.getSpacingDeg()).toHaveProperty('front')
  })

  it('below the cloud zoom it clears the source and reports no drift', () => {
    const gl = fakeGl(10)
    const t = timers()
    const fill = createCloudFill(gl, { getZones: () => zones, ...t })
    fill.start()
    t.run()
    gl.getZoom = () => 5
    gl.handlers.zoomend()
    t.run()
    expect(gl.src.setData).toHaveBeenLastCalledWith({
      type: 'FeatureCollection',
      features: [],
    })
    expect(fill.getSpacingDeg()).toBeNull()
  })

  it('stop() removes the listeners and the pending rebuild', () => {
    const gl = fakeGl()
    const t = timers()
    const fill = createCloudFill(gl, { getZones: () => zones, ...t })
    fill.start()
    fill.stop()
    expect(gl.handlers.moveend).toBeUndefined()
    expect(t.clearTimer).toHaveBeenCalled()
  })
})
