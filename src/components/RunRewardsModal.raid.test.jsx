// @vitest-environment jsdom
// The fight's result card: raid title, "Damage" label, the SERVER's damage with
// one decimal, then the rank.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'

const api = vi.hoisted(() => ({ getMyRaidRank: vi.fn() }))
vi.mock('../api/raid', () => api)
vi.mock('./HeroFigure', () => ({ default: () => null }))
vi.mock('./ShareRunCarousel', () => ({ default: () => null }))

import RunRewardsModal from './RunRewardsModal'

const stats = { distance: 5000, duration: 1500, avgPace: 5, id: 'run-1' }
const breakdown = {
  outcome: 'SUCCESS',
  paceComponent: 20,
  baseEffortComponent: 6.8,
  totalScore: 26.8,
}

beforeEach(() => {
  vi.clearAllMocks()
  // Reduced motion: the card jumps straight to its final numbers.
  window.matchMedia = vi.fn(() => ({
    matches: true,
    addEventListener() {},
    removeEventListener() {},
  }))
  api.getMyRaidRank.mockResolvedValue({
    rank: 7,
    damage: 26.8,
    shareOfTarget: 0.005,
    totalParticipants: 214,
  })
})
afterEach(cleanup)

const show = (props = {}) =>
  render(
    <RunRewardsModal
      mode="raid"
      raidEventId="e1"
      stats={stats}
      run={{ ...stats, points: [] }}
      xpReward={null}
      scoreBreakdown={breakdown}
      onDismiss={() => {}}
      {...props}
    />
  )

describe('RunRewardsModal in raid mode', () => {
  it('raid title and a "Damage" line with the server damage to one decimal', async () => {
    show()
    expect(await screen.findByText('Boss Fight Complete')).toBeTruthy()
    expect(screen.getByText('Damage')).toBeTruthy()
    expect(screen.getByText('+26.8')).toBeTruthy()
    expect(screen.queryByText('Score')).toBeNull()
  })

  it('damage is pace + base effort, not the plain total', async () => {
    show({ scoreBreakdown: { ...breakdown, totalScore: 999 } })
    expect(await screen.findByText('+26.8')).toBeTruthy()
  })

  it('a whole-number damage still shows its decimal', async () => {
    show({ scoreBreakdown: { paceComponent: 20, baseEffortComponent: 0 } })
    expect(await screen.findByText('+20.0')).toBeTruthy()
  })

  it('an anti-cheat zero is shown as +0.0 (the run is still spent)', async () => {
    show({ scoreBreakdown: { paceComponent: 0, baseEffortComponent: 0 } })
    expect(await screen.findByText('+0.0')).toBeTruthy()
  })

  it('then the rank and share from the leaderboard', async () => {
    show()
    const block = await screen.findByTestId('raid-result')
    await act(async () => {})
    expect(block.textContent).toContain('#7')
    expect(block.textContent).toContain('0.5% of the boss')
    expect(api.getMyRaidRank).toHaveBeenCalledWith('e1')
  })

  it('no score yet: never "confirmed", and no rank lookup', async () => {
    show({ scoreBreakdown: null })
    await screen.findByText('Boss Fight Complete')
    expect(screen.queryByText('confirmed')).toBeNull()
    expect(screen.queryByTestId('raid-result')).toBeNull()
    expect(api.getMyRaidRank).not.toHaveBeenCalled()
  })

  it('other modes are unchanged: whole-number score, no raid block', async () => {
    show({
      mode: 'training',
      raidEventId: null,
      scoreBreakdown: { totalScore: 1234.6 },
    })
    expect(await screen.findByText('+1,235')).toBeTruthy()
    expect(screen.getByText('Score')).toBeTruthy()
    expect(screen.queryByTestId('raid-result')).toBeNull()
  })
})
