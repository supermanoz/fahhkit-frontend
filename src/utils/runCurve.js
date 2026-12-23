// Single source for a run's numbers. The tracker feeds this ONCE per accepted,
// filtered fix (the metres the distance filter credited for that hop); distance,
// moving time and average pace are all derived from the one cumulative
// curve kept here, so they cannot disagree. Pure - no React/DOM.
//
//   const m = createRunCurve()
//   m.addFix(ts, creditedMeters)   // first call anchors the curve (metres ignored)
//   m.reclaim(meters)              // vehicle detector takes the tail back
//   m.distance(), m.movingSeconds(), m.avgPaceMinPerKm()
//
// Moving time = the hops whose own speed is >= MOVING_SPEED_MS (auto-pause);
// wall-clock elapsed is the caller's, kept separately.
//
import { GAP_SECONDS } from '../constants/antiCheat'

export const MOVING_SPEED_MS = 0.5
// "Moving" is judged over a centred window, not per hop: the filter credits
// distance in lumps (decimated vertex hops), so single hops can be 0 m while
// the runner is plainly running.
export const MOVING_WINDOW_S = 10
// A hop longer than this is a signal gap or a pause: its time is moving time
// only if the distance credited across that hop itself averages a moving speed.
export const MAX_MOVING_HOP_S = GAP_SECONDS

// One boolean per hop (samples[i] -> samples[i+1]): was the runner moving?
// A hop is moving when the average speed over the MOVING_WINDOW_S centred on
// it is >= speedMs. Shared by moving time and the live pace window so
// they all agree.
export function movingFlags(
  samples,
  speedMs = MOVING_SPEED_MS,
  windowS = MOVING_WINDOW_S
) {
  const n = samples.length
  if (n < 2) return []
  const first = samples[0].t
  const last = samples[n - 1].t
  const distAt = (t) => {
    if (t <= first) return samples[0].d
    if (t >= last) return samples[n - 1].d
    let lo = 0
    let hi = n - 1
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (samples[mid].t <= t) lo = mid
      else hi = mid
    }
    const a = samples[lo]
    const b = samples[hi]
    return a.d + ((b.d - a.d) * (t - a.t)) / (b.t - a.t)
  }
  const half = (windowS * 1000) / 2
  const flags = new Array(n - 1)
  for (let i = 1; i < n; i++) {
    const mid = (samples[i - 1].t + samples[i].t) / 2
    const lo = Math.max(first, mid - half)
    const hi = Math.min(last, mid + half)
    const span = (hi - lo) / 1000
    const hopS = (samples[i].t - samples[i - 1].t) / 1000
    // A gap is judged on its own credit: distance counted across it at
    // moving speed needs its time too, or pace reads far too fast.
    flags[i - 1] =
      hopS > MAX_MOVING_HOP_S
        ? (samples[i].d - samples[i - 1].d) / hopS >= speedMs
        : span > 0 && (distAt(hi) - distAt(lo)) / span >= speedMs
  }
  return flags
}

export function createRunCurve({ movingSpeedMs = MOVING_SPEED_MS } = {}) {
  let samples = [] // {t, d}: cumulative credited metres at fix time t (ms)
  let baseMovingMs = 0 // moving time from before a seed() (a reloaded run)

  return {
    addFix(tMs, meters = 0) {
      const last = samples[samples.length - 1]
      if (!last) {
        samples.push({ t: tMs, d: 0 })
        return
      }
      if (tMs <= last.t) return // out of order / duplicate: never enters the stream
      samples.push({ t: tMs, d: last.d + Math.max(0, meters) })
    },

    // Pins the curve to the run's current total at time tMs - the tracker's one
    // call per accepted fix, so its running total and these numbers cannot
    // drift apart. A lower total is a reclaim; the same timestamp only amends
    // the last point (e.g. the end-of-run tail credit).
    observe(tMs, totalMeters) {
      const last = samples[samples.length - 1]
      if (!last) {
        samples.push({ t: tMs, d: Math.max(0, totalMeters) })
        return
      }
      if (totalMeters < last.d) this.reclaim(last.d - totalMeters)
      if (tMs <= last.t) {
        const prev = samples[samples.length - 2]
        last.d = Math.max(prev ? prev.d : 0, totalMeters)
        return
      }
      samples.push({ t: tMs, d: Math.max(0, totalMeters) })
    },

    // A reloaded run: the points before the reload are gone, so the curve
    // restarts at the saved total with the saved moving time carried over.
    seed(tMs, totalMeters, movingMs = 0) {
      samples = [{ t: tMs, d: Math.max(0, totalMeters) }]
      baseMovingMs = Math.max(0, movingMs)
    },

    // Takes `meters` back off the end of the curve (never below 0), so every
    // derived number stays consistent with the total.
    reclaim(meters) {
      if (!(meters > 0) || samples.length === 0) return
      const target = Math.max(0, samples[samples.length - 1].d - meters)
      samples = samples.map((s) => (s.d > target ? { t: s.t, d: target } : s))
    },

    distance: () => (samples.length ? samples[samples.length - 1].d : 0),

    movingSeconds() {
      let ms = baseMovingMs
      const flags = movingFlags(samples, movingSpeedMs)
      for (let i = 1; i < samples.length; i++) {
        if (flags[i - 1]) ms += samples[i].t - samples[i - 1].t
      }
      return ms / 1000
    },

    avgPaceMinPerKm() {
      const d = this.distance()
      const s = this.movingSeconds()
      return d > 0 && s > 0 ? s / 60 / (d / 1000) : null
    },

    // The cumulative curve, for the live-pace window (same stream, no copy of
    // the data elsewhere).
    samples: () => samples,
    reset() {
      samples = []
      baseMovingMs = 0
    },
  }
}
