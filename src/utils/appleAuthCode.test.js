// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

const apple = vi.hoisted(() => ({
  enabled: true,
  linked: false,
  authorizeWithApple: vi.fn(),
}))
vi.mock('./appleSignIn', () => ({
  authorizeWithApple: (...a) => apple.authorizeWithApple(...a),
  isAppleLinkedLocally: () => apple.linked,
  isIosAppleSignInEnabled: () => apple.enabled,
}))

import {
  APPLE_AUTH_KEY,
  APPLE_CODE_TTL_MS,
  rememberAppleAuthCode,
  resolveAppleDeleteCode,
} from './appleAuthCode'

beforeEach(() => {
  localStorage.clear()
  apple.enabled = true
  apple.linked = false
  apple.authorizeWithApple.mockReset()
})

describe('resolveAppleDeleteCode', () => {
  it('not an Apple account: no code, Apple is never asked', async () => {
    expect(await resolveAppleDeleteCode('u1')).toBeNull()
    expect(apple.authorizeWithApple).not.toHaveBeenCalled()
  })

  it('a code captured at sign-in is sent while still fresh', async () => {
    rememberAppleAuthCode('code-1', 1000)
    expect(await resolveAppleDeleteCode('u1', { now: 1000 + 1000 })).toBe(
      'code-1'
    )
    expect(apple.authorizeWithApple).not.toHaveBeenCalled()
  })

  it('an expired code is replaced by a fresh one from Apple', async () => {
    rememberAppleAuthCode('old', 1000)
    apple.authorizeWithApple.mockResolvedValue({ authorizationCode: 'new' })
    const now = 1000 + APPLE_CODE_TTL_MS + 1
    expect(await resolveAppleDeleteCode('u1', { now })).toBe('new')
    expect(JSON.parse(localStorage.getItem(APPLE_AUTH_KEY)).code).toBe('new')
  })

  it('a linked Apple ID (no stored code) also asks Apple', async () => {
    apple.linked = true
    apple.authorizeWithApple.mockResolvedValue({ authorizationCode: 'c' })
    expect(await resolveAppleDeleteCode('u1')).toBe('c')
  })

  it('missing / cancelled / unavailable: null, never throws', async () => {
    rememberAppleAuthCode('old', 1)
    apple.authorizeWithApple.mockRejectedValue({ code: 1001 })
    expect(await resolveAppleDeleteCode('u1', { now: 10 ** 9 })).toBeNull()
    apple.enabled = false // e.g. Android / web: cannot re-ask
    expect(await resolveAppleDeleteCode('u1', { now: 10 ** 9 })).toBeNull()
    rememberAppleAuthCode(undefined)
    expect(await resolveAppleDeleteCode('u1', { now: 0 })).toBeNull()
  })
})
