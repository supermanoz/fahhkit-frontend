import { beforeEach, describe, expect, it, vi } from 'vitest'
import { __setDbForTests, createMemoryDb } from './offlineDb'
import {
  DONE_KEEP_MS,
  RUN_STATUS,
  enqueueRun,
  getOutboxRun,
  listOutbox,
  retryOutboxRun,
  updateOutboxRun,
} from './runOutbox'
import {
  BACKOFF_BASE_MS,
  AUTO_TRIES_BEFORE_SYNC,
  backoffMs,
  classifyError,
  flushOutbox,
} from './runSync'

const err = (status, message = 'nope') =>
  Object.assign(new Error(message), { status })
const rec = (id, createdAt, userId = 'u1') => ({
  clientRunId: id,
  userId,
  createdAt,
  payload: { clientRunId: id, distance: 1000 },
  summary: { distance: 1000 },
})

beforeEach(() => {
  __setDbForTests(createMemoryDb())
})

describe('classifyError', () => {
  it.each([
    [0, 'network'],
    [401, 'auth'],
    [403, 'auth'],
    [408, 'retry'],
    [429, 'retry'],
    [500, 'retry'],
    [503, 'retry'],
    [400, 'permanent'],
    [409, 'permanent'],
    [422, 'permanent'],
    [413, 'retry'],
  ])('%s -> %s', (status, kind) => {
    expect(classifyError(err(status)).kind).toBe(kind)
  })
  it.each([
    ['timeout', 'retry'],
    ['network', 'retry'],
    ['offline', 'network'],
    [null, 'network'],
  ])('status 0 with kind %s -> %s', (k, kind) => {
    expect(classifyError(Object.assign(err(0), { kind: k })).kind).toBe(kind)
  })
})

describe('backoff', () => {
  it('steps 5 s, 10 s, 30 s, 2 min, then 10 min for good', () => {
    expect([0, 1, 2, 3, 4, 30].map(backoffMs)).toEqual([
      5000, 10_000, 30_000, 120_000, 600_000, 600_000,
    ])
  })
})

