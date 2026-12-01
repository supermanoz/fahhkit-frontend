// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../api/client', () => ({ getUser: () => ({ id: 7 }) }))

import {
  __resetOfflineCacheForTests,
  fetchNearWithCache,
  fetchWithCache,
  getStaleAt,
  groupOf,
  readCached,
} from './offlineCache'

const noNet = () => Object.assign(new Error('down'), { status: 0 })
const http = (status) => Object.assign(new Error('x'), { status })

beforeEach(() => {
  localStorage.clear()
  __resetOfflineCacheForTests()
})

describe('fetchWithCache', () => {
  it('returns the live answer, remembers it and is not stale', async () => {
    expect(await fetchWithCache('owned_items', async () => [1, 2])).toEqual([
      1, 2,
    ])
    expect(readCached('owned_items').data).toEqual([1, 2])
    expect(getStaleAt('items')).toBeNull()
  })

  it('no connection: the last answer, flagged stale with its time', async () => {
    await fetchWithCache('owned_items', async () => ['hero'])
    const saved = readCached('owned_items').at
    const out = await fetchWithCache('owned_items', async () => {
      throw noNet()
    })
    expect(out).toEqual(['hero'])
    expect(getStaleAt('items')).toBe(saved)
  })

  it('going live again clears the stale flag', async () => {
    await fetchWithCache('owned_items', async () => ['a'])
    await fetchWithCache('owned_items', async () => {
      throw noNet()
    })
    await fetchWithCache('owned_items', async () => ['b'])
    expect(getStaleAt('items')).toBeNull()
  })

  it('a real server error is never answered with an old copy', async () => {
    await fetchWithCache('owned_items', async () => ['a'])
    await expect(
      fetchWithCache('owned_items', async () => {
        throw http(500)
      })
    ).rejects.toMatchObject({ status: 500 })
  })

  it('no connection and nothing saved: the error', async () => {
    await expect(
      fetchWithCache('owned_items', async () => {
        throw noNet()
      })
    ).rejects.toMatchObject({ status: 0 })
  })

  it('groups leaderboards and parcels the way the UI labels them', () => {
    expect(groupOf('lb_top_ind_100')).toBe('lb_ind')
    expect(groupOf('lb_top_local_100_me')).toBe('lb_ind')
    expect(groupOf('lb_club_2_20')).toBe('lb_club')
    expect(groupOf('my_parcels_1_100')).toBe('parcels')
  })
})

describe('fetchNearWithCache (territory around the player)', () => {
  it('offline shows the area saved nearby, marked stale; far away it fails', async () => {
    await fetchNearWithCache(27.7, 85.3, async () => [{ id: 'p1' }])
    const near = await fetchNearWithCache(27.705, 85.305, async () => {
      throw noNet()
    })
    expect(near).toEqual([{ id: 'p1' }])
    expect(getStaleAt('near')).not.toBeNull()
    await expect(
      fetchNearWithCache(28.5, 84.0, async () => {
        throw noNet()
      })
    ).rejects.toMatchObject({ status: 0 })
  })

  it('keeps only the last few areas', async () => {
    for (let i = 0; i < 8; i++) {
      await fetchNearWithCache(10 + i, 10, async () => [{ id: `p${i}` }])
    }
    const offline = () => {
      throw noNet()
    }
    await expect(fetchNearWithCache(10, 10, offline)).rejects.toBeTruthy()
    expect(await fetchNearWithCache(17, 10, offline)).toEqual([{ id: 'p7' }])
  })
})
