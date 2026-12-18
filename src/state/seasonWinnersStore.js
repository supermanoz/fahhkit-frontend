import {
  getCurrentSeason,
  getSeasonHistory,
  getSeasonWinners,
} from '../api/season'

// Session cache for "Last season's winners": the ended-season list and each
// season's winners (an ended season never changes, so one read per season
// number is enough). Never asks the backend for the CURRENT season's winners
// (it answers SEASON_NOT_ENDED): a number is only requested when it is in the
// ended-season history and is not the number /season/current reports.

// Least time between two refreshes triggered by the app coming back.
export const RESUME_REFRESH_MS = 60_000

const winnersCache = new Map() // seasonNumber -> winners payload
let historyList = null // ended seasons, newest first
let currentNumber = null // seasonNumber from /season/current, when known
let lastRefreshAt = 0

export function resetSeasonWinners() {
  winnersCache.clear()
  historyList = null
  currentNumber = null
  lastRefreshAt = 0
}

// Newest first, only well-formed rows.
export function normalizeHistory(raw) {
  const list = Array.isArray(raw) ? raw : []
  return list
    .filter((s) => Number.isFinite(Number(s?.seasonNumber)))
    .sort((a, b) => Number(b.seasonNumber) - Number(a.seasonNumber))
}

export async function loadSeasonHistory() {
  try {
    const cur = await getCurrentSeason()
    currentNumber = Number.isFinite(Number(cur?.seasonNumber))
      ? Number(cur.seasonNumber)
      : null
  } catch {
    // Unknown: the history only lists ended seasons anyway.
  }
  const list = normalizeHistory(await getSeasonHistory()).filter(
    (s) => Number(s.seasonNumber) !== currentNumber
  )
  historyList = list
  lastRefreshAt = Date.now()
  return list
}

export function cachedWinners(seasonNumber) {
  return winnersCache.get(Number(seasonNumber)) ?? null
}

// Winners of an ENDED season; throws (without a request) for any other number.
export async function loadSeasonWinners(seasonNumber) {
  const n = Number(seasonNumber)
  const ended = historyList?.some((s) => Number(s.seasonNumber) === n)
  if (!ended || n === currentNumber) {
    throw new Error('Season has not ended')
  }
  const hit = winnersCache.get(n)
  if (hit) return hit
  const data = await getSeasonWinners(n)
  if (!data || typeof data !== 'object') throw new Error('No winners')
  winnersCache.set(n, data)
  return data
}

// true when a resume refresh is due (>= 1 minute since the last one).
export function resumeRefreshDue(now = Date.now()) {
  return now - lastRefreshAt >= RESUME_REFRESH_MS
}
