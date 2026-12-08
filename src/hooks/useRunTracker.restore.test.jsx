// @vitest-environment jsdom
// Regression: a saved / discarded / queued run must NOT come back as an active
// run after the app is closed and reopened (localStorage + IndexedDB mirror +
// outbox all have to agree the run is over).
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
  alertVehicleDiscarded: vi.fn(),
  resetVehicleAlertCooldown: vi.fn(),
}))

import { useRunTracker } from './useRunTracker'
import {
  __setDbForTests,
  createMemoryDb,
  STORE_ACTIVE,
} from '../utils/offlineDb'
import {
  __resetClosedRunsForTests,
  flushActiveRun,
  loadActiveRun,
  recoverActiveRun,
  saveActiveRun,
} from '../utils/run'
import { enqueueRun } from '../utils/runOutbox'

const KEY = 'fahhkit_active_run'
let db

beforeEach(() => {
  vi.clearAllMocks()
  // The tracker drops fixes stamped before the run started (stale/cached);
  // the fixtures use fixed 2023 timestamps, so start the run's clock just before them.
  vi.useRealTimers()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(1_699_999_000_000)
  geo.cb = null
  localStorage.clear()
  __resetClosedRunsForTests()
  db = createMemoryDb()
  __setDbForTests(db)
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

async function runWithPoints() {
  const hook = renderHook(() => useRunTracker())
  await act(async () => {
    hook.result.current.start(null)
  })
  await vi.waitFor(() => expect(geo.cb).toBeTypeOf('function'))
  await feed(buildTrack([{ seconds: 60, speed: 3 }], { stepSeconds: 3 }))
  flushActiveRun()
  return hook
}

// Fresh app launch: what main.jsx does, then a new tracker mounts.
async function relaunch() {
  await recoverActiveRun()
  return renderHook(() => useRunTracker())
}

function expectNothingStored() {
  expect(localStorage.getItem(KEY)).toBeNull()
  expect(loadActiveRun()).toBeNull()
}

describe('a finished run never restores', () => {
  it('discard: nothing restored, both stores empty', async () => {
    const first = await runWithPoints()
    expect(localStorage.getItem(KEY)).not.toBeNull()
    await act(async () => {
      first.result.current.stop()
      await first.result.current.clearPendingRun()
    })
    expect(await db.get(STORE_ACTIVE, 'current')).toBeUndefined()
    first.unmount()

    const second = await relaunch()
    expect(second.result.current.status).toBe('idle')
    expect(second.result.current.pendingRun).toBeNull()
    expectNothingStored()
  })

  it('save (server accepted): nothing restored', async () => {
    const first = await runWithPoints()
    let result
    await act(async () => {
      result = first.result.current.stop()
    })
    expect(loadActiveRun().status).toBe('stopped')
    await act(async () => {
      await first.result.current.clearPendingRun() // what a successful save does
    })
    first.unmount()
    const second = await relaunch()
    expect(second.result.current.pendingRun).toBeNull()
    expect(second.result.current.status).toBe('idle')
    expectNothingStored()
    expect(result.clientRunId).toBeTruthy()
  })

  it('save while offline (queued in the outbox): not restored even if the clear never ran', async () => {
    const first = await runWithPoints()
    let result
    await act(async () => {
      result = first.result.current.stop()
    })
    await enqueueRun({
      clientRunId: result.clientRunId,
      userId: 'u1',
      payload: {},
      summary: {},
    })
    // killed before clearPendingRun(): the record is still in both stores
    await db.put(STORE_ACTIVE, 'current', {
      ...loadActiveRun(),
      mirroredForUserId: 'u1',
    })
    first.unmount()

    const second = await relaunch()
    expect(second.result.current.pendingRun).toBeNull()
    expect(second.result.current.status).toBe('idle')
    expectNothingStored()
    expect(await db.get(STORE_ACTIVE, 'current')).toBeUndefined()
  })

  it('end, then killed before the clear finished (IndexedDB mirror survived): not restored', async () => {
    const first = await runWithPoints()
    let result
    await act(async () => {
      result = first.result.current.stop()
    })
    const stale = { ...loadActiveRun(), mirroredForUserId: 'u1' }
    await act(async () => {
      await first.result.current.clearPendingRun()
    })
    // the kill landed mid-delete: the mirror is back, localStorage is empty
    await db.put(STORE_ACTIVE, 'current', stale)
    first.unmount()

    const second = await relaunch()
    expect(second.result.current.pendingRun).toBeNull()
    expect(second.result.current.status).toBe('idle')
    expectNothingStored()
    expect(result.clientRunId).toBe(stale.clientRunId)
  })

  it('a late GPS fix after discard cannot recreate the record', async () => {
    const first = await runWithPoints()
    const fixes = buildTrack([{ seconds: 120, speed: 3 }], { stepSeconds: 3 })
    await act(async () => {
      first.result.current.stop()
      await first.result.current.clearPendingRun()
    })
    await feed(fixes.slice(30, 33))
    flushActiveRun()
    expectNothingStored()
    expect(await db.get(STORE_ACTIVE, 'current')).toBeUndefined()
  })
})

describe('restore rules', () => {
  const base = {
    clientRunId: 'cid-1',
    startedAt: new Date().toISOString(),
    points: [{ lat: 1, lng: 1, timestamp: 1 }],
    distance: 5,
  }

  it('still resumes a genuinely active run', () => {
    saveActiveRun(base)
    flushActiveRun()
    expect(loadActiveRun()).toMatchObject({
      clientRunId: 'cid-1',
      status: 'active',
    })
  })

  it('drops an active run older than the stale limit', () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({
        ...base,
        startedAt: new Date(Date.now() - 30 * 3600 * 1000).toISOString(),
      })
    )
    expect(loadActiveRun()).toBeNull()
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('drops a record whose status is not active/paused/stopped', () => {
    localStorage.setItem(KEY, JSON.stringify({ ...base, status: 'discarded' }))
    expect(loadActiveRun()).toBeNull()
  })
})
