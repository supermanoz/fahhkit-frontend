import { useSyncExternalStore } from 'react'

// "This player attacked the raid boss on <local day>": a tiny record kept in
// localStorage per user + raid, so the app still knows after the run has been
// uploaded and its outbox record cleaned up (or after the run was sent from
// another phone). It is written when a raid run is saved, when it finishes
// uploading, and when the server says the attack already counted; NEVER
// deleted when an outbox record goes away. It only ever blocks on its own day:
// yesterday's marker is inert and is swept after 8 days.
//
//   key   fahhkit:raid-attack:<userId>:<eventId>
//   value { day: 'YYYY-MM-DD' (local date of the run's startedAt), at: <ms> }

const PREFIX = 'fahhkit:raid-attack:'
export const MARKER_MAX_AGE_DAYS = 8

const keyOf = (userId, eventId) => `${PREFIX}${userId}:${eventId}`
const pad = (n) => String(n).padStart(2, '0')

// 'YYYY-MM-DD' for the local date of `ms`.
export function isoLocalDay(ms = Date.now()) {
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

// Local day of a run start (ISO string / Date / ms), or null if unreadable.
export function dayOfStart(startedAt) {
  if (startedAt == null) return null
  const t = new Date(startedAt).getTime()
  return Number.isFinite(t) ? isoLocalDay(t) : null
}

const listeners = new Set()
const emit = () => listeners.forEach((l) => l())

function parse(raw) {
  if (!raw) return null
  try {
    const v = JSON.parse(raw)
    return v && typeof v.day === 'string' ? v : null
  } catch {
    return null
  }
}

export function readAttackMarker(userId, eventId) {
  if (!userId || !eventId) return null
  try {
    return parse(localStorage.getItem(keyOf(userId, eventId)))
  } catch {
    return null
  }
}

// Write (or move forward) the marker. An older day never replaces a newer one.
export function noteRaidAttack(userId, eventId, startedAt, at = Date.now()) {
  const day = dayOfStart(startedAt)
  if (!userId || !eventId || !day) return false
  const current = readAttackMarker(userId, eventId)
  if (current && current.day > day) return false
  try {
    localStorage.setItem(keyOf(userId, eventId), JSON.stringify({ day, at }))
  } catch {
    // Storage full / blocked: the outbox and the server still say it.
    return false
  }
  emit()
  return true
}

// Forget it. ONLY for a run the server refused before saving (the attack was
// not spent) - never as outbox clean-up.
export function clearRaidAttack(userId, eventId) {
  if (!userId || !eventId) return
  try {
    localStorage.removeItem(keyOf(userId, eventId))
  } catch {
    // ignore
  }
  emit()
}

// Does the marker say "attacked today"?
export function attackMarkerBlocks(marker, now = Date.now()) {
  return Boolean(marker) && marker.day === isoLocalDay(now)
}

// Sweep this user's markers older than 8 days (a marker only ever means
// something on its own day, so by then the raid is long over for it).
export function pruneAttackMarkers(userId, now = Date.now()) {
  if (!userId) return 0
  let removed = 0
  try {
    const cutoff = isoLocalDay(now - MARKER_MAX_AGE_DAYS * 24 * 3600 * 1000)
    const mine = `${PREFIX}${userId}:`
    const stale = []
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i)
      if (!k || !k.startsWith(mine)) continue
      const m = parse(localStorage.getItem(k))
      if (!m || m.day < cutoff) stale.push(k)
    }
    stale.forEach((k) => {
      localStorage.removeItem(k)
      removed += 1
    })
  } catch {
    // ignore
  }
  if (removed) emit()
  return removed
}

// React: the marker for one raid, re-read when it changes.
const cache = new Map()
function snapshotFor(userId, eventId) {
  if (!userId || !eventId) return null
  let raw = null
  try {
    raw = localStorage.getItem(keyOf(userId, eventId))
  } catch {
    return null
  }
  const hit = cache.get(keyOf(userId, eventId))
  if (hit && hit.raw === raw) return hit.value
  const value = parse(raw)
  cache.set(keyOf(userId, eventId), { raw, value })
  return value
}
const subscribe = (l) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
export function useAttackMarker(userId, eventId) {
  return useSyncExternalStore(subscribe, () => snapshotFor(userId, eventId))
}
