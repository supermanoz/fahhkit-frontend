// GPS altitude hygiene for the points sent with a run.
//  - A phone's first fix often carries a cold-start altitude that is tens of
//    metres off (seen: 1327.5 then 1305.3 m); it would count as climb/descent.
//  - An altitude the chip itself calls inaccurate is not a measurement.
// Both give null ("no altitude"), which the server and the UI already accept.

export const FIRST_FIX_ELEVATION_JUMP_M = 10
export const MAX_ALTITUDE_ACCURACY_M = 15

// coords.altitude, or null when the chip's own vertical accuracy is worse than
// MAX_ALTITUDE_ACCURACY_M. (-1 / null accuracy = unknown: the altitude stays.)
export function usableAltitude(altitude, altitudeAccuracy) {
  if (altitude == null) return null
  const acc = Number(altitudeAccuracy)
  if (
    altitudeAccuracy != null &&
    Number.isFinite(acc) &&
    acc > MAX_ALTITUDE_ACCURACY_M
  )
    return null
  return altitude
}

// The run's first point with its elevation nulled when the second point's
// differs by more than FIRST_FIX_ELEVATION_JUMP_M; the same object otherwise.
export function withoutFirstFixElevationJump(first, second) {
  if (first?.elevation == null || second?.elevation == null) return first
  return Math.abs(first.elevation - second.elevation) >
    FIRST_FIX_ELEVATION_JUMP_M
    ? { ...first, elevation: null }
    : first
}
