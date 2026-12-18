import { isNative } from '../utils/geo'

// Who may see the boss raid at all (App Store review).
//
// Web: everyone, exactly as before.
// Android / iOS apps: ONLY a player the backend says has already entered, via a
// boolean on the /v1/raid/latest answer - `entered` (or `eligible`). Anything
// else - the field missing (backend not shipped yet), false, null, a string -
// means NOTHING of the raid exists in the app: no chip, screen, popup, socket
// topic, teaser or "locked" message. The apps also never take a raid payment
// (see raidPaymentUiAllowed).
//
// This is the ONE place that decision is made. The raid store runs every
// server answer through gateRaid(), so every raid surface downstream simply
// sees "no raid". When the backend ships the field, this starts working with
// no further frontend change.
export const RAID_ACCESS_FIELDS = Object.freeze(['entered', 'eligible'])

export function raidAccessGranted(raid, native = isNative) {
  if (!raid) return false
  if (!native) return true
  return RAID_ACCESS_FIELDS.some((f) => raid[f] === true)
}

// The raid as the app is allowed to know it: itself, or null.
export function gateRaid(raid, native = isNative) {
  return raidAccessGranted(raid, native) ? raid : null
}

// The Pay / Join / entry-fee UI and the browser payment page exist on the web
// only. The apps never show an entry fee or send the player anywhere to pay.
export function raidPaymentUiAllowed(native = isNative) {
  return !native
}

// In-app Pay (the entry-fee button, terms box and browser payment page) is OFF
// everywhere: store policy forbids steering players to outside payment. A paid
// raid the player has not registered for shows a calm "not registered" state
// instead (RaidScreen). Flip to true to bring the old Pay flow back.
export const RAID_IN_APP_PAYMENT = false
