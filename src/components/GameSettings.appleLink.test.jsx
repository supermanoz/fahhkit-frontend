// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const api = vi.hoisted(() => ({ deleteMyAccount: vi.fn(), linkApple: vi.fn() }))
const plugin = vi.hoisted(() => ({ authorize: vi.fn() }))
const push = vi.hoisted(() => vi.fn())
vi.mock('../api/user', () => api)
vi.mock('@capacitor-community/apple-sign-in', () => ({
  SignInWithApple: plugin,
}))
const geo = vi.hoisted(() => ({ platform: 'ios', isNative: false }))
vi.mock('../utils/geo', () => geo)
vi.mock('../game/ui/Toast', () => ({ useToast: () => ({ push }) }))
vi.mock('@capacitor/app', () => ({
  App: { getInfo: vi.fn().mockResolvedValue({ version: '1' }) },
}))

import GameSettings from './GameSettings'
import { ApiError } from '../api/client'

const props = () => ({
  audio: {
    musicVolume: 1,
    sfxVolume: 1,
    musicMuted: false,
    sfxMuted: false,
    changeMusic: vi.fn(),
    changeSfx: vi.fn(),
    toggleMusicMute: vi.fn(),
    toggleSfxMute: vi.fn(),
  },
  push: { supported: false },
  mapStyles: [],
  mapStyleId: null,
  onSelectMapStyle: vi.fn(),
  pvp: {
    discoverable: false,
    busy: null,
    error: '',
    toggleDiscoverable: vi.fn(),
  },
  user: { id: 7 },
  onEditProfile: vi.fn(),
  onHowToPlay: vi.fn(),
  onOpenLegal: vi.fn(),
  onLogout: vi.fn(),
  onAccountDeleted: vi.fn(),
})

const appleOk = {
  response: { identityToken: 'tok', authorizationCode: 'code' },
}

afterEach(cleanup)
beforeEach(() => {
  geo.platform = 'ios'
  api.linkApple.mockReset()
  plugin.authorize.mockReset()
  push.mockReset()
  localStorage.clear()
  vi.stubEnv('VITE_IOS_APPLE_SIGNIN', 'true')
})

async function clickLink() {
  render(<GameSettings {...props()} />)
  await userEvent.click(screen.getByRole('button', { name: 'Link Apple ID' }))
}

describe('Link Apple ID', () => {
  it('links, toasts and marks the row Linked', async () => {
    plugin.authorize.mockResolvedValue(appleOk)
    api.linkApple.mockResolvedValue({})
    await clickLink()
    await waitFor(() => expect(screen.getByTestId('apple-linked')).toBeTruthy())
    expect(api.linkApple).toHaveBeenCalledWith(
      expect.objectContaining({
        identityToken: 'tok',
        nonce: expect.any(String),
      })
    )
    expect(push).toHaveBeenCalledWith('Apple ID linked')
    expect(localStorage.getItem('fahhkit_apple_linked_7')).toBe('1')
  })

  it.each([
    [
      'IDENTITY_IN_USE',
      'This Apple ID is already used by another account with progress. Contact support to merge them.',
    ],
    [
      'PROVIDER_ALREADY_LINKED',
      'Another Apple ID is already linked to this account.',
    ],
  ])('shows plain words for %s', async (code, text) => {
    plugin.authorize.mockResolvedValue(appleOk)
    api.linkApple.mockRejectedValue(new ApiError('x', 409, code))
    await clickLink()
    expect(await screen.findByText(text)).toBeTruthy()
    expect(screen.queryByTestId('apple-linked')).toBeNull()
    expect(push).not.toHaveBeenCalled()
  })

  it('stays silent when the Apple sheet is cancelled', async () => {
    plugin.authorize.mockRejectedValue({ code: '1001', message: 'canceled' })
    await clickLink()
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Link Apple ID' })
      ).toBeEnabled()
    )
    expect(api.linkApple).not.toHaveBeenCalled()
    expect(push).not.toHaveBeenCalled()
    expect(document.querySelector('.set-apple-link .set-error')).toBeNull()
  })

  it('shows only the Linked badge once linked (no explainer, no button)', () => {
    localStorage.setItem('fahhkit_apple_linked_7', '1')
    render(<GameSettings {...props()} />)
    expect(screen.getByTestId('apple-linked').textContent).toBe('Linked')
    expect(screen.getByText('Apple ID')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Link Apple ID' })).toBeNull()
    expect(screen.queryByText(/Link it to sign in/)).toBeNull()
  })

  it('shows a loading state, not a guess, while the user is unknown', () => {
    render(<GameSettings {...props()} user={undefined} />)
    expect(screen.getByTestId('apple-loading')).toBeTruthy()
    expect(screen.queryByTestId('apple-linked')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Link Apple ID' })).toBeNull()
  })

  it('hides the row where Apple sign-in is unavailable', () => {
    geo.platform = 'android'
    render(<GameSettings {...props()} />)
    expect(screen.queryByTestId('apple-link-row')).toBeNull()
  })
})