describe('flushOutbox', () => {
  it('sends in order, one at a time, with the clientRunId, and marks done', async () => {
    await enqueueRun(rec('run-b', 2000))
    await enqueueRun(rec('run-a', 1000))
    const order = []
    let inFlight = 0
    let maxInFlight = 0
    const send = vi.fn(async (payload, id) => {
      inFlight++
      maxInFlight = Math.max(maxInFlight, inFlight)
      await Promise.resolve()
      order.push(id)
      inFlight--
      return { id: `srv-${id}`, avgPace: 5 }
    })
    const onSynced = vi.fn()
    const out = await flushOutbox({ userId: 'u1', send, onSynced })
    expect(order).toEqual(['run-a', 'run-b'])
    expect(maxInFlight).toBe(1)
    expect(send.mock.calls[0][0].clientRunId).toBe('run-a')
    expect(out.sent).toBe(2)
    expect(onSynced).toHaveBeenCalledTimes(2)
    const a = await getOutboxRun('run-a')
    expect(a.status).toBe(RUN_STATUS.DONE)
    expect(a.result).toEqual({ id: 'srv-run-a', avgPace: 5 })
  })

  it('a second flush never re-sends a done run (no duplicates)', async () => {
    await enqueueRun(rec('run-a', 1))
    const send = vi.fn(async () => ({ id: 1 }))
    await flushOutbox({ userId: 'u1', send })
    await flushOutbox({ userId: 'u1', send })
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('concurrent flushes share one pass', async () => {
    await enqueueRun(rec('run-a', 1))
    const send = vi.fn(async () => ({ id: 1 }))
    await Promise.all([
      flushOutbox({ userId: 'u1', send }),
      flushOutbox({ userId: 'u1', send }),
    ])
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('network failure keeps the run waiting and stops the queue (order kept)', async () => {
    await enqueueRun(rec('run-a', 1))
    await enqueueRun(rec('run-b', 2))
    const send = vi.fn().mockRejectedValue(err(0))
    await flushOutbox({ userId: 'u1', send })
    expect(send).toHaveBeenCalledTimes(1)
    const [a, b] = await listOutbox('u1')
    expect([a.status, b.status]).toEqual([
      RUN_STATUS.WAITING,
      RUN_STATUS.WAITING,
    ])
    expect(a.attempts).toBe(0)
    expect(a.nextAttemptAt).toBe(0)
  })

  it('a lost response then a retry sends the SAME id again (idempotent resend)', async () => {
    await enqueueRun(rec('run-a', 1))
    const send = vi
      .fn()
      .mockRejectedValueOnce(err(0)) // request reached the server, answer lost
      .mockResolvedValueOnce({ id: 7 })
    await flushOutbox({ userId: 'u1', send })
    await flushOutbox({ userId: 'u1', send })
    expect(send.mock.calls.map((c) => c[1])).toEqual(['run-a', 'run-a'])
    expect((await getOutboxRun('run-a')).status).toBe(RUN_STATUS.DONE)
  })

  it('5xx backs off exponentially and is not retried before it is due', async () => {
    await enqueueRun(rec('run-a', 1))
    let t = 100_000
    const now = () => t
    const send = vi.fn().mockRejectedValue(err(503, 'down'))
    let out = await flushOutbox({ userId: 'u1', send, now })
    let a = await getOutboxRun('run-a')
    expect(a.attempts).toBe(1)
    expect(a.nextAttemptAt).toBe(100_000 + BACKOFF_BASE_MS)
    expect(out.nextDueAt).toBe(a.nextAttemptAt)
    // too early: nothing is sent
    await flushOutbox({ userId: 'u1', send, now })
    expect(send).toHaveBeenCalledTimes(1)
    t = a.nextAttemptAt + 1
    await flushOutbox({ userId: 'u1', send, now })
    a = await getOutboxRun('run-a')
    expect(send).toHaveBeenCalledTimes(2)
    expect(a.nextAttemptAt).toBe(t + BACKOFF_BASE_MS * 2)
  })

  it('a permanent 4xx marks the run failed with the reason and moves on', async () => {
    await enqueueRun(rec('run-a', 1))
    await enqueueRun(rec('run-b', 2))
    const send = vi
      .fn()
      .mockRejectedValueOnce(err(422, 'Run rejected: speed too high'))
      .mockResolvedValueOnce({ id: 9 })
    const out = await flushOutbox({ userId: 'u1', send })
    const a = await getOutboxRun('run-a')
    expect(a.status).toBe(RUN_STATUS.FAILED)
    expect(a.error).toMatchObject({
      message: expect.stringMatching(/Your run is saved/),
      status: 422,
      errorCode: null,
    })
    expect((await getOutboxRun('run-b')).status).toBe(RUN_STATUS.DONE)
    expect(out).toMatchObject({ sent: 1, failed: 1 })
    // failed is never retried automatically...
    await flushOutbox({ userId: 'u1', send })
    expect(send).toHaveBeenCalledTimes(2)
    // ...until the player taps Retry
    await retryOutboxRun('run-a')
    send.mockResolvedValueOnce({ id: 10 })
    await flushOutbox({ userId: 'u1', send })
    expect((await getOutboxRun('run-a')).status).toBe(RUN_STATUS.DONE)
  })

  it('401/403 keeps the run queued with no penalty (sent after the next login)', async () => {
    await enqueueRun(rec('run-a', 1))
    const send = vi.fn().mockRejectedValue(err(401))
    await flushOutbox({ userId: 'u1', send })
    const a = await getOutboxRun('run-a')
    expect(a).toMatchObject({
      status: RUN_STATUS.WAITING,
      attempts: 0,
      nextAttemptAt: 0,
    })
    send.mockResolvedValue({ id: 5 })
    await flushOutbox({ userId: 'u1', send })
    expect((await getOutboxRun('run-a')).status).toBe(RUN_STATUS.DONE)
  })

  it("only sends the signed-in account's runs", async () => {
    await enqueueRun(rec('mine', 1, 'u1'))
    await enqueueRun(rec('theirs', 2, 'u2'))
    const send = vi.fn(async () => ({ id: 1 }))
    await flushOutbox({ userId: 'u1', send })
    expect(send.mock.calls.map((c) => c[1])).toEqual(['mine'])
    expect((await getOutboxRun('theirs')).status).toBe(RUN_STATUS.WAITING)
    expect(await flushOutbox({ userId: null, send })).toMatchObject({ sent: 0 })
  })

  it('a run left "uploading" by an app kill is picked up again', async () => {
    await enqueueRun({ ...rec('run-a', 1), status: RUN_STATUS.UPLOADING })
    const send = vi.fn(async () => ({ id: 1 }))
    await flushOutbox({ userId: 'u1', send })
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('done runs are kept for a day, then pruned', async () => {
    await enqueueRun(rec('run-a', 1))
    const t0 = 1_000_000
    await flushOutbox({
      userId: 'u1',
      send: async () => ({ id: 1 }),
      now: () => t0,
    })
    expect(await getOutboxRun('run-a')).toBeTruthy()
    await flushOutbox({
      userId: 'u1',
      send: vi.fn(),
      now: () => t0 + DONE_KEEP_MS + 1,
    })
    expect(await getOutboxRun('run-a')).toBeUndefined()
  })
})

describe('offline queue + retry without duplicates (Training and Conquer)', () => {
  it('queued offline, retried after failures, uploaded exactly once with the same key and body', async () => {
    const payload = {
      clientRunId: 'run-t',
      mode: 'TRAINING',
      offline: true,
      points: [],
      distance: 0,
      steps: 1200,
    }
    await enqueueRun({
      clientRunId: 'run-t',
      userId: 'u1',
      createdAt: 1,
      payload,
      summary: { distance: 0, mode: 'training' },
    })
    const sent = []
    const send = vi
      .fn()
      .mockImplementationOnce(async (p) => {
        sent.push(p)
        throw err(0) // still offline
      })
      .mockImplementationOnce(async (p) => {
        sent.push(p)
        throw err(0) // reached the server, answer lost
      })
      .mockImplementation(async (p) => {
        sent.push(p)
        return { id: 'srv-1', steps: 1200 }
      })
    await flushOutbox({ userId: 'u1', send })
    await flushOutbox({ userId: 'u1', send })
    await flushOutbox({ userId: 'u1', send })
    await flushOutbox({ userId: 'u1', send }) // already done: no 4th send
    expect(send).toHaveBeenCalledTimes(3)
    expect(new Set(sent.map((p) => p.clientRunId))).toEqual(new Set(['run-t']))
    expect(sent.every((p) => p.offline === true && p.mode === 'TRAINING')).toBe(
      true
    )
    expect((await getOutboxRun('run-t')).status).toBe(RUN_STATUS.DONE)
  })

  it('a run the server refuses is kept (failed, friendly reason) - never silently dropped', async () => {
    await enqueueRun(rec('run-old', 1))
    const refuse = Object.assign(new Error('RUN_TOO_OLD'), {
      status: 400,
      errorCode: 'RUN_TOO_OLD',
    })
    await flushOutbox({ userId: 'u1', send: vi.fn().mockRejectedValue(refuse) })
    const r = await getOutboxRun('run-old')
    expect(r.status).toBe(RUN_STATUS.FAILED)
    expect(r.error.message).toMatch(/14 days/)
    expect(r.error.errorCode).toBe('RUN_TOO_OLD')
    expect(await listOutbox('u1')).toHaveLength(1)
  })

  it('RUN_TOO_OLD is never retried: failed after one attempt, even on a 5xx status', async () => {
    await enqueueRun(rec('run-old2', 1))
    const refuse = Object.assign(new Error('RUN_TOO_OLD'), {
      status: 503,
      errorCode: 'RUN_TOO_OLD',
    })
    const send = vi.fn().mockRejectedValue(refuse)
    await flushOutbox({ userId: 'u1', send })
    await flushOutbox({ userId: 'u1', send })
    expect(send).toHaveBeenCalledTimes(1)
    const r = await getOutboxRun('run-old2')
    expect(r.status).toBe(RUN_STATUS.FAILED)
    expect(r.nextAttemptAt).toBe(0)
  })
})

describe('interrupted and repeated syncs', () => {
  it('a run left "uploading" by an app kill is sent again with the same key', async () => {
    await enqueueRun(rec('run-k', 1))
    await updateOutboxRun('run-k', { status: RUN_STATUS.UPLOADING })
    const send = vi.fn(async () => ({ id: 'srv' }))
    await flushOutbox({ userId: 'u1', send })
    expect(send).toHaveBeenCalledTimes(1)
    expect(send.mock.calls[0][1]).toBe('run-k')
    expect((await getOutboxRun('run-k')).status).toBe(RUN_STATUS.DONE)
  })
  it('hammering Sync now (many taps at once) uploads each run once', async () => {
    await enqueueRun(rec('run-a', 1))
    await enqueueRun(rec('run-b', 2))
    const send = vi.fn(async (p) => ({ id: p.clientRunId }))
    await Promise.all(
      Array.from({ length: 6 }, () => flushOutbox({ userId: 'u1', send }))
    )
    expect(send).toHaveBeenCalledTimes(2)
  })
})

describe('upload failures that are not "no internet"', () => {
  const timeout = () =>
    Object.assign(err(0), { kind: 'timeout', bytes: 3_800_000, ms: 45_000 })

  it('a timeout counts as a try, backs off, and records size + kind', async () => {
    await enqueueRun(rec('run-a', 1))
    let t = 1_000
    await flushOutbox({
      userId: 'u1',
      send: vi.fn().mockRejectedValue(timeout()),
      now: () => t,
    })
    const a = await getOutboxRun('run-a')
    expect(a).toMatchObject({ status: RUN_STATUS.WAITING, attempts: 1 })
    expect(a.nextAttemptAt).toBe(t + BACKOFF_BASE_MS)
    expect(a.error).toMatchObject({ kind: 'timeout', bytes: 3_800_000 })
    expect(a.attemptLog).toEqual([
      expect.objectContaining({ status: 0, kind: 'timeout', bytes: 3_800_000 }),
    ])
  })

  it('never gives up: after three tries a later run may overtake, and Sync adds no try', async () => {
    await enqueueRun(rec('run-a', 1))
    await enqueueRun(rec('run-b', 2))
    let t = 1_000
    const send = vi.fn(async (p) => {
      if (p.clientRunId === 'run-a') throw err(503, 'down')
      return { id: 'ok' }
    })
    for (let i = 0; i < AUTO_TRIES_BEFORE_SYNC + 3; i++) {
      await flushOutbox({ userId: 'u1', send, now: () => t })
      t += BACKOFF_MAX_MS_SAFE
    }
    const a = await getOutboxRun('run-a')
    expect(a).toMatchObject({
      status: RUN_STATUS.WAITING,
      attempts: AUTO_TRIES_BEFORE_SYNC + 3,
    })
    expect((await getOutboxRun('run-b')).status).toBe(RUN_STATUS.DONE)
    for (let i = 0; i < 5; i++)
      await flushOutbox({ userId: 'u1', send, now: () => t, force: true })
    expect((await getOutboxRun('run-a')).attempts).toBe(a.attempts)
  })

  it('brings back a run that an older version gave up on', async () => {
    await enqueueRun({
      ...rec('run-a', 1),
      status: RUN_STATUS.FAILED,
      attempts: 3,
      error: { status: 502, stuck: true },
    })
    const send = vi.fn().mockResolvedValue({ id: 1 })
    await flushOutbox({ userId: 'u1', send })
    expect((await getOutboxRun('run-a')).status).toBe(RUN_STATUS.DONE)
  })

  it('force (Sync now) ignores the backoff wait', async () => {
    await enqueueRun(rec('run-a', 1))
    const send = vi
      .fn()
      .mockRejectedValueOnce(err(503))
      .mockResolvedValue({ id: 1 })
    await flushOutbox({ userId: 'u1', send, now: () => 1_000 })
    await flushOutbox({ userId: 'u1', send, now: () => 1_001 })
    expect(send).toHaveBeenCalledTimes(1)
    await flushOutbox({ userId: 'u1', send, now: () => 1_002, force: true })
    expect(send).toHaveBeenCalledTimes(2)
    expect((await getOutboxRun('run-a')).status).toBe(RUN_STATUS.DONE)
  })

  it('a really offline failure stays free and is marked offline', async () => {
    await enqueueRun(rec('run-a', 1))
    await flushOutbox({
      userId: 'u1',
      send: vi
        .fn()
        .mockRejectedValue(Object.assign(err(0), { kind: 'offline' })),
    })
    const a = await getOutboxRun('run-a')
    expect(a).toMatchObject({ attempts: 0, nextAttemptAt: 0 })
    expect(a.error.kind).toBe('offline')
  })
})

const BACKOFF_MAX_MS_SAFE = 10 * 60 * 1000
