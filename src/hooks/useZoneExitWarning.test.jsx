// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

const haptics = vi.hoisted(() => ({ buzzAlert: vi.fn(), buzzLight: vi.fn() }))
vi.mock('../utils/haptics', () => haptics)

import { BACK_NOTICE_MS, useZoneExitWarning } from './useZoneExitWarning'
import { destinationPoint } from '../utils/territoryZone'
import { ZONE_REMINDER_MS } from '../utils/zoneExitState'

const C = { latitude: 27.7, longitude: 85.3 }
const zones = {
  matchRadiusMeters: 15000,
  updatedAt: 'x',
  cities: [{ cityId: 1, cityName: 'A', ...C }],
}
// A fix `meters` past the zone edge (negative = inside), due east.
let clock = 0
const fix = (meters) => {
  clock += 5000
  const p = destinationPoint(C.latitude, C.longitude, 90, 15000 + meters)
  return { ...p, timestamp: clock }
}

function setup(initial = { active: true, path: [], zones }) {
  return renderHook((props) => useZoneExitWarning(props), {
    initialProps: initial,
  })
}

describe('useZoneExitWarning', () => {
  let path
  beforeEach(() => {
    clock = 0
    path = []
    haptics.buzzAlert.mockClear()
    haptics.buzzLight.mockClear()
  })
  const feed = (view, ...meters) => {
    path = [...path, ...meters.map(fix)]
    view.rerender({ active: true, path, zones })
  }

  it('stays quiet until 3 consecutive fixes are clearly outside', () => {
    const view = setup()
    feed(view, 400)
    feed(view, 400)
    expect(view.result.current.visible).toBe(false)
    feed(view, 400)
    expect(view.result.current.visible).toBe(true)
    expect(haptics.buzzAlert).toHaveBeenCalledTimes(1)
  })

  it('a single stray fix, or one hugging the boundary, never triggers it', () => {
    const view = setup()
    feed(view, 400)
    feed(view, -50)
    feed(view, 400)
    feed(view, 60)
    feed(view, 100)
    feed(view, 140)
    expect(view.result.current.visible).toBe(false)
    expect(haptics.buzzAlert).not.toHaveBeenCalled()
  })

  it('reports the distance to the zone and the bearing back to it', () => {
    const view = setup()
    feed(view, 1000, 1000, 1000)
    const r = view.result.current
    expect(r.distanceMeters).toBeCloseTo(1000, -1)
    expect(Math.abs(r.bearingDeg - 270)).toBeLessThan(2) // west, back to the city
  })

  it('catches up when several fixes land in one update', () => {
    const view = setup()
    feed(view, 400, 400, 400)
    expect(view.result.current.visible).toBe(true)
  })

  it('can be dismissed, and comes back at most every 2 minutes while still outside', () => {
    const view = setup()
    feed(view, 400, 400, 400) // shown at ~15 s of fake time
    act(() => view.result.current.dismiss())
    expect(view.result.current.visible).toBe(false)
    // Fixes every 5 s for just under two minutes: stays dismissed.
    for (let i = 0; i < 22; i++) feed(view, 500)
    expect(view.result.current.visible).toBe(false)
    expect(haptics.buzzAlert).toHaveBeenCalledTimes(1)
    for (let i = 0; i < 4; i++) feed(view, 500)
    expect(view.result.current.visible).toBe(true)
    expect(haptics.buzzAlert).toHaveBeenCalledTimes(2)
    // Dismiss again: next one is another 2 minutes away.
    act(() => view.result.current.dismiss())
    for (let i = 0; i < 5; i++) feed(view, 500)
    expect(view.result.current.visible).toBe(false)
    expect(ZONE_REMINDER_MS).toBe(120000)
  })

  it('clears by itself when back inside, saying "Back in the zone" briefly', () => {
    vi.useFakeTimers()
    try {
      const view = setup()
      feed(view, 400, 400, 400)
      feed(view, -20)
      expect(view.result.current.visible).toBe(false)
      expect(view.result.current.backInside).toBe(true)
      expect(haptics.buzzLight).toHaveBeenCalledTimes(1)
      act(() => vi.advanceTimersByTime(BACK_NOTICE_MS + 10))
      expect(view.result.current.backInside).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })

  it('does nothing when the run is not active or no zones are known', () => {
    const off = setup({ active: false, path: [], zones })
    path = [fix(900), fix(900), fix(900)]
    off.rerender({ active: false, path, zones })
    expect(off.result.current.visible).toBe(false)

    const none = setup({ active: true, path: [], zones: null })
    none.rerender({ active: true, path, zones: null })
    expect(none.result.current.visible).toBe(false)
    expect(haptics.buzzAlert).not.toHaveBeenCalled()
  })

  it('a restored run does not replay its old history', () => {
    const old = Array.from({ length: 200 }, () => fix(900))
    const view = setup({ active: true, path: old, zones })
    // Only the last few fixes are looked at - they ARE outside, so it shows.
    expect(view.result.current.visible).toBe(true)
    const inside = [...old, fix(-100)]
    view.rerender({ active: true, path: inside, zones })
    expect(view.result.current.visible).toBe(false)
  })

  it('a new run (shorter path) starts counting afresh', () => {
    const view = setup()
    feed(view, 400, 400, 400)
    expect(view.result.current.visible).toBe(true)
    path = []
    view.rerender({ active: false, path, zones })
    expect(view.result.current.visible).toBe(false)
    path = [fix(400)]
    view.rerender({ active: true, path, zones })
    expect(view.result.current.visible).toBe(false)
  })
})
