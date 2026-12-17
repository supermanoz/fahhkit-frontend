// The single place for the seasonal theme. Everything else asks
// isSeasonActive(); no other file reads dates or the override.
// Off switch: set ACTIVE_SEASON = null. See SEASON.md.
export const SEASONS = {
  // end is inclusive: active through the end of that day, device local time.
  winter: { start: '2026-12-01', end: '2027-01-02' },
}
export const ACTIVE_SEASON = 'winter'
export const OVERRIDE_KEY = 'fahhkit_season' // 'on' | 'off' (preview only)

function parseLocal(ymd, endOfDay = false) {
  const [y, m, d] = ymd.split('-').map(Number)
  return endOfDay
    ? new Date(y, m - 1, d + 1, 0, 0, 0, 0) // exclusive start of next day
    : new Date(y, m - 1, d, 0, 0, 0, 0)
}

function readOverride() {
  try {
    const v = globalThis.localStorage?.getItem(OVERRIDE_KEY)
    return v === 'on' || v === 'off' ? v : null
  } catch {
    return null
  }
}

export function isSeasonActive(now = new Date(), season = ACTIVE_SEASON) {
  const o = readOverride()
  if (o) return o === 'on'
  const w = season && SEASONS[season]
  if (!w) return false
  const t = now.getTime()
  return (
    t >= parseLocal(w.start).getTime() && t < parseLocal(w.end, true).getTime()
  )
}

// Call once at startup: tags <html> and loads the season CSS (only when active).
export function initSeason() {
  if (typeof document === 'undefined' || !isSeasonActive()) return
  // With ACTIVE_SEASON = null only the preview override gets here: winter.
  document.documentElement.classList.add(`season-${ACTIVE_SEASON || 'winter'}`)
  import('./season-winter.css')
}
