// Players the signed-in user has blocked (App Store guideline 1.2: user
// generated content needs a way to block abusive users).
//
// The block is applied ON THIS DEVICE the moment the player taps Block - chat
// messages from a blocked player are hidden - so it works even before / without
// the server. api/ugc.js additionally tells the server (best effort) so the
// block can follow the account and the server can stop sending their content.
//
// Stored per account under its own key (NOT a fahhkit_oc_ / session key), so
// logging out does not silently un-block anyone.
import { useSyncExternalStore } from 'react'
import { getUser } from '../api/client'

const PREFIX = 'rc_blocked_'

function ownerKey() {
  const u = getUser()
  const id = u?.id ?? u?.userId
  return `${PREFIX}${id ?? 'anon'}`
}

const listeners = new Set()
let cache = { key: null, raw: null, map: {} }

function read() {
  const key = ownerKey()
  let raw = null
  try {
    raw = localStorage.getItem(key)
  } catch {
    // storage unavailable
  }
  if (cache.key === key && cache.raw === raw) return cache.map
  let map = {}
  try {
    const parsed = raw ? JSON.parse(raw) : {}
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      map = parsed
    }
  } catch {
    map = {}
  }
  cache = { key, raw, map }
  return map
}

function write(map) {
  try {
    localStorage.setItem(ownerKey(), JSON.stringify(map))
  } catch {
    // storage unavailable - the block lasts until the page reloads
    cache = { key: ownerKey(), raw: null, map }
  }
  listeners.forEach((l) => l())
}

// { [userId]: { name, at } }
export function getBlockedMap() {
  return read()
}

export function isBlocked(userId) {
  return userId != null && String(userId) in read()
}

// `pending`: the server has not confirmed this block yet (offline / failed),
// so syncBlockedUsers() sends it again instead of dropping it.
export function blockLocally(userId, name = '', { pending = true } = {}) {
  if (userId == null) return
  write({
    ...read(),
    [String(userId)]: { name: String(name || ''), at: Date.now(), pending },
  })
}

export function markBlockSynced(userId) {
  const cur = read()[String(userId)]
  if (!cur || !cur.pending) return
  write({ ...read(), [String(userId)]: { ...cur, pending: false } })
}

export function unblockLocally(userId) {
  const next = { ...read() }
  delete next[String(userId)]
  write(next)
}

// The server's list is the truth for confirmed blocks; blocks it has not seen
// yet (pending) are kept so they can be re-sent. -> the pending ids.
export function applyServerBlocks(rows) {
  const local = read()
  const next = {}
  for (const r of rows) {
    const id = String(r.userId)
    next[id] = {
      name: r.name || local[id]?.name || '',
      at: local[id]?.at ?? Date.now(),
      pending: false,
    }
  }
  const pendingIds = []
  for (const [id, v] of Object.entries(local)) {
    if (v?.pending && !(id in next)) {
      next[id] = v
      pendingIds.push(id)
    }
  }
  write(next)
  return pendingIds
}

function subscribe(cb) {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

// Re-renders when the block list changes. The snapshot is the cached object,
// so it is referentially stable between changes.
export function useBlockedMap() {
  return useSyncExternalStore(subscribe, read, read)
}

export function useIsBlocked(userId) {
  const map = useBlockedMap()
  return userId != null && String(userId) in map
}

// Rows (leaderboard entries, club members) of players who are not blocked.
export function withoutBlockedPlayers(rows, map, key = 'userId') {
  if (!map || Object.keys(map).length === 0 || !Array.isArray(rows)) return rows
  return rows.filter((r) => !(String(r?.[key]) in map))
}

// Messages not written by a blocked player.
export function withoutBlocked(messages, map) {
  if (!map || Object.keys(map).length === 0) return messages
  return messages.filter((m) => !(String(m.senderId) in map))
}
