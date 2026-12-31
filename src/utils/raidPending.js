// Boss damage from finished runs that the server's HP does not show yet.
//
// The server tallies HP about every 5 minutes, so without this the bar would
// jump back up the moment a run ends. Per run (its clientRunId):
//   value   estimated damage, replaced by the server's score once known
//   floor   set when the run uploads: the server score that must be reached
//           before the hit is certainly included (never show less than this)
// An entry goes when the server's HP reaches its floor, the run is rejected or
// scores nothing, or the total never gets there (CONFIRMED_TTL / UPLOADED_TTL).
import { useSyncExternalStore } from 'react'
import { estimateDamage } from './raidState'
import { getRaidHeroMults } from './raidHero'

// Three server sweeps after the run's own score arrived.
export const CONFIRMED_TTL_MS = 15 * 60 * 1000
export const UPLOADED_TTL_MS = 24 * 3600 * 1000
const EPSILON = 0.05

const keyOf = (userId) => `fahhkit:raid-pending:${userId}`
const listeners = new Set()
const cache = new Map()
const NONE = Object.freeze([])

export function listPending(userId) {
  if (!userId) return NONE
  let raw = null
  try {
    raw = localStorage.getItem(keyOf(userId))
  } catch {
    return NONE
  }
  const hit = cache.get(userId)
  if (hit && hit.raw === raw) return hit.value
  let value = NONE
  try {
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) value = parsed
  } catch {
    // Unreadable: nothing pending.
  }
  cache.set(userId, { raw, value })
  return value
}

function save(userId, entries) {
  try {
    if (entries.length) {
      localStorage.setItem(keyOf(userId), JSON.stringify(entries))
    } else {
      localStorage.removeItem(keyOf(userId))
    }
  } catch {
    // Storage full / blocked: the bar just shows the server's number.
  }
  listeners.forEach((l) => l())
}

const subscribe = (l) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
export function useRaidPending(userId) {
  return useSyncExternalStore(subscribe, () => listPending(userId))
}

// The server's HP as last read (state/raidStore.js keeps it on the phone).
function seenScore(userId, eventId) {
  try {
    const held = JSON.parse(
      localStorage.getItem(`fahhkit:raid-state:${userId}`)
    )
    return held?.raid?.eventId === eventId
      ? Number(held.raid.currentScore) || 0
      : null
  } catch {
    return null
  }
}

// A raid run was saved on the phone.
export function addPending(
  userId,
  { id, eventId, distanceMeters, movingSeconds }
) {
  if (!userId || !id || !eventId) return
  const entries = listPending(userId)
  if (entries.some((e) => e.id === id)) return
  const { total } = estimateDamage({
    distanceMeters,
    movingSeconds,
    ...getRaidHeroMults(),
  })
  if (!(total > 0)) return
  save(userId, [...entries, { id, eventId, value: total }])
}

// The server has the run.
export function markPendingUploaded(
  userId,
  { id, runId = null },
  now = Date.now()
) {
  const entries = listPending(userId)
  const mine = entries.find((e) => e.id === id)
  if (!mine || mine.uploadedAt) return
  const seen = seenScore(userId, mine.eventId)
  const held = Math.max(
    0,
    ...entries
      .filter((e) => e.eventId === mine.eventId)
      .map((e) => e.floor || 0)
  )
  save(
    userId,
    entries.map((e) =>
      e === mine
        ? {
            ...e,
            runId,
            uploadedAt: now,
            floor: seen == null ? null : Math.max(seen, held) + e.value,
            // "Already exists": there is no score to ask for.
            confirmedAt: runId ? null : now,
          }
        : e
    )
  )
}

export function dropPending(userId, id) {
  const entries = listPending(userId)
  if (entries.some((e) => e.id === id)) {
    save(
      userId,
      entries.filter((e) => e.id !== id)
    )
  }
}

// The run's own score arrived: its damage is now exact (0 = nothing to wait
// for). The entry stays until the raid's HP includes it.
export function confirmPending(userId, runId, damage, now = Date.now()) {
  const entries = listPending(userId)
  const mine = entries.find((e) => runId && e.runId === runId)
  // No number in this message: wait for one.
  if (!mine || damage == null) return
  if (!(damage > 0)) return dropPending(userId, mine.id)
  save(
    userId,
    entries.map((e) =>
      e === mine
        ? {
            ...e,
            value: damage,
            floor: e.floor == null ? null : e.floor + damage - e.value,
            confirmedAt: now,
          }
        : e
    )
  )
}

// A fresh server read of the raid.
export function reconcilePending(userId, raid, now = Date.now()) {
  const entries = listPending(userId)
  if (!raid || !entries.length) return
  const score = Number(raid.currentScore) || 0
  const next = []
  for (const e of entries) {
    if (e.eventId !== raid.eventId || !e.uploadedAt) {
      // A defeated boss takes no more damage.
      if (!(e.eventId === raid.eventId && raid.defeated)) next.push(e)
      continue
    }
    if (raid.defeated) continue
    if (e.floor == null) next.push({ ...e, floor: score + e.value })
    else if (score >= e.floor - EPSILON) continue
    else if (e.confirmedAt != null && now - e.confirmedAt > CONFIRMED_TTL_MS)
      continue
    else if (now - e.uploadedAt > UPLOADED_TTL_MS) continue
    else next.push(e)
  }
  if (JSON.stringify(next) !== JSON.stringify(entries)) save(userId, next)
}

// The raid as the screens should show it: HP never above what the runs still
// pending leave, plus `pendingDamage` for the "+X pending" line.
export function withPending(raid, entries) {
  if (!raid || raid.defeated) return raid
  const mine = entries.filter((e) => e.eventId === raid.eventId)
  if (!mine.length) return raid
  const server = Number(raid.currentScore) || 0
  const floor = Math.max(server, ...mine.map((e) => e.floor || 0))
  const unsent = mine
    .filter((e) => !e.uploadedAt)
    .reduce((sum, e) => sum + e.value, 0)
  const target = Number(raid.targetScore) || 0
  const shown = floor + unsent
  return {
    ...raid,
    // Only the server may say the boss is down.
    currentScore:
      target > 0 ? Math.min(shown, Math.max(server, target - 1)) : shown,
    pendingDamage: mine.reduce((sum, e) => sum + e.value, 0),
  }
}
