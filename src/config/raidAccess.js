import { isNative } from '../utils/geo'

// Who may see the boss raid at all (App Store review).
//
// RAID_APP_ACCESS_GATE = false (now): no gate on any platform. The
// /v1/raid/latest answer is used as is - chip, raid screen, Join / Fight /
// Not registered states, defeat popup, reward picker - in the Android / iOS
// apps exactly as on the web.
//
// RAID_APP_ACCESS_GATE = true (store review builds): web is unchanged, and the
// Android / iOS apps show the raid ONLY to a player the backend says has
// already entered: a boolean on the answer - `entered` (or `eligible`) - or
// `iAmRegistered === true`. Anything else - the field missing, false, null, a
// string - means NOTHING of the raid exists in the app: no chip, screen, popup,
// socket topic, teaser or "locked" message.
//
// This is the ONE place that decision is made. The raid store runs every
// server answer through gateRaid(), so every raid surface downstream simply
// sees "no raid". The apps never take a raid payment either way (see
// raidPaymentUiAllowed).
//
// Set to true before submitting a build to App Store / Google Play review.
export const RAID_APP_ACCESS_GATE = false

export const RAID_ACCESS_FIELDS = Object.freeze(['entered', 'eligible'])

export function raidAccessGranted(
  raid,
  native = isNative,
  gate = RAID_APP_ACCESS_GATE
) {
  if (!raid) return false
  if (!gate || !native) return true
  return (
    RAID_ACCESS_FIELDS.some((f) => raid[f] === true) ||
    raid.iAmRegistered === true
  )
}

// The raid as the app is allowed to know it: itself, or null.
export function gateRaid(raid, native = isNative, gate = RAID_APP_ACCESS_GATE) {
  return raidAccessGranted(raid, native, gate) ? raid : null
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
