import * as C from '../constants/livePace'
import { movingFlags, MOVING_SPEED_MS } from './runCurve'

// Current pace (min/km) over a rolling window of accepted GPS points -
// not the whole-run average, which stays what the results/upload use.
// addPoint(tMs, cumulativeMeters) on every accepted point; read(nowMs) on
// every refresh. Returns minutes per km, or null (shown as "--").
export function createLivePace() {
  let samples = []
  let startMs = null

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
    // Same moving/stopped call as the run's moving time and splits (a window
    // average, so a 0 m hop inside a run is not mistaken for a stop).
    const flags = movingFlags(samples, MOVING_SPEED_MS)
    for (let i = 1; i < samples.length; i++) {
      const a = samples[i - 1]
      const b = samples[i]
      const dt = b.t - a.t
      if (b.t <= from || dt <= 0) continue
      const dd = b.d - a.d
      if (!flags[i - 1]) continue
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
    },
    read(nowMs) {
      if (startMs == null || nowMs - startMs < C.MIN_TRACKED_SECONDS * 1000) {
        return null
      }
      // Stopped: nothing moved recently. Forget the old pace so the next
      // start is not capped against it.
      const recent = measure(nowMs, C.STOPPED_AFTER_S)
      if (recent.ms === 0) {
        return null
      }
      const probe = measure(nowMs, C.WINDOW_FAST_S)
      const win = measure(
        nowMs,
        windowSeconds(probe.ms > 0 ? probe.meters / (probe.ms / 1000) : 0)
      )
      if (win.ms < C.MIN_MOVING_SECONDS_IN_WINDOW * 1000 || win.meters <= 0) {
        return null
      }
      // The plain windowed average of the one filtered stream - no second
      // smoothing on top of it (the window IS the smoothing).
      const pace = win.ms / 1000 / 60 / (win.meters / 1000)
      if (pace > C.MAX_SHOWN_PACE_MIN_PER_KM) {
        return null
      }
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
