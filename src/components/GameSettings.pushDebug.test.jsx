// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

vi.mock('../api/user', () => ({ deleteMyAccount: vi.fn() }))
vi.mock('../utils/googleSession', () => ({ googleSignOut: vi.fn() }))
vi.mock('../game/ui/Toast', () => ({ useToast: () => ({ push: vi.fn() }) }))
vi.mock('@capacitor/app', () => ({
  App: { getInfo: vi.fn().mockResolvedValue({ version: '1', build: '1' }) },
}))

const props = (push) => ({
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
  push,
  mapStyles: [],
  mapStyleId: null,
  onSelectMapStyle: vi.fn(),
  pvp: {
    discoverable: false,
    busy: null,
    error: '',
    toggleDiscoverable: vi.fn(),
  },
  onEditProfile: vi.fn(),
  onHowToPlay: vi.fn(),
  onOpenLegal: vi.fn(),
  onLogout: vi.fn(),
  onAccountDeleted: vi.fn(),
})

afterEach(() => {
  cleanup()
  localStorage.clear()
})

async function setup(push) {
  vi.resetModules()
  vi.stubEnv('VITE_DEBUG_INFO', '')
  const { default: GameSettings } = await import('./GameSettings')
  render(<GameSettings {...props(push)} />)
}
const tap7 = () => {
  const el = screen.getByTestId('app-version')
  for (let i = 0; i < 7; i++) fireEvent.click(el)
}

describe('push debug popup', () => {
  it('7 taps on the version show the stored FCM token', async () => {
    localStorage.setItem('runconquest.pushToken', 'fcm-token-123')
    await setup({ supported: true, permission: 'granted' })
    expect(screen.queryByTestId('push-debug-token')).toBeNull()
    tap7()
    expect(screen.getByTestId('push-debug-token').textContent).toBe(
      'fcm-token-123'
    )
    expect(screen.getByText('Copy')).toBeTruthy()
  })

  it('does nothing where push is not supported', async () => {
    await setup({ supported: false })
    tap7()
    expect(screen.queryByTestId('push-debug-token')).toBeNull()
  })
})
