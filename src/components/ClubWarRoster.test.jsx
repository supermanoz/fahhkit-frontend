/* eslint-disable react/prop-types -- test stubs */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

afterEach(cleanup)
import { ClubWarSquadList, ClubWarStatSheet } from './ClubWarRoster'
import { runStatus, timeAgo, topScorerId } from './clubWarRoster.utils'

vi.mock('../avatarBorders', () => ({
  AvatarWithBorder: ({ name, badge }) => (
    <span data-testid="avatar">
      {name}
      {badge}
    </span>
  ),
}))
vi.mock('../api/client', () => ({ resolveFileUrl: (u) => u }))

const squad = [
  {
    userId: 'a',
    nickname: 'Ann',
    runId: 'r1',
    contributedScore: 50,
    lockedHeroStoreItemId: 'h1',
  },
  { userId: 'b', nickname: 'Bob', runId: null, lockedHeroStoreItemId: null },
]

describe('roster helpers', () => {
  it('derives status', () => {
    expect(runStatus({ ran: true })).toBe('RAN')
    expect(runStatus({ ran: false, preparing: true })).toBeNull()
    expect(runStatus({ ran: false, completed: false })).toBe('WAITING')
    expect(runStatus({ ran: false, completed: true })).toBe('MISSED')
  })
  it('formats time ago', () => {
    const now = Date.parse('2026-01-01T12:00:00Z')
    expect(timeAgo('2026-01-01T11:48:00Z', now)).toBe('12 min ago')
    expect(timeAgo(null, now)).toBeNull()
  })
  it('only crowns a scorer with a positive score', () => {
    expect(topScorerId(squad)).toBe('a')
    expect(
      topScorerId([{ userId: 'x', runId: 'r', contributedScore: null }])
    ).toBeNull()
  })
})

describe('ClubWarSquadList', () => {
  it('renders pills, crown and selects on tap', () => {
    const onSelect = vi.fn()
    render(
      <ClubWarSquadList
        squad={squad}
        userId="b"
        status="COMPLETED"
        heroLabel={() => 'Comet'}
        onSelect={onSelect}
      />
    )
    // Status is a round badge on the avatar now, not a text pill.
    expect(screen.getByRole('img', { name: 'ran' })).toBeTruthy()
    expect(screen.getByRole('img', { name: 'missed' })).toBeTruthy()
    expect(screen.queryByText('RAN')).toBeNull()
    expect(screen.getByTitle('Top scorer')).toBeTruthy()
    expect(screen.getByText('You')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^Ann/ }))
    expect(onSelect).toHaveBeenCalledWith(squad[0])
  })

  it('hides the hero for a masked squad', () => {
    render(
      <ClubWarSquadList
        squad={squad}
        masked
        userId="z"
        status="PREPARING"
        heroLabel={() => 'Comet'}
      />
    )
    expect(screen.queryByText(/Comet/)).toBeNull()
    expect(screen.queryByRole('img', { name: 'waiting' })).toBeNull()
  })
})

describe('completed roster', () => {
  it('sorts by score, shows scores and ranks, dims non-runners', () => {
    const list = [
      { userId: 'm', nickname: 'Miss', runId: null },
      { userId: 'l', nickname: 'Low', runId: 'r', contributedScore: 10 },
      { userId: 'h', nickname: 'High', runId: 'r', contributedScore: 90 },
    ]
    render(
      <ClubWarSquadList
        squad={list}
        winner
        userId="x"
        status="COMPLETED"
        heroLabel={() => 'Comet'}
      />
    )
    const rows = screen.getAllByRole('button')
    expect(rows[0].textContent).toContain('High')
    expect(rows[0].textContent).toContain('90')
    expect(rows[2].className).toContain('is-no-run')
    expect(rows[2].textContent).toContain('0')
    expect(screen.getByTitle('MVP')).toBeTruthy()
  })
  it('shows only my own live score, on my row', () => {
    render(
      <ClubWarSquadList
        squad={squad}
        userId="a"
        ownScore={42.4}
        status="BATTLE"
        heroLabel={() => 'Comet'}
      />
    )
    const scores = document.querySelectorAll('.cwr-score')
    expect(scores).toHaveLength(1)
    expect(scores[0].textContent).toBe('42')
  })
  it('shows no rank or score while live', () => {
    render(
      <ClubWarSquadList
        squad={squad}
        userId="x"
        status="BATTLE"
        heroLabel={() => 'Comet'}
      />
    )
    expect(document.querySelector('.rank-badge')).toBeNull()
    expect(document.querySelector('.cwr-score')).toBeNull()
  })
})

describe('ClubWarStatSheet', () => {
  it('shows run time ago, no score while live, and opens the profile', () => {
    const onViewProfile = vi.fn()
    const onClose = vi.fn()
    const now = Date.parse('2026-01-01T12:00:00Z')
    render(
      <ClubWarStatSheet
        member={{
          ...squad[0],
          runSubmittedAt: '2026-01-01T11:48:00Z',
        }}
        heroLabel={() => 'Comet'}
        now={now}
        onViewProfile={onViewProfile}
        onClose={onClose}
      />
    )
    expect(screen.getByText('ran 12 min ago')).toBeTruthy()
    expect(screen.queryByText('pts')).toBeNull()
    fireEvent.click(screen.getByText('View Profile'))
    expect(onViewProfile).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'a' })
    )
    expect(onClose).toHaveBeenCalled()
  })
})
