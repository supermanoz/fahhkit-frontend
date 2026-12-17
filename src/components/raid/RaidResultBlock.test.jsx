// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'

const api = vi.hoisted(() => ({ getMyRaidRank: vi.fn() }))
vi.mock('../../api/raid', () => api)

import RaidResultBlock from './RaidResultBlock'
import { RANK_RETRY_MS } from '../../hooks/useRaidRank'

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})
const tick = (ms) => act(async () => vi.advanceTimersByTimeAsync(ms))
const block = () => screen.getByTestId('raid-result')

describe('RaidResultBlock', () => {
  it('rank and share once the leaderboard has the run', async () => {
    api.getMyRaidRank.mockResolvedValue({
      rank: 7,
      damage: 26.8,
      shareOfTarget: 0.005,
      totalParticipants: 214,
    })
    render(<RaidResultBlock eventId="e1" damage={26.8} />)
    expect(block().textContent).toMatch(/working out your rank/i)
    await tick(0)
    expect(block().dataset.status).toBe('ready')
    expect(block().textContent).toContain('#7')
    expect(block().textContent).toContain('of 214')
    expect(block().textContent).toContain('0.5% of the boss')
  })

  it('no share given: the rank alone', async () => {
    api.getMyRaidRank.mockResolvedValue({
      rank: 3,
      damage: 5,
      totalParticipants: 0,
    })
    render(<RaidResultBlock eventId="e1" damage={5} />)
    await tick(0)
    expect(block().textContent).toContain('#3')
    expect(block().textContent).not.toMatch(/of the boss/)
    expect(block().textContent).not.toMatch(/of 0/)
  })

  it('no rank ever: says it will show later, never an error', async () => {
    api.getMyRaidRank.mockRejectedValue(new Error('x'))
    render(<RaidResultBlock eventId="e1" damage={5} />)
    await tick(RANK_RETRY_MS.at(-1) + 100)
    expect(block().dataset.status).toBe('unavailable')
    expect(block().textContent).toMatch(/raid screen soon/i)
  })
})
