import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ getLatestRaid: vi.fn() }))
vi.mock('../api/raid', async () => {
  const { raidApiExtras } = await import('../test/raidApiMock')
  return { ...raidApiExtras(api.getLatestRaid), ...api }
})

import {
  applyLiveRaid,
  getRaidSnapshot,
  refreshRaid,
  resetRaid,
  subscribeRaid,
} from './raidStore'

const raid = (o = {}) => ({
  eventId: 'e1',
  targetScore: 5000,
  currentScore: 1000,
  defeated: false,
  endsAt: '2099-01-01T00:00:00Z',
  ...o,
})

beforeEach(() => {
  globalThis.localStorage?.clear()
  vi.clearAllMocks()
  resetRaid()
})

describe('raidStore', () => {
  it('starts empty and not loaded', () => {
    expect(getRaidSnapshot().raid).toBeNull()
    expect(getRaidSnapshot().loaded).toBe(false)
  })

  it('stores the answer and tells subscribers', async () => {
    api.getLatestRaid.mockResolvedValue(raid())
    const seen = vi.fn()
    const off = subscribeRaid(seen)
    await expect(refreshRaid('u1')).resolves.toEqual(raid())
    expect(getRaidSnapshot()).toMatchObject({ loaded: true, userId: 'u1' })
    expect(seen).toHaveBeenCalledTimes(1)
    off()
  })

  it('"no raid" (empty body) is a loaded answer of null', async () => {
    api.getLatestRaid.mockResolvedValue(null)
    await refreshRaid('u1')
    expect(getRaidSnapshot()).toMatchObject({ raid: null, loaded: true })
  })

  it('does nothing without a user', async () => {
    await expect(refreshRaid(null)).resolves.toBeNull()
    expect(api.getLatestRaid).not.toHaveBeenCalled()
  })

  it('a failed read keeps what we hold and never throws', async () => {
    api.getLatestRaid.mockResolvedValueOnce(raid())
    await refreshRaid('u1')
    api.getLatestRaid.mockRejectedValueOnce(new Error('down'))
    await expect(refreshRaid('u1')).resolves.toEqual(raid())
    expect(getRaidSnapshot().raid).toEqual(raid())
  })

  it('an older, slower answer never overwrites a newer one', async () => {
    let slow
    api.getLatestRaid.mockImplementationOnce(
      () => new Promise((r) => (slow = r))
    )
    const first = refreshRaid('u1')
    api.getLatestRaid.mockResolvedValueOnce(raid({ currentScore: 3000 }))
    await refreshRaid('u1', { fresh: true })
    slow(raid({ currentScore: 10 }))
    await first
    expect(getRaidSnapshot().raid.currentScore).toBe(3000)
  })

  it('an answer that lands after sign-out is dropped', async () => {
    let late
    api.getLatestRaid.mockImplementationOnce(
      () => new Promise((r) => (late = r))
    )
    const pending = refreshRaid('u1')
    resetRaid()
    late(raid())
    await pending
    expect(getRaidSnapshot().raid).toBeNull()
  })

  it('live push merges; a push for another raid is ignored', async () => {
    api.getLatestRaid.mockResolvedValue(raid())
    await refreshRaid('u1')
    applyLiveRaid({ eventId: 'other', currentScore: 4999, targetScore: 5000 })
    expect(getRaidSnapshot().raid.currentScore).toBe(1000)
    applyLiveRaid({ eventId: 'e1', currentScore: 1500, targetScore: 5000 })
    expect(getRaidSnapshot().raid.currentScore).toBe(1500)
    applyLiveRaid({
      eventId: 'e1',
      currentScore: 5000,
      targetScore: 5000,
      defeated: true,
    })
    expect(getRaidSnapshot().raid.defeated).toBe(true)
  })

  it('a push that changes nothing does not notify', async () => {
    api.getLatestRaid.mockResolvedValue(raid())
    await refreshRaid('u1')
    const seen = vi.fn()
    subscribeRaid(seen)
    applyLiveRaid({ eventId: 'e1', currentScore: 1000, targetScore: 5000 })
    expect(seen).not.toHaveBeenCalled()
  })

  it('reset empties it', async () => {
    api.getLatestRaid.mockResolvedValue(raid())
    await refreshRaid('u1')
    resetRaid()
    expect(getRaidSnapshot()).toMatchObject({
      raid: null,
      loaded: false,
      userId: null,
    })
  })
})
