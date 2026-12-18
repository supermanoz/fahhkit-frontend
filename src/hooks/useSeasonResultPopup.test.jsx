// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'

const api = vi.hoisted(() => ({ getLastSeasonResult: vi.fn() }))
vi.mock('../api/season', () => api)

import { useSeasonResultPopup } from './useSeasonResultPopup'
import { hasSeenSeasonResult } from '../utils/seasonResult'

const RESULT = { seasonNumber: 3, myRank: 5, rewards: [], trophyGranted: false }

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  api.getLastSeasonResult.mockResolvedValue(RESULT)
})

describe('useSeasonResultPopup', () => {
  it('shows a non-null result and remembers it as seen', async () => {
    const { result } = renderHook(() => useSeasonResultPopup({ userId: 'u1' }))
    await waitFor(() => expect(result.current.result).not.toBeNull())
    expect(result.current.result.seasonNumber).toBe(3)
    expect(hasSeenSeasonResult('u1', 3)).toBe(true)
  })

  it('null result shows nothing', async () => {
    api.getLastSeasonResult.mockResolvedValue(null)
    const { result } = renderHook(() => useSeasonResultPopup({ userId: 'u1' }))
    await waitFor(() => expect(api.getLastSeasonResult).toHaveBeenCalled())
    expect(result.current.result).toBeNull()
    expect(result.current.holdsQueue).toBe(false)
  })

  it('an error shows nothing', async () => {
    api.getLastSeasonResult.mockRejectedValue(new Error('x'))
    const { result } = renderHook(() => useSeasonResultPopup({ userId: 'u1' }))
    await waitFor(() => expect(api.getLastSeasonResult).toHaveBeenCalled())
    expect(result.current.result).toBeNull()
  })

  it('once per season number and user: a second mount does not show it', async () => {
    const first = renderHook(() => useSeasonResultPopup({ userId: 'u1' }))
    await waitFor(() => expect(first.result.current.result).not.toBeNull())
    first.unmount()

    const again = renderHook(() => useSeasonResultPopup({ userId: 'u1' }))
    await waitFor(() =>
      expect(api.getLastSeasonResult).toHaveBeenCalledTimes(2)
    )
    expect(again.result.current.result).toBeNull()
  })

  it('another user, or a newer season number, still sees it', async () => {
    const a = renderHook(() => useSeasonResultPopup({ userId: 'u1' }))
    await waitFor(() => expect(a.result.current.result).not.toBeNull())
    a.unmount()

    const b = renderHook(() => useSeasonResultPopup({ userId: 'u2' }))
    await waitFor(() => expect(b.result.current.result).not.toBeNull())
    b.unmount()

    api.getLastSeasonResult.mockResolvedValue({ ...RESULT, seasonNumber: 4 })
    const c = renderHook(() => useSeasonResultPopup({ userId: 'u1' }))
    await waitFor(() => expect(c.result.current.result).not.toBeNull())
    expect(c.result.current.result.seasonNumber).toBe(4)
  })

  it('waits while blocked, holds the queue, and is not marked seen yet', async () => {
    const { result, rerender } = renderHook((p) => useSeasonResultPopup(p), {
      initialProps: { userId: 'u1', blocked: true },
    })
    await waitFor(() => expect(result.current.holdsQueue).toBe(true))
    expect(result.current.result).toBeNull()
    expect(hasSeenSeasonResult('u1', 3)).toBe(false)
    rerender({ userId: 'u1', blocked: false })
    expect(result.current.result).not.toBeNull()
    expect(hasSeenSeasonResult('u1', 3)).toBe(true)
  })

  it('close() hides it for good', async () => {
    const { result } = renderHook(() => useSeasonResultPopup({ userId: 'u1' }))
    await waitFor(() => expect(result.current.result).not.toBeNull())
    act(() => result.current.close())
    expect(result.current.result).toBeNull()
    expect(result.current.holdsQueue).toBe(false)
  })
})
