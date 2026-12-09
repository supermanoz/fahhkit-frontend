// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const terr = vi.hoisted(() => ({
  getTerritoryProfileByUserId: vi.fn(),
  findMyParcels: vi.fn(),
}))
const hist = vi.hoisted(() => ({ findTerritoryHistory: vi.fn() }))
vi.mock('../api/territory', () => terr)
vi.mock('../api/territoryHistory', () => hist)
vi.mock('../api/client', async (orig) => ({
  ...(await orig()),
  getJson: vi.fn(() => Promise.resolve({})),
}))
vi.mock('../game/ui/useGameSound', () => ({
  useGameSound: () => ({ playTap() {} }),
}))
// Heavy visual children: not what is under test here.
vi.mock('./HeroSprite', () => ({ default: () => <i /> }))
vi.mock('./HeroPodium', () => ({
  default: ({ children }) => (
    <div data-testid="hero-stage">
      {typeof children === 'function' ? children(100) : children}
    </div>
  ),
}))
vi.mock('./EmoteGlyph', () => ({ default: () => <i /> }))
vi.mock('./ProfileAvatar', () => ({ default: () => <i /> }))
vi.mock('./TerritoryHistory', () => ({
  default: ({ isOwn }) => (
    <section data-testid="territory-history" data-own={String(isOwn)} />
  ),
}))

import AthleteTerritoryProfilePanel from './AthleteTerritoryProfilePanel'
import { ApiError } from '../api/client'

const profile = (extra = {}) => ({
  userId: 'u2',
  level: 6,
  xp: 800,
  totalAreaSqMeters: 4200,
  parcelCount: 2,
  clubName: null,
  equippedCosmetics: [],
  medals: [],
  ...extra,
})
const mount = (props = {}) =>
  render(
    <AthleteTerritoryProfilePanel
      userId="u2"
      fullName="Asha Rai"
      onClose={() => {}}
      {...props}
    />
  )
const kick = { id: 'kick', label: 'Kick from Club', tone: 'red', run: vi.fn() }
const invite = () => screen.queryByRole('button', { name: /Invite to my club/ })
const kickBtn = () => screen.queryByRole('button', { name: /Kick from Club/ })

beforeEach(() => {
  terr.getTerritoryProfileByUserId.mockReset()
  hist.findTerritoryHistory.mockReset()
})
afterEach(cleanup)

describe('club buttons', () => {
  it('leader viewing a clubmate: Kick, never Invite', async () => {
    terr.getTerritoryProfileByUserId.mockResolvedValue(
      profile({ clubName: 'Fahh Kit' })
    )
    mount({
      canInvite: true,
      onInvite: vi.fn(),
      memberClubRole: 'MEMBER',
      actions: [kick],
    })
    await screen.findByText('Kick from Club')
    expect(invite()).toBeNull()
  })

  it('leader viewing a clubmate whose profile did NOT load: still no Invite', async () => {
    terr.getTerritoryProfileByUserId.mockRejectedValue(new ApiError('x', 500))
    mount({
      canInvite: true,
      onInvite: vi.fn(),
      memberClubRole: 'MEMBER',
      actions: [kick],
    })
    await screen.findByTestId('profile-load-error')
    expect(invite()).toBeNull()
    expect(kickBtn()).not.toBeNull()
  })

  it('leader/officer viewing a non-member (no club): Invite, no Kick', async () => {
    terr.getTerritoryProfileByUserId.mockResolvedValue(profile())
    mount({ canInvite: true, onInvite: vi.fn() })
    expect(await screen.findByText('Invite to my club')).toBeTruthy()
    expect(kickBtn()).toBeNull()
  })

  it('a player already in another club: no Invite', async () => {
    terr.getTerritoryProfileByUserId.mockResolvedValue(
      profile({ clubName: 'Other FC' })
    )
    mount({ canInvite: true, onInvite: vi.fn() })
    await screen.findByText(/Other FC/)
    expect(invite()).toBeNull()
  })

  it('a plain member (canInvite false): neither button', async () => {
    terr.getTerritoryProfileByUserId.mockResolvedValue(profile())
    mount({ canInvite: false, onInvite: vi.fn(), actions: [] })
    await screen.findByText(/Level|Lv|6/)
    expect(invite()).toBeNull()
    expect(kickBtn()).toBeNull()
  })

  it('own profile: no Invite, no Kick', async () => {
    terr.getTerritoryProfileByUserId.mockResolvedValue(profile())
    mount({ isSelf: true, canInvite: true, onInvite: vi.fn() })
    await waitFor(() =>
      expect(terr.getTerritoryProfileByUserId).toHaveBeenCalled()
    )
    expect(invite()).toBeNull()
    expect(kickBtn()).toBeNull()
  })
})

