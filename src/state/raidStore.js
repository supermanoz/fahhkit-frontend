import {
  getCurrentRaid,
  getEvent,
  getLatestRaid,
  getMyRaidChoices,
} from '../api/raid'
import { getRunScore } from '../api/runs'
import {
  confirmPending,
  dropPending,
  listPending,
  reconcilePending,
} from '../utils/raidPending'
import {
  mergeLiveRaid,
  nepalDayKey,
  raidDamageOf,
  serverMs,
} from '../utils/raidState'
import { raidPhase } from '../utils/raidVisibility'
import { gateRaid } from '../config/raidAccess'
import { syncAttackFromHistory } from '../utils/raidAttackHistory'

// THE one place the boss raid lives, so the chip, the raid screen, the fight
// view and the popups all read the same thing. hooks/useRaid.js feeds it; the
// live socket push merges into it; nothing else writes to it.
//
// Cached per account on the phone, so an app start (or a failed read) keeps the
// last known state. What may be SHOWN is decided by utils/raidVisibility.js.
//   raid    the open raid, or the last one that closed (may be long over)
//   claim   a raid with a reward still waiting to be claimed, or null
//   loaded  an answer (server or cache) is held
//   userId  whose it is - a different account never sees it

const EMPTY = Object.freeze({
  raid: null,
  claim: null,
  loaded: false,
  userId: null,
  fetchedAt: 0,
})

export const DEFEAT_REFETCH_MS = 3000
const cacheKey = (userId) => `fahhkit:raid-state:${userId}`

let snapshot = EMPTY
let seq = 0
const listeners = new Set()

function emit() {
  listeners.forEach((l) => l())
}

function publish(next) {
  snapshot = next
  try {
    const key = cacheKey(next.userId)
    if (next.raid || next.claim) {
      localStorage.setItem(
        key,
        JSON.stringify({ raid: next.raid, claim: next.claim })
      )
    } else if (localStorage.getItem(key) !== null) {
      localStorage.removeItem(key)
    }
  } catch {
    // Storage full / blocked: memory still holds it.
  }
  emit()
}

export function getRaidSnapshot() {
  return snapshot
}

