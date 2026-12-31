// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, waitFor } from '@testing-library/react'
import ClubWarPanel from './ClubWarPanel'
import * as api from '../api/clubWar'

vi.mock('../api/clubWar', async (original) => ({
  ...(await original()),
  getActiveClubWar: vi.fn(),
  getClubWarQueueStatus: vi.fn(),
  getClubWarRoster: vi.fn(),
  getClubWarHistoryDetail: vi.fn(),
}))
vi.mock('../api/club', () => ({ getClubById: vi.fn(async () => null) }))

const WAR = {
  id: 'war-1',
  status: 'COMPLETED',
  squadSize: 10,
  clubAId: 1,
  clubBId: 2,
  clubAName: 'Us',
  clubBName: 'Them',
  clubATrophiesSnapshot: 777,
  clubBTrophiesSnapshot: 888,
  clubAScore: 71,
  clubBScore: 275,
  winnerClubId: 2,
}

beforeEach(() => {
  api.getActiveClubWar.mockResolvedValue(WAR)
  api.getClubWarQueueStatus.mockResolvedValue(null)
  api.getClubWarRoster.mockResolvedValue([])
})
afterEach(cleanup)

const shown = async (history) => {
  api.getClubWarHistoryDetail.mockImplementation(history)
  const { container } = render(
    <ClubWarPanel
      club={{ id: 1, name: 'Us' }}
      roster={[]}
      userId={5}
      ownedItems={[]}
      storeCatalog={[]}
    />
  )
  await waitFor(() =>
    expect(api.getClubWarHistoryDetail).toHaveBeenCalledWith('war-1')
  )
  return () =>
    [...container.querySelectorAll('.club-war-trophy-change')].map((el) =>
      `${el.textContent} ${el.className.split(' ')[1] ?? ''}`.trim()
    )
}

describe('war result trophy change', () => {
  it.each([
    [-15, 30, ['−15 is-loss', '+30 is-gain']],
    [0, 20, ['0 is-even', '+20 is-gain']],
    [null, null, ['–', '–']],
  ])('%s / %s', async (mine, theirs, expected) => {
    const read = await shown(async () => ({
      myTrophyChange: mine,
      opponentTrophyChange: theirs,
    }))
    await waitFor(() => expect(read()).toEqual(expected))
    expect(document.body.textContent).not.toMatch(/777|888/)
  })

  it('shows a dash, not the old total, when history fails', async () => {
    const read = await shown(async () => {
      throw new Error('offline')
    })
    expect(read()).toEqual(['–', '–'])
    expect(document.body.textContent).not.toMatch(/777|888/)
  })
})
