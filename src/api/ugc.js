import { deleteJson, getJson, postJson } from './client'

// User-generated-content safety: report a player / message / photo and block a
// player (App Store guideline 1.2): POST /v1/report, POST|DELETE
// /v1/user/block/{id}, GET /v1/user/blocks (contract: docs/ugc-moderation-
// backend.md). The UI copes when a call fails: a report offers an email
// fallback, a block still hides the player on this device (see
// utils/blockedUsers.js, which re-sends unconfirmed blocks).

export const REPORT_TARGETS = Object.freeze({
  USER: 'USER', // the player's nickname / profile
  PROFILE_PHOTO: 'PROFILE_PHOTO', // the player's profile photo
  NICKNAME: 'NICKNAME', // the player's nickname
  CHAT_MESSAGE: 'CHAT_MESSAGE',
  CLUB: 'CLUB', // the club's name / emblem (targetId = club id, reportedUserId = its leader)
  CLUB_EMBLEM: 'CLUB_EMBLEM', // the emblem alone (targetId = club id)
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

// targetType: REPORT_TARGETS.*, targetId: the player id (USER / PROFILE_PHOTO /
// NICKNAME), message id (CHAT_MESSAGE) or club id (CLUB / CLUB_EMBLEM),
// reportedUserId: whose content it is.
export function reportContent({
  targetType,
  targetId,
  reportedUserId,
  reason,
  details = '',
}) {
  return postJson('/v1/report', {
    // The server's name for a photo report is PROFILE_PHOTO.
    targetType: targetType === 'PHOTO' ? 'PROFILE_PHOTO' : targetType,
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

// The server's block list -> [{ userId, name }]. Tolerates a bare array or a
// page ({ content: [...] }) and the usual id / name spellings.
export async function getBlockedUsers() {
  const res = await getJson('/v1/user/blocks', { fresh: true })
  const rows = Array.isArray(res)
    ? res
    : Array.isArray(res?.content)
      ? res.content
      : []
  return rows
    .map((r) => ({
      userId: r?.userId ?? r?.blockedUserId ?? r?.id ?? null,
      name: r?.nickname ?? r?.name ?? r?.fullName ?? '',
    }))
    .filter((r) => r.userId != null)
}
