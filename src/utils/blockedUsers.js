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

export function blockLocally(userId, name = '') {
  if (userId == null) return
  write({
    ...read(),
    [String(userId)]: { name: String(name || ''), at: Date.now() },
  })
}

export function unblockLocally(userId) {
  const next = { ...read() }
  delete next[String(userId)]
  write(next)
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

// Messages not written by a blocked player.
export function withoutBlocked(messages, map) {
  if (!map || Object.keys(map).length === 0) return messages
  return messages.filter((m) => !(String(m.senderId) in map))
}
