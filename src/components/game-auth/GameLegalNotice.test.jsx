import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('../GoogleSignInButton', () => ({ default: () => null }))
vi.mock('../AppleSignInButton', () => ({ default: () => null }))

import GameLegalNotice from './GameLegalNotice'
import GameWelcomeScreen from './GameWelcomeScreen'

afterEach(cleanup)

describe('GameLegalNotice', () => {
  it('shows the agreement line and opens each document in-app', async () => {
    render(<GameLegalNotice />)
    expect(
      screen.getByText(/By continuing you agree to the/i)
    ).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Terms' }))
    expect(
      screen.getByRole('dialog', { name: 'Terms of Use' })
    ).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    await userEvent.click(
      screen.getByRole('button', { name: 'Privacy Policy' })
    )
    expect(
      screen.getByRole('dialog', { name: 'Privacy Policy' })
    ).toBeInTheDocument()
  })

  it('is on the welcome screen', () => {
    render(
      <GameWelcomeScreen
        onSignIn={() => {}}
        onSignUp={() => {}}
        onGoogleCredential={() => {}}
        onAppleCredential={() => {}}
        onOAuthError={() => {}}
      />
    )
    expect(screen.getByText(/By continuing you agree/i)).toBeInTheDocument()
  })
})
