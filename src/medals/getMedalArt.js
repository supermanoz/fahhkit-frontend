// The ONE place that decides which art a medal store item gets.
//
// Prefers the backend's `seasonAwardRank` (1/2/3 = place medals, 0 = season
// trophy) once StoreItemResponse carries it; until then it reads the name
// ("Season 3 1st Place Medal", "Season 3 Trophy"). When the field arrives
// nothing else needs to change: the rank branch below already wins.

const ART_BY_RANK = { 1: 'first', 2: 'second', 3: 'third' }
// A season whose trophy gets its own art goes here; the rest share the default.
const TROPHY_ART_BY_SEASON = {}
const DEFAULT_TROPHY_ART = 'beta_tester'
const PLACE = { 1: '1st', 2: '2nd', 3: '3rd' }
const ORDINAL_WORDS = { 1: 'first', 2: 'second', 3: 'third' }

function rankFromName(name) {
  if (!/place medal/i.test(name)) return /trophy/i.test(name) ? 0 : null
  const m = name.match(/\b([123])(?:st|nd|rd)\b/i)
  if (m) return Number(m[1])
  const w = name.match(/\b(first|second|third)\b/i)
  return w
    ? Number(
        Object.keys(ORDINAL_WORDS).find(
          (k) => ORDINAL_WORDS[k] === w[1].toLowerCase()
        )
      )
    : null
}

/** Accepts a StoreItemResponse or a UserStoreItemResponse ({storeItem}). */
export function getMedalArt(input) {
  const item = input?.storeItem || input || {}
  const name = typeof item.name === 'string' ? item.name : ''
  const season = Number.isFinite(item.seasonNumber)
    ? item.seasonNumber
    : Number(name.match(/season\s+(\d+)/i)?.[1]) || null
  const rank = Number.isInteger(item.seasonAwardRank)
    ? item.seasonAwardRank
    : rankFromName(name)

  let key = null // null -> plain trophy icon
  if (rank >= 1 && rank <= 3) key = ART_BY_RANK[rank]
  else if (rank === 0) key = TROPHY_ART_BY_SEASON[season] || DEFAULT_TROPHY_ART

  const seasonText = season ? `Season ${season}` : 'Season'
  const isPlace = rank >= 1 && rank <= 3
  return {
    key,
    rank,
    season,
    name: name || 'Medal',
    caption: isPlace
      ? `${seasonText} · ${PLACE[rank]}`
      : season
        ? `${seasonText} · Trophy`
        : 'Trophy',
    howEarned: isPlace
      ? `Finished ${PLACE[rank]} on the global leaderboard when ${seasonText} ended.`
      : `Awarded for running at least once in ${season ? seasonText : 'a season'}.`,
  }
}

// Default showcase order: 1st, 2nd, 3rd place, then trophies; newest season
// first inside each group.
export function sortMedalsDefault(list) {
  const group = (m) => {
    const r = getMedalArt(m).rank
    return r >= 1 && r <= 3 ? r : 4
  }
  return [...list].sort(
    (a, b) =>
      group(a) - group(b) ||
      (getMedalArt(b).season ?? 0) - (getMedalArt(a).season ?? 0)
  )
}
