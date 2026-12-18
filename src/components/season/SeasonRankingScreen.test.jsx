// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'

const api = vi.hoisted(() => ({
  findSeasonIndividualLeaderboard: vi.fn(),
  findSeasonClubLeaderboard: vi.fn(),
}))
vi.mock('../../api/season', () => api)
vi.mock('../LeaderboardPodium', () => ({
  default: ({ entries }) => (
    <ul>
      {entries.map((e) => (
        <li key={e.key}>{e.name}</li>
      ))}
    </ul>
  ),
  LeaderboardSkeleton: () => <div>loading</div>,
}))
vi.mock('../ClubBadge', () => ({ default: () => <i /> }))
vi.mock('../ClubTrophyIcon', () => ({ default: () => <i /> }))

import SeasonRankingScreen from './SeasonRankingScreen'

beforeEach(() => {
  vi.clearAllMocks()
  api.findSeasonIndividualLeaderboard.mockImplementation(async (n) => ({
    content: [{ rank: 1, userId: 'u1', nickname: `P${n}` }],
    totalPages: 1,
  }))
  api.findSeasonClubLeaderboard.mockImplementation(async (n) => ({
    content: [{ rank: 1, clubId: 'c1', clubName: `C${n}`, trophies: 1 }],
    totalPages: 1,
  }))
})

afterEach(cleanup)

describe('SeasonRankingScreen', () => {
  it('Players tab by default, Clubs tab on tap, past seasons switch the season', async () => {
    render(
      <SeasonRankingScreen
        history={[{ seasonNumber: 3 }, { seasonNumber: 2 }]}
        initialSeason={3}
        onClose={() => {}}
      />
    )
    await waitFor(() => expect(screen.getByText('P3')).toBeTruthy())
    expect(api.findSeasonIndividualLeaderboard).toHaveBeenCalledWith(3, 1, 20)

    fireEvent.click(screen.getByRole('tab', { name: 'Clubs' }))
    await waitFor(() => expect(screen.getByText('C3')).toBeTruthy())

    fireEvent.click(screen.getByTestId('sw-past-seasons'))
    fireEvent.click(screen.getByText('Season 2'))
    await waitFor(() => expect(screen.getByText('C2')).toBeTruthy())
    expect(api.findSeasonClubLeaderboard).toHaveBeenCalledWith(2, 1, 20)
  })

  it('hides the picker with a single past season', async () => {
    render(
      <SeasonRankingScreen
        history={[{ seasonNumber: 3 }]}
        initialSeason={3}
        onClose={() => {}}
      />
    )
    await waitFor(() => expect(screen.getByText('P3')).toBeTruthy())
    expect(screen.queryByTestId('sw-past-seasons')).toBeNull()
  })
})
