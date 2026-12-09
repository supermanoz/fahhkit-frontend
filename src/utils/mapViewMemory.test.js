// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { MAP_VIEW_MAX_AGE_MS, loadMapView, saveMapView } from './mapViewMemory'

describe('mapViewMemory', () => {
  beforeEach(() => localStorage.clear())
  it('round-trips a fresh view', () => {
    saveMapView(1.5, 2.5, 17, 1000)
    expect(loadMapView(2000)).toEqual({ lat: 1.5, lng: 2.5, zoom: 17 })
  })
  it('drops a stale or invalid view', () => {
    saveMapView(1.5, 2.5, 17, 1000)
    expect(loadMapView(1000 + MAP_VIEW_MAX_AGE_MS + 1)).toBeNull()
    saveMapView(NaN, 2, 3)
    localStorage.setItem('fahhkit_map_view', '{bad')
    expect(loadMapView()).toBeNull()
  })
})
