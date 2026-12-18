// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

vi.mock('../../medals/MedalSprite', () => ({
  default: ({ medal }) => <span data-testid="medal">{medal.name}</span>,
}))

import SeasonResultPopup from './SeasonResultPopup'
import { describeRewards } from '../../utils/seasonResult'

const RESULT = {
  seasonNumber: 3,
  myRank: 2,
  myScore: 10,
  myAreaSqMeters: 2_500_000,
  myClubRank: 4,
  rewards: [
    { type: 'FAHHCOIN', amount: 500 },
    { type: 'MEDAL', name: 'Season 3 2nd Place Medal' },
  ],
  trophyGranted: true,
}

afterEach(cleanup)

describe('SeasonResultPopup', () => {
  it('shows rank, area, club rank, rewards, trophy and the winners button', () => {
    const onSeeWinners = vi.fn()
    render(
      <SeasonResultPopup
        result={RESULT}
        onClose={() => {}}
        onSeeWinners={onSeeWinners}
      />
    )
    expect(screen.getByText('Season 3 ended')).toBeTruthy()
    expect(screen.getByTestId('sw-my-rank').textContent).toBe('#2')
    expect(screen.getByTestId('sw-my-club-rank').textContent).toBe('#4')
    expect(screen.getByTestId('sw-reward-coin').textContent).toContain('500')
    expect(screen.getByTestId('sw-reward-medal').textContent).toContain(
      '2nd Place'
    )
    expect(screen.getByTestId('sw-trophy')).toBeTruthy()
    fireEvent.click(screen.getByText('See winners'))
    expect(onSeeWinners).toHaveBeenCalled()
  })

  it('omits club rank, rewards and trophy when there are none', () => {
    render(
      <SeasonResultPopup
        result={{ seasonNumber: 3, myRank: null, rewards: [] }}
        onClose={() => {}}
        onSeeWinners={() => {}}
      />
    )
    expect(screen.queryByTestId('sw-my-club-rank')).toBeNull()
    expect(screen.queryByLabelText('Rewards')).toBeNull()
    expect(screen.getByTestId('sw-my-rank').textContent).toBe('—')
  })

  it('describeRewards drops unusable rows', () => {
    expect(
      describeRewards([{ type: 'FAHHCOIN', amount: 0 }, null, {}])
    ).toEqual([])
  })
})
