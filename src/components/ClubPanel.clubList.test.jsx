import { cleanup, render, screen, within } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ClubPanel from './ClubPanel'

vi.mock('../api/club', async (importOriginal) => ({
  ...(await importOriginal()),
  getMyClub: vi.fn(async () => null),
  findClubs: vi.fn(async () => ({
    content: [
      { id: 1, name: 'Own', memberCount: 3, trophies: 1200, description: 'Hi' },
      { id: 2, name: 'Ranked', memberCount: 4, description: '   ' },
      { id: 3, name: 'Unknown', memberCount: 5 },
    ],
  })),
}))

vi.mock('../api/territory', async (importOriginal) => ({
  ...(await importOriginal()),
  findClubLeaderboard: vi.fn(async () => ({
    content: [{ clubId: 2, trophies: 77 }],
  })),
}))

afterEach(cleanup)

const row = (name) => screen.getByRole('button', { name: `View ${name}` })

describe('club list rows', () => {
  it('shows trophies from the club, else the leaderboard, else hides them', async () => {
    render(<ClubPanel hasClub={false} />)
    await screen.findByText('77')
    expect(within(row('Own')).getByText('1,200')).toBeInTheDocument()
    expect(within(row('Ranked')).getByText('77')).toBeInTheDocument()
    expect(row('Unknown').querySelector('.club-list-trophies')).toBeNull()
  })

  it('shows a one-line description and keeps an empty line when there is none', async () => {
    render(<ClubPanel hasClub={false} />)
    await screen.findByText('77')
    const desc = (name) => row(name).querySelector('.club-list-desc')
    expect(desc('Own')).toHaveTextContent('Hi')
    expect(desc('Own')).not.toHaveAttribute('aria-hidden')
    for (const name of ['Ranked', 'Unknown']) {
      expect(desc(name).textContent.trim()).toBe('')
      expect(desc(name)).toHaveAttribute('aria-hidden', 'true')
    }
  })
})
