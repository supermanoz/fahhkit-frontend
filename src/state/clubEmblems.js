import { useEffect, useSyncExternalStore } from 'react'
import { resolveFileUrl } from '../api/client'

// Session memory of club emblem URLs, so a freshly uploaded emblem shows on
// every shield (leaderboards, war, profile, club lists...) without refetching
// any of those lists. Two kinds of writes:
//  - harvest (any club payload a screen already has): latest seen wins, but
//    never over an upload from this session;
//  - upload (force): the server's answer after upload-emblem; sticks for the
//    session.
// Keyed by club id and by lower-cased name (war and profile payloads only
// carry the name).

const byId = new Map() // id -> { url, forced }
const byName = new Map()
const listeners = new Set()
let version = 0

const nameKey = (name) =>
  typeof name === 'string' && name.trim() ? name.trim().toLowerCase() : null

function put(map, key, url, force) {
  if (key == null) return false
  const cur = map.get(key)
  if (cur?.url === url && (cur.forced || !force)) return false
  if (cur?.forced && !force) return false
  map.set(key, { url, forced: force })
  return true
}

export function rememberClubEmblem({ clubId, name, emblemUrl }, force = false) {
  if (!emblemUrl || typeof emblemUrl !== 'string') return
  const a = put(byId, clubId ?? null, emblemUrl, force)
  const b = put(byName, nameKey(name), emblemUrl, force)
  if (a || b) {
    version += 1
    listeners.forEach((fn) => fn())
  }
}

export function clubEmblemFor({ clubId, name } = {}) {
  return (
    (clubId != null ? byId.get(clubId)?.url : null) ??
    byName.get(nameKey(name))?.url ??
    null
  )
}

export function resetClubEmblems() {
  byId.clear()
  byName.clear()
  version += 1
  listeners.forEach((fn) => fn())
}

const subscribe = (fn) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

// The resolved image URL for a club (null = draw the generated shield).
// `emblemUrl` is what the row's own payload says; the store may know a newer
// one (an upload from this session).
export function useClubEmblem({ clubId, name, emblemUrl }) {
  useSyncExternalStore(subscribe, () => version)
  useEffect(() => {
    rememberClubEmblem({ clubId, name, emblemUrl })
  }, [clubId, name, emblemUrl])
  return resolveFileUrl(clubEmblemFor({ clubId, name }) ?? emblemUrl ?? null)
}
