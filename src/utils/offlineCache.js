// Last-known server data, kept on the phone per account so the game still has
// something true-as-of-then to show with no network (territory near the
// player, owned items / equipped hero, shields, leaderboards).
//
//   fetchWithCache(name, fetcher, group = name)  -> the live answer (and remembers it); when
//     the request never reached the server (status 0) it returns the
//     remembered answer instead and flags `group` as stale with its age.
//     Any real HTTP error (4xx/5xx) is still thrown - an old copy is only
//     ever a stand-in for "no connection", never for "the server said no".
//   getStaleAt(group) / useStaleAt(group) -> when the shown copy was saved, or
//     null when what is on screen came from the server just now.
//
// Display only: nothing read from here is ever used to claim, buy or spend.
import { useSyncExternalStore } from 'react'
import { getUser } from '../api/client'

const PREFIX = 'fahhkit_oc_'
// A cached payload bigger than this is not worth the localStorage quota.
const MAX_BYTES = 400_000

const staleAt = new Map() // name -> epoch ms of the copy being shown
const listeners = new Set()
let version = 0
function notify() {
  version += 1
  listeners.forEach((fn) => fn())
}

const keyOf = (name, userId = getUser()?.id) =>
  userId ? `${PREFIX}${userId}_${name}` : null

export function readCached(name, userId) {
  const key = keyOf(name, userId)
  if (!key) return null
  try {
    const raw = localStorage.getItem(key)
    const parsed = raw ? JSON.parse(raw) : null
    return parsed && typeof parsed.at === 'number' ? parsed : null
  } catch {
    return null
  }
}

export function writeCached(name, data, now = Date.now(), userId) {
  const key = keyOf(name, userId)
  if (!key || data === undefined) return
  try {
    const raw = JSON.stringify({ at: now, data })
    if (raw.length > MAX_BYTES) return
    localStorage.setItem(key, raw)
  } catch {
    // Quota / private mode: the cache is a nicety.
  }
}

export function removeCached(name, userId) {
  const key = keyOf(name, userId)
  if (!key) return
  try {
    localStorage.removeItem(key)
  } catch {
    // nothing to do
  }
}

function markFresh(name) {
  if (staleAt.delete(name)) notify()
}
function markStale(name, at) {
  if (staleAt.get(name) === at) return
  staleAt.set(name, at)
  notify()
}

export function getStaleAt(name) {
  return staleAt.get(name) ?? null
}
export function subscribeStale(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
// Oldest "last updated" among the given names that are currently stale.
export function getOldestStaleAt(names) {
  let oldest = null
  for (const n of names) {
    const at = staleAt.get(n)
    if (at != null && (oldest == null || at < oldest)) oldest = at
  }
  return oldest
}
export function useStaleAt(name) {
  return useSyncExternalStore(
    subscribeStale,
    () => getStaleAt(name),
    () => null
  )
}
export function useOldestStaleAt(names) {
  // `version` changes on every stale/fresh flip, which re-runs the selector.
  useSyncExternalStore(
    subscribeStale,
    () => version,
    () => 0
  )
  return getOldestStaleAt(names)
}

const isNoConnection = (err) => err && err.status === 0

// What the player sees as "one thing" going stale / fresh together.
export function groupOf(name) {
  if (/^lb_(ind|top_ind|top_local)/.test(name)) return 'lb_ind'
  if (/^lb_(club|top_clubs|top_national)/.test(name)) return 'lb_club'
  if (name.startsWith('my_parcels')) return 'parcels'
  if (name === 'owned_items') return 'items'
  if (name.startsWith('shield_')) return 'shield'
  return name
}

export async function fetchWithCache(name, fetcher, group = groupOf(name)) {
  try {
    const data = await fetcher()
    writeCached(name, data)
    markFresh(group)
    return data
  } catch (err) {
    if (!isNoConnection(err)) throw err
    const hit = readCached(name)
    if (!hit) throw err
    markStale(group, hit.at)
    return hit.data
  }
}

// Territory is asked for around wherever the player stands. Offline, the most
// recently saved area that covers the spot is shown (a handful are kept).
const NEAR_INDEX = 'near_index'
const NEAR_KEEP = 6
const NEAR_MAX_KM = 3

const nearName = (i) => `near_${i}`

function kmBetween(a, b) {
  const R = 6371
  const rad = (d) => (d * Math.PI) / 180
  const dLat = rad(b.lat - a.lat)
  const dLng = rad(b.lng - a.lng)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

export async function fetchNearWithCache(lat, lng, fetcher) {
  const here = { lat, lng }
  const index = () => readCached(NEAR_INDEX)?.data ?? []
  try {
    const data = await fetcher()
    // Same spot -> reuse its slot; else a free slot; else evict the oldest.
    const kept = index()
    const same = kept.find((e) => kmBetween(e, here) <= 0.15)
    const list = kept.filter((e) => e !== same)
    let slot = same?.slot
    if (slot == null) {
      if (list.length >= NEAR_KEEP) slot = list.shift().slot
      else {
        const used = new Set(list.map((e) => e.slot))
        slot = [...Array(NEAR_KEEP).keys()].find((i) => !used.has(i))
      }
    }
    writeCached(nearName(slot), data)
    writeCached(NEAR_INDEX, [...list, { lat, lng, slot }])
    markFresh('near')
    return data
  } catch (err) {
    if (!isNoConnection(err)) throw err
    const best = index()
      .map((e) => ({ e, km: kmBetween(e, here) }))
      .filter((x) => x.km <= NEAR_MAX_KM)
      .sort((a, b) => a.km - b.km)[0]
    const hit = best ? readCached(nearName(best.e.slot)) : null
    if (!hit) throw err
    markStale('near', hit.at)
    return hit.data
  }
}

// Sign-out: this account's saved copies go with it.
export function clearOfflineCache() {
  staleAt.clear()
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith(PREFIX))
      .forEach((k) => localStorage.removeItem(k))
  } catch {
    // nothing to do
  }
  notify()
}

export function __resetOfflineCacheForTests() {
  staleAt.clear()
  listeners.clear()
  version = 0
}
