import { useEffect, useSyncExternalStore } from 'react'
import { resolveFileUrl } from '../api/client'
import { getClubById } from '../api/club'

// Session memory of club emblem URLs, so a freshly uploaded emblem shows on
// every shield (leaderboards, war, profile, club lists...) without refetching
// any of those lists. Two kinds of writes:
//  - harvest (any club payload a screen already has): latest seen wins, but
//    never over an upload from this session;
//  - upload (force): the server's answer after upload-emblem; sticks for the
//    session.
// Keyed by club id and by lower-cased name (war and profile payloads only
// carry the name).
// War payloads carry club ids but no emblemUrl, so those screens also ask for
// the club itself (ensureClubEmblem), at most once per TTL per club.

const LOOKUP_TTL_MS = 5 * 60 * 1000
const LOOKUP_RETRY_MS = 30 * 1000 // after a failed lookup

const lookups = new Map() // id -> time before which not to ask again
const inFlight = new Set()
const byId = new Map() // id -> { url, source, forced }
const byName = new Map()
const listeners = new Set()
let version = 0

const nameKey = (name) =>
  typeof name === 'string' && name.trim() ? name.trim().toLowerCase() : null

function put(map, key, url, force) {
  if (key == null) return false
  const cur = map.get(key)
  if (cur?.forced && !force) return false
  if (cur?.source === url && !force) return false
  // An upload that kept the same URL would still show the cached old image.
  const shown =
    force && cur?.source === url
      ? `${url}${url.includes('?') ? '&' : '?'}v=${Date.now()}`
      : url
  map.set(key, { url: shown, source: url, forced: force })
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

// Asks the server for a club's emblem, unless asked recently or being asked now.
// Failures are silent: the badge keeps what it has (or the generated shield).
export function ensureClubEmblem(clubId) {
  if (clubId == null || inFlight.has(clubId)) return
  if (Date.now() < (lookups.get(clubId) ?? 0)) return
  inFlight.add(clubId)
  getClubById(clubId)
    .then((club) => {
      lookups.set(clubId, Date.now() + LOOKUP_TTL_MS)
      rememberClubEmblem({
        clubId,
        name: club?.name,
        emblemUrl: club?.emblemUrl,
      })
    })
    .catch(() => lookups.set(clubId, Date.now() + LOOKUP_RETRY_MS))
    .finally(() => inFlight.delete(clubId))
}

export function resetClubEmblems() {
  lookups.clear()
  inFlight.clear()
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
// one (an upload from this session). `lookup` fetches the club when the payload
// has no emblem of its own.
export function useClubEmblem({ clubId, name, emblemUrl, lookup = false }) {
  useSyncExternalStore(subscribe, () => version)
  useEffect(() => {
    rememberClubEmblem({ clubId, name, emblemUrl })
  }, [clubId, name, emblemUrl])
  // No deps: a screen that stays open re-checks the TTL as it re-renders.
  useEffect(() => {
    if (lookup && !emblemUrl) ensureClubEmblem(clubId)
  })
  return resolveFileUrl(clubEmblemFor({ clubId, name }) ?? emblemUrl ?? null)
}
