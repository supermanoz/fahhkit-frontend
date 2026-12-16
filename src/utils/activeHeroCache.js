// The name of the hero the player last had equipped, per user, so the next
// launch can start on the right hero. Before the owned-items request answers,
// the map marker used to guess from the locally saved avatar pick - a
// different hero for most players - which downloaded THAT hero's map sprite
// strips (~1.3 MB) and then swapped to the real one. With this, only the
// equipped hero's strips are fetched at start; the server's answer still wins
// the moment it arrives.
const keyFor = (userId) => `fahhkit_active_hero_${userId}`

export function readCachedActiveHero(userId) {
  if (userId == null) return null
  try {
    return localStorage.getItem(keyFor(userId)) || null
  } catch {
    return null
  }
}

export function writeCachedActiveHero(userId, name) {
  if (userId == null || !name) return
  try {
    localStorage.setItem(keyFor(userId), name)
  } catch {
    // diagnostics-grade convenience only
  }
}