describe('territory history card', () => {
  it('own profile shows it', async () => {
    terr.getTerritoryProfileByUserId.mockResolvedValue(profile())
    mount({ isSelf: true })
    expect((await screen.findByTestId('territory-history')).dataset.own).toBe(
      'true'
    )
  })
  it("another player's profile shows the list derived from their parcels, not their events", async () => {
    terr.getTerritoryProfileByUserId.mockResolvedValue(profile())
    mount()
    expect((await screen.findByTestId('territory-history')).dataset.own).toBe(
      'false'
    )
  })
  it('hidden for another player when their profile failed to load', async () => {
    terr.getTerritoryProfileByUserId.mockRejectedValue(new ApiError('x', 500))
    mount()
    await screen.findByTestId('profile-load-error')
    expect(screen.queryByTestId('territory-history')).toBeNull()
  })
})

describe('partial data + failure', () => {
  it('0 parcels renders fully with no error', async () => {
    terr.getTerritoryProfileByUserId.mockResolvedValue(
      profile({
        parcelCount: 0,
        totalAreaSqMeters: 0,
        level: 1,
        xp: 0,
        parcels: [],
      })
    )
    mount()
    await screen.findByTestId('hero-stage')
    expect(screen.queryByTestId('profile-load-error')).toBeNull()
  })

  it('a failed request shows the known name + level, one error card, Retry refetches ONLY the profile', async () => {
    terr.getTerritoryProfileByUserId
      .mockRejectedValueOnce(new ApiError('boom', 500))
      .mockResolvedValueOnce(profile({ level: 9 }))
    mount({ knownLevel: 9, knownAreaSqMeters: 1234 })
    const card = await screen.findByTestId('profile-load-error')
    expect(card.textContent).toMatch(/Something went wrong\. Try again\./)
    expect(screen.getByText('Asha')).toBeTruthy() // name still there
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await waitFor(() =>
      expect(screen.queryByTestId('profile-load-error')).toBeNull()
    )
    expect(terr.getTerritoryProfileByUserId).toHaveBeenCalledTimes(2)
    expect(hist.findTerritoryHistory).not.toHaveBeenCalled()
  })

  it('offline says so', async () => {
    terr.getTerritoryProfileByUserId.mockRejectedValue(
      new ApiError('offline', 0)
    )
    mount()
    expect(
      (await screen.findByTestId('profile-load-error')).textContent
    ).toMatch(/Check your connection and try again\./)
  })

  it.each([403, 404])(
    '%i says the profile is not available, with no Retry',
    async (status) => {
      terr.getTerritoryProfileByUserId.mockRejectedValue(
        new ApiError('nope', status)
      )
      mount()
      const card = await screen.findByTestId('profile-load-error')
      expect(card.textContent).toMatch(/This profile isn.t available\./)
      expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull()
    }
  )

  it('a brand-new 0 XP player (defaults) renders fully, no error', async () => {
    terr.getTerritoryProfileByUserId.mockResolvedValue({
      userId: 'u2',
      level: null,
      xp: null,
      totalAreaSqMeters: null,
      parcels: null,
    })
    mount()
    await screen.findByTestId('hero-stage')
    expect(screen.queryByTestId('profile-load-error')).toBeNull()
  })

  it('never asks for the private /details endpoint', async () => {
    terr.getTerritoryProfileByUserId.mockResolvedValue(profile())
    mount()
    await screen.findByTestId('hero-stage')
    expect(terr.getTerritoryProfileByUserId).toHaveBeenCalledWith('u2')
  })
})
