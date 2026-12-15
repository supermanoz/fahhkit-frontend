// Tap -> first reveal frame timing, for the [focus] diagnostics. markTap() is
// called when a territory is tapped; sinceTap() when the reveal paints.
let tapAt = null

// The first mark of a tap wins (the shape scan marks it, then the handler).
export function markTap() {
  const now = performance.now()
  if (tapAt == null || now - tapAt > 500) tapAt = now
}

export function sinceTap() {
  return tapAt == null ? null : Math.round(performance.now() - tapAt)
}
