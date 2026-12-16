// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'

const api = vi.hoisted(() => ({
  getMyRaidRank: vi.fn(),
  getRaidRewards: vi.fn(),
}))
vi.mock('../../api/raid', () => api)

import RaidDefeatPopup from './RaidDefeatPopup'

const raid = (o = {}) => ({
  eventId: 'e1',
  boss: { name: 'Frost Wyrm' },
  defeated: true,
  iHaveFought: true,
  myDamage: 26.8,
  hasPendingRewardChoice: false,
  ...o,
})
const ME = {
  rank: 7,
  damage: 26.8,
  shareOfTarget: 0.005,
  totalParticipants: 214,
}

beforeEach(() => {
  vi.clearAllMocks()
  api.getMyRaidRank.mockResolvedValue(ME)
  api.getRaidRewards.mockResolvedValue({ rewards: [], choiceGroups: [] })
})
afterEach(cleanup)

describe('RaidDefeatPopup', () => {
  it('"Boss defeated!" with my damage to one decimal', async () => {
    render(<RaidDefeatPopup raid={raid()} onClose={() => {}} />)
    expect(await screen.findByText('Boss defeated!')).toBeTruthy()
    expect(screen.getByTestId('raid-defeat-damage').textContent).toBe('26.8')
    expect(screen.getByText(/Frost Wyrm fell/)).toBeTruthy()
  })
  it('a whole-number damage still shows its decimal', async () => {
    render(<RaidDefeatPopup raid={raid({ myDamage: 40 })} onClose={() => {}} />)
    expect((await screen.findByTestId('raid-defeat-damage')).textContent).toBe(
      '40.0'
    )
  })
  it('rank and share come from /leaderboard/me', async () => {
    render(<RaidDefeatPopup raid={raid()} onClose={() => {}} />)
    expect(await screen.findByText('#7')).toBeTruthy()
    expect(screen.getByText('of 214')).toBeTruthy()
    expect(screen.getByTestId('raid-defeat-share').textContent).toMatch(
      /0\.5% of the boss/
    )
    expect(api.getMyRaidRank).toHaveBeenCalledWith('e1')
  })
  it('the leaderboard lags: an old answer is asked again until it has my damage', async () => {
    vi.useFakeTimers()
    try {
      api.getMyRaidRank.mockReset()
      api.getMyRaidRank
        .mockResolvedValueOnce({ ...ME, damage: 0, rank: 90 })
        .mockResolvedValue(ME)
      render(<RaidDefeatPopup raid={raid()} onClose={() => {}} />)
      await vi.advanceTimersByTimeAsync(0)
      expect(screen.getByTestId('raid-defeat-rank').textContent).toBe('…')
      await vi.advanceTimersByTimeAsync(2600)
      expect(screen.getByTestId('raid-defeat-rank').textContent).toBe('#7')
      expect(api.getMyRaidRank).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })
  it('lists the automatic rewards from `rewards`: eligible ones open, the rest locked', async () => {
    api.getRaidRewards.mockResolvedValue({
      claimWindowHours: 24,
      rewards: [
        { id: 'x', rewardType: 'XP', amount: 300, minContributionScore: 0 },
        { id: 'y', rewardType: 'FAHHCOIN', amount: 50 }, // no score = 0
        {
          id: 'z',
          rewardType: 'HERO',
          heroName: 'Nova',
          minContributionScore: 500,
        },
      ],
      choiceGroups: [
        {
          groupId: 'pick',
          maxPicks: 1,
          options: [
            { id: 'p1', rewardType: 'XP', amount: 1, minContributionScore: 0 },
            { id: 'p2', rewardType: 'XP', amount: 2, minContributionScore: 0 },
          ],
        },
      ],
    })
    render(<RaidDefeatPopup raid={raid()} onClose={() => {}} />)
    const box = await screen.findByTestId('raid-defeat-rewards')
    const rows = within(box).getAllByTestId('raid-defeat-reward')
    expect(rows).toHaveLength(3)
    expect(rows[0].textContent).toContain('300 XP')
    expect(rows[1].textContent).toContain('50 Fahhcoins')
    expect(rows[2].textContent).toContain('Nova')
    expect(rows[2].textContent).toContain('500.0 dmg needed')
    expect(
      rows[0].querySelector('[data-testid="raid-defeat-reward-lock"]')
    ).toBeNull()
    expect(rows[2].classList.contains('is-locked')).toBe(true)
    // The choice group is NOT an automatic reward.
    expect(box.textContent).not.toContain('2 XP')
  })
  it('a group that looks automatic (maxPicks 0) is not shown as one', async () => {
    api.getRaidRewards.mockResolvedValue({
      rewards: [],
      choiceGroups: [
        {
          groupId: 'g',
          maxPicks: 0,
          options: [{ id: 'q', rewardType: 'XP', amount: 77 }],
        },
      ],
    })
    render(<RaidDefeatPopup raid={raid()} onClose={() => {}} />)
    await screen.findByText('Boss defeated!')
    expect(screen.queryByTestId('raid-defeat-rewards')).toBeNull()
  })
  it('no automatic rewards, or the call fails: the section is simply left out', async () => {
    api.getRaidRewards.mockRejectedValue(new Error('x'))
    render(<RaidDefeatPopup raid={raid()} onClose={() => {}} />)
    await screen.findByText('Boss defeated!')
    expect(screen.queryByTestId('raid-defeat-rewards')).toBeNull()
  })
  it('Continue closes; with a reward choice waiting it leads into it', async () => {
    const onClose = vi.fn()
    const { rerender } = render(
      <RaidDefeatPopup raid={raid()} onClose={onClose} />
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    rerender(
      <RaidDefeatPopup
        raid={raid({ hasPendingRewardChoice: true })}
        onClose={onClose}
      />
    )
    fireEvent.click(
      await screen.findByRole('button', { name: 'Choose rewards' })
    )
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})