export function subscribeRaid(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function hydrate(userId) {
  if (snapshot.userId === userId) return
  try {
    const held = JSON.parse(localStorage.getItem(cacheKey(userId)))
    if (!held) return
    snapshot = {
      raid: gateRaid(held.raid ?? null),
      claim: gateRaid(held.claim ?? null),
      loaded: true,
      userId,
      fetchedAt: 0,
    }
    emit()
  } catch {
    // Unreadable cache: wait for the server.
  }
}

// undefined = the read failed (keep what we hold); null = "none".
const answer = (result) =>
  result.status === 'fulfilled' ? gateRaid(result.value || null) : undefined

// `attackedToday` is only true for the day it was read (utils/raidState.js).
const stamp = (raid) =>
  raid && typeof raid.attackedToday === 'boolean'
    ? { ...raid, attackedDay: nepalDayKey() }
    : raid

const sameRaid = (a, b) => Boolean(a && b && a.eventId === b.eventId)

const closedMs = (raid) =>
  serverMs(raid?.defeated ? raid.defeatedAt : raid?.endsAt) || 0

// The event holds what /latest does not: when the boss fell, when the window
// closed, and whether the raid was called off.
async function settle(raid) {
  try {
    const event = await getEvent(raid.eventId)
    if (event?.status === 'CANCELLED' || event?.status === 'DRAFT') return null
    const known = {
      ...raid,
      defeated: Boolean(raid.defeated || event?.raidDefeatedAt),
      defeatedAt: event?.raidDefeatedAt ?? raid.defeatedAt,
      endsAt: event?.raidEndsAt ?? raid.endsAt,
    }
    // Once closed, its times are final: no need to read the event again.
    return { ...known, settled: raidPhase(known) !== 'open' }
  } catch (e) {
    return e?.errorCode === 'EVENT_NON_EXISTENT' ? null : raid
  }
}

// `current` and `latest` as answer() gives them; `held` is what we had.
async function nextRaid(current, latest, held) {
  const merge = (raid) =>
    sameRaid(raid, held) ? { ...held, ...raid } : { ...raid }
  if (current) {
    const base = sameRaid(latest, current) ? merge(latest) : {}
    return stamp({ ...merge(current), ...base, ...current })
  }
  // /current unreadable: only refresh what we hold. A raid is never opened on
  // /latest's word, but a finished one may be shown from it.
  if (current === undefined) {
    if (sameRaid(latest, held)) return stamp(merge(latest))
    if (held) return held
  }
  let closed = null
  if (latest && raidPhase(latest) !== 'open') closed = stamp(merge(latest))
  if (closed?.defeated && !closed.defeatedAt) closed = await settle(closed)
  // The raid we held is no longer open and /latest is not about it.
  if (current === null && held && !sameRaid(latest, held)) {
    const gone = held.settled ? held : await settle(held)
    if (gone && closedMs(gone) >= closedMs(closed)) return gone
  }
  if (closed) return closed
  return sameRaid(latest, held) ? stamp(merge(latest)) : null
}

// Is a reward still waiting? /latest only speaks for one recent raid, so an
// older claim is checked with its own choices.
async function nextClaim(latest, raid, held) {
  if (latest?.hasPendingRewardChoice) {
    return sameRaid(latest, raid) ? raid : latest
  }
  if (!held || latest === undefined) return held
  if (sameRaid(latest, held)) return null
  try {
    const choices = await getMyRaidChoices(held.eventId)
    return Array.isArray(choices) && choices.length === 0 ? null : held
  } catch (e) {
    return e?.errorCode === 'RAID_ENTRY_REQUIRED' ? null : held
  }
}

// Exact damage for runs uploaded but not scored when they were last looked at.
async function syncPendingScores(userId) {
  for (const entry of listPending(userId)) {
    if (!entry.runId || entry.confirmedAt) continue
    try {
      const score = await getRunScore(entry.runId)
      if (score?.status === 'FAILED') dropPending(userId, entry.id)
      else if (score?.status === 'READY' && score.breakdown) {
        confirmPending(userId, entry.runId, raidDamageOf(score.breakdown))
      }
    } catch {
      // Next read asks again.
    }
  }
}

// Ask the server. Resolves the OPEN raid (or null). Never throws: a failed
// read keeps what we already hold. A slower, older answer can never overwrite a
// newer one, and an answer for a signed-out / switched account is dropped.
// `fresh`: skip request sharing (the Fight tap needs THIS moment's answer).
export async function refreshRaid(
  userId,
  { fresh = false, history = false } = {}
) {
  if (!userId) return null
  const mine = ++seq
  hydrate(userId)
  const held = () => (snapshot.userId === userId ? snapshot : EMPTY)
  const openOf = (raid) => (raidPhase(raid) === 'open' ? raid : null)
  const [c, l] = await Promise.allSettled([
    getCurrentRaid({ fresh }),
    getLatestRaid({ fresh }),
  ])
  const current = answer(c)
  const latest = answer(l)
  if (current === undefined && latest === undefined) {
    return openOf(held().raid)
  }
  let raid = await nextRaid(current, latest, held().raid)
  const claim = await nextClaim(latest, raid, held().claim)
  if (mine !== seq) return openOf(held().raid)
  if (!claim && raid?.hasPendingRewardChoice) {
    raid = { ...raid, hasPendingRewardChoice: false }
  }
  publish({ raid, claim, loaded: true, userId, fetchedAt: Date.now() })
  reconcilePending(userId, raid)
  syncPendingScores(userId)
  // /current's word that it is open, not the phone clock's.
  const open = current ? raid : current === null ? null : openOf(raid)
  // Opening the raid screen / coming back to the app: if the server does not
  // say whether today's attack was made, ask the run history (another phone,
  // a reinstall) - see utils/raidAttackHistory.js.
  if (history && open && typeof open.attackedToday !== 'boolean') {
    syncAttackFromHistory(userId, open)
  }
  return open
}

// A push on /all/raid/{eventId}. Ignored when it is for another raid.
export function applyLiveRaid(live) {
  const raid = snapshot.raid
  if (!raid || !live) return
  if (live.eventId != null && live.eventId !== raid.eventId) return
  const next = mergeLiveRaid(raid, live)
  if (next === raid) return
  publish({ ...snapshot, raid: next })
  reconcilePending(snapshot.userId, next)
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
