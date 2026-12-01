import { PHASE } from './rolloutStatusState'
import { getRolloutState } from '../state/rolloutStore'

// What a blocked tap on Territory Capture says (toast).
export const TERRITORY_LOCKED_MESSAGE = 'Territory not rolled out yet'

// THE single answer to "may the player use Territory Capture right now?".
// Every way into it - the Play menu's Conquer button, the idle nudge, the
// territory popup's Run button, "Run this route", retry-from-GPS-error and any
// future deep link / map shortcut - must go through this (GamePage.jsx's
// requireTerritory), so no path can get around the lock.
//
// FAILS OPEN: only a successful status answer of "not rolled out" returns
// false. Unknown (not checked yet, offline, location denied, 404...) is
// available - the game is never blocked on a failed check.
//
// `state` defaults to the shared store's current state, so non-React code
// (deep-link handlers) can call it with no arguments; React callers pass the
// state they already subscribed to so they re-render when it changes.
export function isTerritoryAvailable(state = getRolloutState()) {
  return !(
    state.phase === PHASE.NEEDS_REQUEST ||
    state.phase === PHASE.ALREADY_REQUESTED
  )
}
