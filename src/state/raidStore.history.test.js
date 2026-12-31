// Opening the raid screen / resuming asks the run history for today's attack,
// unless the server already says (attackedToday is a boolean: it wins).
import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ getLatestRaid: vi.fn() }))
vi.mock('../api/raid', async () => {
  const { raidApiExtras } = await import('../test/raidApiMock')
  return { ...raidApiExtras(api.getLatestRaid), ...api }
})
const hist = vi.hoisted(() => ({ syncAttackFromHistory: vi.fn() }))
vi.mock('../utils/raidAttackHistory', () => hist)

import { refreshRaid, resetRaid } from './raidStore'

const raid = (o = {}) => ({ eventId: 'e1', iAmRegistered: true, ...o })

beforeEach(() => {
  globalThis.localStorage?.clear()
  vi.clearAllMocks()
  resetRaid()
})

describe('refreshRaid({ history })', () => {
  it('asks the history when told to and the server is silent', async () => {
    api.getLatestRaid.mockResolvedValue(raid())
    await refreshRaid('u1', { fresh: true, history: true })
    expect(hist.syncAttackFromHistory).toHaveBeenCalledTimes(1)
    expect(hist.syncAttackFromHistory.mock.calls[0][0]).toBe('u1')
    expect(hist.syncAttackFromHistory.mock.calls[0][1].eventId).toBe('e1')
  })
  it('does not ask on an ordinary (poll) refresh', async () => {
    api.getLatestRaid.mockResolvedValue(raid())
    await refreshRaid('u1')
    expect(hist.syncAttackFromHistory).not.toHaveBeenCalled()
  })
  it.each([true, false])(
    'does not ask when the server says attackedToday=%s',
    async (v) => {
      api.getLatestRaid.mockResolvedValue(raid({ attackedToday: v }))
      await refreshRaid('u1', { fresh: true, history: true })
      expect(hist.syncAttackFromHistory).not.toHaveBeenCalled()
    }
  )
  it('does not ask when there is no raid', async () => {
    api.getLatestRaid.mockResolvedValue(null)
    await refreshRaid('u1', { history: true })
    expect(hist.syncAttackFromHistory).not.toHaveBeenCalled()
  })
})
