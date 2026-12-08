import { useEffect, useSyncExternalStore } from 'react'
import { fetchTerritoryZones, normalizeZones } from '../api/territoryZones'
import { getToken } from '../api/client'
import { onAppActivityChange } from '../utils/appActivity'

// The rolled-out zone list (GET /v1/territory/rollout/zones), cached.
//   * Fetched on app start and when the map opens, at most every
//     ZONES_REFRESH_MS (a failed attempt may retry after ZONES_RETRY_MS, so an
//     offline start doesn't leave the overlay off for five minutes).
//   * Stored with its ETag (localStorage) and re-asked with If-None-Match: a
//     304 keeps the cached zones - and the SAME object, so the overlay that
//     is built from it is not rebuilt.
//   * A failed request keeps the cached zones. With none ever loaded, `zones`
//     stays null and nothing is drawn (never a world-wide gray).

export const ZONES_REFRESH_MS = 5 * 60 * 1000
export const ZONES_RETRY_MS = 60 * 1000
const STORAGE_KEY = 'fahhkit_territory_zones_v1'

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')
    const zones = normalizeZones(raw?.zones)
    if (zones) return { zones, etag: raw.etag ?? null }
  } catch {
    // Unreadable cache = no cache.
  }
  return { zones: null, etag: null }
}

function save(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    // Storage full/blocked: the in-memory copy still works this session.
  }
}

let state = load()
let nextAllowedAt = 0
let inFlight = null
const listeners = new Set()

export function getZones() {
  return state.zones
}

export function subscribeZones(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// -> 'updated' | 'unchanged' | 'failed' | 'skipped'
export function refreshZones({ force = false, now = Date.now() } = {}) {
  if (!getToken()) return Promise.resolve('skipped')
  if (inFlight) return inFlight
  if (!force && now < nextAllowedAt) return Promise.resolve('skipped')
  nextAllowedAt = now + ZONES_REFRESH_MS
  // Only ask "has it changed?" about a copy we actually hold.
  const etag = state.zones ? state.etag : null
  inFlight = fetchTerritoryZones(etag)
    .then((res) => {
      if (res.notModified) {
        if (res.etag && res.etag !== state.etag) {
          state = { ...state, etag: res.etag }
          save(state)
        }
        return 'unchanged'
      }
      state = { zones: res.zones, etag: res.etag }
      save(state)
      listeners.forEach((l) => l())
      return 'updated'
    })
    .catch(() => {
      nextAllowedAt = now + ZONES_RETRY_MS
      return 'failed' // keep whatever is cached
    })
    .finally(() => {
      inFlight = null
    })
  return inFlight
}

// The zone list for rendering; also (re)fetches it on mount, when `enabled`
// flips on (the map opening) and whenever the app comes back to the
// foreground - each throttled by refreshZones.
export function useTerritoryZones({ enabled = true } = {}) {
  const zones = useSyncExternalStore(subscribeZones, getZones, getZones)
  useEffect(() => {
    if (enabled) refreshZones()
  }, [enabled])
  useEffect(() => {
    if (!enabled) return undefined
    return onAppActivityChange((active) => {
      if (active) refreshZones()
    })
  }, [enabled])
  return zones
}

export function __resetZonesForTests() {
  state = { zones: null, etag: null }
  nextAllowedAt = 0
  inFlight = null
  listeners.clear()
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // ignore
  }
}
