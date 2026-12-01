import { describe, expect, it } from 'vitest'
import { SCREEN, initialGameAuthState, gameAuthReducer } from './gameAuthState'

describe('gameAuthReducer', () => {
  it('starts on the welcome screen, logged out', () => {
    expect(initialGameAuthState.screen).toBe(SCREEN.WELCOME)
    expect(initialGameAuthState.banner).toBeNull()
    expect(initialGameAuthState.submitting).toBe(false)
  })

  it('GO_TO switches screens and clears any banner', () => {
    const withBanner = {
      ...initialGameAuthState,
      banner: { kind: 'error', message: 'nope' },
    }
    const next = gameAuthReducer(withBanner, {
      type: 'GO_TO',
      screen: SCREEN.SIGN_IN,
    })
    expect(next.screen).toBe(SCREEN.SIGN_IN)
    expect(next.banner).toBeNull()
  })

  it('SUBMIT_START flags loading and clears the banner', () => {
    const start = { ...initialGameAuthState, screen: SCREEN.SIGN_IN }
    const next = gameAuthReducer(start, { type: 'SUBMIT_START' })
    expect(next.submitting).toBe(true)
    expect(next.banner).toBeNull()
  })

  it('SUBMIT_ERROR (wrong password / network error) surfaces a banner and stops loading', () => {
    const submitting = { ...initialGameAuthState, submitting: true }
    const next = gameAuthReducer(submitting, {
      type: 'SUBMIT_ERROR',
      message: 'Given credential is wrong!',
    })
    expect(next.submitting).toBe(false)
    expect(next.banner).toEqual({
      kind: 'error',
      message: 'Given credential is wrong!',
    })
  })

  it('a normal athlete sign-in (password, Google, or Apple) just authenticates', () => {
    const submitting = {
      ...initialGameAuthState,
      screen: SCREEN.SIGN_IN,
      submitting: true,
    }
    const next = gameAuthReducer(submitting, { type: 'AUTHENTICATED' })
    expect(next.submitting).toBe(false)
    expect(next.banner).toBeNull()
    // AUTHENTICATED never changes which screen is recorded - GameAuthGate
    // itself stops rendering the gate once the caller's isAuthed flips true.
    expect(next.screen).toBe(SCREEN.SIGN_IN)
  })

  it('sign-up success records the sent email', () => {
    const submitting = {
      ...initialGameAuthState,
      screen: SCREEN.SIGN_UP,
      submitting: true,
    }
    const next = gameAuthReducer(submitting, {
      type: 'SIGN_UP_SENT',
      email: 'sita@gmail.com',
      mobileNumber: '9811111111',
    })
    expect(next.signUpSentEmail).toBe('sita@gmail.com')
    expect(next.pendingMobile).toBe('9811111111')
    expect(next.submitting).toBe(false)
  })

  it('RESET_SIGN_UP_SENT clears the sent-email confirmation (Back from the sent screen)', () => {
    const sent = { ...initialGameAuthState, signUpSentEmail: 'sita@gmail.com' }
    const next = gameAuthReducer(sent, { type: 'RESET_SIGN_UP_SENT' })
    expect(next.signUpSentEmail).toBeNull()
  })

  it('SUBMIT_ERROR can carry a warning kind (amber) instead of the default error', () => {
    const next = gameAuthReducer(initialGameAuthState, {
      type: 'SUBMIT_ERROR',
      kind: 'warning',
      message: 'x',
    })
    expect(next.banner).toEqual({ kind: 'warning', message: 'x' })
  })

  it('CLEAR_BANNER dismisses the notice (field edited / retry) and is a no-op without one', () => {
    const withBanner = {
      ...initialGameAuthState,
      banner: { kind: 'error', message: 'x' },
    }
    expect(
      gameAuthReducer(withBanner, { type: 'CLEAR_BANNER' }).banner
    ).toBeNull()
    expect(
      gameAuthReducer(initialGameAuthState, { type: 'CLEAR_BANNER' })
    ).toBe(initialGameAuthState)
  })

  it('SUBMIT_CANCELLED returns to idle showing nothing (player closed the Google/Apple sheet)', () => {
    const next = gameAuthReducer(
      {
        ...initialGameAuthState,
        submitting: true,
        banner: { kind: 'error', message: 'x' },
      },
      { type: 'SUBMIT_CANCELLED' }
    )
    expect(next.submitting).toBe(false)
    expect(next.banner).toBeNull()
  })

  it('LOGIN_FAILURE_COOLDOWN records the throttle cooldown', () => {
    const next = gameAuthReducer(initialGameAuthState, {
      type: 'LOGIN_FAILURE_COOLDOWN',
      seconds: 30,
    })
    expect(next.cooldownSeconds).toBe(30)
  })

  it('TICK_COOLDOWNS counts the cooldown down and floors at zero', () => {
    const ticking = {
      ...initialGameAuthState,
      cooldownSeconds: 1,
    }
    const next = gameAuthReducer(ticking, { type: 'TICK_COOLDOWNS' })
    expect(next.cooldownSeconds).toBe(0)
  })

  it('an unknown action is a no-op', () => {
    const next = gameAuthReducer(initialGameAuthState, {
      type: 'NOT_A_REAL_ACTION',
    })
    expect(next).toBe(initialGameAuthState)
  })
})
