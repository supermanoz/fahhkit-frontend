// @vitest-environment jsdom
// A GPS error must not end the run: the watch is restarted with a growing wait,
// and only a refused permission stops tracking.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

const geo = vi.hoisted(() => ({ watches: [], cleared: [] }))

vi.mock('@capacitor/app', () => ({
  App: { addListener: () => Promise.resolve({ remove() {} }) },
}))
vi.mock('../utils/geo', () => ({
  isNative: true,
  platform: 'ios',
  watchPosition: vi.fn(async (onFix, onError) => {
    geo.watches.push({ onFix, onError })
    return geo.watches.length
  }),
  clearWatch: (id) => {
    if (id != null) geo.cleared.push(id)
  },
}))
vi.mock('./useWakeLock', () => ({
  useWakeLock: () => ({ request: vi.fn(), release: vi.fn() }),
}))
vi.mock('../utils/runNotification', () => ({
  startRunNotification: vi.fn(),
  updateRunNotification: vi.fn(),
  pauseRunNotification: vi.fn(),
  stopRunNotification: vi.fn(),
}))
vi.mock('../utils/vehicleAlerts', () => ({
  VEHICLE_NOTIFICATION_HEADER: 'Vehicle detected',
  alertVehicleWarning: vi.fn(),
  alertVehicleFlagged: vi.fn(),
  resetVehicleAlertCooldown: vi.fn(),
}))

import { useRunTracker } from './useRunTracker'

const FLAKY = { code: 2, PERMISSION_DENIED: 1 }
const DENIED = { code: 1, PERMISSION_DENIED: 1 }

const fix = () => ({
  coords: {
    latitude: 27.7,
    longitude: 85.3,
    accuracy: 5,
    speed: 3,
    altitude: null,
    heading: null,
  },
  timestamp: Date.now(),
})

const tick = (ms) => act(() => vi.advanceTimersByTimeAsync(ms))
const fail = (err) => act(async () => geo.watches.at(-1).onError(err))

async function startRun() {
  const hook = renderHook(() => useRunTracker())
  await act(async () => hook.result.current.start(null))
  return hook
}

beforeEach(() => {
  vi.useFakeTimers()
  geo.watches = []
  geo.cleared = []
  localStorage.clear()
  Object.defineProperty(navigator, 'geolocation', {
    value: {},
    configurable: true,
  })
})
afterEach(() => vi.useRealTimers())

describe('GPS errors during a run', () => {
  it('retries after 2, 5, 10 then every 15 s and keeps tracking', async () => {
    const { result } = await startRun()
    let count = 1
    for (const wait of [2000, 5000, 10000, 15000, 15000]) {
      await fail(FLAKY)
      await tick(wait - 1)
      expect(geo.watches).toHaveLength(count)
      await tick(1)
      expect(geo.watches).toHaveLength(++count)
      expect(result.current.status).toBe('tracking')
    }
  })

  it('removes the failed watch only once the new one exists', async () => {
    await startRun()
    await fail(FLAKY)
    await tick(1999)
    expect(geo.cleared).toEqual([])
    await tick(1)
    expect(geo.cleared).toEqual([1])
  })

  it('a fix cancels the retry and resets the wait', async () => {
    await startRun()
    await fail(FLAKY)
    await act(async () => geo.watches[0].onFix(fix()))
    await tick(60000)
    expect(geo.watches).toHaveLength(1)
    await fail(FLAKY)
    await tick(2000)
    expect(geo.watches).toHaveLength(2)
  })

  it('stops on a refused permission', async () => {
    const { result } = await startRun()
    await fail(DENIED)
    await tick(60000)
    expect(result.current.status).toBe('permission-denied')
    expect(geo.watches).toHaveLength(1)
  })

  it('does not retry after the run is stopped', async () => {
    const { result } = await startRun()
    await fail(FLAKY)
    await act(async () => result.current.stop())
    await tick(60000)
    expect(geo.watches).toHaveLength(1)
  })
})
