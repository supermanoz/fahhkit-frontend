import { deleteJson, getJson, postForm, postJson } from './client'
import { dedupe, forgetMatching } from '../utils/requestCache'

// Player inbox (see MailController in the FahhKit backend). Personal mail is
// NOTICE (read-only), CLUB_INVITE (claim = join the club, or decline) or
// STORE_ITEM_GRANT (claim = the item lands in Owned). Broadcasts are a
// separate, everyone-sees-it list with their own read state.

export function findMyMail(pageNumber = 1, noOfRecords = 30) {
  return postJson('/v1/mail/find', { pageNumber, noOfRecords })
}

export function readMail(id) {
  return postJson(`/v1/mail/${id}/read`, {})
}

export function claimMail(id) {
  // A claimed STORE_ITEM_GRANT changes what the player owns.
  forgetMatching('store:')
  return postJson(`/v1/mail/${id}/claim`, {}).finally(() =>
    forgetMatching('store:')
  )
}

// CLUB_INVITE only - the backend rejects declining anything else.
export function declineMail(id) {
  return postJson(`/v1/mail/${id}/decline`, {})
}

// Only allowed once the mail is no longer UNREAD.
export function deleteMail(id) {
  return deleteJson(`/v1/mail/${id}`)
}

// Bulk analog - every one of the caller's own READ/CLAIMED/DECLINED mail at
// once (UNREAD is never touched, same eligibility rule as deleteMail).
// Resolves to the number actually deleted. Scoped to the whole inbox
// server-side, not just the current page - see useMailbox.js's
// removeAllRead, which reloads the current page afterward rather than
// trying to patch local state for pages it never fetched.
export function deleteAllReadMail() {
  return deleteJson('/v1/mail/read')
}

export function findBroadcastMail(pageNumber = 1, noOfRecords = 20) {
  return dedupe(`mail:broadcast:${pageNumber}:${noOfRecords}`, () =>
    postJson('/v1/mail/broadcast/find', { pageNumber, noOfRecords })
  )
}

export function readBroadcastMail(id) {
  forgetMatching('mail:broadcast:')
  return postJson(`/v1/mail/broadcast/${id}/read`, {}).finally(() =>
    forgetMatching('mail:broadcast:')
  )
}

// IMPORTANT_NOTICE broadcasts this user hasn't been shown up front yet -
// the backend already filters to just these (BroadcastMailReadState,
// per-user), so there's nothing to filter client-side. Call once per
// authenticated session, after the user is known - see
// hooks/useAnnouncementNotices.js.
export function getPendingNotices() {
  return getJson('/v1/mail/broadcast/notices/pending')
}

// Records that this user was shown this notice up front, per-user, on the
// backend - it never shows again for them, on any device, even after
// logout/login. Also marks it read (same as readBroadcastMail) so it
// doesn't additionally show as unread in the Mail tab.
export function markNoticeShown(id) {
  return postJson(`/v1/mail/broadcast/${id}/notice-shown`, {})
}

// Admin only - publishes a new broadcast every player sees in their News
// tab. image is optional.
export function publishBroadcast(title, body, image) {
  const formData = new FormData()
  formData.append('title', title)
  formData.append('body', body)
  if (image) formData.append('image', image)
  return postForm('/v1/mail/admin/broadcast', formData)
}

// Admin only - deactivates a broadcast so it disappears from every player's
// News tab (backend soft-deletes it).
export function deleteBroadcast(id) {
  return deleteJson(`/v1/mail/admin/broadcast/${id}`)
}

// Admin only - gifts one store item to a single player via a claimable
// STORE_ITEM_GRANT mail (same claim flow as any other grant in their inbox).
export function sendStoreItemGrant(recipientUserId, storeItemId, title, body) {
  return postJson('/v1/mail/admin/store-item-grant', {
    recipientUserId,
    storeItemId,
    title,
    body,
  })
}

// Admin only - a one-off personal NOTICE (read-only, not claimable) to a
// single player - the private counterpart to a broadcast.
export function sendNotice(recipientUserId, title, body) {
  return postJson('/v1/mail/admin/notice', { recipientUserId, title, body })
}
