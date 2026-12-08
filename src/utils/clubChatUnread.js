// Frontend-only unread tracking for the club chat (the backend has no unread
// API). The last message id the player has seen is kept per club in
// localStorage; unread = newer messages that someone else sent.

const KEY_PREFIX = 'clubChat.lastSeen.'

const num = (id) => {
  const n = Number(id)
  return Number.isFinite(n) ? n : null
}

export function readLastSeen(clubKey) {
  if (clubKey == null) return null
  try {
    const raw = localStorage.getItem(KEY_PREFIX + clubKey)
    return raw == null ? null : num(raw)
  } catch {
    return null
  }
}

export function writeLastSeen(clubKey, id) {
  if (clubKey == null || id == null) return
  try {
    localStorage.setItem(KEY_PREFIX + clubKey, String(id))
  } catch {
    /* private mode / quota: the badge just won't survive a restart */
  }
}

// Message ids are UUID strings (not ordered), so "seen" is tracked by the
// message's sentAt time (ms) instead.
const timeOf = (m) => {
  const t = new Date(m?.sentAt).getTime()
  return Number.isFinite(t) ? t : null
}

// sentAt (ms) of the newest message, or null.
export function newestMessageId(messages) {
  let max = null
  for (const m of messages) {
    const t = timeOf(m)
    if (t != null && (max == null || t > max)) max = t
  }
  return max
}

// Messages sent after lastSeen (ms) that I didn't send.
export function countUnread(messages, lastSeen, userId) {
  if (lastSeen == null) return 0
  let count = 0
  for (const m of messages) {
    const t = timeOf(m)
    if (t == null || t <= lastSeen) continue
    if (String(m.senderId) === String(userId)) continue
    count += 1
  }
  return count
}

// "7", "99+" - the red number on the chat tab and the Club menu entry.
export function formatUnreadBadge(count) {
  if (!count || count < 1) return null
  return count > 99 ? '99+' : String(count)
}
