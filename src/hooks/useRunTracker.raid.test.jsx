// @vitest-environment jsdom
// The boss raid fight is the player's ONE run: it must keep its raid identity
// (isRaid + the raid's eventId) while running, across an app kill, once
// stopped, and through to the upload body - never turn into a plain run.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { buildTrack } from '../test/gpsTracks'

const geo = vi.hoisted(() => ({ cb: null, opts: null }))
const notif = vi.hoisted(() => ({
  start: vi.fn(),
  update: vi.fn(),
  pause: vi.fn(),
  stop: vi.fn(),
}))
const clearWatch = vi.hoisted(() => vi.fn())

vi.mock('@capacitor/app', () => ({
  App: { addListener: () => Promise.resolve({ remove() {} }) },
}))
vi.mock('../utils/geo', () => ({
  isNative: true,
  platform: 'ios',
  watchPosition: vi.fn(async (cb, _err, opts) => {
    geo.cb = cb
    geo.opts = opts
    return 7
  }),
  clearWatch,
}))
vi.mock('./useWakeLock', () => ({
  useWakeLock: () => ({ request: vi.fn(), release: vi.fn() }),
}))
vi.mock('../utils/runNotification', () => ({
  startRunNotification: notif.start,
  updateRunNotification: notif.update,
  pauseRunNotification: notif.pause,
  stopRunNotification: notif.stop,
}))
vi.mock('../utils/vehicleAlerts', () => ({
  VEHICLE_NOTIFICATION_HEADER: 'Vehicle detected',
  alertVehicleWarning: vi.fn(),
  alertVehicleFlagged: vi.fn(),
  resetVehicleAlertCooldown: vi.fn(),
}))

import { migrateStoredRuns } from '../utils/finishedRun'
import { useRunTracker } from './useRunTracker'
import { __setDbForTests, createMemoryDb } from '../utils/offlineDb'
import {
  __resetClosedRunsForTests,
  flushActiveRun,
  loadActiveRun,
} from '../utils/run'
import { buildRunPayload, buildRunSummary } from '../utils/runPayload'
import { postRunModeOf, POST_RUN_MODE } from '../utils/postRun'

beforeEach(() => {
  vi.clearAllMocks()
  vi.useRealTimers()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(1_699_999_000_000)
  geo.cb = null
  localStorage.clear()
  __resetClosedRunsForTests()
  __setDbForTests(createMemoryDb())
  Object.defineProperty(navigator, 'geolocation', {
    value: {},
    configurable: true,
  })
})

async function feed(fixes) {
  for (const fix of fixes) {
    await act(async () => {
      geo.cb({
        coords: {
          latitude: fix.lat,
          longitude: fix.lng,
          accuracy: fix.accuracy,
          speed: 3,
          altitude: null,
          heading: null,
        },
        timestamp: fix.timestamp,
      })
    })
  }
}

async function startRaid() {
  const hook = renderHook(() => useRunTracker())
  await act(async () => {
    hook.result.current.start('evt-raid', { isRaid: true })
  })
  await vi.waitFor(() => expect(geo.cb).toBeTypeOf('function'))
  await feed(buildTrack([{ seconds: 60, speed: 3 }], { stepSeconds: 3 }))
  flushActiveRun()
  return hook
}

describe('raid run identity', () => {
  it('a plain run is not a raid run', async () => {
    const hook = renderHook(() => useRunTracker())
    await act(async () => {
      hook.result.current.start(null)
    })
    expect(hook.result.current.isRaid).toBe(false)
  })

  it('is exposed and stored while running', async () => {
    const hook = await startRaid()
    expect(hook.result.current.isRaid).toBe(true)
    const stored = loadActiveRun()
    expect(stored.isRaid).toBe(true)
    expect(stored.eventId).toBe('evt-raid')
  })

  it('survives an app kill mid-run', async () => {
    const first = await startRaid()
    first.unmount()
    await migrateStoredRuns()
    const second = renderHook(() => useRunTracker())
    await vi.waitFor(() =>
      expect(second.result.current.status).toBe('tracking')
    )
    expect(second.result.current.isRaid).toBe(true)
  })

  it('stays a raid run once stopped, and uploads against the raid event', async () => {
    const hook = await startRaid()
    let result
    await act(async () => {
      result = hook.result.current.stop()
    })
    expect(loadActiveRun().isRaid).toBe(true)
    const run = hook.result.current.pendingRun
    expect(run.isRaid).toBe(true)
    expect(run.eventId).toBe('evt-raid')
    expect(postRunModeOf(run)).toBe(POST_RUN_MODE.RAID)
    const body = buildRunPayload(run)
    expect(body.eventId).toBe('evt-raid')
    expect(body.mode).toBeUndefined()
    expect(buildRunSummary(run).eventId).toBe('evt-raid')
    expect(result).toBeDefined()
  })

  it('a stopped raid run survives an app kill', async () => {
    const first = await startRaid()
    await act(async () => {
      first.result.current.stop()
    })
    first.unmount()
    await migrateStoredRuns()
    const second = renderHook(() => useRunTracker())
    await vi.waitFor(() =>
      expect(second.result.current.pendingRun).not.toBeNull()
    )
    expect(second.result.current.pendingRun.isRaid).toBe(true)
    expect(second.result.current.pendingRun.eventId).toBe('evt-raid')
  })
})

describe('readLiveSample (the boss view reads the run without re-rendering)', () => {
  it('reads the live numbers straight from the run, with a stable identity', async () => {
    const hook = await startRaid()
    const read = hook.result.current.readLiveSample
    const sample = read()
    expect(sample.status).toBe('tracking')
    expect(sample.paused).toBe(false)
    expect(sample.distance).toBeGreaterThan(50)
    expect(sample.movingSeconds).toBeGreaterThan(0)
    expect(hook.result.current.eventId).toBe('evt-raid')
    // Same function on every render: a memoized child never re-renders for it.
    await feed(buildTrack([{ seconds: 30, speed: 3 }], { stepSeconds: 3 }))
    expect(hook.result.current.readLiveSample).toBe(read)
    expect(read().distance).toBeGreaterThanOrEqual(sample.distance)
  })

  it('calling it renders nothing', async () => {
    let renders = 0
    const hook = renderHook(() => {
      renders += 1
      return useRunTracker()
    })
    await act(async () => {
      hook.result.current.start('evt-raid', { isRaid: true })
    })
    const before = renders
    for (let i = 0; i < 50; i++) hook.result.current.readLiveSample()
    expect(renders).toBe(before)
  })
})
