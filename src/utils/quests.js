// Pure helpers for the daily quest board (no React, unit-tested). The server
// owns every number; this only normalises the response, formats it for the
// card, and keeps a per-account copy for offline / first paint.

export const TIERS = ['EASY', 'MEDIUM', 'HARD']
export const TIER_LABEL = { EASY: 'C-RANK', MEDIUM: 'B-RANK', HARD: 'A-RANK' }

// Refetch schedule after a run is submitted (the server scores it a moment
// later and pays the quest coins itself; nothing is pushed to the app).
export const QUEST_RUN_DELAYS_MS = [1000, 3000, 6000]

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

// Server board -> the shape the UI reads, or null when it is not a board.
// progress is clamped to [0, target]; an unknown tier falls back to EASY.
export function normalizeBoard(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.quests)) return null
  const quests = raw.quests
    .filter((q) => q && q.id != null)
    .map((q) => {
      const target = Math.max(0, num(q.target))
      const completed = Boolean(q.completed)
      const progress = completed
        ? target
        : Math.min(target, Math.max(0, num(q.progress)))
      return {
        id: String(q.id),
        title: String(q.title ?? ''),
        description: String(q.description ?? ''),
        type: String(q.type ?? ''),
        tier: TIERS.includes(q.tier) ? q.tier : 'EASY',
        target,
        progress,
        rewardFahhcoin: Math.max(0, num(q.rewardFahhcoin)),
        completed,
        completedAt: q.completedAt ?? null,
        heroId: q.heroId ? String(q.heroId) : null,
      }
    })
  // ISO string from the server, or epoch ms from our own cached copy.
  const resetsAt =
    typeof raw.resetsAt === 'number' ? raw.resetsAt : Date.parse(raw.resetsAt)
  return {
    questDate: raw.questDate ?? null,
    resetsAt: Number.isFinite(resetsAt) ? resetsAt : null,
    quests,
  }
}

