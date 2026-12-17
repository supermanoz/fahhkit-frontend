import { describe, expect, it, vi } from 'vitest'
import {
  buildShadeGeoJSON,
  createRolloutShade,
  zonesSignature,
} from './rolloutShade'

const zones = (cities, r = 15000) => ({
  matchRadiusMeters: r,
  updatedAt: null,
  cities: cities.map(([latitude, longitude], i) => ({
    cityId: i,
    cityName: `c${i}`,
    latitude,
    longitude,
  })),
})

describe('buildShadeGeoJSON', () => {
  it('shows nothing without enabled cities', () => {
    expect(buildShadeGeoJSON(null).features).toHaveLength(0)
    expect(buildShadeGeoJSON(zones([])).features).toHaveLength(0)
  })
  it('overlapping circles become ONE hole', () => {
    const g = buildShadeGeoJSON(
      zones([
        [48, 11],
        [48.05, 11.05],
      ])
    )
    expect(g.features).toHaveLength(1)
    expect(g.features[0].geometry.coordinates).toHaveLength(2) // outer + 1 hole
  })
  it('disjoint cities keep one hole each', () => {
    const g = buildShadeGeoJSON(
      zones([
        [48, 11],
        [40, -3],
      ])
    )
    expect(g.features[0].geometry.coordinates).toHaveLength(3)
  })
})

describe('createRolloutShade', () => {
  const fakeMap = () => {
    const sources = {}
    return {
      sources,
      on: vi.fn(),
      off: vi.fn(),
      getSource: (id) => sources[id],
      getLayer: vi.fn(() => undefined),
      addSource: vi.fn((id) => {
        sources[id] = { setData: vi.fn() }
      }),
      addLayer: vi.fn(),
      removeLayer: vi.fn(),
      removeSource: vi.fn(),
    }
  }
  it('adds once, then setData only when zones change', () => {
    const m = fakeMap()
    const s = createRolloutShade(m)
    s.update(zones([[48, 11]]))
    s.update(zones([[48, 11]]))
    expect(m.addSource).toHaveBeenCalledTimes(1)
    expect(m.addLayer).toHaveBeenCalledTimes(2)
    expect(m.sources['rollout-shade'].setData).not.toHaveBeenCalled()
    s.update(zones([[40, -3]]))
    expect(m.sources['rollout-shade'].setData).toHaveBeenCalledTimes(1)
  })
  it('never throws when the map refuses', () => {
    const m = fakeMap()
    m.addSource = vi.fn(() => {
      throw new Error('Style is not done loading')
    })
    const s = createRolloutShade(m)
    expect(() => s.update(zones([[48, 11]]))).not.toThrow()
    expect(() => s.dispose()).not.toThrow()
  })
  it('signature ignores an unchanged list', () => {
    expect(zonesSignature(zones([[1, 2]]))).toBe(
      zonesSignature(zones([[1, 2]]))
    )
  })
})
