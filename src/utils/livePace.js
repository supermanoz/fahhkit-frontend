import * as C from '../constants/livePace'

const MIN_MOVING_MS = C.MIN_MOVING_SPEED_KMH / 3.6 // m/s

// Current pace (min/km) over a rolling window of accepted GPS points -
// not the whole-run average, which stays what the results/upload use.
// addPoint(tMs, cumulativeMeters) on every accepted point; read(nowMs) on
// every refresh. Returns minutes per km, or null (shown as "--").
export function createLivePace() {
  let samples = []
  let startMs = null
  let shown = null

  function windowSeconds(speedMs) {
    const pace = speedMs > 0 ? 1000 / speedMs / 60 : Infinity
    if (pace < C.FAST_BELOW_MIN_PER_KM) return C.WINDOW_FAST_S
    if (pace < C.MEDIUM_BELOW_MIN_PER_KM) return C.WINDOW_MEDIUM_S
    return C.WINDOW_SLOW_S
  }

  // Moving distance/time over the last `seconds`, hops below ~1 km/h dropped.
  function measure(nowMs, seconds) {
    const from = nowMs - seconds * 1000
    let meters = 0
    let ms = 0
    let lastMovingEnd = null
    for (let i = 1; i < samples.length; i++) {
      const a = samples[i - 1]
      const b = samples[i]
      const dt = b.t - a.t
      if (b.t <= from || dt <= 0) continue
      const dd = b.d - a.d
      if (dd <= 0 || dd / (dt / 1000) < MIN_MOVING_MS) continue
      // Clip a hop that straddles the window edge.
      const keep = a.t < from ? (b.t - from) / dt : 1
      meters += dd * keep
      ms += dt * keep
      lastMovingEnd = b.t
    }
    return { meters, ms, lastMovingEnd }
  }

  return {
    addPoint(tMs, meters) {
      if (startMs == null) startMs = tMs
      samples.push({ t: tMs, d: meters })
      // Nothing older than the longest window is ever read.
      const cutoff = tMs - (C.WINDOW_SLOW_S + 5) * 1000
      while (samples.length > 2 && samples[1].t < cutoff) samples.shift()
    },
    reset() {
      samples = []
      startMs = null
      shown = null
    },
    read(nowMs) {
      if (startMs == null || nowMs - startMs < C.MIN_TRACKED_SECONDS * 1000) {
        return null
      }
      // Stopped: nothing moved recently. Forget the old pace so the next
      // start is not capped against it.
      const recent = measure(nowMs, C.STOPPED_AFTER_S)
      if (recent.ms === 0) {
        shown = null
        return null
      }
      const probe = measure(nowMs, C.WINDOW_FAST_S)
      const win = measure(
        nowMs,
        windowSeconds(probe.ms > 0 ? probe.meters / (probe.ms / 1000) : 0)
      )
      if (win.ms < C.MIN_MOVING_SECONDS_IN_WINDOW * 1000 || win.meters <= 0) {
        shown = null
        return null
      }
      let pace = win.ms / 1000 / 60 / (win.meters / 1000)
      if (shown != null) {
        pace = Math.min(
          shown * (1 + C.MAX_CHANGE_RATIO),
          Math.max(shown * (1 - C.MAX_CHANGE_RATIO), pace)
        )
        pace = shown + (pace - shown) * C.SMOOTHING_ALPHA
      }
      if (pace > C.MAX_SHOWN_PACE_MIN_PER_KM) {
        shown = null
        return null
      }
      shown = pace
      return pace
    },
  }
}

// "m:ss" with no unit, for the notification.
export function livePaceLabel(minutesPerKm) {
  if (!minutesPerKm || !Number.isFinite(minutesPerKm)) return null
  const total = Math.round(minutesPerKm * 60)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}
