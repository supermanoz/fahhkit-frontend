import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { snapSegment, clearRouteCache } from './routeSnapping'

const A = { lat: 27.7, lng: 85.3 }
const B = { lat: 27.71, lng: 85.31 }
const ON = {
  enabled: true,
  baseUrl: 'https://osrm.test/route/v1',
  apiKey: 'K',
  apiKeyParam: 'key',
}

beforeEach(() => clearRouteCache())
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

const okRoute = (coords) => ({
  ok: true,
  status: 200,
  json: async () => ({
    code: 'Ok',
    routes: [{ geometry: { coordinates: coords } }],
  }),
})
const MID = [
  [85.3, 27.7],
  [85.305, 27.705],
  [85.31, 27.71],
]

describe('snapSegment (pedestrian)', () => {
  it('provider "none": raw segment, no network, flagged disabled', async () => {
    const f = vi.spyOn(globalThis, 'fetch')
    const r = await snapSegment(A, B, { ...ON, enabled: false })
    expect(r).toEqual({ points: [A, B], snapped: false, disabled: true })
    expect(f).not.toHaveBeenCalled()
  })

  it('offline: straight line immediately, one request, no retry storm', async () => {
    const f = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new Error('offline'))
    expect(await snapSegment(A, B, ON)).toEqual({
      points: [A, B],
      snapped: false,
    })
    expect(f).toHaveBeenCalledTimes(1)
  })

  it('uses only the foot profile, never driving', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockResolvedValue(okRoute(MID))
    const r = await snapSegment(A, B, ON)
    expect(r.snapped).toBe(true)
    expect(r.points).toHaveLength(3)
    expect(f.mock.calls[0][0]).toBe(
      'https://osrm.test/route/v1/foot/85.3,27.7;85.31,27.71?overview=full&geometries=geojson&continue_straight=false&key=K'
    )
    expect(f.mock.calls[0][0]).not.toMatch(/driving|car/)
  })

  it('NoRoute: straight line, not an error, and cached (no second request)', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ code: 'NoRoute' }),
    })
    expect(await snapSegment(A, B, ON)).toEqual({
      points: [A, B],
      snapped: false,
    })
    await snapSegment(A, B, ON)
    expect(f).toHaveBeenCalledTimes(1)
  })

  it('long detour is replaced by a straight line', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      okRoute([
        [85.3, 27.7],
        [85.4, 27.9],
        [85.31, 27.71],
      ])
    )
    expect(await snapSegment(A, B, ON)).toEqual({
      points: [A, B],
      snapped: false,
    })
  })

  it('caches segments (and the reverse direction); failures are not cached', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockResolvedValue(okRoute(MID))
    await snapSegment(A, B, ON)
    await snapSegment(A, B, ON)
    const back = await snapSegment(B, A, ON)
    expect(f).toHaveBeenCalledTimes(1)
    expect(back.points[0]).toEqual(B)
    expect(back.points.at(-1)).toEqual(A)
    clearRouteCache()
    f.mockRejectedValueOnce(new Error('offline'))
    await snapSegment(A, B, ON)
    await snapSegment(A, B, ON)
    expect(f).toHaveBeenCalledTimes(3)
  })

  it('429 / 5xx fall back to a straight line without caching', async () => {
    const f = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue({ ok: false, status: 429 })
    expect(await snapSegment(A, B, ON)).toEqual({
      points: [A, B],
      snapped: false,
    })
    await snapSegment(A, B, ON)
    expect(f).toHaveBeenCalledTimes(2)
  })
})
