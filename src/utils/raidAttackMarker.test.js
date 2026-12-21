// @vitest-environment jsdom
// The "attacked today" marker: written on save and after sync, outlives the
// outbox record, never blocks on another day, is overruled by the server, and
// can be rebuilt from the run history.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const run = vi.hoisted(() => ({ loadActiveRun: vi.fn(() => null) }))
vi.mock('./run', () => run)
const api = vi.hoisted(() => ({ getRuns: vi.fn() }))
vi.mock('../api/runs', () => api)

import { __setDbForTests, createMemoryDb } from './offlineDb'
import {
  enqueueRun,
  getOutboxRun,
  listOutbox,
  removeOutboxRun,
} from './runOutbox'
import { flushOutbox } from './runSync'
import { fightBlockReason } from './raidFight'
import { localDayKey } from './raidState'
import {
  clearRaidAttack,
  isoLocalDay,
  noteRaidAttack,
  pruneAttackMarkers,
  readAttackMarker,
  attackMarkerBlocks,
} from './raidAttackMarker'
import {
  resetHistoryThrottle,
  syncAttackFromHistory,
} from './raidAttackHistory'

const NOW = new Date(2026, 11, 16, 12, 0, 0).getTime() // local noon
const DAY = 24 * 3600e3
const todayIso = () => new Date(NOW - 2 * 3600e3).toISOString()
const yesterdayIso = () => new Date(NOW - DAY).toISOString()
const raid = (o = {}) => ({
  eventId: 'e1',
  targetScore: 5000,
  currentScore: 100,
  endsAt: new Date(NOW + 2 * DAY).toISOString(),
  defeated: false,
  iAmRegistered: true,
  iHaveFought: false,
  ...o,
})
const apiErr = (status, errorCode) =>
  Object.assign(new Error('x'), { status, errorCode })

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  localStorage.clear()
  vi.clearAllMocks()
  resetHistoryThrottle()
  run.loadActiveRun.mockReturnValue(null)
  __setDbForTests(createMemoryDb())
})

afterEach(() => vi.useRealTimers())

