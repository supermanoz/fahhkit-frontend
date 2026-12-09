// Per-km splits for the results screen and the run detail. Pure helpers around
// the splits runCurve.splits() produces ([{index, meters, seconds,
// paceMinPerKm, partial}]) - nothing here recomputes a split.

const KEY = 'fahhkit_run_splits'
const MAX_STORED = 50

// "m:ss" (no unit) for a pace in min/km, or "--".
export function formatSplitPace(minPerKm) {
  if (!minPerKm || !Number.isFinite(minPerKm) || minPerKm <= 0) return '--'
  const total = Math.round(minPerKm * 60)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

// Moving time of a split: "m:ss", or "h:mm:ss" past an hour.
export function formatSplitTime(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = String(s % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

// The last partial km as "0.43 km"; a full one is just its number.
export function formatSplitLabel(split) {
  return split.partial
    ? `${(split.meters / 1000).toFixed(2)} km`
    : String(split.index)
}

// Index (into `splits`) of the fastest FULL km, or -1. A partial remainder
// never wins: a 40 m sprint at the end is not a "best km".
export function bestSplitIndex(splits) {
  let best = -1
  for (let i = 0; i < (splits?.length ?? 0); i++) {
    const s = splits[i]
    if (s.partial || !(s.paceMinPerKm > 0)) continue
    if (best === -1 || s.paceMinPerKm < splits[best].paceMinPerKm) best = i
  }
  return best
}

// A run's splits as the UI shows them, or null when there is nothing to show
// (indoor / no GPS curve / under one split).
export function splitsOf(run) {
  const splits = Array.isArray(run?.splits) ? run.splits : []
  if (splits.length === 0) return null
  return { splits, partial: Boolean(run?.splitsPartial) }
}

// --- Local copy, by server run id --------------------------------------
// The server does not store splits, so the run detail can only show them for
// runs recorded on this phone. Small, bounded, best effort.
function readAll() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '{}')
    return v && typeof v === 'object' ? v : {}
  } catch {
    return {}
  }
}

export function rememberRunSplits(runId, run) {
  const found = splitsOf(run)
  if (!runId || !found) return
  try {
    const all = readAll()
    delete all[runId]
    all[runId] = { splits: found.splits, partial: found.partial }
    const ids = Object.keys(all)
    for (const id of ids.slice(0, Math.max(0, ids.length - MAX_STORED)))
      delete all[id]
    localStorage.setItem(KEY, JSON.stringify(all))
  } catch {
    // storage full / unavailable - the splits just won't be on the detail page
  }
}

// An offline run is stored under its clientRunId; once the server gives it an
// id, the splits follow it.
export function moveRunSplits(fromId, toId) {
  if (!fromId || !toId || fromId === toId) return
  const hit = loadRunSplits(fromId)
  if (!hit) return
  rememberRunSplits(toId, { splits: hit.splits, splitsPartial: hit.partial })
}

export function loadRunSplits(runId) {
  const hit = runId ? readAll()[runId] : null
  return hit
    ? splitsOf({ splits: hit.splits, splitsPartial: hit.partial })
    : null
}
