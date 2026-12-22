import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const native = vi.hoisted(() => ({ value: true }))
const plugin = vi.hoisted(() => ({
  checkPermissions: vi.fn(),
  requestPermissions: vi.fn(),
  watchPosition: vi.fn(),
  clearWatch: vi.fn(),
}))
const addWatcher = vi.hoisted(() => vi.fn())

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => native.value,
    getPlatform: () => (native.value ? 'ios' : 'web'),
  },
  registerPlugin: () => ({ addWatcher }),
}))
vi.mock('@capacitor/geolocation', () => ({ Geolocation: plugin }))

const web = { watchPosition: vi.fn(() => 7), clearWatch: vi.fn() }

async function load(isNative) {
  native.value = isNative
  vi.resetModules()
  return import('./geo')
}

beforeEach(() => {
  vi.clearAllMocks()
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: web,
  })
  plugin.checkPermissions.mockResolvedValue({ location: 'granted' })
  plugin.requestPermissions.mockResolvedValue({ location: 'granted' })
  plugin.watchPosition.mockResolvedValue('w1')
  plugin.clearWatch.mockResolvedValue()
})
afterEach(() => {
  delete navigator.geolocation
})

describe('watchForegroundPosition on native', () => {
  it('uses the Capacitor plugin, never the WebView or the run tracker', async () => {
    const geo = await load(true)
    const onSuccess = vi.fn()
    const id = await geo.watchForegroundPosition(onSuccess, vi.fn(), {
      enableHighAccuracy: true,
    })
    expect(id).toBe('w1')
    expect(plugin.watchPosition.mock.calls[0][0]).toMatchObject({
      enableHighAccuracy: true,
      interval: 1000,
    })
    const position = { coords: { latitude: 1, longitude: 2 }, timestamp: 3 }
    plugin.watchPosition.mock.calls[0][1](position)
    expect(onSuccess).toHaveBeenCalledWith(position)
    geo.clearForegroundWatch(id)
    expect(plugin.clearWatch).toHaveBeenCalledWith({ id: 'w1' })
    expect(web.watchPosition).not.toHaveBeenCalled()
    expect(web.clearWatch).not.toHaveBeenCalled()
    expect(addWatcher).not.toHaveBeenCalled()
  })

  it('reports a refused permission as code 1 and starts no watch', async () => {
    plugin.checkPermissions.mockResolvedValue({ location: 'prompt' })
    plugin.requestPermissions.mockResolvedValue({ location: 'denied' })
    const geo = await load(true)
    const onError = vi.fn()
    expect(await geo.watchForegroundPosition(vi.fn(), onError)).toBeNull()
    expect(onError.mock.calls[0][0].code).toBe(1)
    expect(plugin.watchPosition).not.toHaveBeenCalled()
  })

  it('reports location services off as code 1 instead of rejecting', async () => {
    plugin.checkPermissions.mockRejectedValue({ code: 'OS-PLUG-GLOC-0007' })
    const geo = await load(true)
    const onError = vi.fn()
    expect(await geo.watchForegroundPosition(vi.fn(), onError)).toBeNull()
    expect(onError.mock.calls[0][0].code).toBe(1)
  })

  it.each([
    ['OS-PLUG-GLOC-0003', 1],
    ['OS-PLUG-GLOC-0002', 2],
    ['OS-PLUG-GLOC-0010', 3],
  ])('maps watch error %s to code %i', async (pluginCode, code) => {
    const geo = await load(true)
    const onError = vi.fn()
    await geo.watchForegroundPosition(vi.fn(), onError)
    plugin.watchPosition.mock.calls[0][1](null, { code: pluginCode })
    expect(onError.mock.calls[0][0].code).toBe(code)
  })
})

describe('watchForegroundPosition on web', () => {
  it('keeps using navigator.geolocation', async () => {
    const geo = await load(false)
    const id = await geo.watchForegroundPosition(vi.fn(), vi.fn())
    geo.clearForegroundWatch(id)
    expect(web.watchPosition).toHaveBeenCalled()
    expect(web.clearWatch).toHaveBeenCalledWith(7)
    expect(plugin.watchPosition).not.toHaveBeenCalled()
  })
})

// A direct WebView call shows iOS's "localhost would like to use your current
// location" prompt, so only geo.js may make one.
describe('navigator.geolocation', () => {
  it('is only called from utils/geo.js', () => {
    const offenders = readdirSync('src', { recursive: true })
      .filter((file) => /\.jsx?$/.test(file) && !/\.test\./.test(file))
      .filter((file) => file !== join('utils', 'geo.js'))
      .filter((file) =>
        /geolocation\s*\??\.\s*(getCurrentPosition|watchPosition|clearWatch)\s*\(/.test(
          readFileSync(join('src', file), 'utf8')
        )
      )
    expect(offenders).toEqual([])
  })
})
