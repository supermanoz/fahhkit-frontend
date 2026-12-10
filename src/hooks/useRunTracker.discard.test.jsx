import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

const geo = vi.hoisted(() => ({ cb: null }))

vi.mock('../utils/geo', () => ({
  isNative: true,
  platform: 'android',
  watchPosition: vi.fn(async (cb) => {
    geo.cb = cb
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
  VEHICLE_NOTIFICATION_HEADER: 'x',
  alertVehicleWarning: vi.fn(),
  alertVehicleDiscarded: vi.fn(),
  resetVehicleAlertCooldown: vi.fn(),
}))

import { useRunTracker } from './useRunTracker'
import { loadActiveRun } from '../utils/run'

beforeEach(() => {
  vi.clearAllMocks()
  // The tracker drops fixes stamped before the run started (stale/cached); the
  // fixtures use fixed 2023 timestamps, so start the run's clock just before them.
  vi.useRealTimers()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(1_699_999_000_000)
  geo.cb = null
  localStorage.clear()
  Object.defineProperty(navigator, 'geolocation', {
    value: {},
    configurable: true,
  })
})

const T0 = 1_700_000_000_000
const fix = (i, { accuracy, north = 0, speed = null }) => ({
  coords: {
    latitude: 27.7 + north / 111_320,
    longitude: 85.3,
    accuracy,
    speed,
    altitude: null,
    heading: null,
  },
  timestamp: T0 + i * 3000,
})
async function send(fixes) {
  for (const f of fixes) await act(async () => geo.cb(f))
}
async function begin(opts) {
  const hook = renderHook(() => useRunTracker())
  await act(async () => {
    hook.result.current.start(null, opts)
  })
  await vi.waitFor(() => expect(geo.cb).toBeTypeOf('function'))
  return hook
}

// Every mode starts the same tracker; the mode only changes the start options.
const MODES = {
  'plain run': {},
  'territory capture': {},
  PvP: { challengeId: 'c1' },
  'club war': { clubWarId: 'w1' },
  boss: { clubWarId: 'boss1' },
  conquer: {},
  training: { isTraining: true },
}

describe('discarding a run never raises a GPS issue or leaves a run behind', () => {
  for (const [name, opts] of Object.entries(MODES)) {
    it(`${name}: discard right after start (no fix yet)`, async () => {
      const { result } = await begin(opts)
      act(() => {
        result.current.stop({ discard: true })
      })
      expect(result.current.runIssue).toBeNull()
      expect(result.current.pendingRun).toBeNull()
      expect(result.current.status).toBe('idle')
    })

    it(`${name}: discard after a while, with fixes`, async () => {
      const { result } = await begin(opts)
      await send(
        Array.from({ length: 6 }, (_, i) =>
          fix(i, { accuracy: 5, north: i * 15, speed: 3 })
        )
      )
      await act(async () => {
        result.current.stop({ discard: true })
        await result.current.clearPendingRun()
      })
      expect(result.current.runIssue).toBeNull()
      expect(result.current.pendingRun).toBeNull()
      expect(loadActiveRun()).toBeNull()
    })
  }

  it('discard while paused (training)', async () => {
    const { result } = await begin({ isTraining: true })
    await send([fix(0, { accuracy: 5 }), fix(1, { accuracy: 5, north: 10 })])
    act(() => result.current.pause())
    await act(async () => {
      result.current.stop({ discard: true })
      await result.current.clearPendingRun()
    })
    expect(result.current.runIssue).toBeNull()
    expect(result.current.pendingRun).toBeNull()
    expect(result.current.status).toBe('idle')
  })

  it('is idempotent: a second discard changes nothing and does not throw', async () => {
    const { result } = await begin({})
    await act(async () => {
      result.current.stop({ discard: true })
      result.current.stop({ discard: true })
      await result.current.clearPendingRun()
      await result.current.clearPendingRun()
    })
    expect(result.current.runIssue).toBeNull()
    expect(result.current.pendingRun).toBeNull()
  })

  it('a GPS fix arriving after the discard does not bring the run back', async () => {
    const { result } = await begin({})
    await act(async () => {
      result.current.stop({ discard: true })
      await result.current.clearPendingRun()
    })
    await send([fix(0, { accuracy: 5 })])
    expect(result.current.status).toBe('idle')
    expect(result.current.pendingRun).toBeNull()
  })

  it('a plain stop with no fix still reports the GPS issue (unchanged)', async () => {
    const { result } = await begin({})
    act(() => {
      result.current.stop()
    })
    expect(result.current.runIssue).not.toBeNull()
  })

  it('a restored run (reload mid-run) can be discarded too', async () => {
    const first = await begin({})
    await send([fix(0, { accuracy: 5 }), fix(1, { accuracy: 5, north: 20 })])
    first.unmount()
    const { result } = renderHook(() => useRunTracker())
    await act(async () => {
      result.current.stop({ discard: true })
      await result.current.clearPendingRun()
    })
    expect(result.current.runIssue).toBeNull()
    expect(result.current.pendingRun).toBeNull()
    expect(loadActiveRun()).toBeNull()
  })
})
