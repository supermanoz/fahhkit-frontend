// Pure helpers for the Club War roster cards (ClubWarRoster.jsx).

// Status of one squad member's war run. PREPARING has no run yet, so no pill.
export function runStatus({ ran, completed, preparing }) {
  if (ran) return 'RAN'
  if (preparing) return null
  return completed ? 'MISSED' : 'WAITING'
}

// "ran 12 min ago" from an ISO timestamp, or null when unknown.
export function timeAgo(value, now = Date.now()) {
  if (!value) return null
  const ms = now - new Date(value).getTime()
  if (Number.isNaN(ms)) return null
  const mins = Math.max(0, Math.round(ms / 60000))
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} min ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours} h ago`
  return `${Math.floor(hours / 24)} d ago`
}

const MAX_STAGGER = 10

export function staggerStyle(i) {
  return { '--i': Math.min(i, MAX_STAGGER) }
}

// Highest contributedScore among those who ran; nobody until the backend
// sends scores (only once the war completes).
export function topScorerId(squad) {
  let best = null
  for (const p of squad) {
    if (!p.runId || !(p.contributedScore > 0)) continue
    if (best == null || p.contributedScore > best.contributedScore) best = p
  }
  return best?.userId ?? null
}

// Ran first, then highest contributedScore.
export function sortByScore(squad) {
  return [...squad].sort((a, b) => {
    const aRan = Boolean(a.runId)
    const bRan = Boolean(b.runId)
    if (aRan !== bRan) return aRan ? -1 : 1
    return (b.contributedScore || 0) - (a.contributedScore || 0)
  })
}
