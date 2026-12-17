// Stepping through ONE owner's territories from the territory view's card
// (the left/right arrows). No backend call: it works on the parcels the map
// has already loaded (a "territories by user" endpoint would give the full
// list). Order: largest area first, ties by id so it is stable.

export const TERRITORY_CYCLE_CAP = 50

export function ownerTerritories(parcels, ownerId, cap = TERRITORY_CYCLE_CAP) {
  if (!ownerId) return []
  const seen = new Set()
  const own = []
  for (const p of parcels || []) {
    if (!p || p.ownerId !== ownerId || seen.has(p.id)) continue
    if (!p.points || p.points.length < 3) continue // nothing to fly to
    seen.add(p.id)
    own.push(p)
  }
  own.sort(
    (a, b) =>
      (b.area || 0) - (a.area || 0) || String(a.id).localeCompare(String(b.id))
  )
  return own.slice(0, cap)
}

// The neighbour of `currentId` in `list` (dir +1 next / -1 previous), or null
// at either end (no wrap) and when the current one is not in the list.
export function stepTerritory(list, currentId, dir) {
  const i = list.findIndex((p) => p.id === currentId)
  if (i < 0) return null
  return list[i + dir] ?? null
}

// Fast taps: several taps can land before React re-renders, so each one steps
// from the LAST id taken (held in `idRef`), not from the rendered one. Returns
// the territory to show, or null at an end.
export function stepFromRef(list, idRef, dir) {
  const next = stepTerritory(list, idRef.current, dir)
  if (next) idRef.current = next.id
  return next
}
