// @vitest-environment jsdom

import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'

vi.mock('../api/quests', () => ({ getQuests: vi.fn() }))
import { getQuests } from '../api/quests'
import { useQuests } from './useQuests'

const raw = (completedIds = []) => ({
  questDate: '2026-11-28',
  resetsAt: new Date(Date.now() + 3600e3).toISOString(),
  quests: ['a', 'b', 'c'].map((id) => ({
    id,
    title: id,
    description: '',
    type: 'RUN_COUNT',
    tier: 'EASY',
    target: 1,
    progress: completedIds.includes(id) ? 1 : 0,
    rewardFahhcoin: 10,
    completed: completedIds.includes(id),
    completedAt: null,
    heroId: null,
  })),
})

beforeEach(() => {
  localStorage.clear()
  vi.resetAllMocks()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('useQuests', () => {
  it('loads the board and builds the 0/3 badge', async () => {
    getQuests.mockResolvedValue(raw())
    const { result } = renderHook(() => useQuests({ userId: 'u1' }))
    await waitFor(() => expect(result.current.status).toBe('ready'))
    expect(result.current.badge).toBe('0/3')
    expect(result.current.dot).toBe(false)
  })

  it('hides itself when the endpoint is missing (HTTP error, nothing cached)', async () => {
    getQuests.mockRejectedValue(Object.assign(new Error('nf'), { status: 404 }))
    const { result } = renderHook(() => useQuests({ userId: 'u1' }))
    await waitFor(() => expect(result.current.status).toBe('unavailable'))
    expect(result.current.available).toBe(false)
  })

  it('network failure with no cache = error; with a cache = stale board kept', async () => {
    getQuests.mockRejectedValue(
      Object.assign(new Error('offline'), { status: 0 })
    )
    const first = renderHook(() => useQuests({ userId: 'u1' }))
    await waitFor(() => expect(first.result.current.status).toBe('error'))
    first.unmount()

    getQuests.mockResolvedValueOnce(raw())
    const ok = renderHook(() => useQuests({ userId: 'u2' }))
    await waitFor(() => expect(ok.result.current.status).toBe('ready'))
    ok.unmount()

    getQuests.mockRejectedValue(
      Object.assign(new Error('offline'), { status: 0 })
    )
    const again = renderHook(() => useQuests({ userId: 'u2' }))
    expect(again.result.current.board).not.toBeNull() // cached copy at once
    await waitFor(() => expect(again.result.current.error).toBeTruthy())
    expect(again.result.current.board.quests).toHaveLength(3)
    expect(again.result.current.fromCache).toBe(true)
  })

  it('dot appears only for completions after the first board, until markSeen', async () => {
    getQuests.mockResolvedValue(raw(['a'])) // already done on first look: baseline
    const { result } = renderHook(() => useQuests({ userId: 'u1' }))
    await waitFor(() => expect(result.current.status).toBe('ready'))
    expect(result.current.dot).toBe(false)

    getQuests.mockResolvedValue(raw(['a', 'b']))
    await act(() => result.current.refetch({ fresh: true }))
    expect(result.current.badge).toBe('2/3')
    expect(result.current.dot).toBe(true)

    act(() => result.current.markSeen())
    expect(result.current.dot).toBe(false)
  })

  it('afterRun refetches at 1s/3s/6s and announces a completion once', async () => {
    getQuests.mockResolvedValue(raw())
    const onCompleted = vi.fn()
    const { result } = renderHook(() =>
      useQuests({ userId: 'u1', onCompleted })
    )
    await waitFor(() => expect(result.current.status).toBe('ready'))
    getQuests.mockClear()

    vi.useFakeTimers({ shouldAdvanceTime: true })
    getQuests.mockResolvedValue(raw(['b']))
    act(() => result.current.afterRun())
    expect(getQuests).not.toHaveBeenCalled() // never on the run's critical path

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })
    expect(getQuests).toHaveBeenCalledTimes(1)
    expect(onCompleted).toHaveBeenCalledTimes(1)
    expect(onCompleted.mock.calls[0][0].total).toBe(10)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000)
    })
    expect(getQuests).toHaveBeenCalledTimes(3)
    expect(onCompleted).toHaveBeenCalledTimes(1) // later fetches see nothing new
  })

  it('a plain refetch never announces', async () => {
    getQuests.mockResolvedValue(raw())
    const onCompleted = vi.fn()
    const { result } = renderHook(() =>
      useQuests({ userId: 'u1', onCompleted })
    )
    await waitFor(() => expect(result.current.status).toBe('ready'))
    getQuests.mockResolvedValue(raw(['a']))
    await act(() => result.current.refetch({ fresh: true }))
    expect(onCompleted).not.toHaveBeenCalled()
  })
})
