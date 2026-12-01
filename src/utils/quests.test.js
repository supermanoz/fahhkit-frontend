// @vitest-environment jsdom
import { describe, expect, it, beforeEach } from 'vitest'
import {
  coinSummary,
  formatProgress,
  formatReset,
  goalText,
  isUrgentReset,
  isAlmostThere,
  loadCachedBoard,
  loadSeen,
  newlyCompleted,
  normalizeBoard,
  questBadge,
  saveCachedBoard,
  saveSeen,
  totalReward,
  unseenCompleted,
} from './quests'

const q = (over = {}) => ({
  id: 'a',
  title: 'T',
  description: 'D',
  type: 'RUN_COUNT',
  tier: 'EASY',
  target: 2,
  progress: 0,
  rewardFahhcoin: 10,
  completed: false,
  completedAt: null,
  heroId: null,
  ...over,
})
const board = (quests, over = {}) =>
  normalizeBoard({
    questDate: '2026-11-28',
    resetsAt: new Date(Date.now() + 3600e3).toISOString(),
    quests,
    ...over,
  })

describe('normalizeBoard', () => {
  it('rejects anything that is not a board', () => {
    expect(normalizeBoard(null)).toBeNull()
    expect(normalizeBoard({})).toBeNull()
    expect(normalizeBoard({ quests: 'x' })).toBeNull()
  })
  it('clamps progress to the target and defaults an unknown tier', () => {
    const b = board([
      q({ progress: 99, tier: 'EPIC' }),
      q({ id: 'b', progress: -3 }),
    ])
    expect(b.quests[0]).toMatchObject({ progress: 2, tier: 'EASY' })
    expect(b.quests[1].progress).toBe(0)
  })
  it('a completed quest always shows full progress', () => {
    expect(
      board([q({ completed: true, progress: 1 })]).quests[0].progress
    ).toBe(2)
  })
  it('parses resetsAt to epoch ms', () => {
    expect(typeof board([]).resetsAt).toBe('number')
  })
})

describe('formatProgress', () => {
  it('shows km for DISTANCE (meters on the wire)', () => {
    expect(
      formatProgress(q({ type: 'DISTANCE', progress: 1200, target: 3000 }))
    ).toBe('1.2 / 3 km')
    expect(
      formatProgress(q({ type: 'DISTANCE', progress: 0, target: 5000 }))
    ).toBe('0 / 5 km')
    expect(
      formatProgress(q({ type: 'DISTANCE', progress: 12345, target: 21000 }))
    ).toBe('12.3 / 21 km')
  })
  it('shows whole minutes for DURATION (seconds on the wire)', () => {
    expect(
      formatProgress(q({ type: 'DURATION', progress: 450, target: 1800 }))
    ).toBe('7 / 30 min')
    expect(
      formatProgress(q({ type: 'DURATION', progress: 59, target: 600 }))
    ).toBe('0 / 10 min')
    expect(
      formatProgress(
        q({ type: 'DURATION', progress: 600, target: 600, completed: true })
      )
    ).toBe('10 / 10 min')
  })
  it('shows plain counts for everything else', () => {
    expect(formatProgress(q({ type: 'PACE', progress: 0, target: 1 }))).toBe(
      '0 / 1'
    )
    expect(
      formatProgress(q({ type: 'LOOP_CLOSED', progress: 1, target: 2 }))
    ).toBe('1 / 2')
  })
})

describe('board helpers', () => {
  it('badge is done/total, null when empty', () => {
    expect(questBadge(board([q({ completed: true }), q({ id: 'b' })]))).toBe(
      '1/2'
    )
    expect(questBadge(board([]))).toBeNull()
  })
  it('newlyCompleted only compares the same day', () => {
    const before = board([q(), q({ id: 'b' })])
    const after = board([q({ completed: true }), q({ id: 'b' })])
    expect(newlyCompleted(before, after).map((x) => x.id)).toEqual(['a'])
    expect(newlyCompleted(after, after)).toEqual([])
    expect(
      newlyCompleted(
        before,
        board([q({ completed: true })], { questDate: '2026-11-29' })
      )
    ).toEqual([])
    expect(newlyCompleted(null, after)).toEqual([])
  })
  it('totalReward sums the server rewards', () => {
    expect(
      totalReward(board([q(), q({ id: 'b', rewardFahhcoin: 25 })]).quests)
    ).toBe(35)
  })
  it('unseenCompleted needs a baseline', () => {
    const b = board([q({ completed: true })])
    expect(unseenCompleted(b, null)).toBe(false)
    expect(unseenCompleted(b, new Set())).toBe(true)
    expect(unseenCompleted(b, new Set(['a']))).toBe(false)
  })
})

describe('storage', () => {
  beforeEach(() => localStorage.clear())
  it('caches a board only while its reset is ahead', () => {
    const live = board([q()])
    saveCachedBoard('u1', live)
    expect(loadCachedBoard('u1').board.quests).toHaveLength(1)
    expect(loadCachedBoard('u1', live.resetsAt + 1)).toBeNull()
    expect(loadCachedBoard('u2')).toBeNull()
  })
  it('remembers seen ids per day', () => {
    saveSeen('u1', '2026-11-28', new Set(['a']))
    expect(loadSeen('u1', '2026-11-28').has('a')).toBe(true)
    expect(loadSeen('u1', '2026-11-29')).toBeNull()
  })
})

describe('summary and wording', () => {
  it('coin summary uses the server rewards', () => {
    const b = board([
      q({ completed: true, rewardFahhcoin: 10 }),
      q({ id: 'b', rewardFahhcoin: 35 }),
    ])
    expect(coinSummary(b)).toEqual({ earned: 10, total: 45 })
  })
  it('formats the reset and flags the last hour', () => {
    expect(formatReset((5 * 60 + 12) * 60e3)).toBe('5h 12m')
    expect(formatReset(42 * 60e3)).toBe('42m')
    expect(formatReset(20e3)).toBe('<1m')
    expect(isUrgentReset(59 * 60e3)).toBe(true)
    expect(isUrgentReset(61 * 60e3)).toBe(false)
  })
  it('one-line goals in plain words', () => {
    expect(goalText(q({ type: 'DISTANCE', target: 3000 }))).toBe('Run 3 km')
    expect(goalText(q({ type: 'DURATION', target: 1800 }))).toBe(
      'Run for 30 min'
    )
    expect(goalText(q({ type: 'LOOP_CLOSED', target: 2 }))).toBe(
      'Close 2 loops'
    )
    expect(goalText(q({ type: 'RUN_COUNT', target: 1 }))).toBe('Complete 1 run')
    expect(goalText(q({ type: 'HERO_RUN' }), 'Blaze')).toBe('Run as Blaze')
    expect(
      goalText(
        q({
          type: 'PACE',
          description: 'Run at 6:30 min/km or faster for at least 1 km.',
        })
      )
    ).toBe('Run at 6:30 min/km or faster')
  })
  it('almost there from 75%', () => {
    expect(isAlmostThere(q({ target: 4, progress: 3 }))).toBe(true)
    expect(isAlmostThere(q({ target: 4, progress: 2 }))).toBe(false)
    expect(isAlmostThere(q({ target: 4, progress: 4, completed: true }))).toBe(
      false
    )
  })
})
