// @vitest-environment jsdom
// "A finished run is never lost": the ways a run used to disappear.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'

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

import { useRunTracker } from './useRunTracker'
import { buildTrack } from '../test/gpsTracks'
import {
  STORE_ACTIVE,
  __setDbForTests,
  createMemoryDb,
} from '../utils/offlineDb'
import {
  __resetClosedRunsForTests,
  clearActiveRun,
  loadActiveRun,
} from '../utils/run'
import { migrateStoredRuns, setLiveRun } from '../utils/finishedRun'
import {
  BACKUP_PREFIX,
  RUN_STATUS,
  listOutbox,
  pendingCount,
} from '../utils/runOutbox'
import { flushOutbox } from '../utils/runSync'
import { getStorageProblem } from '../utils/storageHealth'
import { ApiError, clearSession, setUser } from '../api/client'

const SLOT = 'fahhkit_active_run'

beforeEach(async () => {
  cleanup()
  // Drops any write the previous test's run still had pending.
  await clearActiveRun()
  vi.clearAllMocks()
  vi.useRealTimers()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(1_699_999_000_000)
  geo.cb = null
  localStorage.clear()
  __resetClosedRunsForTests()
  setLiveRun(null)
  __setDbForTests(createMemoryDb())
  setUser({ id: 'u1' })
  Object.defineProperty(navigator, 'geolocation', {
    value: {},
    configurable: true,
  })
})

