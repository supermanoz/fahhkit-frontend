import { renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { searchClubsByName } from '../api/club'
import { clubEmblemFor, resetClubEmblems } from '../state/clubEmblems'
import { useClubEmblemByName } from './useClubEmblemByName'

vi.mock('../api/club', () => ({
  searchClubsByName: vi.fn(),
  getClubById: vi.fn(),
}))

afterEach(() => {
  resetClubEmblems()
  vi.clearAllMocks()
})

describe('useClubEmblemByName', () => {
  it('takes only the exact name match, and asks once', async () => {
    searchClubsByName.mockResolvedValue([
      { id: '1', name: 'Night Runners Club', emblemUrl: '/wrong.png' },
      { id: '2', name: 'night runners', emblemUrl: '/right.png' },
    ])
    renderHook(() => useClubEmblemByName('Night Runners'))
    await waitFor(() =>
      expect(clubEmblemFor({ name: 'Night Runners' })).toBe('/right.png')
    )
    renderHook(() => useClubEmblemByName('Night Runners'))
    expect(searchClubsByName).toHaveBeenCalledTimes(1)
  })

  it('does not refetch a club without an emblem', async () => {
    searchClubsByName.mockResolvedValue([{ id: '3', name: 'Plain' }])
    const first = renderHook(() => useClubEmblemByName('Plain'))
    first.unmount()
    renderHook(() => useClubEmblemByName('plain'))
    expect(searchClubsByName).toHaveBeenCalledTimes(1)
  })

  it('does nothing without a club name', () => {
    renderHook(() => useClubEmblemByName(undefined))
    expect(searchClubsByName).not.toHaveBeenCalled()
  })
})
