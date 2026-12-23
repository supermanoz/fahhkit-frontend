// @vitest-environment jsdom
// Regression: a 37 min / 3.29 km walk showed 0.51 km / 4m07s. After a reload
// the distance filter starts STATIONARY, and fixes more than 20 s apart (a
// backgrounded phone) never got it out again, so nothing more was credited.
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

const geo = vi.hoisted(() => ({ cb: null }))

vi.mock('@capacitor/app', () => ({
  App: { addListener: () => Promise.resolve({ remove() {} }) },
}))
vi.mock('../utils/geo', () => ({
  isNative: true,
  platform: 'ios',
  watchPosition: vi.fn(async (cb) => {
    geo.cb = cb
    return 7
  }),
  clearWatch: vi.fn(),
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
  alertVehicleDiscarded: vi.fn(),
  resetVehicleAlertCooldown: vi.fn(),
}))

import { useRunTracker } from './useRunTracker'
import { __setDbForTests, createMemoryDb } from '../utils/offlineDb'
import { __resetClosedRunsForTests, flushActiveRun } from '../utils/run'

const START = 1_700_000_000_000
const SPEED = 1.48 // m/s: 3.29 km in 37 min
const TOTAL_S = 37 * 60
const DENSE_S = 4 * 60

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(START)
  geo.cb = null
  localStorage.clear()
  __resetClosedRunsForTests()
  __setDbForTests(createMemoryDb())
  Object.defineProperty(navigator, 'geolocation', {
    value: {},
    configurable: true,
  })
})
afterEach(() => vi.useRealTimers())

async function walk(fromS, toS, stepS, speed = SPEED) {
  for (let s = fromS; s <= toS; s += stepS) {
    vi.setSystemTime(START + s * 1000)
    await act(async () => {
      geo.cb({
        coords: {
          latitude: 27.7 + (s * speed) / 111_320,
          longitude: 85.3,
          accuracy: 6,
          speed,
          altitude: null,
          heading: null,
        },
        timestamp: START + s * 1000,
      })
    })
  }
}

describe('long run with a reload, then sparse background fixes', () => {
  it('keeps crediting distance and time', async () => {
    const first = renderHook(() => useRunTracker())
    await act(async () => {
      first.result.current.start(null)
    })
    await walk(1, DENSE_S, 2)
    flushActiveRun()
    first.unmount() // WebView reload

    geo.cb = null
    const { result } = renderHook(() => useRunTracker())
    await vi.waitFor(() => expect(geo.cb).toBeTypeOf('function'))
    await walk(DENSE_S + 25, TOTAL_S, 25)

    let run
    await act(async () => {
      run = result.current.stop()
    })
    const trueMeters = TOTAL_S * SPEED
    expect(run.distance).toBeGreaterThan(trueMeters * 0.93)
    expect(run.distance).toBeLessThan(trueMeters * 1.03)
    expect(run.duration).toBeGreaterThan(TOTAL_S * 0.93)
    expect(run.duration).toBeLessThanOrEqual(TOTAL_S)
  })
})

async function sparseRun(speed, totalS) {
  const { result } = renderHook(() => useRunTracker())
  await act(async () => {
    result.current.start(null)
  })
  await walk(0, totalS, 25, speed)
  let run
  await act(async () => {
    run = result.current.stop()
  })
  return run
}

describe('sparse fixes for the whole run', () => {
  it('credits a 3 m/s runner with 25 s gaps within 10 %', async () => {
    const run = await sparseRun(3, 1200)
    expect(Math.abs(run.distance - 3600)).toBeLessThan(360)
    expect(Math.abs(run.duration - 1200)).toBeLessThan(120)
  })

  it('credits nothing for a car-speed ride', async () => {
    const run = await sparseRun(12, 600)
    expect(run.distance).toBe(0)
  })
})
