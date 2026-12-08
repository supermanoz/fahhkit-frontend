/* eslint-disable react/prop-types -- test stubs */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import ClubWarQueueSquad from './ClubWarQueueSquad'
import { getClubWarQueuePlayers } from '../api/clubWar'

afterEach(cleanup)
vi.mock('../avatarBorders', () => ({
  AvatarWithBorder: ({ name }) => <span data-testid="avatar">{name}</span>,
}))
vi.mock('../api/client', () => ({ resolveFileUrl: (u) => u }))
vi.mock('../api/clubWar', () => ({ getClubWarQueuePlayers: vi.fn() }))

const players = [
  { userId: 'a', nickname: 'Ann' },
  { userId: 'b', nickname: 'Bob' },
]
const base = { leaderId: 'a', squadSize: 2, joinedAt: null }

describe('ClubWarQueueSquad', () => {
  it('shows a member in the squad as You, with count and Leader', async () => {
    getClubWarQueuePlayers.mockResolvedValue(players)
    render(<ClubWarQueueSquad {...base} userId="b" />)
    expect(await screen.findByText('You')).toBeTruthy()
    expect(screen.getByText('2 / 2')).toBeTruthy()
    expect(screen.getByText('Leader')).toBeTruthy()
    expect(screen.getByText('Ready')).toBeTruthy()
    expect(screen.queryByText(/not in this war squad/)).toBeNull()
  })
  it('warns a member who is not in the squad but keeps the grid', async () => {
    getClubWarQueuePlayers.mockResolvedValue(players)
    render(<ClubWarQueueSquad {...base} userId="z" />)
    expect(await screen.findByText(/not in this war squad/)).toBeTruthy()
    expect(screen.getAllByText('Ann').length).toBeTruthy()
    expect(screen.getAllByText('Bob').length).toBeTruthy()
  })
  it('handles an empty list', async () => {
    getClubWarQueuePlayers.mockResolvedValue([])
    render(<ClubWarQueueSquad {...base} userId="z" />)
    expect(await screen.findByText('No squad to show yet.')).toBeTruthy()
    expect(screen.queryByText(/not in this war squad/)).toBeNull()
  })
  it('shows an error state', async () => {
    getClubWarQueuePlayers.mockRejectedValue(new Error('x'))
    render(<ClubWarQueueSquad {...base} userId="z" />)
    expect(await screen.findByText('Could not load your squad.')).toBeTruthy()
  })
})