describe('the marker itself', () => {
  it('stores the local YYYY-MM-DD of the run start, per user and raid', () => {
    expect(noteRaidAttack('u1', 'e1', todayIso(), 123)).toBe(true)
    expect(readAttackMarker('u1', 'e1')).toEqual({
      day: isoLocalDay(NOW - 2 * 3600e3),
      at: 123,
    })
    expect(readAttackMarker('u2', 'e1')).toBeNull()
    expect(readAttackMarker('u1', 'e2')).toBeNull()
    expect(readAttackMarker('u1', 'e1').day).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
  it('an older day never replaces a newer one; bad input writes nothing', () => {
    noteRaidAttack('u1', 'e1', todayIso())
    expect(noteRaidAttack('u1', 'e1', yesterdayIso())).toBe(false)
    expect(readAttackMarker('u1', 'e1').day).toBe(isoLocalDay(NOW - 2 * 3600e3))
    expect(noteRaidAttack('u1', 'e1', 'nonsense')).toBe(false)
    expect(noteRaidAttack(null, 'e1', todayIso())).toBe(false)
  })
  it('only its own day blocks', () => {
    noteRaidAttack('u1', 'e1', todayIso())
    expect(attackMarkerBlocks(readAttackMarker('u1', 'e1'), NOW)).toBe(true)
    expect(attackMarkerBlocks(readAttackMarker('u1', 'e1'), NOW + DAY)).toBe(
      false
    )
    expect(attackMarkerBlocks(null, NOW)).toBe(false)
  })
  it('markers older than 8 days are swept, newer ones and other users kept', () => {
    noteRaidAttack('u1', 'old', new Date(NOW - 9 * DAY).toISOString())
    noteRaidAttack('u1', 'recent', new Date(NOW - 7 * DAY).toISOString())
    noteRaidAttack('u2', 'old', new Date(NOW - 9 * DAY).toISOString())
    expect(pruneAttackMarkers('u1', NOW)).toBe(1)
    expect(readAttackMarker('u1', 'old')).toBeNull()
    expect(readAttackMarker('u1', 'recent')).not.toBeNull()
    expect(readAttackMarker('u2', 'old')).not.toBeNull()
  })
  it('clearRaidAttack forgets it (for a refused run only)', () => {
    noteRaidAttack('u1', 'e1', todayIso())
    clearRaidAttack('u1', 'e1')
    expect(readAttackMarker('u1', 'e1')).toBeNull()
  })
})

describe('fightBlockReason with the marker', () => {
  const ev = { eventId: 'e1', now: NOW }
  const marker = (iso) => {
    noteRaidAttack('u1', 'e1', iso)
    return readAttackMarker('u1', 'e1')
  }
  it("today's marker: attacked today, the same grey state as the server's", () => {
    expect(
      fightBlockReason({ ...ev, raid: raid(), marker: marker(todayIso()) })
    ).toBe('today')
  })
  it("yesterday's marker never blocks", () => {
    expect(
      fightBlockReason({ ...ev, raid: raid(), marker: marker(yesterdayIso()) })
    ).toBeNull()
  })
  it('the server flag wins: false (read today) lifts it, true blocks without it', () => {
    const m = marker(todayIso())
    expect(
      fightBlockReason({
        ...ev,
        raid: raid({ attackedToday: false, attackedDay: localDayKey(NOW) }),
        marker: m,
      })
    ).toBeNull()
    expect(
      fightBlockReason({ ...ev, raid: raid({ attackedToday: true }) })
    ).toBe('today')
    // a "false" read on an earlier day says nothing about today
    expect(
      fightBlockReason({
        ...ev,
        raid: raid({
          attackedToday: false,
          attackedDay: localDayKey(NOW - DAY),
        }),
        marker: m,
      })
    ).toBe('today')
  })
  it('a run still being recorded keeps its own block', () => {
    expect(
      fightBlockReason({
        ...ev,
        raid: raid(),
        marker: marker(todayIso()),
        tracker: { status: 'tracking', isRaid: true, eventId: 'e1' },
      })
    ).toBe('running')
  })
})

describe('written after a sync, and it survives the outbox clean-up', () => {
  const record = (id = 'run-1') => ({
    clientRunId: id,
    userId: 'u1',
    createdAt: NOW,
    payload: { clientRunId: id, eventId: 'e1' },
    summary: { mode: 'raid', eventId: 'e1', startedAt: todayIso() },
  })
  it('after the upload finishes', async () => {
    await enqueueRun(record())
    expect(readAttackMarker('u1', 'e1')).toBeNull()
    await flushOutbox({
      userId: 'u1',
      send: vi.fn().mockResolvedValue({ id: 's1' }),
    })
    expect(attackMarkerBlocks(readAttackMarker('u1', 'e1'))).toBe(true)
  })
  it('RUN_ALREADY_EXISTS and RAID_ALREADY_FOUGHT_TODAY write it too', async () => {
    for (const code of ['RUN_ALREADY_EXISTS', 'RAID_ALREADY_FOUGHT_TODAY']) {
      localStorage.clear()
      __setDbForTests(createMemoryDb())
      await enqueueRun(record())
      await flushOutbox({
        userId: 'u1',
        send: vi.fn().mockRejectedValue(apiErr(409, code)),
      })
      expect(attackMarkerBlocks(readAttackMarker('u1', 'e1'))).toBe(true)
    }
  })
  it('the record is removed / cleaned up and Fight is still blocked', async () => {
    await enqueueRun(record())
    await flushOutbox({
      userId: 'u1',
      send: vi.fn().mockResolvedValue({ id: 's1' }),
    })
    await removeOutboxRun('run-1')
    expect(await getOutboxRun('run-1')).toBeUndefined()
    expect(await listOutbox('u1')).toEqual([])
    expect(
      fightBlockReason({
        eventId: 'e1',
        outbox: [],
        raid: raid(),
        marker: readAttackMarker('u1', 'e1'),
        now: Date.now(),
      })
    ).toBe('today')
  })
  it('a plain run writes nothing', async () => {
    await enqueueRun({
      clientRunId: 'p',
      userId: 'u1',
      createdAt: NOW,
      payload: { clientRunId: 'p' },
      summary: { mode: 'conquer', startedAt: todayIso() },
    })
    await flushOutbox({
      userId: 'u1',
      send: vi.fn().mockResolvedValue({ id: 's' }),
    })
    expect(localStorage.length).toBe(0)
  })
})

describe('history-derived marker (other phone / reinstall)', () => {
  const page = (rows) => ({ content: rows, totalPages: 1 })
  it('a run for this raid that started today sets the marker', async () => {
    api.getRuns.mockResolvedValue(
      page([
        { id: 'a', eventId: null, startedAt: todayIso() },
        { id: 'b', eventId: 'other', startedAt: todayIso() },
        { id: 'c', eventId: 'e1', startedAt: todayIso() },
      ])
    )
    expect(await syncAttackFromHistory('u1', raid(), NOW)).toBe(true)
    expect(api.getRuns).toHaveBeenCalledTimes(1)
    expect(attackMarkerBlocks(readAttackMarker('u1', 'e1'), NOW)).toBe(true)
  })
  it("only yesterday's run for this raid: no marker", async () => {
    api.getRuns.mockResolvedValue(
      page([{ id: 'c', eventId: 'e1', startedAt: yesterdayIso() }])
    )
    expect(await syncAttackFromHistory('u1', raid(), NOW)).toBe(false)
    expect(readAttackMarker('u1', 'e1')).toBeNull()
  })
  it('asks at most once a minute, not at all when the phone already knows or the raid is over', async () => {
    api.getRuns.mockResolvedValue(page([]))
    await syncAttackFromHistory('u1', raid(), NOW)
    await syncAttackFromHistory('u1', raid(), NOW + 1000)
    expect(api.getRuns).toHaveBeenCalledTimes(1)
    await syncAttackFromHistory('u1', raid(), NOW + 61000)
    expect(api.getRuns).toHaveBeenCalledTimes(2)
    noteRaidAttack('u1', 'e9', new Date(NOW).toISOString())
    await syncAttackFromHistory('u1', raid({ eventId: 'e9' }), NOW)
    expect(api.getRuns).toHaveBeenCalledTimes(2)
    await syncAttackFromHistory(
      'u1',
      raid({ eventId: 'e3', endsAt: new Date(NOW - DAY).toISOString() }),
      NOW
    )
    expect(api.getRuns).toHaveBeenCalledTimes(2)
  })
  it('a failed history read changes nothing', async () => {
    api.getRuns.mockRejectedValue(new Error('offline'))
    expect(await syncAttackFromHistory('u1', raid(), NOW)).toBe(false)
    expect(readAttackMarker('u1', 'e1')).toBeNull()
  })
})
