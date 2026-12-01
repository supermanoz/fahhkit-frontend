// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { __setDbForTests, createMemoryDb } from './offlineDb'
import {
  MAP_PROTOCOL,
  OFFLINE_BASEMAP_STYLE,
  __resetMapCacheForTests,
  cachedTransformRequest,
  loadMapResource,
  registerMapCache,
  unwrapMapUrl,
  wrapMapUrl,
} from './mapCache'
import * as connectivity from './connectivity'

const bytes = (...n) => new Uint8Array(n).buffer
const resp = (buf, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  arrayBuffer: async () => buf,
})
const TILE = 'https://tiles.example.com/planet/14/1/2.pbf'
const params = (url, type = 'arrayBuffer') => ({ url: wrapMapUrl(url), type })

beforeEach(() => {
  __setDbForTests(createMemoryDb())
  __resetMapCacheForTests()
  vi.spyOn(connectivity, 'isOnline').mockReturnValue(true)
})
afterEach(() => vi.restoreAllMocks())

describe('url wrapping', () => {
  it('wraps http(s) only and round-trips', () => {
    expect(wrapMapUrl(TILE)).toBe(`${MAP_PROTOCOL}://${TILE}`)
    expect(unwrapMapUrl(wrapMapUrl(TILE))).toBe(TILE)
    expect(wrapMapUrl('data:image/png;base64,AA')).toBe(
      'data:image/png;base64,AA'
    )
    expect(wrapMapUrl('blob:abc')).toBe('blob:abc')
  })
  it('keeps the API-key transform and then wraps', () => {
    const t = cachedTransformRequest((u) => ({ url: `${u}?key=k` }))
    expect(t(TILE, 'Tile').url).toBe(`${MAP_PROTOCOL}://${TILE}?key=k`)
    expect(cachedTransformRequest(undefined)(TILE).url).toBe(wrapMapUrl(TILE))
  })
  it('registers the protocol once', () => {
    const add = vi.fn()
    registerMapCache(add)
    registerMapCache(add)
    expect(add).toHaveBeenCalledTimes(1)
    expect(add.mock.calls[0][0]).toBe(MAP_PROTOCOL)
  })
})

describe('loadMapResource', () => {
  it('online: downloads, saves, and the area then draws with the network gone', async () => {
    const fetchMock = vi.fn(async () => resp(bytes(1, 2, 3)))
    vi.stubGlobal('fetch', fetchMock)
    const first = await loadMapResource(params(TILE))
    expect(new Uint8Array(first.data)).toEqual(new Uint8Array([1, 2, 3]))
    await new Promise((r) => setTimeout(r, 0)) // the save is fire-and-forget

    connectivity.isOnline.mockReturnValue(false)
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    const again = await loadMapResource(params(TILE))
    expect(new Uint8Array(again.data)).toEqual(new Uint8Array([1, 2, 3]))
    expect(fetchMock).toHaveBeenCalledTimes(1) // offline: no network attempt
  })

  it('a stale copy is still used when the network fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => resp(bytes(9)))
    )
    await loadMapResource(params(TILE), undefined, () => 0)
    await new Promise((r) => setTimeout(r, 0))
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('x')))
    const out = await loadMapResource(
      params(TILE),
      undefined,
      () => 30 * 86400_000
    )
    expect(new Uint8Array(out.data)).toEqual(new Uint8Array([9]))
  })

  it('never seen + offline: fails (MapLibre draws the plain background)', async () => {
    connectivity.isOnline.mockReturnValue(false)
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('x')))
    await expect(loadMapResource(params(TILE))).rejects.toBeTruthy()
  })

  it('a server answer (404) is an error, not a reason to show an old tile', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => resp(bytes(1)))
    )
    await loadMapResource(params(TILE), undefined, () => 0)
    await new Promise((r) => setTimeout(r, 0))
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => resp(bytes(), 404))
    )
    await expect(
      loadMapResource(params(TILE), undefined, () => 30 * 86400_000)
    ).rejects.toMatchObject({ status: 404 })
  })

  it('json resources (style, tilejson) come back parsed', async () => {
    const style = new TextEncoder().encode('{"version":8}').buffer
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => resp(style))
    )
    const out = await loadMapResource(params('https://x.org/style', 'json'))
    expect(out.data).toEqual({ version: 8 })
  })
})

describe('plain background fallback', () => {
  it('is a valid style with only a background layer', () => {
    expect(OFFLINE_BASEMAP_STYLE.version).toBe(8)
    expect(OFFLINE_BASEMAP_STYLE.layers.map((l) => l.type)).toEqual([
      'background',
    ])
  })
})
