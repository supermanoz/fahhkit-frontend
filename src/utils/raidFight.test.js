import { beforeEach, describe, expect, it, vi } from 'vitest'

const run = vi.hoisted(() => ({ loadActiveRun: vi.fn(() => null) }))
vi.mock('./run', () => run)
const outbox = vi.hoisted(() => ({ listOutbox: vi.fn(async () => []) }))
vi.mock('./runOutbox', () => outbox)

import {
  ATTACK_USED_COPY,
  FIGHT_BLOCK_COPY,
  fightBlockCopy,
  PREFLIGHT_COPY,
  RAID_NOT_SPENT_CODES,
  alreadyUploaded,
  RAID_REJECTED_DISCARD_CODES,
  canDiscardRaidRun,
  isRejectedRaidCode,
  isRejectedRaidRecord,
  fightBlockReason,
  isRaidRecord,
  isRaidRun,
  ATTACKED_TODAY_BLOCKS,
  alreadyAttackedToday,
  preflightFight,
  readFightBlock,
} from './raidFight'

const NOW = Date.parse('2026-12-16T10:00:00Z')
const raid = (o = {}) => ({
  eventId: 'e1',
  targetScore: 5000,
  currentScore: 100,
  endsAt: '2026-12-18T10:00:00Z',
  defeated: false,
  iAmRegistered: true,
  iHaveFought: false,
  ...o,
})
const TODAY_RUN = new Date(NOW - 2 * 3600e3).toISOString() // earlier today
const YESTERDAY_RUN = new Date(NOW - 26 * 3600e3).toISOString()
const rec = (o = {}, eventId = 'e1', status = 'waiting') => ({
  clientRunId: 'run-1',
  status,
  summary: { mode: 'raid', eventId, startedAt: TODAY_RUN, ...o },
})

beforeEach(() => {
  vi.clearAllMocks()
  run.loadActiveRun.mockReturnValue(null)
  outbox.listOutbox.mockResolvedValue([])
})

describe('is it a raid run?', () => {
  it('a tracker / pending run needs the flag AND the event', () => {
    expect(isRaidRun({ isRaid: true, eventId: 'e1' })).toBe(true)
    expect(isRaidRun({ isRaid: true })).toBe(false)
    expect(isRaidRun({ eventId: 'e1' })).toBe(false)
    expect(isRaidRun(null)).toBe(false)
  })
  it('an outbox record needs mode raid AND the event', () => {
    expect(isRaidRecord(rec())).toBe(true)
    expect(isRaidRecord(rec({ mode: 'training' }))).toBe(false)
    expect(isRaidRecord(rec({ eventId: null }))).toBe(false)
    expect(isRaidRecord({ summary: {} })).toBe(false)
    expect(isRaidRecord(undefined)).toBe(false)
  })
})

