// Pure state machine behind the in-run "You're outside the territory zone"
// notice (hooks/useZoneExitWarning.js). Zero React/DOM, unit-tested.
//
// Fed one ACCEPTED GPS fix at a time (the run tracker's own fixes - no extra
// watcher) as `signedMeters`: distance past the zone edge, negative inside
// (utils/territoryZone.js signedDistanceToZone).
//
//   * left      : ZONE_EXIT_FIXES consecutive fixes more than ZONE_EXIT_MARGIN_M
//                 past the edge. The margin is the hysteresis: GPS jitter right
//                 on the boundary never raises it, and once raised it only
//                 clears when a fix is back inside the zone - so it can't
//                 flicker at the edge either.
//   * reminder  : still outside after the notice was dismissed -> it may show
//                 again, but at most once per ZONE_REMINDER_MS.
//   * back      : a fix inside the zone clears everything ("Back in the zone").
//
// Nothing here stops, pauses or discards a run - the server only checks where
// a run STARTS, so this is purely a heads-up.

export const ZONE_EXIT_FIXES = 3
export const ZONE_EXIT_MARGIN_M = 150
export const ZONE_REMINDER_MS = 2 * 60 * 1000

export const ZONE_EVENT = Object.freeze({
  LEFT: 'left',
  REMIND: 'remind',
  BACK: 'back',
})

export const initialZoneExit = Object.freeze({
  outside: false,
  streak: 0,
  visible: false, // the notice is on screen
  lastShownAt: 0,
})

// -> { state, event } (event is null when nothing user-visible happened).
export function stepZoneExit(state, { signedMeters, now }) {
  if (!Number.isFinite(signedMeters)) return { state, event: null }

  if (!state.outside) {
    const streak = signedMeters > ZONE_EXIT_MARGIN_M ? state.streak + 1 : 0
    if (streak >= ZONE_EXIT_FIXES) {
      return {
        state: { outside: true, streak, visible: true, lastShownAt: now },
        event: ZONE_EVENT.LEFT,
      }
    }
    return {
      state: streak === state.streak ? state : { ...state, streak },
      event: null,
    }
  }

  if (signedMeters <= 0) {
    return { state: initialZoneExit, event: ZONE_EVENT.BACK }
  }
  if (!state.visible && now - state.lastShownAt >= ZONE_REMINDER_MS) {
    return {
      state: { ...state, visible: true, lastShownAt: now },
      event: ZONE_EVENT.REMIND,
    }
  }
  return { state, event: null }
}

export function dismissZoneExit(state) {
  return state.visible ? { ...state, visible: false } : state
}
