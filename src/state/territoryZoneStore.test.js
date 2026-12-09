// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
  getJsonConditional: vi.fn(),
  getToken: vi.fn(),
}))
vi.mock('../api/client', () => ({
  getJsonConditional: api.getJsonConditional,
  getToken: api.getToken,
}))

import {
  ZONES_REFRESH_MS,
  ZONES_RETRY_MS,
  __resetZonesForTests,
  getZones,
  refreshZones,
} from './territoryZoneStore'

const payload = (n = 1) => ({
  matchRadiusMeters: 15000,
  updatedAt: `u${n}`,
  cities: [{ cityId: n, cityName: 'A', latitude: 27.7, longitude: 85.3 }],
})
const ok = (data, etag) => ({ notModified: false, etag, data })
const notModified = (etag) => ({ notModified: true, etag, data: null })

beforeEach(() => {
  __resetZonesForTests()
  api.getJsonConditional.mockReset()
  api.getToken.mockReturnValue('tok')
})
afterEach(() => localStorage.clear())

describe('refreshZones', () => {
  it('stores the zones and their ETag', async () => {
    api.getJsonConditional.mockResolvedValue(ok(payload(), '"a"'))
    expect(await refreshZones({ now: 0 })).toBe('updated')
    expect(getZones().cities).toHaveLength(1)
    expect(
      JSON.parse(localStorage.getItem('fahhkit_territory_zones_v1')).etag
    ).toBe('"a"')
    // First ever request: nothing to revalidate.
    expect(api.getJsonConditional).toHaveBeenCalledWith(
      expect.any(String),
      null,
      { noCache: true }
    )
  })

  it('sends the stored ETag as If-None-Match and keeps the SAME zones on a 304', async () => {
    api.getJsonConditional.mockResolvedValueOnce(ok(payload(), '"a"'))
    await refreshZones({ now: 0 })
    const before = getZones()
    api.getJsonConditional.mockResolvedValueOnce(notModified('"a"'))
    expect(await refreshZones({ now: ZONES_REFRESH_MS })).toBe('unchanged')
    expect(api.getJsonConditional).toHaveBeenLastCalledWith(
      expect.any(String),
      '"a"',
      { noCache: true }
    )
    expect(getZones()).toBe(before) // same object: the overlay is not rebuilt
  })

  it('a 200 with a new ETag replaces the zones', async () => {
    api.getJsonConditional.mockResolvedValueOnce(ok(payload(1), '"a"'))
    await refreshZones({ now: 0 })
    api.getJsonConditional.mockResolvedValueOnce(ok(payload(2), '"b"'))
    expect(await refreshZones({ now: ZONES_REFRESH_MS })).toBe('updated')
    expect(getZones().cities[0].cityId).toBe(2)
  })

  it('a failed request keeps the cached zones', async () => {
    api.getJsonConditional.mockResolvedValueOnce(ok(payload(), '"a"'))
    await refreshZones({ now: 0 })
    api.getJsonConditional.mockRejectedValueOnce(new Error('offline'))
    expect(await refreshZones({ now: ZONES_REFRESH_MS })).toBe('failed')
    expect(getZones().cities).toHaveLength(1)
  })

  it('never loaded + failed = no zones (so no overlay)', async () => {
    api.getJsonConditional.mockRejectedValue(new Error('offline'))
    await refreshZones({ now: 0 })
    expect(getZones()).toBeNull()
  })

  it('a malformed body is a failure, not an empty zone list', async () => {
    api.getJsonConditional.mockResolvedValue(ok({ cities: 'nope' }, '"x"'))
    expect(await refreshZones({ now: 0 })).toBe('failed')
    expect(getZones()).toBeNull()
  })

  it('asks at most every 5 minutes; a failure may retry sooner', async () => {
    api.getJsonConditional.mockResolvedValue(ok(payload(), '"a"'))
    await refreshZones({ now: 0 })
    expect(await refreshZones({ now: ZONES_REFRESH_MS - 1 })).toBe('skipped')
    expect(api.getJsonConditional).toHaveBeenCalledTimes(1)
    expect(await refreshZones({ now: ZONES_REFRESH_MS })).toBe('updated')

    api.getJsonConditional.mockRejectedValueOnce(new Error('x'))
    const t = 10 * ZONES_REFRESH_MS
    await refreshZones({ now: t })
    expect(await refreshZones({ now: t + ZONES_RETRY_MS - 1 })).toBe('skipped')
    expect(await refreshZones({ now: t + ZONES_RETRY_MS })).toBe('updated')
  })

  it('force skips the throttle; concurrent calls share one request', async () => {
    let release
    api.getJsonConditional.mockReturnValue(new Promise((r) => (release = r)))
    const a = refreshZones({ now: 0 })
    const b = refreshZones({ now: 1, force: true })
    expect(b).toBe(a)
    release(ok(payload(), '"a"'))
    await a
    expect(api.getJsonConditional).toHaveBeenCalledTimes(1)
  })

  it('does nothing when signed out', async () => {
    api.getToken.mockReturnValue(null)
    expect(await refreshZones({ now: 0 })).toBe('skipped')
    expect(api.getJsonConditional).not.toHaveBeenCalled()
  })
})