describe('fightBlockReason', () => {
  const ev = { eventId: 'e1', now: NOW }
  it('nothing around: no block', () => {
    expect(fightBlockReason(ev)).toBeNull()
    expect(
      fightBlockReason({ ...ev, tracker: { status: 'idle', pendingRun: null } })
    ).toBeNull()
  })
  it('no event id: nothing to compare, no block', () => {
    expect(
      fightBlockReason({ tracker: { status: 'tracking', isRaid: true } })
    ).toBeNull()
  })
  it('a raid run being recorded', () => {
    expect(
      fightBlockReason({ ...ev, tracker: { status: 'tracking', isRaid: true } })
    ).toBe('running')
    expect(
      fightBlockReason({ ...ev, tracker: { status: 'paused', isRaid: true } })
    ).toBe('running')
  })
  it('a plain run being recorded is not a raid block', () => {
    expect(
      fightBlockReason({
        ...ev,
        tracker: { status: 'tracking', isRaid: false },
      })
    ).toBeNull()
  })
  it('a finished raid run waiting to be submitted', () => {
    const pendingRun = { isRaid: true, eventId: 'e1', startedAt: TODAY_RUN }
    expect(
      fightBlockReason({ ...ev, tracker: { status: 'idle', pendingRun } })
    ).toBe('pending')
  })
  it("yesterday's pending run does not block today", () => {
    const pendingRun = {
      isRaid: true,
      eventId: 'e1',
      startedAt: YESTERDAY_RUN,
    }
    expect(
      fightBlockReason({ ...ev, tracker: { status: 'idle', pendingRun } })
    ).toBeNull()
  })
  it("another event's pending raid run does not block this one", () => {
    const pendingRun = { isRaid: true, eventId: 'other', startedAt: TODAY_RUN }
    expect(
      fightBlockReason({ ...ev, tracker: { status: 'idle', pendingRun } })
    ).toBeNull()
  })
  it('a stored active run: running, or pending once stopped', () => {
    expect(
      fightBlockReason({ ...ev, activeRun: { isRaid: true, eventId: 'e1' } })
    ).toBe('running')
    expect(
      fightBlockReason({
        ...ev,
        activeRun: {
          isRaid: true,
          eventId: 'e1',
          stopped: true,
          startedAt: TODAY_RUN,
        },
      })
    ).toBe('pending')
    // yesterday's stopped run is not today's attack
    expect(
      fightBlockReason({
        ...ev,
        activeRun: {
          isRaid: true,
          eventId: 'e1',
          stopped: true,
          startedAt: YESTERDAY_RUN,
        },
      })
    ).toBeNull()
    expect(
      fightBlockReason({ ...ev, activeRun: { isRaid: false, eventId: 'e1' } })
    ).toBeNull()
  })
  it.each(['waiting', 'uploading', 'failed'])(
    "today's outbox record in status %s blocks (queued)",
    (status) => {
      expect(fightBlockReason({ ...ev, outbox: [rec({}, 'e1', status)] })).toBe(
        'queued'
      )
    }
  )
  it("today's DONE outbox record blocks as 'today'", () => {
    expect(fightBlockReason({ ...ev, outbox: [rec({}, 'e1', 'done')] })).toBe(
      'today'
    )
  })
  it("yesterday's outbox records never block, whatever their status", () => {
    for (const status of ['waiting', 'uploading', 'failed', 'done']) {
      expect(
        fightBlockReason({
          ...ev,
          outbox: [rec({ startedAt: YESTERDAY_RUN }, 'e1', status)],
        })
      ).toBeNull()
    }
  })
  it('a record with no summary.startedAt falls back to createdAt', () => {
    const r = rec({ startedAt: undefined })
    expect(
      fightBlockReason({
        ...ev,
        outbox: [{ ...r, createdAt: YESTERDAY_RUN }],
      })
    ).toBeNull()
    expect(
      fightBlockReason({ ...ev, outbox: [{ ...r, createdAt: TODAY_RUN }] })
    ).toBe('queued')
  })
  it('the Nepal date decides, not 24 hours: just after Nepal midnight', () => {
    const before = new Date(2026, 11, 16, 23, 59, 0).getTime()
    const after = new Date(2026, 11, 17, 0, 1, 0).getTime()
    const o = [
      rec({ startedAt: new Date(before).toISOString() }, 'e1', 'failed'),
    ]
    expect(fightBlockReason({ eventId: 'e1', outbox: o, now: before })).toBe(
      'queued'
    )
    expect(
      fightBlockReason({ eventId: 'e1', outbox: o, now: after })
    ).toBeNull()
  })
  it('the server attackedToday blocks; false is preferred over a DONE record', () => {
    expect(
      fightBlockReason({ ...ev, raid: raid({ attackedToday: true }) })
    ).toBe('today')
    expect(
      fightBlockReason({ ...ev, raid: raid({ attackedToday: false }) })
    ).toBeNull()
    expect(
      fightBlockReason({
        ...ev,
        raid: raid({ attackedToday: false }),
        outbox: [rec({}, 'e1', 'done')],
      })
    ).toBeNull()
    // an unsent record still blocks even if the server says false
    expect(
      fightBlockReason({
        ...ev,
        raid: raid({ attackedToday: false }),
        outbox: [rec({}, 'e1', 'waiting')],
      })
    ).toBe('queued')
  })
  it('a server attackedToday read on an earlier day is stale', () => {
    expect(
      fightBlockReason({
        ...ev,
        raid: raid({ attackedToday: true, attackedDay: '2026-12-15' }),
      })
    ).toBeNull()
    expect(
      fightBlockReason({
        ...ev,
        raid: raid({ attackedToday: true, attackedDay: '2026-12-16' }),
        now: new Date(2026, 11, 16, 12).getTime(),
      })
    ).toBe('today')
  })
  it('iHaveFought (ever) never blocks by itself', () => {
    expect(
      fightBlockReason({ ...ev, raid: raid({ iHaveFought: true }) })
    ).toBeNull()
  })
  it('an outbox record of another event, or a non-raid run, does not', () => {
    expect(fightBlockReason({ ...ev, outbox: [rec({}, 'other')] })).toBeNull()
    expect(
      fightBlockReason({ ...ev, outbox: [rec({ mode: 'conquer' })] })
    ).toBeNull()
  })
  it('every reason has player-facing copy', () => {
    for (const r of ['running', 'pending', 'queued', 'today']) {
      expect(FIGHT_BLOCK_COPY[r]).toBeTruthy()
      expect(PREFLIGHT_COPY[r]).toBe(FIGHT_BLOCK_COPY[r])
    }
    expect(FIGHT_BLOCK_COPY.today).toMatch(/Come back tomorrow/)
    expect(ATTACKED_TODAY_BLOCKS).toEqual(['today', 'pending', 'queued'])
  })
})

