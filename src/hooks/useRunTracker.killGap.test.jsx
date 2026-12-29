// @vitest-environment jsdom
// After an app kill / WebView reload the missing time is a signal gap: credited
// like one, not dropped. A paused run credits nothing for it.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

const geo = vi.hoisted(() => ({ onFix: null }))

vi.mock('@capacitor/app', () => ({
  App: { addListener: () => Promise.resolve({ remove() {} }) },
}))
vi.mock('../utils/geo', () => ({
  isNative: true,
  platform: 'ios',
  watchPosition: vi.fn(async (onFix) => {
    geo.onFix = onFix
    return 1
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
  alertVehicleFlagged: vi.fn(),
  resetVehicleAlertCooldown: vi.fn(),
}))

import { useRunTracker } from './useRunTracker'
import { saveActiveRun } from '../utils/run'

const SPEED = 3 // m/s, due north
const GAP_S = 300
const north = (meters) => 27.7 + meters / 111195

// A run killed GAP_S ago, 600 m in; then fixes resume where the runner now is.
async function restoreAfterKill({ paused }) {
  const lastAt = Date.now() - GAP_S * 1000
  saveActiveRun({
    startedAt: new Date(lastAt - 200_000).toISOString(),
    clientRunId: `kill-gap-${paused}`,
    paused,
    pausedAt: paused ? new Date(lastAt).toISOString() : undefined,
    pausedMs: 0,
    distance: 600,
    points: [
      {
        lat: north(0),
        lng: 85.3,
        accuracy: 5,
        speed: SPEED,
        timestamp: lastAt,
      },
    ],
  })
  const hook = renderHook(() => useRunTracker())
  if (paused) await act(async () => hook.result.current.resume())
  await act(async () =>
    geo.onFix({
      coords: {
        latitude: north(SPEED * GAP_S),
        longitude: 85.3,
        accuracy: 5,
        speed: SPEED,
        altitude: null,
        heading: null,
      },
      timestamp: Date.now(),
    })
  )
  return hook.result.current.distance
}

beforeEach(() => {
  geo.onFix = null
  localStorage.clear()
  Object.defineProperty(navigator, 'geolocation', {
    value: {},
    configurable: true,
  })
})

describe('distance across an app kill', () => {
  it('credits the gap at the signal-gap rate (1.5 m/s)', async () => {
    const distance = await restoreAfterKill({ paused: false })
    expect(distance).toBeCloseTo(600 + 1.5 * GAP_S, -1)
  })

  it('credits nothing across a paused run', async () => {
    expect(await restoreAfterKill({ paused: true })).toBe(600)
  })
})
