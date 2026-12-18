// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'

const api = vi.hoisted(() => ({
  getCurrentSeason: vi.fn(),
  getSeasonHistory: vi.fn(),
  getSeasonWinners: vi.fn(),
}))
vi.mock('../api/season', () => api)

import { useSeasonWinners } from './useSeasonWinners'
import { resetSeasonWinners } from '../state/seasonWinnersStore'

const winners = (n) => ({ seasonNumber: n, topPlayers: [], topClubs: [] })

beforeEach(() => {
  vi.clearAllMocks()
  resetSeasonWinners()
  api.getCurrentSeason.mockResolvedValue({ seasonNumber: 4 })
  api.getSeasonHistory.mockResolvedValue([
    { seasonNumber: 2 },
    { seasonNumber: 3 },
  ])
  api.getSeasonWinners.mockImplementation(async (n) => winners(n))
})

describe('useSeasonWinners', () => {
  it('loads the history once, then the newest ended season', async () => {
    const { result } = renderHook(() =>
      useSeasonWinners({ enabled: true, userId: 'u1' })
    )
    await waitFor(() => expect(result.current.winners).not.toBeNull())
    expect(result.current.seasonNumber).toBe(3)
    expect(result.current.status).toBe('ready')
    expect(result.current.history.map((s) => s.seasonNumber)).toEqual([3, 2])
    expect(api.getSeasonHistory).toHaveBeenCalledTimes(1)
    expect(api.getSeasonWinners).toHaveBeenCalledTimes(1)
    expect(api.getSeasonWinners).toHaveBeenCalledWith(3)
  })

  it('does nothing until enabled', async () => {
    renderHook(() => useSeasonWinners({ enabled: false, userId: 'u1' }))
    await Promise.resolve()
    expect(api.getSeasonHistory).not.toHaveBeenCalled()
  })

  it('no history -> "empty" status, no winners request', async () => {
    api.getSeasonHistory.mockResolvedValue([])
    const { result } = renderHook(() =>
      useSeasonWinners({ enabled: true, userId: 'u1' })
    )
    await waitFor(() => expect(result.current.status).toBe('empty'))
    expect(result.current.winners).toBeNull()
    expect(api.getSeasonWinners).not.toHaveBeenCalled()
  })

  it('never requests winners for the current season', async () => {
    // A history that (wrongly) lists the running season 4.
    api.getSeasonHistory.mockResolvedValue([
      { seasonNumber: 4 },
      { seasonNumber: 3 },
    ])
    const { result } = renderHook(() =>
      useSeasonWinners({ enabled: true, userId: 'u1' })
    )
    await waitFor(() => expect(result.current.winners).not.toBeNull())
    const asked = api.getSeasonWinners.mock.calls.map((c) => c[0])
    expect(asked).not.toContain(4)
    expect(asked).toEqual([3])
  })

  it('a failed winners request -> error status', async () => {
    api.getSeasonWinners.mockRejectedValue(new Error('boom'))
    const { result } = renderHook(() =>
      useSeasonWinners({ enabled: true, userId: 'u1' })
    )
    await waitFor(() => expect(result.current.status).toBe('error'))
    expect(result.current.winners).toBeNull()
  })

  it('a failed history request -> error status', async () => {
    api.getSeasonHistory.mockRejectedValue(new Error('down'))
    const { result } = renderHook(() =>
      useSeasonWinners({ enabled: true, userId: 'u1' })
    )
    await waitFor(() => expect(result.current.status).toBe('error'))
    expect(result.current.winners).toBeNull()
    expect(api.getSeasonWinners).not.toHaveBeenCalled()
  })
})