describe('readFightBlock (reads the disk at the tap)', () => {
  it('finds a stored active raid run and a queued record', async () => {
    run.loadActiveRun.mockReturnValue({
      isRaid: true,
      eventId: 'e1',
      stopped: true,
      startedAt: TODAY_RUN,
    })
    expect(
      await readFightBlock({ eventId: 'e1', userId: 'u1', now: NOW })
    ).toBe('pending')
    run.loadActiveRun.mockReturnValue(null)
    outbox.listOutbox.mockResolvedValue([rec({}, 'e1', 'failed')])
    expect(
      await readFightBlock({ eventId: 'e1', userId: 'u1', now: NOW })
    ).toBe('queued')
    expect(outbox.listOutbox).toHaveBeenCalledWith('u1')
  })
  it('an unreadable outbox never lets a second fight through', async () => {
    outbox.listOutbox.mockRejectedValue(new Error('idb'))
    expect(await readFightBlock({ eventId: 'e1', userId: 'u1' })).toBe('queued')
  })
  it('clear: null', async () => {
    expect(await readFightBlock({ eventId: 'e1', userId: 'u1' })).toBeNull()
  })
})

describe('preflightFight (the Fight tap)', () => {
  const go = (o = {}) => {
    const refresh = vi.fn().mockResolvedValue(raid())
    return {
      refresh,
      call: () =>
        preflightFight({
          offline: false,
          refresh,
          userId: 'u1',
          now: NOW,
          ...o,
        }),
    }
  }

  it('requires a connection: offline never even asks', async () => {
    const refresh = vi.fn()
    const res = await preflightFight({
      offline: true,
      refresh,
      userId: 'u1',
      now: NOW,
    })
    expect(res).toEqual({ ok: false, reason: 'offline' })
    expect(refresh).not.toHaveBeenCalled()
  })
  it('reads the raid FRESH, then passes', async () => {
    const { refresh, call } = go()
    const res = await call()
    expect(refresh).toHaveBeenCalledWith({ fresh: true })
    expect(res.ok).toBe(true)
    expect(res.raid.eventId).toBe('e1')
  })
  it('server unreachable / no raid', async () => {
    const refresh = vi.fn().mockResolvedValue(null)
    expect(
      await preflightFight({ offline: false, refresh, userId: 'u1', now: NOW })
    ).toEqual({ ok: false, reason: 'unreachable' })
  })
  it('attackedToday from the fresh read: refused with "come back tomorrow"', async () => {
    const refresh = vi.fn().mockResolvedValue(raid({ attackedToday: true }))
    expect(
      await preflightFight({ offline: false, refresh, userId: 'u1', now: NOW })
    ).toEqual({ ok: false, reason: 'today' })
  })
  it("fought on an earlier day (iHaveFought) does not stop today's attack", async () => {
    const refresh = vi.fn().mockResolvedValue(raid({ iHaveFought: true }))
    expect(
      (
        await preflightFight({
          offline: false,
          refresh,
          userId: 'u1',
          now: NOW,
        })
      ).ok
    ).toBe(true)
  })
  it("attackedToday false wins over yesterday's record", async () => {
    outbox.listOutbox.mockResolvedValue([
      rec({ startedAt: YESTERDAY_RUN }, 'e1', 'done'),
    ])
    const refresh = vi.fn().mockResolvedValue(raid({ attackedToday: false }))
    expect(
      (
        await preflightFight({
          offline: false,
          refresh,
          userId: 'u1',
          now: NOW,
        })
      ).ok
    ).toBe(true)
  })
  it.each([
    ['ended by time', { endsAt: '2026-12-15T10:00:00Z' }],
    ['defeated', { defeated: true }],
  ])('%s: refused', async (_n, patch) => {
    const refresh = vi.fn().mockResolvedValue(raid(patch))
    expect(
      await preflightFight({ offline: false, refresh, userId: 'u1', now: NOW })
    ).toEqual({ ok: false, reason: 'ended' })
  })
  it('ended wins over "attacked today" (the raid is over)', async () => {
    const refresh = vi
      .fn()
      .mockResolvedValue(raid({ attackedToday: true, defeated: true }))
    expect(
      (
        await preflightFight({
          offline: false,
          refresh,
          userId: 'u1',
          now: NOW,
        })
      ).reason
    ).toBe('ended')
  })
  it('not registered: refused', async () => {
    const refresh = vi.fn().mockResolvedValue(raid({ iAmRegistered: false }))
    expect(
      await preflightFight({ offline: false, refresh, userId: 'u1', now: NOW })
    ).toEqual({ ok: false, reason: 'not-registered' })
  })
  it('a run for this raid already on the phone: refused with its reason', async () => {
    outbox.listOutbox.mockResolvedValue([rec({}, 'e1', 'failed')])
    const { call } = go()
    expect(await call()).toEqual({ ok: false, reason: 'queued' })
  })
  it('a pending raid run in the tracker: refused', async () => {
    const { call } = go({
      tracker: {
        status: 'idle',
        pendingRun: { isRaid: true, eventId: 'e1', startedAt: TODAY_RUN },
      },
    })
    expect(await call()).toEqual({ ok: false, reason: 'pending' })
  })
  it('every refusal has copy', () => {
    for (const r of [
      'offline',
      'unreachable',
      'none',
      'ended',
      'today',
      'not-registered',
    ]) {
      expect(PREFLIGHT_COPY[r]).toBeTruthy()
    }
  })
})