async function record() {
  const hook = renderHook(() => useRunTracker())
  await act(async () => {
    hook.result.current.start(null)
  })
  await vi.waitFor(() => expect(geo.cb).toBeTypeOf('function'))
  for (const fix of buildTrack([{ seconds: 120, speed: 3 }], {
    stepSeconds: 3,
  })) {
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
  vi.setSystemTime(1_699_999_000_000 + 1_200_000)
  return hook
}

const queued = () => listOutbox('u1')

async function finish(hook) {
  let run
  await act(async () => {
    run = hook.result.current.stop()
  })
  await vi.waitFor(() => expect(hook.result.current.finished).not.toBeNull())
  return run
}

describe('a finished run is never lost', () => {
  it('kill the app right after stop: it is queued at the next launch', async () => {
    const hook = await record()
    let run
    act(() => {
      run = hook.result.current.stop()
      // Killed before the queue write: only the slot has it.
    })
    const slot = localStorage.getItem(SLOT)
    hook.unmount()
    // Let the in-flight hand-over finish, then undo it.
    await vi.waitFor(() => expect(localStorage.getItem(SLOT)).toBeNull())
    __setDbForTests(createMemoryDb()) // the write never happened
    localStorage.removeItem('fahhkit_closed_runs') // nor the release
    localStorage.setItem(SLOT, slot)
    __resetClosedRunsForTests()

    await migrateStoredRuns()

    const [row] = await queued()
    expect(row).toMatchObject({
      clientRunId: run.clientRunId,
      status: RUN_STATUS.WAITING,
    })
    expect(loadActiveRun()).toBeNull()
  })

  it('401 after stop: stays queued through the sign-out', async () => {
    const run = await finish(await record())
    await flushOutbox({
      userId: 'u1',
      send: vi.fn().mockRejectedValue(new ApiError('expired', 401)),
    })
    clearSession()
    const [row] = await queued()
    expect(row).toMatchObject({
      clientRunId: run.clientRunId,
      status: RUN_STATUS.WAITING,
      attempts: 0,
    })
  })

  it('500 on submit: kept, retried until the server confirms it', async () => {
    await finish(await record())
    const send = vi.fn().mockRejectedValue(new ApiError('boom', 500))
    let t = Date.now()
    for (let i = 0; i < 8; i++) {
      await flushOutbox({ userId: 'u1', send, now: () => t })
      t += 11 * 60_000
    }
    expect(send).toHaveBeenCalledTimes(8)
    expect((await queued())[0].status).toBe(RUN_STATUS.WAITING)
    send.mockResolvedValue({ id: 'r1' })
    await flushOutbox({ userId: 'u1', send, now: () => t })
    expect((await queued())[0].status).toBe(RUN_STATUS.DONE)
  })

  it('a 2xx that is not a run does not count as saved', async () => {
    await finish(await record())
    await flushOutbox({
      userId: 'u1',
      send: vi
        .fn()
        .mockRejectedValue(new ApiError('?', 0, null, 'bad-response')),
    })
    expect((await queued())[0]).toMatchObject({
      status: RUN_STATUS.WAITING,
      attempts: 1,
    })
  })

  it('IndexedDB failure: kept in localStorage, warned, moved back once verified', async () => {
    const broken = async () => {
      throw new Error('idb down')
    }
    __setDbForTests({ get: broken, put: broken, del: broken, all: broken })
    const run = await finish(await record())
    const backup = BACKUP_PREFIX + run.clientRunId
    expect(localStorage.getItem(backup)).not.toBeNull()
    expect(getStorageProblem()).toBe('db')
    expect(pendingCount(await queued())).toBe(1)

    // The database is back: the next write is read back, then the copy goes.
    __setDbForTests(createMemoryDb())
    await flushOutbox({
      userId: 'u1',
      send: vi.fn().mockRejectedValue(new ApiError('boom', 500)),
    })
    expect(localStorage.getItem(backup)).toBeNull()
    expect(getStorageProblem()).toBeNull()
    expect(await queued()).toHaveLength(1)
  })

  it('start a new run while one is pending: both are kept', async () => {
    const hook = await record()
    const first = await finish(hook)
    act(() => hook.result.current.clearFinished())
    await act(async () => {
      hook.result.current.start(null)
    })
    expect(hook.result.current.status).toBe('tracking')
    expect((await queued()).map((r) => r.clientRunId)).toEqual([
      first.clientRunId,
    ])
  })

  it('start over an unqueued run: refused, and it is queued first', async () => {
    localStorage.setItem(
      SLOT,
      JSON.stringify({
        clientRunId: 'old',
        userId: 'u1',
        stopped: true,
        status: 'stopped',
        startedAt: new Date().toISOString(),
        endedAt: new Date().toISOString(),
        distance: 500,
        duration: 300,
        points: [{ lat: 1, lng: 1, timestamp: Date.now() }],
      })
    )
    const { result } = renderHook(() => useRunTracker())
    await act(async () => {
      result.current.start(null)
    })
    await vi.waitFor(async () => expect(await queued()).toHaveLength(1))
    expect((await queued())[0].clientRunId).toBe('old')
  })

  it('update from the single-slot version: an old stopped run is queued, not expired', async () => {
    const days = (n) => new Date(Date.now() - n * 86_400_000)
    localStorage.setItem(
      SLOT,
      JSON.stringify({
        stopped: true,
        startedAt: days(3).toISOString(),
        endedAt: days(2.9).toISOString(),
        distance: 30_000,
        duration: 9000,
        points: [{ lat: 1, lng: 1, timestamp: days(3).getTime() }],
      })
    )
    await migrateStoredRuns()
    const [row] = await queued()
    expect(row).toMatchObject({ status: RUN_STATUS.WAITING })
    expect(row.summary.distance).toBe(30_000)
    expect(localStorage.getItem(SLOT)).toBeNull()
  })

  it('imports slot and mirror runs of any age, sends them, and keeps a rejected one', async () => {
    const old = (id, daysAgo) => {
      const at = Date.now() - daysAgo * 86_400_000
      return {
        clientRunId: id,
        userId: 'u1',
        startedAt: new Date(at).toISOString(),
        distance: 5000,
        points: [{ lat: 1, lng: 1, timestamp: at + 1_800_000 }],
      }
    }
    const db = createMemoryDb()
    __setDbForTests(db)
    // Unfinished in the slot, finished in the mirror: both far past any limit.
    localStorage.setItem(SLOT, JSON.stringify(old('slot-run', 40)))
    await db.put(STORE_ACTIVE, 'current', {
      ...old('mirror-run', 400),
      stopped: true,
    })

    await migrateStoredRuns()
    expect((await queued()).map((r) => r.clientRunId).sort()).toEqual([
      'mirror-run',
      'slot-run',
    ])

    // No age check on the phone: both are sent, and the server's no is kept.
    const send = vi
      .fn()
      .mockRejectedValue(new ApiError('Too old', 400, 'RUN_TOO_OLD'))
    await flushOutbox({ userId: 'u1', send })
    expect(send).toHaveBeenCalledTimes(2)
    for (const row of await queued()) {
      expect(row).toMatchObject({
        status: RUN_STATUS.FAILED,
        error: {
          message: expect.stringContaining('older than 14 days'),
          errorCode: 'RUN_TOO_OLD',
        },
      })
    }
  })
})

describe('a too-short run', () => {
  const short = () =>
    JSON.stringify({
      clientRunId: 'tiny',
      userId: 'u1',
      stopped: true,
      status: 'stopped',
      startedAt: new Date(Date.now() - 60_000).toISOString(),
      endedAt: new Date().toISOString(),
      distance: 40,
      duration: 20,
      points: [{ lat: 1, lng: 1, timestamp: Date.now() }],
    })

  it('a long run with no moving time is not "too short"', async () => {
    localStorage.setItem(
      SLOT,
      JSON.stringify({
        ...JSON.parse(short()),
        distance: 2800,
        duration: 0,
        startedAt: new Date(Date.now() - 900_000).toISOString(),
      })
    )
    await migrateStoredRuns()
    expect((await queued()).map((r) => r.clientRunId)).toEqual(['tiny'])
  })

  it('is never queued: it waits in the slot for the discard confirm', async () => {
    localStorage.setItem(SLOT, short())
    await migrateStoredRuns()
    const { result } = renderHook(() => useRunTracker())
    expect(result.current.pendingRun).toMatchObject({ clientRunId: 'tiny' })
    let started
    await act(async () => {
      started = result.current.start(null)
    })
    expect(started).toBe(false)
    expect(await queued()).toEqual([])
    expect(localStorage.getItem(SLOT)).not.toBeNull()

    await act(async () => {
      await result.current.clearPendingRun() // "Yes, Discard"
    })
    expect(localStorage.getItem(SLOT)).toBeNull()
    expect(await queued()).toEqual([])
  })
})
