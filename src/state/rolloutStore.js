import { useSyncExternalStore } from 'react'
import {
  initialRolloutState,
  rolloutStatusReducer,
} from '../utils/rolloutStatusState'

// THE one place the "is the game rolled out where the player is?" answer
// lives, so every screen and every entry point to Territory Capture reads the
// same thing (see utils/territoryAvailability.js's isTerritoryAvailable).
// useRolloutStatus.js feeds it; nothing else writes to it.
//
// It is in-memory only, on purpose: the answer is per app open (a fresh launch
// asks the server again - that is how "already requested" survives a restart,
// the server remembers it, not the device) and `dismissed` ("popup already
// shown this app open") resets the same way.
//
// `meta` is the cache bookkeeping: when the last check ran, where, for whom -
// so a remounted game page can reuse a recent answer instead of re-asking.

let snapshot = { state: initialRolloutState, meta: emptyMeta() }
const listeners = new Set()

function emptyMeta() {
  return { userId: null, at: 0, lat: null, lng: null }
}

function emit() {
  listeners.forEach((l) => l())
}

export function getRolloutMeta() {
  return snapshot.meta
}

export function getRolloutState() {
  return snapshot.state
}

export function subscribeRollout(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function dispatchRollout(action) {
  const next = rolloutStatusReducer(snapshot.state, action)
  if (next === snapshot.state) return
  snapshot = { ...snapshot, state: next }
  emit()
}

// Remember where/when/for-whom the last check ran (the TTL + "moved to another
// city" cache). Does not notify: nothing renders from it.
export function setRolloutMeta(patch) {
  snapshot = { ...snapshot, meta: { ...snapshot.meta, ...patch } }
}

// A different player signed in (or the session ended): nothing carries over.
// `silent` is for use while rendering (no listener may be notified then).
export function resetRollout(userId = null, { silent = false } = {}) {
  snapshot = { state: initialRolloutState, meta: { ...emptyMeta(), userId } }
  if (!silent) emit()
}

export function useRolloutState() {
  return useSyncExternalStore(
    subscribeRollout,
    getRolloutState,
    getRolloutState
  )
}
