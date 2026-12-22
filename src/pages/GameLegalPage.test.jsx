import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import WebShell from '../WebShell'
import {
  GAME_CONTACT_EMAIL,
  GAME_LEGAL_DOCS,
  buildLegalDocs,
  GAME_MIN_AGE,
} from '../constants/gameLegal'

// App Store / Play Console link to /privacy and /terms. They must render for a
// visitor with no session at all - no redirect to /login, no token needed.

vi.mock('../components/LiveEventRunPrompt', () => ({ default: () => null }))

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
})
afterEach(cleanup)

function at(path, element = <WebShell />) {
  return render(<MemoryRouter initialEntries={[path]}>{element}</MemoryRouter>)
}

describe('public legal routes (no login)', () => {
  it('/privacy renders the Privacy Policy while signed out', async () => {
    at('/privacy')
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Privacy Policy' })
    ).toBeInTheDocument()
    expect(localStorage.getItem('fahhkit_token')).toBeNull()
  })

  it('/delete-account renders the deletion steps while signed out', async () => {
    at('/delete-account')
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Delete your account',
      })
    ).toBeInTheDocument()
    expect(screen.getByText(/Settings, then Account/)).toBeInTheDocument()
    expect(screen.getAllByText(GAME_CONTACT_EMAIL).length).toBeGreaterThan(0)
    expect(localStorage.getItem('fahhkit_token')).toBeNull()
  })

  it('/terms renders the Terms of Use while signed out', async () => {
    at('/terms')
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Terms of Use' })
    ).toBeInTheDocument()
  })

  it('the Android/iOS shell serves them too (no redirect to /game)', async () => {
    vi.stubEnv('VITE_APP_SHELL', 'true')
    vi.resetModules()
    const { default: NativeApp } = await import('../App')
    for (const [path, title] of [
      ['/privacy', 'Privacy Policy'],
      ['/terms', 'Terms of Use'],
    ]) {
      const { unmount } = at(path, <NativeApp />)
      expect(
        await screen.findByRole('heading', { level: 1, name: title })
      ).toBeInTheDocument()
      unmount()
    }
    vi.unstubAllEnvs()
  })
})

describe('legal content', () => {
  it('both documents carry every required topic', () => {
    const privacy = JSON.stringify(GAME_LEGAL_DOCS.privacy).toLowerCase()
    for (const word of [
      'location',
      'background',
      'firebase',
      'do not sell',
      'delete account',
      'keep',
      'rights',
      'changes',
      GAME_CONTACT_EMAIL,
    ]) {
      expect(privacy).toContain(word.toLowerCase())
    }
    const terms = JSON.stringify(GAME_LEGAL_DOCS.terms).toLowerCase()
    for (const word of [
      'spoofing',
      'no cash value',
      'territory',
      'traffic',
      'medical advice',
      'apple',
      'liab',
      'photo',
      'club chat',
    ]) {
      expect(terms).toContain(word.toLowerCase())
    }
  })

  it('native text has no payment wording; the web text keeps it', () => {
    const native = JSON.stringify(buildLegalDocs(true)).toLowerCase()
    for (const w of ['khalti', 'npr', 'payment', 'purchases', 'refund of'])
      expect(native).not.toContain(w)
    expect(JSON.stringify(buildLegalDocs(false))).toContain('Khalti')
  })

  it('states the 13+ minimum age', () => {
    expect(GAME_MIN_AGE).toBe(13)
    expect(JSON.stringify(GAME_LEGAL_DOCS)).toContain('13')
  })

  it('claims nothing about ads / tracking SDKs that the app does not ship', () => {
    const privacy = JSON.stringify(GAME_LEGAL_DOCS.privacy).toLowerCase()
    expect(privacy).toContain('no ads')
    expect(privacy).not.toContain('google analytics')
    expect(privacy).not.toContain('crashlytics')
  })
})
