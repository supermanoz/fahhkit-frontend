import { deleteJson, getJson, postJson } from './client'

// Logged-in user's own profile (UserController in the FahhKit backend).

// Server rule (SelfProfileUpdateRequest): 3-20 letters, digits or
// underscores, unique (case-insensitive). Mirrored here for instant
// feedback; the server still has the final say (e.g. "already taken").
export const NICKNAME_PATTERN = /^[a-zA-Z0-9_]{3,20}$/

// Self-service account deletion (App Store guideline 5.1.1(v)):
// DELETE /v1/user/me deletes the CALLER's own account - no id in the request.
// The caller clears the session and returns to sign-in afterwards.
//
// Apple accounts: `authorizationCode` (from Sign in with Apple) goes in the
// X-Apple-Authorization-Code header so the backend can revoke the Apple token.
// Missing = a plain delete (never blocks the deletion).
export const APPLE_CODE_HEADER = 'X-Apple-Authorization-Code'
export function deleteMyAccount({ authorizationCode } = {}) {
  return deleteJson(
    '/v1/user/me',
    authorizationCode ? { [APPLE_CODE_HEADER]: authorizationCode } : {}
  )
}

// Link an Apple ID to the signed-in account. Same body as Apple sign-in, but
// authenticated and it never replaces the session/tokens.
// Errors carry errorCode IDENTITY_IN_USE / PROVIDER_ALREADY_LINKED.
export function linkApple({
  identityToken,
  nonce,
  fullName,
  authorizationCode,
  email,
}) {
  return postJson('/v1/auth/link/apple', {
    identityToken,
    nonce,
    fullName,
    authorizationCode,
    email,
  })
}

// edit-profile is a partial update - only the fields sent change.
// Returns the updated UserResponse.
export function setNickname(nickname) {
  return postJson('/v1/user/edit-profile', { nickname })
}

// Exact (case-insensitive) nickname lookup - any player, not just ones on
// the leaderboard. Returns { id, nickname, fullName, profilePictureUrl },
// or null when nobody has that nickname (the server answers "user doesn't
// exist" with an error, which is swallowed here).
export async function findPlayerByNickname(nickname) {
  try {
    return await getJson(
      `/v1/user/search-by-nickname?nickname=${encodeURIComponent(nickname)}`
    )
  } catch {
    return null
  }
}
