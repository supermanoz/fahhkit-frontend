import { useEffect, useSyncExternalStore } from 'react'
import {
  getMedalShowcase,
  getOwnedStoreItems,
  saveMedalShowcase,
} from '../api/store'
import { getUser } from '../api/client'
import { isAppActive, onAppActivityChange } from '../utils/appActivity'
import { getMedalArt, sortMedalsDefault } from './getMedalArt'

// My medals: everything I own (category MEDAL) plus the saved showcase, and
// the list actually shown (`shown`). Cached in memory; re-read on app resume
// once older than STALE_MS, and on demand (refreshMyMedals) e.g. after a
// season ends.

export const SHOWCASE_MAX = 5
export const DEFAULT_SHOWN = 3
const STALE_MS = 3 * 60_000

let state = {
  loaded: false,
  loading: false,
  error: null,
  at: 0,
  owned: [], // UserStoreItemResponse[] (MEDAL only)
  savedIds: [], // saved showcase, storeItem ids in order
  shown: [], // what the shelf displays
}
const listeners = new Set()
const set = (patch) => {
  state = { ...state, ...patch }
  state.shown = computeShown(state.owned, state.savedIds)
  listeners.forEach((fn) => fn())
}

const storeIdOf = (o) => o?.storeItem?.id ?? o?.id

export function computeShown(owned, savedIds) {
  const byId = new Map(owned.map((o) => [storeIdOf(o), o]))
  const saved = savedIds.map((id) => byId.get(id)).filter(Boolean)
  if (saved.length) return saved.slice(0, SHOWCASE_MAX)
  // Never saved (or cleared): the top season awards, as the server picks them
  // for other players' profiles.
  const awards = owned.filter((o) => getMedalArt(o).rank != null)
  return sortMedalsDefault(awards).slice(0, DEFAULT_SHOWN)
}

// Sort helper works on either shape (getMedalArt unwraps storeItem).
let inflight = null
export function refreshMyMedals() {
  if (inflight) return inflight
  set({ loading: true })
  inflight = Promise.all([
    getOwnedStoreItems(),
    getMedalShowcase().catch((e) => {
      // Showcase failing must not hide the medals themselves.
      if (e?.status === 404) return []
      throw e
    }),
  ])
    .then(([ownedAll, showcase]) => {
      const owned = (Array.isArray(ownedAll) ? ownedAll : []).filter(
        (o) => o?.storeItem?.category === 'MEDAL'
      )
      const list = Array.isArray(showcase) ? showcase : (showcase?.items ?? [])
      set({
        loaded: true,
        loading: false,
        error: null,
        at: Date.now(),
        owned,
        savedIds: list.map(storeIdOf).filter((id) => id != null),
      })
      rememberShowcase(getUser()?.id, state.shown)
    })
    .catch((error) => set({ loading: false, error, loaded: state.loaded }))
    .finally(() => {
      inflight = null
    })
  return inflight
}

export async function saveMyShowcase(ids) {
  await saveMedalShowcase(ids)
  set({ savedIds: ids, at: Date.now() })
  rememberShowcase(getUser()?.id, state.shown)
}

export function resetMyMedals() {
  state = { ...state, loaded: false, at: 0, owned: [], savedIds: [], shown: [] }
  listeners.forEach((fn) => fn())
}

const subscribe = (fn) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function useMyMedals() {
  const s = useSyncExternalStore(
    subscribe,
    () => state,
    () => state
  )
  useEffect(() => {
    if (Date.now() - state.at > STALE_MS) refreshMyMedals()
  }, [])
  return s
}

onAppActivityChange(() => {
  if (isAppActive() && state.loaded && Date.now() - state.at > STALE_MS) {
    refreshMyMedals()
  }
})

// ---- other players' first showcased medal (leaderboard chip) -------------
const others = new Map() // userId -> first medal or null
const otherListeners = new Set()
export function rememberShowcase(userId, medals) {
  if (userId == null || !Array.isArray(medals)) return
  const first = medals[0] || null
  if (others.get(String(userId)) === first) return
  others.set(String(userId), first)
  otherListeners.forEach((fn) => fn())
}
export function useFirstMedal(userId, payload) {
  const incoming = payload?.showcasedMedals
  useEffect(() => {
    if (userId != null && Array.isArray(incoming))
      rememberShowcase(userId, incoming)
  }, [userId, incoming])
  return useSyncExternalStore(
    (fn) => {
      otherListeners.add(fn)
      return () => otherListeners.delete(fn)
    },
    () => (userId == null ? null : (others.get(String(userId)) ?? null)),
    () => null
  )
}
