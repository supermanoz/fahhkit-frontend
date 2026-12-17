import {
  authorizeWithApple,
  isAppleLinkedLocally,
  isIosAppleSignInEnabled,
} from './appleSignIn'

// The Sign in with Apple authorizationCode, kept so account deletion can hand
// it to the backend (header X-Apple-Authorization-Code on DELETE /v1/user/me),
// which uses it to revoke the Apple token (App Store 5.1.1(v)).
//
// Apple's codes are single-use and expire after ~5 minutes, so one captured at
// sign-in is almost never still valid when the player deletes the account days
// later. resolveAppleDeleteCode() therefore sends the stored code only while
// it is fresh and otherwise asks Apple for a new one (the native sheet).
// Cleared with the rest of the session (api/client.js USER_SCOPED_KEYS).
export const APPLE_AUTH_KEY = 'fahhkit_apple_auth'
export const APPLE_CODE_TTL_MS = 4 * 60 * 1000

export function rememberAppleAuthCode(code, now = Date.now()) {
  try {
    localStorage.setItem(
      APPLE_AUTH_KEY,
      JSON.stringify({ code: code || null, at: now })
    )
  } catch {
    // storage unavailable - deletion simply goes without a code
  }
}

function read() {
  try {
    const rec = JSON.parse(localStorage.getItem(APPLE_AUTH_KEY) || 'null')
    return rec && typeof rec === 'object' ? rec : null
  } catch {
    return null
  }
}

// null = not an Apple account on this device, or nothing usable.
// Never throws: a missing code must never stop an account deletion.
export async function resolveAppleDeleteCode(
  userId,
  { reauth = authorizeWithApple, now = Date.now() } = {}
) {
  try {
    const rec = read()
    const isApple = Boolean(rec) || isAppleLinkedLocally(userId)
    if (!isApple) return null
    if (rec?.code && now - rec.at <= APPLE_CODE_TTL_MS) return rec.code
    if (!isIosAppleSignInEnabled()) return null
    const fresh = await reauth()
    if (fresh?.authorizationCode) {
      rememberAppleAuthCode(fresh.authorizationCode)
      return fresh.authorizationCode
    }
  } catch {
    // cancelled / unavailable: delete without a code
  }
  return null
}
