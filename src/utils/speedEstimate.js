import { haversineDistance } from './run'

// Speed of a GPS fix, shared by the run-view state machine (utils/runView.js)
// and the heading fusion (utils/headingFusion.js) so both read the same speed.
export const SPEED_CONFIG = {
  // "Moving" starts at this speed and ends below moveStopSpeedMps
  // (hysteresis, so a slow walker does not flicker between the two).
  moveStartSpeedMps: 0.6,
  moveStopSpeedMps: 0.4,
  // When the device reports no speed, speed is the net movement over about
  // this long, minus this share of the two fixes' accuracy.
  derivedSpeedWindowMs: 8000,
  derivedNoiseShare: 0.25,
}

// The device's own speed when it has one, otherwise the net movement over
// cfg.derivedSpeedWindowMs minus the position noise. `history` holds earlier
// fixes ({lat, lng, t, accuracy}, newest last, may include `fix` itself).
export function estimateSpeed(fix, history, cfg = SPEED_CONFIG) {
  if (Number.isFinite(fix.speed) && fix.speed >= 0) {
    return { speed: fix.speed, source: 'device' }
  }
  let ref = null
  for (let i = history.length - 1; i >= 0; i -= 1) {
    if (
      history[i].t < fix.t &&
      fix.t - history[i].t >= cfg.derivedSpeedWindowMs
    ) {
      ref = history[i]
      break
    }
  }
  if (!ref) return { speed: 0, source: 'derived' }
  const dt = (fix.t - ref.t) / 1000
  const noise =
    cfg.derivedNoiseShare * ((ref.accuracy ?? 5) + (fix.accuracy ?? 5))
  const net = Math.max(0, haversineDistance(ref, fix) - noise)
  return { speed: net / dt, source: 'derived' }
}
