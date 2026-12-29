import { getLatestRaid } from '../api/raid'
import { localDayKey, mergeLiveRaid } from '../utils/raidState'
import { gateRaid } from '../config/raidAccess'
import { syncAttackFromHistory } from '../utils/raidAttackHistory'

// THE one place the current boss raid lives, so the chip, the raid screen, the
// fight view and the popups all read the same thing (see utils/raidState.js
// for the rules). hooks/useRaid.js feeds it; the live socket push merges into
// it; nothing else writes to it.
//
// In memory only, on purpose: a fresh app open asks the server again.
//   raid    the /v1/raid/latest answer (null = no raid, or not loaded yet)
//   loaded  the first answer (even "no raid") has arrived
//   userId  whose answer it is - a different account never sees it

const EMPTY = Object.freeze({
  raid: null,
  loaded: false,
  userId: null,
  fetchedAt: 0,
})

export const DEFEAT_REFETCH_MS = 3000

let snapshot = EMPTY
let seq = 0
const listeners = new Set()

function emit() {
  listeners.forEach((l) => l())
}

export function getRaidSnapshot() {
  return snapshot
}

export function subscribeRaid(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// Ask the server. Resolves the raid (or null). Never throws: a failed read
// keeps what we already hold. A slower, older answer can never overwrite a
// newer one, and an answer for a signed-out / switched account is dropped.
// `fresh`: skip request sharing (the Fight tap needs THIS moment's answer).
export async function refreshRaid(
  userId,
  { fresh = false, history = false } = {}
) {
  if (!userId) return null
  const mine = ++seq
  try {
    // gateRaid: in the Android / iOS apps a raid the server has not marked
    // `entered` for this player is treated as no raid at all.
    const rawRaid = (await getLatestRaid({ fresh })) || null
    const got = gateRaid(rawRaid)
    // `attackedToday` is only true for the day it was read (see
    // utils/raidState.js isAttackedToday).
    const raid =
      got && typeof got.attackedToday === 'boolean'
        ? { ...got, attackedDay: localDayKey() }
        : got
    if (mine !== seq) return snapshot.userId === userId ? snapshot.raid : null
    snapshot = { raid, loaded: true, userId, fetchedAt: Date.now() }
    emit()
    // Opening the raid screen / coming back to the app: if the server does not
    // say whether today's attack was made, ask the run history (another phone,
    // a reinstall) - see utils/raidAttackHistory.js.
    if (history && raid && typeof raid.attackedToday !== 'boolean') {
      syncAttackFromHistory(userId, raid)
    }
    return raid
  } catch {
    return snapshot.userId === userId ? snapshot.raid : null
  }
}

// A push on /all/raid/{eventId}. Ignored when it is for another raid.
export function applyLiveRaid(live) {
  const raid = snapshot.raid
  if (!raid || !live) return
  if (live.eventId != null && live.eventId !== raid.eventId) return
  const next = mergeLiveRaid(raid, live)
  if (next === raid) return
  snapshot = { ...snapshot, raid: next }
  emit()
  // The push only says the boss fell. My damage and any reward choice need a
  // fresh read - a moment later, once the server has saved the payout.
  if (next.defeated && !raid.defeated) {
    const { userId } = snapshot
    setTimeout(() => {
      if (snapshot.userId === userId) refreshRaid(userId, { fresh: true })
    }, DEFEAT_REFETCH_MS)
  }
}

// The player was sent to pay for the raid's entry fee outside the game. The
// payment happens where this app can't see it, so coming back is the only
// moment to ask again (hooks/useRaid.js does, and takes this flag).
let paymentStarted = false
export function markRaidPaymentStarted() {
  paymentStarted = true
}
export function clearRaidPaymentStarted() {
  paymentStarted = false
}
export function takeRaidPaymentReturn() {
  const was = paymentStarted
  paymentStarted = false
  return was
}

// A different player signed in, or the session ended: nothing carries over.
export function resetRaid() {
  seq++
  paymentStarted = false
  if (snapshot === EMPTY) return
  snapshot = EMPTY
  emit()
}
