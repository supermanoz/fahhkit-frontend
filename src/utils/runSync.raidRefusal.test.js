// @vitest-environment jsdom
// A refused boss run stays in Pending with the server's reason, is not retried
// by itself, and can be retried or discarded - a code this app never saw too.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const box = vi.hoisted(() => ({ records: [] }))
vi.mock('./runOutbox', () => ({
  RUN_STATUS: {
    WAITING: 'waiting',
    UPLOADING: 'uploading',
    DONE: 'done',
    FAILED: 'failed',
  },
  listOutbox: async () => box.records.map((r) => ({ ...r })),
  pruneDone: async () => {},
  updateOutboxRun: async (id, patch) => {
    const i = box.records.findIndex((r) => r.clientRunId === id)
    box.records[i] = { ...box.records[i], ...patch }
    return box.records[i]
  },
}))
vi.mock('./crashLog', () => ({ logEvent: vi.fn(), logEventOnce: vi.fn() }))

import { flushOutbox } from './runSync'
import { fightBlockReason, isRejectedRaidRecord } from './raidFight'
import { addPending, listPending } from './raidPending'
import { describeRaidRejection } from './runResultMessages'
import { ApiError } from '../api/client'

const record = () => ({
  clientRunId: 'c1',
  status: 'waiting',
  attempts: 0,
  nextAttemptAt: 0,
  createdAt: Date.now(),
  payload: { distance: 5000, duration: 1800 },
  summary: { mode: 'raid', eventId: 'e1', startedAt: new Date().toISOString() },
})
const flush = (send) => flushOutbox({ userId: 'u1', send, immediate: true })

beforeEach(() => {
  localStorage.clear()
  box.records = [record()]
  addPending('u1', {
    id: 'c1',
    eventId: 'e1',
    distanceMeters: 5000,
    movingSeconds: 1800,
  })
})

describe.each([
  [400, 'RAID_DISTANCE_MISMATCH'],
  [400, 'RAID_ALREADY_FOUGHT_TODAY'],
  [400, 'RAID_BOSS_ALREADY_DEFEATED'],
  [400, 'RAID_OUTSIDE_EVENT_WINDOW'],
  [409, 'SOMETHING_BRAND_NEW'],
  [403, 'RAID_SOMETHING_NEW'],
])('refused: %s %s', (status, code) => {
  const refuse = () =>
    vi.fn().mockRejectedValue(new ApiError(`Why: ${code}`, status, code))

  it('stays in Pending with the server reason, sent once', async () => {
    const send = refuse()
    await flush(send)
    await flush(send)
    expect(send).toHaveBeenCalledTimes(1)
    const [r] = box.records
    expect(r.status).toBe('failed')
    expect(r.error.message).toBe(`Why: ${code}`)
    expect(isRejectedRaidRecord(r)).toBe(true)
    expect(listPending('u1')).toEqual([])
  })

  it('Retry sends it again, and a later success is pending again', async () => {
    await flush(refuse())
    box.records[0].status = 'waiting'
    await flush(vi.fn().mockResolvedValue({ id: 'r1' }))
    expect(box.records[0].status).toBe('done')
    expect(listPending('u1')[0]).toMatchObject({ runId: 'r1' })
  })
})

it('a server fault is retried, not treated as a refusal', async () => {
  await flush(vi.fn().mockRejectedValue(new ApiError('boom', 500)))
  expect(box.records[0].status).toBe('waiting')
  expect(listPending('u1')).toHaveLength(1)
})

it('a refused run does not claim it will be sent', async () => {
  await flush(
    vi.fn().mockRejectedValue(new ApiError('no', 400, 'RAID_DISTANCE_MISMATCH'))
  )
  expect(fightBlockReason({ eventId: 'e1', outbox: box.records })).toBe(
    'refused'
  )
})

it('the result card gives the server reason', () => {
  expect(
    describeRaidRejection({ reason: 'Trace too short.', errorCode: 'X' })
  ).toMatchObject({
    title: 'Boss run not accepted',
    why: 'Trace too short.',
    details: 'X',
  })
})
