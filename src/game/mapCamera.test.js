import { describe, expect, it, vi } from 'vitest'
import { RUN_PITCH, jumpToPlayer, latestRunPosition } from './mapCamera'

describe('mapCamera', () => {
  it('the run camera is flat', () => {
    expect(RUN_PITCH).toBe(0)
  })

  it('recenter prefers a fresh raw fix over the recorder point', () => {
    const now = 1_000_000
    expect(
      latestRunPosition(
        { lat: 1, lng: 1 },
        { lat: 2, lng: 3, t: now - 2000 },
        now
      )
    ).toEqual({ lat: 2, lng: 3 })
  })

  it('a stale or missing fix falls back to the last known location', () => {
    const now = 1_000_000
    expect(
      latestRunPosition(
        { lat: 1, lng: 1 },
        { lat: 2, lng: 3, t: now - 60_000 },
        now
      )
    ).toEqual({ lat: 1, lng: 1 })
    expect(latestRunPosition({ lat: 1, lng: 1 }, null, now)).toEqual({
      lat: 1,
      lng: 1,
    })
    expect(latestRunPosition(null, null, now)).toBeNull()
  })

  it('jumps with no animation and keeps the zoom', () => {
    const map = { getZoom: () => 17.4, setView: vi.fn() }
    expect(jumpToPlayer(map, { lat: 5, lng: 6 })).toBe(true)
    expect(map.setView).toHaveBeenCalledWith([5, 6], 17.4, { animate: false })
    expect(jumpToPlayer(map, null)).toBe(false)
  })
})
