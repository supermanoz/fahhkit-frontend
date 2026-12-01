import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../api/runs', () => ({ getRunScore: vi.fn() }))
vi.mock('../api/pvp', () => ({ getChallenge: vi.fn() }))
vi.mock('../api/territory', () => ({ getTerritoryProfile: vi.fn() }))

import { getRunScore } from '../api/runs'
import * as coins from '../state/coins'
import { usePvpPostRun } from './usePvpPostRun'

const SESSION = {
  challengeId: 'c1',
  runId: 'r1',
  opponentName: 'Rival',
  balanceBefore: 100,
}
const WON = {
  status: READY(),
  pvpResult: { won: true, resolutionType: 'FASTER_TIME', runValid: true },
}
function READY() {
  return 'READY'
}
const flush = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms))

const PUSHED = { id: 'c1', status: 'COMPLETED', winnerId: 'u1' } // stable, like usePvp's

function mount({ fetch, session = SESSION } = {}) {
  coins.__resetForTests({ fetch })
  coins.bindUser('u1')
  coins.setCoins(100, 'profile')
  getRunScore.mockResolvedValue(WON)
  return renderHook(() =>
    usePvpPostRun({
      session,
      userId: 'u1',
      pushed: PUSHED,
      refreshProfile: () => Promise.resolve({}),
      balanceBefore: session.balanceBefore,
    })
  )
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('PvP win -> shared balance', () => {
  it('payload carries the balance: the HUD store and the popup agree at once', async () => {
    const fetch = vi.fn().mockResolvedValue(100)
    const { result } = mount({ fetch })
    // The PVP_RESULT mail (newBalance) arrives with the push.
    act(() => {
      coins.setCoinsIfNewer(160, Date.now() + 1, 'mail-pvp')
    })
    await flush(10)
    expect(coins.getCoins()).toBe(160)
    expect(result.current.balanceAfter).toBe(160)
    expect(result.current.settled).toBe(true)
    // Payout shown = server before/after difference, same as the HUD.
    expect(result.current.balanceAfter - SESSION.balanceBefore).toBe(60)
  })

  it('payload without a balance: refetches (stale first, then paid) and updates', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(100) // read before the payout committed
      .mockResolvedValue(160)
    const { result } = mount({ fetch })
    await flush(500)
    expect(coins.getCoins()).toBe(100)
    await flush(1500)
    expect(coins.getCoins()).toBe(160)
    expect(result.current.balanceAfter).toBe(160)
    expect(result.current.settled).toBe(true)
  })

  it('a duplicate mail + push never double counts', async () => {
    const fetch = vi.fn().mockResolvedValue(160)
    const { result } = mount({ fetch })
    act(() => {
      coins.setCoinsIfNewer(160, Date.now() + 1, 'mail-pvp')
      coins.setCoinsIfNewer(160, Date.now() + 2, 'mail-pvp') // duplicate
    })
    await flush(5000)
    expect(coins.getCoins()).toBe(160)
    expect(result.current.balanceAfter).toBe(160)
  })

  it('every read failing keeps the old, correct balance and still finishes', async () => {
    const fetch = vi.fn().mockRejectedValue(new Error('offline'))
    const { result } = mount({ fetch })
    await flush(6000)
    expect(coins.getCoins()).toBe(100)
    expect(result.current.settled).toBe(true)
  })
})