describe('discard and upload rules', () => {
  it('a raid run can only be discarded when the phone itself could never upload it', () => {
    expect(canDiscardRaidRun()).toBe(false)
    expect(canDiscardRaidRun({})).toBe(false)
    expect(canDiscardRaidRun({ localIssue: false })).toBe(false)
    expect(canDiscardRaidRun({ localIssue: true })).toBe(true)
  })
  it('RUN_ALREADY_EXISTS counts as uploaded; nothing else does', () => {
    expect(alreadyUploaded({ errorCode: 'RUN_ALREADY_EXISTS' })).toBe(true)
    expect(alreadyUploaded({ errorCode: 'EVENT_ENDED' })).toBe(false)
    expect(alreadyUploaded({ status: 409 })).toBe(false)
    expect(alreadyUploaded(null)).toBe(false)
  })
  it('RAID_ALREADY_FOUGHT_TODAY is its own answer, never "uploaded"', () => {
    expect(
      alreadyAttackedToday({ errorCode: 'RAID_ALREADY_FOUGHT_TODAY' })
    ).toBe(true)
    expect(alreadyAttackedToday({ errorCode: 'RUN_ALREADY_EXISTS' })).toBe(
      false
    )
    expect(alreadyUploaded({ errorCode: 'RAID_ALREADY_FOUGHT_TODAY' })).toBe(
      false
    )
    expect(alreadyAttackedToday(null)).toBe(false)
  })
  it('the "fight not spent" codes are the ones refused before saving', () => {
    expect([...RAID_NOT_SPENT_CODES].sort()).toEqual(
      [
        'EVENT_NON_EXISTENT',
        'EVENT_NOT_JOINED',
        'EVENT_TYPE_NOT_RUN_LOGGABLE',
        'INVALID_RUN_MODE',
        'PAID_REGISTRATION_REQUIRED',
        'RAID_BOSS_ALREADY_DEFEATED',
        'RAID_DISTANCE_MISMATCH',
        'RAID_OUTSIDE_EVENT_WINDOW',
        'RUN_POINT_TIMES_INVALID',
        'RUN_TIMES_INCONSISTENT',
        'RUN_TIME_IN_FUTURE',
      ].sort()
    )
    expect(RAID_NOT_SPENT_CODES).not.toContain('RUN_ALREADY_EXISTS')
  })
})

