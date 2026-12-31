// The server's attackedToday is true for the day it was read: the store stamps
// that day so the app can tell the answer went stale at Nepal midnight.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ getLatestRaid: vi.fn() }))
vi.mock('../api/raid', async () => {
  const { raidApiExtras } = await import('../test/raidApiMock')
  return { ...raidApiExtras(api.getLatestRaid), ...api }
})

import { getRaidSnapshot, refreshRaid, resetRaid } from './raidStore'
import { isAttackedToday, nepalDayKey } from '../utils/raidState'

const base = { eventId: 'e1', targetScore: 10, currentScore: 1 }
beforeEach(() => {
  globalThis.localStorage?.clear()
  vi.clearAllMocks()
  resetRaid()
})

describe('raidStore attackedToday', () => {
  it('stamps the day it was read, so it is stale after midnight', async () => {
    api.getLatestRaid.mockResolvedValue({ ...base, attackedToday: true })
    await refreshRaid('u1')
    const raid = getRaidSnapshot().raid
    expect(raid.attackedDay).toBe(nepalDayKey())
    expect(isAttackedToday(raid, Date.now())).toBe(true)
    expect(isAttackedToday(raid, Date.now() + 25 * 3600e3)).toBe(false)
  })
  it('false is kept (and preferred over local guesses)', async () => {
    api.getLatestRaid.mockResolvedValue({ ...base, attackedToday: false })
    await refreshRaid('u1')
    expect(getRaidSnapshot().raid.attackedToday).toBe(false)
  })
  it('a backend that does not send it is left exactly as it is', async () => {
    api.getLatestRaid.mockResolvedValue({ ...base, iHaveFought: true })
    await refreshRaid('u1')
    const raid = getRaidSnapshot().raid
    expect(raid).not.toHaveProperty('attackedToday')
    expect(raid).not.toHaveProperty('attackedDay')
    expect(isAttackedToday(raid)).toBe(false)
  })
})
