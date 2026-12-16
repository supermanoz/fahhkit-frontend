// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

const api = vi.hoisted(() => ({ getMyRaidRank: vi.fn() }))
vi.mock('../api/raid', () => api)

import { RANK_RETRY_MS, useRaidRank } from './useRaidRank'

const me = (o = {}) => ({
  rank: 7,
  damage: 26.8,
  shareOfTarget: 0.005,
  totalParticipants: 214,
  ...o,
})
const tick = (ms) => act(async () => vi.advanceTimersByTimeAsync(ms))

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
})
afterEach(() => vi.useRealTimers())

describe('useRaidRank', () => {
  it('asks straight away and is ready on a caught-up answer', async () => {
    api.getMyRaidRank.mockResolvedValue(me())
    const { result } = renderHook(() =>
      useRaidRank('e1', { expectedDamage: 26.8 })
    )
    expect(result.current.status).toBe('loading')
    await tick(0)
    expect(result.current).toEqual({ status: 'ready', me: me() })
    expect(api.getMyRaidRank).toHaveBeenCalledTimes(1)
    await tick(60000)
    expect(api.getMyRaidRank).toHaveBeenCalledTimes(1)
  })

  it('the leaderboard lags: an old answer is retried until it includes this run', async () => {
    api.getMyRaidRank
      .mockResolvedValueOnce(me({ damage: 0 })) // run not counted yet
      .mockResolvedValueOnce(me({ damage: 0 }))
      .mockResolvedValueOnce(me({ damage: 26.8, rank: 5 }))
    const { result } = renderHook(() =>
      useRaidRank('e1', { expectedDamage: 26.8 })
    )
    await tick(0)
    expect(result.current.status).toBe('loading')
    await tick(RANK_RETRY_MS[1])
    expect(result.current.status).toBe('loading')
    await tick(RANK_RETRY_MS[2] - RANK_RETRY_MS[1])
    expect(result.current.status).toBe('ready')
    expect(result.current.me.rank).toBe(5)
    expect(api.getMyRaidRank).toHaveBeenCalledTimes(3)
  })

  it('errors are retried too', async () => {
    api.getMyRaidRank
      .mockRejectedValueOnce(new Error('404'))
      .mockResolvedValueOnce(me())
    const { result } = renderHook(() =>
      useRaidRank('e1', { expectedDamage: 26.8 })
    )
    await tick(0)
    expect(result.current.status).toBe('loading')
    await tick(RANK_RETRY_MS[1])
    expect(result.current.status).toBe('ready')
  })

  it('never catches up: after the last try it shows the last rank it saw', async () => {
    api.getMyRaidRank.mockResolvedValue(me({ damage: 10 }))
    const { result } = renderHook(() =>
      useRaidRank('e1', { expectedDamage: 26.8 })
    )
    await tick(RANK_RETRY_MS.at(-1) + 100)
    expect(api.getMyRaidRank).toHaveBeenCalledTimes(RANK_RETRY_MS.length)
    expect(result.current.status).toBe('ready')
    expect(result.current.me.damage).toBe(10)
  })

  it('never gets a rank at all: unavailable, not an endless spinner', async () => {
    api.getMyRaidRank.mockRejectedValue(new Error('x'))
    const { result } = renderHook(() =>
      useRaidRank('e1', { expectedDamage: 26.8 })
    )
    await tick(RANK_RETRY_MS.at(-1) + 100)
    expect(result.current).toEqual({ status: 'unavailable', me: null })
    expect(api.getMyRaidRank).toHaveBeenCalledTimes(RANK_RETRY_MS.length)
  })

  it('unknown expected damage: the first ranked answer is final', async () => {
    api.getMyRaidRank.mockResolvedValue(me({ damage: 0 }))
    const { result } = renderHook(() => useRaidRank('e1'))
    await tick(0)
    expect(result.current.status).toBe('ready')
  })

  it('floating-point noise in the damage does not cause endless retries', async () => {
    api.getMyRaidRank.mockResolvedValue(me({ damage: 26.76 }))
    const { result } = renderHook(() =>
      useRaidRank('e1', { expectedDamage: 26.8 })
    )
    await tick(0)
    expect(result.current.status).toBe('ready')
  })

  it('stops asking when it is unmounted', async () => {
    api.getMyRaidRank.mockResolvedValue(me({ damage: 0 }))
    const hook = renderHook(() => useRaidRank('e1', { expectedDamage: 26.8 }))
    await tick(0)
    hook.unmount()
    await tick(60000)
    expect(api.getMyRaidRank).toHaveBeenCalledTimes(1)
  })

  it('disabled or no event: no request', async () => {
    renderHook(() => useRaidRank('e1', { enabled: false }))
    renderHook(() => useRaidRank(null))
    await tick(60000)
    expect(api.getMyRaidRank).not.toHaveBeenCalled()
  })
})
