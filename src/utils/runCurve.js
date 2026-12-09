// Single source for a run's numbers. The tracker feeds this ONCE per accepted,
// filtered fix (the metres the distance filter credited for that hop); distance,
// moving time, average pace and splits are all derived from the one cumulative
// curve kept here, so they cannot disagree. Pure - no React/DOM.
//
//   const m = createRunCurve()
//   m.addFix(ts, creditedMeters)   // first call anchors the curve (metres ignored)
//   m.reclaim(meters)              // vehicle detector takes the tail back
//   m.distance(), m.movingSeconds(), m.avgPaceMinPerKm(), m.splits()
//
// Moving time = the hops whose own speed is >= MOVING_SPEED_MS (auto-pause);
// wall-clock elapsed is the caller's, kept separately.
//
// Splits are cut from the same curve: the crossing time of each boundary is
// interpolated inside the hop that crosses it, and each split's time is the
// MOVING time inside it. So  sum(split.meters) === distance()  and
// sum(split.seconds) === movingSeconds()  by construction (tested).
import { GAP_SECONDS } from '../constants/antiCheat'

export const MOVING_SPEED_MS = 0.5
export const SPLIT_METERS = 1000
// "Moving" is judged over a centred window, not per hop: the filter credits
// distance in lumps (decimated vertex hops), so single hops can be 0 m while
// the runner is plainly running.
export const MOVING_WINDOW_S = 10
// A hop longer than this is a signal gap or a pause (the filter credits it at
// most 1.5 m/s x dt): its time is never moving time.
export const MAX_MOVING_HOP_S = GAP_SECONDS

// One boolean per hop (samples[i] -> samples[i+1]): was the runner moving?
// A hop is moving when the average speed over the MOVING_WINDOW_S centred on
// it is >= speedMs. Shared by moving time, splits and the live pace window so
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
    flags[i - 1] =
      hopS <= MAX_MOVING_HOP_S &&
      span > 0 &&
      (distAt(hi) - distAt(lo)) / span >= speedMs
  }
  return flags
}

export function createRunCurve({
  movingSpeedMs = MOVING_SPEED_MS,
  splitMeters = SPLIT_METERS,
} = {}) {
  let samples = [] // {t, d}: cumulative credited metres at fix time t (ms)
  let baseMovingMs = 0 // moving time from before a seed() (a reloaded run)
  let seeded = false // true once seed() restarted the curve after a reload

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
    // (Splits then cover only what is tracked after the reload.)
    seed(tMs, totalMeters, movingMs = 0) {
      samples = [{ t: tMs, d: Math.max(0, totalMeters) }]
      baseMovingMs = Math.max(0, movingMs)
      seeded = true
    },

    // True when the curve was restarted from a reload (seed()): its splits only
    // cover what was tracked afterwards, so the UI must label them as partial.
    isPartial: () => seeded,

    // Takes `meters` back off the end of the curve (never below 0), so every
    // derived number - splits included - stays consistent with the total.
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

    // [{index, meters, seconds, paceMinPerKm, partial}] - the last one is the
    // partial remainder (omitted when the total is an exact multiple).
    splits() {
      const out = []
      let curM = 0
      let curS = 0
      const push = (partial) => {
        out.push({
          index: out.length + 1,
          meters: curM,
          seconds: curS,
          paceMinPerKm: curM > 0 && curS > 0 ? curS / 60 / (curM / 1000) : null,
          partial,
        })
        curM = 0
        curS = 0
      }
      const flags = movingFlags(samples, movingSpeedMs)
      for (let i = 1; i < samples.length; i++) {
        const a = samples[i - 1]
        const b = samples[i]
        const dd = b.d - a.d
        const dt = (b.t - a.t) / 1000
        const moving = flags[i - 1]
        if (dd <= 0) {
          if (moving) curS += dt // moving time with no credited metres
          continue
        }
        let remaining = dd
        while (curM + remaining >= splitMeters - 1e-9) {
          const part = splitMeters - curM
          if (moving) curS += dt * (part / dd)
          curM += part
          remaining -= part
          push(false)
        }
        if (remaining > 0) {
          curM += remaining
          if (moving) curS += dt * (remaining / dd)
        }
      }
      if (curM > 1e-9) push(true)
      else if (curS > 0) {
        // Moving seconds after the last metre: keep sum(seconds) = movingSeconds.
        if (out.length) out[out.length - 1].seconds += curS
        else push(true)
      }
      return out
    },

    // The cumulative curve, for the live-pace window (same stream, no copy of
    // the data elsewhere).
    samples: () => samples,
    reset() {
      samples = []
      baseMovingMs = 0
      seeded = false
    },
  }
}
