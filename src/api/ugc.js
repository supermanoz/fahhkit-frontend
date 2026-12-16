import { deleteJson, postJson } from './client'

// User-generated-content safety: report a player / message / photo and block a
// player (App Store guideline 1.2). These are NEW backend endpoints - see
// docs/ugc-moderation-backend.md for the contract. Until they exist the calls
// fail; the UI copes (a report offers an email fallback, a block still hides
// the player on this device - see utils/blockedUsers.js).

export const REPORT_TARGETS = Object.freeze({
  USER: 'USER', // the player's nickname / profile
  PHOTO: 'PHOTO', // the player's profile photo
  CHAT_MESSAGE: 'CHAT_MESSAGE',
})

export const REPORT_REASONS = Object.freeze([
  { id: 'HARASSMENT', label: 'Harassment or bullying' },
  { id: 'HATE', label: 'Hate or abusive language' },
  { id: 'SEXUAL', label: 'Sexual or inappropriate content' },
  { id: 'SPAM', label: 'Spam or scam' },
  { id: 'IMPERSONATION', label: 'Pretending to be someone else' },
  { id: 'CHEATING', label: 'Cheating or GPS spoofing' },
  { id: 'OTHER', label: 'Something else' },
])

export const REPORT_DETAILS_MAX = 500

// targetType: REPORT_TARGETS.*, targetId: the player id (USER / PHOTO) or the
// message id (CHAT_MESSAGE), reportedUserId: whose content it is.
export function reportContent({
  targetType,
  targetId,
  reportedUserId,
  reason,
  details = '',
}) {
  return postJson('/v1/report', {
    targetType,
    targetId,
    reportedUserId,
    reason,
    details: String(details).trim().slice(0, REPORT_DETAILS_MAX) || undefined,
  })
}

export function blockUserOnServer(userId) {
  return postJson(`/v1/user/block/${encodeURIComponent(userId)}`, {})
}

export function unblockUserOnServer(userId) {
  return deleteJson(`/v1/user/block/${encodeURIComponent(userId)}`)
}
