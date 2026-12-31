// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../api/territory', () => ({
  getTopIndividuals: vi.fn(),
  getTopIndividualsLocal: vi.fn(),
  getTerritoryProfileByUserId: vi.fn(),
}))
import {
  getTerritoryProfileByUserId,
  getTopIndividuals,
} from '../api/territory'
import {
  clearRankLookupCache,
  useIndividualLeaderboard,
} from '../hooks/useIndividualLeaderboard'
import { clearPodiumHeroCache } from '../hooks/usePodiumHeroes'
import { pickPodiumAsset } from '../components/PodiumHero'
import { isPosterReady, resetPosterCacheForTests } from './posterCache'
import { prefetchPodium } from './podiumPreload'

const rows = [1, 2, 3, 4].map((n) => ({ rank: n, userId: `u${n}` }))

describe('prefetchPodium', () => {
  const decode = vi.fn(() => Promise.resolve())

  beforeEach(() => {
    vi.clearAllMocks()
    clearRankLookupCache()
    clearPodiumHeroCache()
    resetPosterCacheForTests()
    HTMLImageElement.prototype.decode = decode
    getTopIndividuals.mockResolvedValue(rows)
    getTerritoryProfileByUserId.mockResolvedValue({ equippedCosmetics: [] })
  })
  afterEach(() => {
    delete HTMLImageElement.prototype.decode
  })

  it('loads the top 3 heroes and decodes their poster', async () => {
    await prefetchPodium({ scope: 'global', userId: 'me' })
    expect(getTerritoryProfileByUserId.mock.calls.map((c) => c[0])).toEqual([
      'u1',
      'u2',
      'u3',
    ])
    expect(isPosterReady(pickPodiumAsset(null, null).posterLoadUrl)).toBe(true)
    expect(decode).toHaveBeenCalledTimes(1)
  })

  it('the next open shows the prefetched list with no second request', async () => {
    await prefetchPodium({ scope: 'global', userId: 'u1' })
    getTopIndividuals.mockClear()
    const next = renderHook(() =>
      useIndividualLeaderboard({
        active: true,
        scope: 'global',
        userId: 'u1',
      })
    )
    expect(next.result.current.rows).toHaveLength(4)
    expect(getTopIndividuals).not.toHaveBeenCalled()
  })

  it('a failed request is swallowed', async () => {
    getTopIndividuals.mockRejectedValue(new Error('down'))
    await expect(
      prefetchPodium({ scope: 'global', userId: 'me' })
    ).resolves.toBeUndefined()
  })
})
