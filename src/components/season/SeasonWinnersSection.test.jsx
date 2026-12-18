// @vitest-environment jsdom
/* eslint-disable react/prop-types -- test doubles */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

vi.mock('../../avatarBorders', () => ({
  AvatarWithBorder: ({ name, size }) => (
    <span data-testid="avatar" data-size={size}>
      {name}
    </span>
  ),
}))
vi.mock('../ClubBadge', () => ({ default: () => <i /> }))
vi.mock('../ClubTrophyIcon', () => ({ default: () => <i /> }))

import SeasonWinnersSection, {
  SeasonWinnersEmpty,
} from './SeasonWinnersSection'
import { topThree } from '../../utils/seasonResult'

const player = (rank, extra = {}) => ({
  rank,
  userId: `u${rank}`,
  nickname: `Runner${rank}`,
  runnerLabel: `Label ${rank}`,
  areaSqMeters: 1_000_000 * rank,
  ...extra,
})
const club = (rank) => ({
  rank,
  clubId: `c${rank}`,
  clubName: `Club ${rank}`,
  trophies: 100 * rank,
  memberCount: 10 + rank,
})
const winners = (np, nc) => ({
  topPlayers: Array.from({ length: np }, (_, i) => player(i + 1)),
  topClubs: Array.from({ length: nc }, (_, i) => club(i + 1)),
})

afterEach(cleanup)

describe('SeasonWinnersSection', () => {
  it('renders the title and a full podium of 3 players + 3 clubs', () => {
    render(<SeasonWinnersSection seasonNumber={3} winners={winners(3, 3)} />)
    expect(screen.getByText('Season 3 winners')).toBeTruthy()
    for (const r of [1, 2, 3]) {
      expect(screen.getByTestId(`sw-player-${r}`)).toBeTruthy()
      expect(screen.getByTestId(`sw-club-${r}`)).toBeTruthy()
    }
    expect(screen.getAllByTestId('sw-runner-label')).toHaveLength(3)
    // 1st is larger than 2nd / 3rd.
    const sizes = screen
      .getAllByTestId('avatar')
      .map((a) => Number(a.dataset.size))
    expect(Math.max(...sizes)).toBe(72)
  })

  it('puts 1st in the centre (2 · 1 · 3)', () => {
    render(<SeasonWinnersSection seasonNumber={3} winners={winners(3, 0)} />)
    const order = [
      ...document.querySelectorAll('[data-testid^="sw-player-"]'),
    ].map((e) => e.dataset.testid.at(-1))
    expect(order).toEqual(['2', '1', '3'])
  })

  it.each([1, 2])('shows only the %i entries it has', (n) => {
    render(<SeasonWinnersSection seasonNumber={3} winners={winners(n, n)} />)
    expect(
      document.querySelectorAll('[data-testid^="sw-player-"]')
    ).toHaveLength(n)
    expect(document.querySelectorAll('[data-testid^="sw-club-"]')).toHaveLength(
      n
    )
  })

  it('shows the empty message (not nothing) when there are no entries', () => {
    render(<SeasonWinnersSection seasonNumber={3} winners={winners(0, 0)} />)
    expect(screen.getByTestId('season-winners-empty')).toBeTruthy()
    expect(screen.getByText(/No season has ended yet/)).toBeTruthy()
  })

  it('SeasonWinnersEmpty has a failure wording too', () => {
    render(<SeasonWinnersEmpty failed />)
    expect(screen.getByText(/Couldn't load the winners/)).toBeTruthy()
  })

  it('tapping a player hands the entry over; See full ranking fires', () => {
    const onOpenPlayer = vi.fn()
    const onSeeAll = vi.fn()
    render(
      <SeasonWinnersSection
        seasonNumber={3}
        winners={winners(3, 3)}
        onOpenPlayer={onOpenPlayer}
        onSeeAll={onSeeAll}
      />
    )
    fireEvent.click(screen.getByTestId('sw-player-1'))
    expect(onOpenPlayer).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'u1' })
    )
    fireEvent.click(screen.getByTestId('sw-see-all'))
    expect(onSeeAll).toHaveBeenCalled()
  })

  it('topThree sorts by rank and caps at 3', () => {
    expect(
      topThree([player(4), player(2), player(1), player(3)]).map((p) => p.rank)
    ).toEqual([1, 2, 3])
    expect(topThree(null)).toEqual([])
  })
})