describe('discarding a refused raid run', () => {
  it.each([
    'PAID_REGISTRATION_REQUIRED',
    'EVENT_TYPE_NOT_RUN_LOGGABLE',
    'EVENT_NON_EXISTENT',
    'RAID_DISTANCE_MISMATCH',
    'RAID_BOSS_ALREADY_DEFEATED',
    'RAID_OUTSIDE_EVENT_WINDOW',
  ])('%s may be discarded', (errorCode) => {
    expect(canDiscardRaidRun({ errorCode })).toBe(true)
    expect(isRejectedRaidCode(errorCode)).toBe(true)
  })
  it.each([
    'CHEAT_DETECTED',
    'RUN_ALREADY_EXISTS',
    'EVENT_NOT_JOINED',
    'RUN_TIME_IN_FUTURE',
    'SERVER_ERROR',
    'RUN_TOO_OLD',
    null,
    undefined,
  ])('%s may NOT', (errorCode) => {
    expect(canDiscardRaidRun({ errorCode })).toBe(false)
    expect(isRejectedRaidCode(errorCode)).toBe(false)
  })
  it('exactly six codes', () => {
    expect(RAID_REJECTED_DISCARD_CODES).toHaveLength(6)
  })
  const failed = (errorCode, over = {}) => ({
    ...rec({}, 'e1', 'failed'),
    error: { errorCode },
    ...over,
  })
  it('a FAILED raid record with one of those codes qualifies', () => {
    expect(isRejectedRaidRecord(failed('EVENT_NON_EXISTENT'))).toBe(true)
  })
  it('not when waiting / uploading / done, retryable (network, 5xx), cheat, or not a raid', () => {
    expect(
      isRejectedRaidRecord(failed('EVENT_NON_EXISTENT', { status: 'waiting' }))
    ).toBe(false)
    expect(
      isRejectedRaidRecord(
        failed('PAID_REGISTRATION_REQUIRED', { status: 'done' })
      )
    ).toBe(false)
    expect(
      isRejectedRaidRecord({ ...failed(undefined), error: { status: 0 } })
    ).toBe(false)
    expect(
      isRejectedRaidRecord({ ...failed(undefined), error: { status: 503 } })
    ).toBe(false)
    expect(isRejectedRaidRecord(failed('CHEAT_DETECTED'))).toBe(false)
    expect(
      isRejectedRaidRecord({
        ...failed('EVENT_NON_EXISTENT'),
        summary: { mode: 'conquer' },
      })
    ).toBe(false)
    expect(isRejectedRaidRecord(null)).toBe(false)
  })
  it('the local-issue exception still works alongside', () => {
    expect(
      canDiscardRaidRun({ localIssue: true, errorCode: 'SERVER_ERROR' })
    ).toBe(true)
  })
})

describe('fightBlockCopy (honest about tomorrow)', () => {
  const now = new Date(2026, 11, 16, 15, 0, 0).getTime()
  const midnight = new Date(2026, 11, 17, 0, 0, 0).getTime()
  const r = (ms) => ({ endsAt: new Date(ms).toISOString(), defeated: false })
  it('another attack to come: the usual "Come back tomorrow"', () => {
    expect(fightBlockCopy('today', r(midnight + 1), now)).toBe(
      FIGHT_BLOCK_COPY.today
    )
  })
  it('the raid ends first (boundary included): no "tomorrow"', () => {
    for (const ms of [midnight - 1, midnight]) {
      const t = fightBlockCopy('today', r(ms), now)
      expect(t).toBe(ATTACK_USED_COPY)
      expect(t).not.toMatch(/tomorrow/i)
    }
  })
  it('other reasons are unchanged', () => {
    expect(fightBlockCopy('queued', r(midnight), now)).toBe(
      FIGHT_BLOCK_COPY.queued
    )
  })
})