// Easy, then Medium, then Hard; the server's order is kept inside a tier
// (Array.sort is stable).
export function sortByTier(quests) {
  return [...quests].sort(
    (a, b) => TIERS.indexOf(a.tier) - TIERS.indexOf(b.tier)
  )
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

// The target in plain units: "3 km", "30 min", "2 runs", "1 loop".
export function formatTarget(q) {
  const n = Math.round(q.target)
  switch (q.type) {
    case 'DISTANCE':
      return `${formatKm(q.target)} km`
    case 'DURATION':
      return `${formatMinutes(q.target)} min`
    case 'LOOP_CLOSED':
      return plural(n, 'loop', 'loops')
    case 'PACE':
      return plural(n, 'run at the pace', 'runs at the pace')
    default:
      return plural(n, 'run', 'runs')
  }
}

// The speed only exists inside the description ("Run at 6:30 min/km or
// faster for at least 1 km."): "6:30 min/km or faster", or null.
export function paceFromDescription(description) {
  const m = /(\d+:\d{2}\s*min\/km(?:\s+or\s+(?:faster|slower))?)/i.exec(
    description || ''
  )
  return m ? m[1] : null
}

export function countDone(board) {
  const list = board?.quests ?? []
  return { done: list.filter((q) => q.completed).length, total: list.length }
}

// "2/6" for the tab badge; null when there is nothing to count.
export function questBadge(board) {
  const { done, total } = countDone(board)
  return total > 0 ? `${done}/${total}` : null
}

const trim = (n, digits) => String(Number(n.toFixed(digits)))

// DISTANCE is meters on the wire, DURATION is seconds: the player sees km / min.
export function formatKm(meters) {
  const km = meters / 1000
  return trim(km, km < 10 ? 2 : 1)
}
export function formatMinutes(seconds) {
  const m = seconds / 60
  return trim(m, m < 10 && seconds % 60 !== 0 ? 1 : 0)
}

// { value: "1.2 / 3 km", unit } for the card; counts are whole numbers.
export function formatProgress(q) {
  const { type, progress, target } = q
  if (type === 'DISTANCE') {
    return `${formatKm(progress)} / ${formatKm(target)} km`
  }
  if (type === 'DURATION') {
    // Whole minutes done so far, never rounded up past what was actually run.
    const done = Math.floor(progress / 60)
    return `${q.completed ? formatMinutes(target) : done} / ${formatMinutes(target)} min`
  }
  return `${Math.floor(progress)} / ${Math.round(target)}`
}

export function progressPercent(q) {
  return q.target > 0 ? Math.min(100, (q.progress / q.target) * 100) : 0
}

// ids completed in `next` that were not completed in `prev` (same board only:
// a new day's board never "completes" anything by being replaced).
export function newlyCompleted(prev, next) {
  if (!prev || !next || prev.questDate !== next.questDate) return []
  const was = new Set(prev.quests.filter((q) => q.completed).map((q) => q.id))
  return next.quests.filter((q) => q.completed && !was.has(q.id))
}

export function totalReward(quests) {
  return quests.reduce((sum, q) => sum + q.rewardFahhcoin, 0)
}

// ---- per-account storage -----------------------------------------------
const CACHE_KEY = (uid) => `fahhkit_quests_cache_${uid}`
const SEEN_KEY = (uid) => `fahhkit_quests_seen_${uid}`

export function saveCachedBoard(userId, board, now = Date.now()) {
  if (!userId || !board) return
  try {
    localStorage.setItem(CACHE_KEY(userId), JSON.stringify({ at: now, board }))
  } catch {
    // quota - the cache is a nicety
  }
}

// Yesterday's board is worthless: only a board whose reset is still ahead.
export function loadCachedBoard(userId, now = Date.now()) {
  if (!userId) return null
  try {
    const parsed = JSON.parse(localStorage.getItem(CACHE_KEY(userId)))
    const board = normalizeBoard(parsed?.board)
    if (!board || !(board.resetsAt > now)) return null
    return { board, at: num(parsed.at) }
  } catch {
    return null
  }
}

// Completed quest ids the player has already seen (sheet opened), per day.
export function loadSeen(userId, questDate) {
  if (!userId) return null
  try {
    const parsed = JSON.parse(localStorage.getItem(SEEN_KEY(userId)))
    return parsed?.questDate === questDate && Array.isArray(parsed.ids)
      ? new Set(parsed.ids)
      : null
  } catch {
    return null
  }
}
export function saveSeen(userId, questDate, ids) {
  if (!userId) return
  try {
    localStorage.setItem(
      SEEN_KEY(userId),
      JSON.stringify({ questDate, ids: [...ids] })
    )
  } catch {
    // ignore
  }
}

export function unseenCompleted(board, seen) {
  if (!board || !seen) return false
  return board.quests.some((q) => q.completed && !seen.has(q.id))
}

// ---- summary / wording ---------------------------------------------------

// Coins the board is worth in total, and what has been earned so far
// (the server's own per-quest rewards; nothing is computed locally).
export function coinSummary(board) {
  const list = board?.quests ?? []
  return {
    earned: totalReward(list.filter((q) => q.completed)),
    total: totalReward(list),
  }
}

// "5h 12m"; under an hour "42m"; under a minute "<1m".
export function formatReset(ms) {
  const mins = Math.max(0, Math.floor(ms / 60000))
  const h = Math.floor(mins / 60)
  if (h > 0) return `${h}h ${mins % 60}m`
  return mins < 1 ? '<1m' : `${mins}m`
}
export const isUrgentReset = (ms) => ms > 0 && ms < 3600e3

// One line, plain words: "Run 3 km", "Close 2 loops".
export function goalText(q, heroName = null) {
  const n = Math.round(q.target)
  switch (q.type) {
    case 'DISTANCE':
      return `Run ${formatKm(q.target)} km`
    case 'DURATION':
      return `Run for ${formatMinutes(q.target)} min`
    case 'LOOP_CLOSED':
      return `Close ${plural(n, 'loop', 'loops')}`
    case 'HERO_RUN':
      return heroName ? `Run as ${heroName}` : 'Run with a set hero'
    case 'PACE': {
      const pace = paceFromDescription(q.description)
      return pace
        ? `Run at ${pace.replace(/\s+or\s+/i, ' or ')}`
        : 'Run at the target pace'
    }
    default:
      return `Complete ${plural(n, 'run', 'runs')}`
  }
}

export const ALMOST_PCT = 75
export const isAlmostThere = (q) =>
  !q.completed && progressPercent(q) >= ALMOST_PCT

// ---- what the player has already seen on the Quests tab ------------------
// { questDate, pct: { [id]: lastSeenPercent }, celebrated: [id] } per account.
const ANIM_KEY = (uid) => `fahhkit_quests_anim_${uid}`

export function loadAnim(userId, questDate) {
  const empty = { pct: {}, celebrated: new Set() }
  if (!userId) return empty
  try {
    const p = JSON.parse(localStorage.getItem(ANIM_KEY(userId)))
    if (p?.questDate !== questDate) return empty
    return { pct: p.pct || {}, celebrated: new Set(p.celebrated || []) }
  } catch {
    return empty
  }
}
export function saveAnim(userId, questDate, { pct, celebrated }) {
  if (!userId) return
  try {
    localStorage.setItem(
      ANIM_KEY(userId),
      JSON.stringify({ questDate, pct, celebrated: [...celebrated] })
    )
  } catch {
    // ignore
  }
}
