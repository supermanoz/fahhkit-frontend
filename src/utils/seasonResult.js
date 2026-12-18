// "Season N ended" popup: shown once per season number and player. Pure rules +
// the "seen" memory; hooks/useSeasonResultPopup.js wires them in.

const seenKey = (userId, seasonNumber) =>
  `fahhkit:season-result:${userId}:${seasonNumber}`

export function hasSeenSeasonResult(userId, seasonNumber) {
  if (!userId || seasonNumber == null) return true // nobody to remember it for
  try {
    return localStorage.getItem(seenKey(userId, seasonNumber)) === '1'
  } catch {
    return false
  }
}

export function markSeasonResultSeen(userId, seasonNumber) {
  if (!userId || seasonNumber == null) return
  try {
    localStorage.setItem(seenKey(userId, seasonNumber), '1')
  } catch {
    // Storage blocked: the hook's session memory still holds it.
  }
}

// A usable /season/last-result payload: null (or without a season) shows nothing.
export function isShowableResult(result) {
  return Number.isFinite(Number(result?.seasonNumber))
}

// Rewards as display rows: Fahhcoin amount, medal / item name, anything else
// by its name. Unknown shapes are dropped rather than invented.
export function describeRewards(rewards) {
  const list = Array.isArray(rewards) ? rewards : []
  const out = []
  for (const r of list) {
    const type = String(r?.type || '').toUpperCase()
    const amount = Number(r?.amount)
    if (type.includes('COIN') && amount > 0) {
      out.push({ kind: 'coin', amount })
    } else if (type.includes('MEDAL') || type.includes('TROPHY')) {
      if (r?.name) out.push({ kind: 'medal', name: String(r.name) })
    } else if (r?.name) {
      out.push({ kind: 'item', name: String(r.name) })
    } else if (amount > 0) {
      out.push({ kind: 'item', name: type || 'Reward', amount })
    }
  }
  return out
}

// Ranked entries ordered by rank, at most the podium's three.
export function topThree(list) {
  return (Array.isArray(list) ? list : [])
    .filter((e) => e && Number.isFinite(Number(e.rank)))
    .sort((a, b) => a.rank - b.rank)
    .slice(0, 3)
}
