// A boss-raid run is that day's ONE attack: the outbox must never treat it as a
// plain run when the server says it already has it or that the player already
// attacked today.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { __setDbForTests, createMemoryDb } from './offlineDb'
import { RUN_STATUS, enqueueRun, getOutboxRun, listOutbox } from './runOutbox'
import { flushOutbox } from './runSync'

const apiErr = (status, errorCode) =>
  Object.assign(new Error('x'), { status, errorCode })
const raidRec = (id = 'run-raid', createdAt = 1) => ({
  clientRunId: id,
  userId: 'u1',
  createdAt,
  payload: { clientRunId: id, eventId: 'e1', distance: 3000 },
  summary: { mode: 'raid', eventId: 'e1', distance: 3000 },
})
const plainRec = (id = 'run-plain', createdAt = 2) => ({
  clientRunId: id,
  userId: 'u1',
  createdAt,
  payload: { clientRunId: id, distance: 3000 },
  summary: { mode: 'conquer', distance: 3000 },
})

beforeEach(() => __setDbForTests(createMemoryDb()))

describe('raid run + RUN_ALREADY_EXISTS', () => {
  it('counts as uploaded: DONE, kept for the one-run guard, reported once', async () => {
    await enqueueRun(raidRec())
    const send = vi.fn().mockRejectedValue(apiErr(409, 'RUN_ALREADY_EXISTS'))
    const onSynced = vi.fn()
    const out = await flushOutbox({ userId: 'u1', send, onSynced })
    expect(out).toMatchObject({ sent: 1, failed: 0 })
    const r = await getOutboxRun('run-raid')
    expect(r.status).toBe(RUN_STATUS.DONE)
    expect(r.error).toBeNull()
    expect(r.result.alreadyExisted).toBe(true)
    expect(onSynced).toHaveBeenCalledTimes(1)
    expect(onSynced.mock.calls[0][1]).toEqual({
      id: null,
      alreadyExisted: true,
    })
  })

  it('is not retried again, and the record still blocks a second fight', async () => {
    await enqueueRun(raidRec())
    const send = vi.fn().mockRejectedValue(apiErr(409, 'RUN_ALREADY_EXISTS'))
    await flushOutbox({ userId: 'u1', send })
    await flushOutbox({ userId: 'u1', send })
    expect(send).toHaveBeenCalledTimes(1)
    expect((await listOutbox('u1')).map((r) => r.status)).toEqual(['done'])
  })

  it('the next queued run still goes out after it', async () => {
    await enqueueRun(raidRec('a', 1))
    await enqueueRun(plainRec('b', 2))
    const send = vi
      .fn()
      .mockRejectedValueOnce(apiErr(409, 'RUN_ALREADY_EXISTS'))
      .mockResolvedValueOnce({ id: 'srv-b' })
    const out = await flushOutbox({ userId: 'u1', send })
    expect(out.sent).toBe(2)
    expect(send).toHaveBeenCalledTimes(2)
  })

  it('a PLAIN run with the same answer is unchanged: a permanent failure', async () => {
    await enqueueRun(plainRec())
    const send = vi.fn().mockRejectedValue(apiErr(409, 'RUN_ALREADY_EXISTS'))
    const out = await flushOutbox({ userId: 'u1', send })
    expect(out).toMatchObject({ sent: 0, failed: 1 })
    expect((await getOutboxRun('run-plain')).status).toBe(RUN_STATUS.FAILED)
  })

  it('RAID_ALREADY_FOUGHT_TODAY: kept as failed, reported once, never retried, next run still goes', async () => {
    await enqueueRun(raidRec('a', 1))
    await enqueueRun(plainRec('b', 2))
    const send = vi
      .fn()
      .mockRejectedValueOnce(apiErr(409, 'RAID_ALREADY_FOUGHT_TODAY'))
      .mockResolvedValueOnce({ id: 'srv-b' })
    const onSynced = vi.fn()
    const onRaidDayRejected = vi.fn()
    const out = await flushOutbox({
      userId: 'u1',
      send,
      onSynced,
      onRaidDayRejected,
    })
    expect(await getOutboxRun('a')).toMatchObject({
      status: RUN_STATUS.FAILED,
      error: { errorCode: 'RAID_ALREADY_FOUGHT_TODAY' },
    })
    expect(onRaidDayRejected).toHaveBeenCalledTimes(1)
    expect(onRaidDayRejected.mock.calls[0][0].clientRunId).toBe('a')
    // not counted as an accepted run, not a failure
    expect(onSynced).toHaveBeenCalledTimes(1)
    expect(onSynced.mock.calls[0][0].clientRunId).toBe('b')
    expect(out.failed).toBe(1)
    await flushOutbox({ userId: 'u1', send })
    expect(send).toHaveBeenCalledTimes(2) // 'a' was not tried again
  })

  it('RAID_ALREADY_FOUGHT_TODAY on a plain (non-raid) run is an ordinary failure', async () => {
    await enqueueRun(plainRec())
    const send = vi
      .fn()
      .mockRejectedValue(apiErr(409, 'RAID_ALREADY_FOUGHT_TODAY'))
    const onRaidDayRejected = vi.fn()
    const out = await flushOutbox({ userId: 'u1', send, onRaidDayRejected })
    expect(onRaidDayRejected).not.toHaveBeenCalled()
    expect(out.failed).toBe(1)
  })

  it('other rejections of a raid run stay FAILED (Retry only, never deleted)', async () => {
    await enqueueRun(raidRec())
    const send = vi.fn().mockRejectedValue(apiErr(400, 'EVENT_NOT_JOINED'))
    const out = await flushOutbox({ userId: 'u1', send })
    expect(out.failed).toBe(1)
    const r = await getOutboxRun('run-raid')
    expect(r.status).toBe(RUN_STATUS.FAILED)
    expect(r.error.errorCode).toBe('EVENT_NOT_JOINED')
  })

  it('a successful raid upload is a normal DONE', async () => {
    await enqueueRun(raidRec())
    const send = vi.fn().mockResolvedValue({ id: 'srv-1', avgPace: 5 })
    const onSynced = vi.fn()
    await flushOutbox({ userId: 'u1', send, onSynced })
    expect((await getOutboxRun('run-raid')).result).toEqual({
      id: 'srv-1',
      avgPace: 5,
    })
    expect(onSynced.mock.calls[0][1]).toEqual({ id: 'srv-1', avgPace: 5 })
  })

  it('the raid payload carries its event to the server', async () => {
    await enqueueRun(raidRec())
    const send = vi.fn().mockResolvedValue({ id: 'x' })
    await flushOutbox({ userId: 'u1', send })
    expect(send.mock.calls[0][0].eventId).toBe('e1')
    expect(send.mock.calls[0][0]).not.toHaveProperty('mode')
  })
})
