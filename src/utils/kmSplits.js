// KM Splits share card: pure helpers (formatting, bar scaling, row pitch).
// Splits come from the server (GET /v1/run/{id}):
//   [{km, distanceMeters, durationSeconds, paceSecPerKm, elevationGainMeters?, partial?}]
// null = not computed (old run), [] = under 1 km. Both mean "no slide".

export const SPLIT_BAR_MIN = 0.62 // slowest full km, share of the bar area
export const SPLIT_BAR_MAX = 1 // fastest full km
export const SPLIT_PARTIAL_SHARE = 0.6 // partial km: 60% of its scaled width
export const SPLIT_PITCH_MAX = 66
export const SPLIT_PITCH_MIN = 30

export const hasKmSplits = (splits) =>
  Array.isArray(splits) && splits.length > 0

const validPace = (s) =>
  s && Number.isFinite(s.paceSecPerKm) && s.paceSecPerKm > 0

// "m:ss" for a pace in seconds per km, or "--".
export function formatSplitPace(secPerKm) {
  if (!Number.isFinite(secPerKm) || secPerKm <= 0) return '--'
  const total = Math.round(secPerKm)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

// Full km: its number. Partial: its distance in km, one decimal ("0.6").
export function formatSplitLabel(split) {
  if (!split.partial) return String(split.km)
  return Math.max(0.1, split.distanceMeters / 1000).toFixed(1)
}

// Fastest / slowest FULL km (the partial never counts), as indexes or -1.
export function paceExtremes(splits) {
  let fastest = -1
  let slowest = -1
  splits.forEach((s, i) => {
    if (s.partial || !validPace(s)) return
    if (fastest === -1 || s.paceSecPerKm < splits[fastest].paceSecPerKm)
      fastest = i
    if (slowest === -1 || s.paceSecPerKm > splits[slowest].paceSecPerKm)
      slowest = i
  })
  return { fastest, slowest }
}

// Per split: bar width as a share (0..1) of the bar area. Faster = longer,
// scaled 62%..100% between the fastest and slowest full km. The partial gets
// 60% of the width its own pace would scale to (clamped into the range).
export function splitBarFractions(splits) {
  const { fastest, slowest } = paceExtremes(splits)
  const fast = fastest === -1 ? 0 : splits[fastest].paceSecPerKm
  const slow = slowest === -1 ? 0 : splits[slowest].paceSecPerKm
  const span = slow - fast
  const scaled = (pace) => {
    if (!(span > 0) || !(pace > 0)) return SPLIT_BAR_MAX
    const t = Math.min(1, Math.max(0, (slow - pace) / span))
    return SPLIT_BAR_MIN + (SPLIT_BAR_MAX - SPLIT_BAR_MIN) * t
  }
  return splits.map((s) => {
    const f = scaled(s.paceSecPerKm)
    return s.partial ? f * SPLIT_PARTIAL_SHARE : f
  })
}

// Row pitch (px on the 1080x1920 canvas): 66, shrinking to 30 so n rows fit.
export function splitRowPitch(rowCount, availableHeight) {
  if (!(rowCount > 0)) return SPLIT_PITCH_MAX
  return Math.max(
    SPLIT_PITCH_MIN,
    Math.min(SPLIT_PITCH_MAX, Math.floor(availableHeight / rowCount))
  )
}
