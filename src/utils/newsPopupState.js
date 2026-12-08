// Pure rules for the "new News post" HUD popup (see hooks/useNewsPopup.js) -
// no React/DOM, so the seen/baseline logic is unit-tested.
//
// Per user we keep { ids: [...seen news ids] }. The first check for a user
// (fresh login / install) records everything that already exists as seen, so
// old news never pops up; only posts published afterwards do - and never
// anything older than MAX_AGE_MS, even if it was somehow missed.
export const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000
export const MAX_SEEN = 200
const KEY_PREFIX = 'fahhkit_news_popup_seen:'

export function readSeen(userId, storage = globalThis.localStorage) {
  try {
    const raw = storage.getItem(KEY_PREFIX + userId)
    if (!raw) return null // null = never checked for this user
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed?.ids) ? parsed.ids.map(String) : []
  } catch {
    return null
  }
}

export function writeSeen(userId, ids, storage = globalThis.localStorage) {
  try {
    // Keep the newest entries only; ids are append-ordered.
    storage.setItem(
      KEY_PREFIX + userId,
      JSON.stringify({ ids: ids.map(String).slice(-MAX_SEEN) })
    )
  } catch {
    // Best-effort - worst case a post shows once more.
  }
}

// IMPORTANT_NOTICE posts have their own popup (BroadcastPrompt via
// useAnnouncementNotices), so this one skips them.
function isCandidate(item) {
  return item && item.id != null && item.type !== 'IMPORTANT_NOTICE'
}

// -> { seenIds, toShow }. `seen` is readSeen()'s result (null = first check).
// toShow is newest first.
export function evaluateNews(items, seen, now = Date.now()) {
  const list = (items || []).filter((n) => n && n.id != null)
  if (seen == null) {
    return { seenIds: list.map((n) => String(n.id)), toShow: [] }
  }
  const seenSet = new Set(seen)
  const toShow = list
    .filter(isCandidate)
    .filter((n) => !seenSet.has(String(n.id)))
    .filter((n) => {
      const t = Date.parse(n.publishedAt)
      return Number.isNaN(t) || now - t <= MAX_AGE_MS
    })
    .sort(
      (a, b) =>
        (Date.parse(b.publishedAt) || 0) - (Date.parse(a.publishedAt) || 0)
    )
  return { seenIds: seen, toShow }
}

export function addSeen(seen, ids) {
  const set = new Set(seen || [])
  ids.forEach((id) => set.add(String(id)))
  return [...set]
}

// A push that announces news: backend sends data.type = BROADCAST; Android
// also carries the channel/category id "broadcasts".
export function isBroadcastPush(data) {
  return data?.type === 'BROADCAST' || data?.category === 'broadcasts'
}
