// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../api/territory', () => ({
  getTopIndividuals: vi.fn(),
  getTopIndividualsLocal: vi.fn(),
}))
import { getTopIndividuals } from '../api/territory'
import {
  clearRankLookupCache,
  useIndividualLeaderboard,
} from './useIndividualLeaderboard'

const rows = (n) =>
  Array.from({ length: n }, (_, i) => ({ rank: i + 1, userId: `u${i + 1}` }))
const opts = (userId) => ({ active: true, scope: 'global', userId })

describe('useIndividualLeaderboard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    clearRankLookupCache()
  })

  it('in the top 100: one call, no 1000 lookup', async () => {
    getTopIndividuals.mockResolvedValue(rows(100))
    const { result } = renderHook(() => useIndividualLeaderboard(opts('u7')))
    await waitFor(() => expect(result.current.rows).toHaveLength(100))
    expect(result.current.myTopEntry.rank).toBe(7)
    expect(getTopIndividuals).toHaveBeenCalledTimes(1)
    expect(getTopIndividuals).toHaveBeenCalledWith(100)
  })

  it('rank 101-1000: looks me up in the top 1000 once', async () => {
    getTopIndividuals.mockImplementation(async (n) => rows(n))
    const { result } = renderHook(() => useIndividualLeaderboard(opts('u250')))
    await waitFor(() => expect(result.current.lookup.status).toBe('ready'))
    expect(result.current.lookup.entry.rank).toBe(250)
    expect(getTopIndividuals.mock.calls.map((c) => c[0])).toEqual([100, 1000])
  })

  it('not in the top 1000 (or lookup fails): unranked, no error', async () => {
    getTopIndividuals.mockImplementation(async (n) => rows(n))
    const { result } = renderHook(() => useIndividualLeaderboard(opts('nope')))
    await waitFor(() => expect(result.current.lookup.status).toBe('ready'))
    expect(result.current.lookup.entry).toBeNull()
    expect(result.current.error).toBeNull()
  })
})
