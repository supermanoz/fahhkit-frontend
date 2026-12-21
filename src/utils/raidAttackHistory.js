import { getRuns } from '../api/runs'
import { isRaidLive, startedToday } from './raidState'
import {
  noteRaidAttack,
  readAttackMarker,
  isoLocalDay,
} from './raidAttackMarker'

// Another phone, a reinstall, a cleared storage: the app has no local trace of
// today's boss attack. The player's own run history (the existing
// POST /v1/run/find, newest first, the same call the History page makes) lists
// every run with its eventId and startedAt, so a run for THIS raid that started
// on today's local date means "attacked today" - the same marker is written.
//
// Asked at most once a minute per raid, only for a live raid, and not when the
// phone already knows. Never throws; a failed read changes nothing.
// NOTE: the server's startedAt is a zone-less date-time; it is read as device
// local time (the server and the player normally share a zone).
export const HISTORY_ROWS = 30
export const HISTORY_MIN_GAP_MS = 60 * 1000

const lastAsked = new Map()

export async function syncAttackFromHistory(userId, raid, now = Date.now()) {
  if (!userId || !raid?.eventId || !isRaidLive(raid, now)) return false
  const known = readAttackMarker(userId, raid.eventId)
  if (known && known.day === isoLocalDay(now)) return true
  const key = `${userId}:${raid.eventId}`
  if (now - (lastAsked.get(key) ?? 0) < HISTORY_MIN_GAP_MS) return false
  lastAsked.set(key, now)
  try {
    const page = await getRuns(1, HISTORY_ROWS)
    const mine = (page?.content || []).find(
      (r) => r?.eventId === raid.eventId && startedToday(r.startedAt, now)
    )
    if (!mine) return false
    return noteRaidAttack(userId, raid.eventId, mine.startedAt, now)
  } catch {
    return false
  }
}

// Test helper: forget the once-a-minute memory.
export const resetHistoryThrottle = () => lastAsked.clear()
