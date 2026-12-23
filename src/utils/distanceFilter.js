// Counted-distance filter for a live run: turns noisy GPS fixes into the
// distance the run is credited with. Pure - no React/DOM - so it is unit-tested
// and simulated directly (see distanceFilter.test.js / fraudSim.test.js).
//
// WHY: the distance between two imprecise fixes is mostly GPS wobble. Summing
// raw hops credits a phone lying still with hundreds of metres, and inflates a
// real walk several times over. This is DISTANCE ACCURACY only: the vehicle /
// fraud detector (utils/vehicleDetection.js) still sees every raw fix and
// judges speed from them, untouched. The raw points also stay as they are for
// the route display and the upload; only the credited length changes.
//
// HOW (per fix, after the tracker's own 20 m accuracy gate):
//   STATIONARY  an anchor holds. A fix adds nothing unless it is beyond
//               max(1.5 x its accuracy, 8 m) from the anchor AND consistent
//               with real movement (device speed >= 0.6 m/s, or 3+ fixes in a
//               row beyond that radius in a consistent direction while the
//               chip does not say "still"). Footstep sensor: no steps for 10 s
//               plus low speed holds the anchor regardless. Not confirmed =
//               drift (anchor stays, nudged slowly towards the mean).
//   MOVING      each fix adds its own increment (see estimate()); 3 fixes in a
//               row at ~0 speed go back to STATIONARY. With no chip speed: 3
//               fixes all within anchorMinRadiusM (8 m) of their centroid whose
//               path is slower than stopPathSpeedMs (1 m/s). (Accuracy-sized
//               radii would read a slow jog as stopped.)
//   On confirming movement the increments held since the anchor are credited,
//   so nothing is lost at the start of a walk.
//   estimate(): POSITION-FIRST for every fix: the chord between lightly
//               smoothed positions (EMA 0.5, 0.25 for fixes worse than
//               smoothingPoorAboveM = 10 m), decimated to a minimum vertex spacing
//               (max(vertexMinM, 1.5 x accuracy)) and deflated by 0.12 x
//               accuracy in quadrature so wobble adds no length. The
//               chip's (Doppler) speed is only a CAP (1.5 x speed x time), never
//               credited as speed x dt; every increment is also capped at
//               maxSpeed x dt.
//
// TUNED CONSTANTS (calibrated against src/test/fraudSim.js, 20 seeds, no chip
// speed, 13-15 m accuracy) - the existing fraudSim thresholds bound them:
//   vertexAccuracyFactor 1.5   min vertex spacing = max(3 m, 1.5 x accuracy)
//   hopNoiseFactor       0.12  each chord loses 0.12 x accuracy in quadrature
//   bufferMax            8     20 breaks the "chip stuck at 0.5 m/s" test
// Known bias: +2-3 % mean at 1.0 m/s (worst single run ~ +5 %), +0.3-2 % at
// 1.4-2.8 m/s. Raising spacing/deflation further breaks the stop-and-go test.
import { haversineDistance } from './run'
import { validDeviceSpeed } from './vehicleDetection'
import { GAP_SECONDS } from '../constants/antiCheat'

export const DISTANCE_FILTER_CONFIG = Object.freeze({
  // Fixes worse than this never count at all (the tracker's own gate, 20 m,
  // already runs first; this keeps the filter correct when fed raw data).
  dropAccuracyM: 30,
  // A fix must be this far from the anchor to count as movement:
  // max(anchorAccuracyFactor x its accuracy, anchorMinRadiusM).
  anchorAccuracyFactor: 1.5,
  anchorMinRadiusM: 8,
  // Chip speed at/above this = moving. Below stillSpeedMs the chip says "not
  // moving": sustained displacement alone is then not believed.
  movingSpeedMs: 0.6,
  stillSpeedMs: 0.3,
  // A chip speed at/above movingSpeedMs must hold for this many fixes in a
  // row (the newest included) to confirm movement: one noisy Doppler reading
  // must not start counting.
  movingConfirmFixes: 2,
  // Consecutive fixes beyond the radius, in a consistent direction (all
  // bearings from the anchor within this tolerance of the first), that
  // confirm movement when the chip gives no (or a low) speed.
  sustainedFixes: 3,
  sustainedBearingToleranceDeg: 60,
  // While drifting, the anchor moves this fraction of the way to each fix
  // that is inside the radius (0 = never moves).
  anchorDriftPull: 0.1,
  // Fastest credited speed for a running mode (m/s). An increment above
  // maxSpeedMs x dt is capped - a GPS jump never credits more than that.
  maxSpeedMs: 8,
  // Footsteps: this long with no step AND speed below stepQuietMaxSpeedMs =
  // stationary (in either state). Skipped - never a failure - without a
  // working sensor, and while the accelerometer shows body motion (steps the
  // peak detector missed, e.g. an armband): see secondsSinceStep().
  stepQuietSeconds: 10,
  stepQuietMaxSpeedMs: 0.6,
  // Fixes worse than this get the lighter smoothing weight. (Chip speed is no
  // longer credited directly - see estimate().)
  dopplerAboveAccuracyM: 3,
  // Fixes worse than this get the lighter smoothingAlphaPoor weight.
  smoothingPoorAboveM: 10,
  // A hop longer than dopplerCapFactor x max(speed, dopplerCapMinSpeedMs) x dt
  // is cut to that. The floor stops a chip that wrongly reports ~0 from
  // zeroing a real hop.
  dopplerCapFactor: 1.5,
  dopplerCapMinSpeedMs: 1,
  // Longest the smoothed path can trail the real position (flushTail()).
  tailLagSeconds: 5,
  // Position smoothing (EMA weight of the newest fix; the lighter weight is
  // used for imprecise fixes) and the minimum spacing between counted vertices
  // of the smoothed path (grows with the fix's accuracy: tiny zigzags and
  // wobble smaller than the uncertainty must not add length).
  smoothingAlpha: 0.5,
  smoothingAlphaPoor: 0.25,
  vertexMinM: 3,
  vertexAccuracyFactor: 1.5,
  // Each credited chord loses hopNoiseFactor x accuracy of noise in quadrature.
  hopNoiseFactor: 0.12,
  // Fixes in a row at ~0 speed that end MOVING.
  stopConfirmFixes: 3,
  // No chip speed: the stop-confirming fixes must also trace a path slower
  // than this (m/s) - see process().
  stopPathSpeedMs: 1,
  // Longer than this between fixes = signal gap: the straight line is NOT
  // credited beyond gapCreditSpeedMs x dt (0 when stationary), and the filter
  // restarts from the new fix.
  gapSeconds: GAP_SECONDS,
  gapCreditSpeedMs: 1.5,
  // A gap of up to gapLastSpeedMaxS whose two ends show real movement (sparse
  // background fixes) is credited as the straight line, up to this speed. The
  // live vehicle detector gets no evidence from gaps: only the whole-run flag
  // (utils/vehicleSuspicion.js) covers them.
  sparseGapSpeedMs: 6,
  // A gap of gapSeconds..gapLastSpeedMaxS that starts while MOVING is credited
  // at the speed the runner was just credited at (over the last
  // lastSpeedWindowS of MOVING hops, capped at maxSpeedMs), not gapCreditSpeedMs.
  gapLastSpeedMaxS: 60,
  lastSpeedWindowS: 15,
  lastSpeedMinS: 6,
  // Fixes remembered since the anchor (movement-start credit / direction).
  bufferMax: 8,
  // Calibration histogram upper bounds (m); the last bucket is "above".
  histogramBoundsM: Object.freeze([5, 10, 15, 20, 30]),
})

export const FilterState = Object.freeze({
  STATIONARY: 'stationary',
  MOVING: 'moving',
})

const toRad = (d) => (d * Math.PI) / 180
function bearingDeg(a, b) {
  const dLng = toRad(b.lng - a.lng)
  const y = Math.sin(dLng) * Math.cos(toRad(b.lat))
  const x =
    Math.cos(toRad(a.lat)) * Math.sin(toRad(b.lat)) -
    Math.sin(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.cos(dLng)
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360
}
const angleDiff = (a, b) => {
  const d = Math.abs(a - b) % 360
  return d > 180 ? 360 - d : d
}

const tailNoiseFactor = 0.6

export function createDistanceFilter(overrides = {}) {
  const cfg = { ...DISTANCE_FILTER_CONFIG, ...overrides }
  let state = FilterState.STATIONARY
  let anchor = null // {lat,lng}
  let lastFix = null
  let smoothed = null
  let vertex = null
  let vertexTs = 0 // timestamp the vertex was last set
  let buffer = [] // {fix, est}
  let lowSpeedStreak = 0
  let recent = [] // last fixes while moving (no-speed stop detection)
  let moveLog = [] // {dt, est, speed} of recent MOVING hops (last credited speed)
  let stats = freshStats()

  function freshStats() {
    return {
      fixes: 0,
      rawMeters: 0,
      countedMeters: 0,
      driftDrops: 0,
      accuracyDropped: 0,
      histogram: new Array(cfg.histogramBoundsM.length + 1).fill(0),
    }
  }

  function bucketOf(accuracy) {
    if (accuracy == null) return 0
    const i = cfg.histogramBoundsM.findIndex((b) => accuracy <= b)
    return i === -1 ? cfg.histogramBoundsM.length : i
  }

  // A fix the tracker rejected before it got here (e.g. worse than 20 m):
  // counted only for the accuracy histogram.
  function noteRejectedFix(accuracy) {
    stats.accuracyDropped += 1
    stats.histogram[bucketOf(accuracy)] += 1
  }

  function smooth(fix) {
    const alpha =
      (fix.accuracy ?? 0) > cfg.smoothingPoorAboveM
        ? cfg.smoothingAlphaPoor
        : cfg.smoothingAlpha
    smoothed = smoothed
      ? {
          lat: smoothed.lat + alpha * (fix.lat - smoothed.lat),
          lng: smoothed.lng + alpha * (fix.lng - smoothed.lng),
        }
      : { lat: fix.lat, lng: fix.lng }
    if (!vertex) {
      vertex = smoothed
      vertexTs = fix.timestamp
    }
  }

  function setVertex(ts) {
    vertex = smoothed
    vertexTs = ts
  }

  // Credited length of the hop lastFix -> fix. POSITION-FIRST: always the chord
  // between lightly smoothed positions, decimated to a minimum vertex spacing
  // (tiny zigzags and wobble smaller than the uncertainty add nothing). The
  // chip's own (Doppler) speed is only a CAP, never the credited value: a hop
  // longer than dopplerCapFactor x speed x (time since the vertex) is cut down
  // to that. Speed readings are biased/lagged/smoothed on real phones, so
  // crediting speed x dt directly skewed distance and pace. Every increment is
  // also capped at maxSpeed x dt.
  function estimate(prev, fix, dt, speed) {
    const accuracy = Math.max(prev.accuracy ?? 0, fix.accuracy ?? 0)
    const hop = haversineDistance(vertex, smoothed)
    const minHop = Math.max(cfg.vertexMinM, cfg.vertexAccuracyFactor * accuracy)
    if (hop < minHop) return 0
    const sinceVertex = Math.max(dt, (fix.timestamp - vertexTs) / 1000)
    // A chord between two noisy positions reads ~sqrt(L^2 + noise^2): take the
    // noise's share out in quadrature (as flushTail() does for the tail).
    const noise = cfg.hopNoiseFactor * accuracy
    const trueHop = Math.sqrt(Math.max(0, hop * hop - noise * noise))
    let credited = Math.min(trueHop, cfg.maxSpeedMs * sinceVertex)
    if (speed != null) {
      credited = Math.min(
        credited,
        cfg.dopplerCapFactor *
          Math.max(speed, cfg.dopplerCapMinSpeedMs) *
          sinceVertex
      )
    }
    setVertex(fix.timestamp)
    return credited
  }

  // Speed credited across a gap that started while MOVING.
  function gapCreditSpeed(gapDt) {
    if (gapDt > cfg.gapLastSpeedMaxS) return cfg.gapCreditSpeedMs
    const secs = moveLog.reduce((a, h) => a + h.dt, 0)
    if (secs < cfg.lastSpeedMinS) return cfg.gapCreditSpeedMs
    // Prefer the chip's own speed (time-weighted) when most hops have one: the
    // credited metres arrive in vertex-sized chunks, so a short window
    // over- or under-reads them.
    const withSpeed = moveLog.filter((h) => h.speed != null)
    const speedSecs = withSpeed.reduce((a, h) => a + h.dt, 0)
    if (speedSecs >= secs / 2) {
      const mean = withSpeed.reduce((a, h) => a + h.speed * h.dt, 0) / speedSecs
      return Math.min(mean, cfg.maxSpeedMs)
    }
    const meters = moveLog.reduce((a, h) => a + h.est, 0)
    return Math.min(meters / secs, cfg.maxSpeedMs)
  }

  function radiusFor(fix) {
    return Math.max(
      cfg.anchorAccuracyFactor * (fix.accuracy ?? 0),
      cfg.anchorMinRadiusM
    )
  }

  function sustained() {
    const n = cfg.sustainedFixes
    if (buffer.length < n) return false
    const tail = buffer.slice(-n)
    const first = bearingDeg(anchor, tail[0].fix)
    return tail.every(
      ({ fix: f }) =>
        haversineDistance(anchor, f) > radiusFor(f) &&
        angleDiff(bearingDeg(anchor, f), first) <=
          cfg.sustainedBearingToleranceDeg
    )
  }

  // fix: {lat, lng, timestamp, accuracy, speed}. ctx.secondsSinceStep: null
  // when there is no usable step sensor, else seconds since the last step.
  // Returns {meters, dropped, state}.
  function process(fix, { secondsSinceStep = null } = {}) {
    if (fix.accuracy != null && fix.accuracy > cfg.dropAccuracyM) {
      noteRejectedFix(fix.accuracy)
      return { meters: 0, dropped: true, state }
    }
    stats.fixes += 1
    stats.histogram[bucketOf(fix.accuracy)] += 1
    const speed = validDeviceSpeed(fix.speed)
    if (!lastFix) {
      anchor = { lat: fix.lat, lng: fix.lng }
      lastFix = fix
      smooth(fix)
      return { meters: 0, dropped: false, state }
    }
    const dt = (fix.timestamp - lastFix.timestamp) / 1000
    if (dt <= 0) return { meters: 0, dropped: true, state }
    stats.rawMeters += haversineDistance(lastFix, fix)
    if (dt > cfg.gapSeconds) {
      // Signal / background gap: credit at most the straight line, capped by
      // speed x dt (and only if we were MOVING, or the gap itself shows real
      // movement), then restart anchor,
      // smoothing and vertex at this fix. Without the second case a backgrounded
      // phone sending fixes > gapSeconds apart could never leave STATIONARY
      // (where a reload or resume puts it) and nothing more was ever credited.
      const chord = haversineDistance(lastFix, fix)
      const gapSpeed = chord / dt
      const movedAcrossGap =
        chord > radiusFor(lastFix) + radiusFor(fix) &&
        gapSpeed <= cfg.maxSpeedMs &&
        (speed ?? gapSpeed) >= cfg.movingSpeedMs
      const capMs =
        movedAcrossGap && dt <= cfg.gapLastSpeedMaxS
          ? cfg.sparseGapSpeedMs
          : gapCreditSpeed(dt)
      const meters =
        state === FilterState.MOVING || movedAcrossGap
          ? Math.min(chord, capMs * dt)
          : 0
      moveLog = []
      lastFix = fix
      smoothed = { lat: fix.lat, lng: fix.lng }
      setVertex(fix.timestamp)
      anchor = { lat: fix.lat, lng: fix.lng }
      buffer = []
      recent = [fix]
      lowSpeedStreak = 0
      stats.countedMeters += meters
      return { meters, dropped: false, state }
    }
    smooth(fix)
    const est = estimate(lastFix, fix, dt, speed)
    lastFix = fix

    if (state === FilterState.STATIONARY) {
      buffer.push({ fix, est, speed })
      if (buffer.length > cfg.bufferMax) buffer.shift()
      const d = haversineDistance(anchor, fix)
      const quiet =
        secondsSinceStep != null &&
        secondsSinceStep >= cfg.stepQuietSeconds &&
        (speed == null || speed < cfg.stepQuietMaxSpeedMs)
      const chipSaysStill = speed != null && speed < cfg.stillSpeedMs
      let confirmed = false
      if (!quiet && d > radiusFor(fix)) {
        confirmed =
          (speed != null &&
            speed >= cfg.movingSpeedMs &&
            buffer.length >= cfg.movingConfirmFixes &&
            buffer
              .slice(-cfg.movingConfirmFixes)
              .every((b) => b.speed != null && b.speed >= cfg.movingSpeedMs)) ||
          (!chipSaysStill && sustained())
      }
      if (!confirmed) {
        stats.driftDrops += 1
        if (d <= radiusFor(fix)) {
          anchor = {
            lat: anchor.lat + cfg.anchorDriftPull * (fix.lat - anchor.lat),
            lng: anchor.lng + cfg.anchorDriftPull * (fix.lng - anchor.lng),
          }
        }
        return { meters: 0, dropped: true, state }
      }
      // Movement confirmed: credit everything held since the anchor.
      const meters = buffer.reduce((sum, b) => sum + b.est, 0)
      buffer = []
      state = FilterState.MOVING
      moveLog = []
      anchor = { lat: fix.lat, lng: fix.lng }
      lowSpeedStreak = 0
      recent = [fix]
      stats.countedMeters += meters
      return { meters, dropped: false, state }
    }

    // MOVING
    const quietNow =
      secondsSinceStep != null &&
      secondsSinceStep >= cfg.stepQuietSeconds &&
      (speed == null || speed < cfg.stepQuietMaxSpeedMs)
    recent.push(fix)
    if (recent.length > cfg.stopConfirmFixes) recent.shift()
    let stopped
    if (quietNow) stopped = true
    else if (speed != null) stopped = speed < cfg.stillSpeedMs
    else {
      // No chip speed: judge from the last fixes alone. Wobble-sized radii
      // (1.5 x accuracy) swallow a real 1-1.5 m/s jog, so the fixes must sit
      // within the fixed anchorMinRadiusM of their centroid AND the path they
      // trace must be slow (< stopPathSpeedMs x elapsed time).
      const c = {
        lat: recent.reduce((s, f) => s + f.lat, 0) / recent.length,
        lng: recent.reduce((s, f) => s + f.lng, 0) / recent.length,
      }
      let pathM = 0
      for (let i = 1; i < recent.length; i++) {
        pathM += haversineDistance(recent[i - 1], recent[i])
      }
      const elapsedS =
        (recent[recent.length - 1].timestamp - recent[0].timestamp) / 1000
      stopped =
        recent.length >= cfg.stopConfirmFixes &&
        recent.every((f) => haversineDistance(c, f) <= cfg.anchorMinRadiusM) &&
        pathM < cfg.stopPathSpeedMs * elapsedS
    }
    lowSpeedStreak = stopped ? lowSpeedStreak + 1 : 0
    moveLog.push({ dt, est, speed })
    let logged = moveLog.reduce((a, h) => a + h.dt, 0)
    while (moveLog.length > 1 && logged - moveLog[0].dt >= cfg.lastSpeedWindowS)
      logged -= moveLog.shift().dt
    stats.countedMeters += est
    if (lowSpeedStreak >= cfg.stopConfirmFixes) {
      state = FilterState.STATIONARY
      anchor = { lat: fix.lat, lng: fix.lng }
      buffer = []
      lowSpeedStreak = 0
      setVertex(fix.timestamp)
    }
    return { meters: est, dropped: false, state }
  }

  // The smoothed path trails the real position by a few hops, so the last
  // stretch of a moving run is not credited yet. Called once when the run
  // ends: credits that tail (minus half the last fix's uncertainty), capped at
  // maxSpeed x time. 0 unless MOVING.
  function flushTail() {
    if (state !== FilterState.MOVING || !lastFix || !vertex) return 0
    // lastFix is a raw (noisy) fix: remove the noise's share of the chord in
    // quadrature (a chord of true length L between noisy ends reads ~sqrt(L^2 +
    // noise^2)), so small tails vanish but a real tail keeps almost all of it.
    const noise = tailNoiseFactor * (lastFix.accuracy ?? 0)
    const chord = haversineDistance(vertex, lastFix)
    const tail = Math.sqrt(Math.max(0, chord * chord - noise * noise))
    // The smoother's lag is ~3 hops (<= tailLagSeconds), so that is all the
    // tail can be worth at the speed ceiling.
    const seconds = Math.max(
      cfg.tailLagSeconds,
      (lastFix.timestamp - vertexTs) / 1000
    )
    const meters = Math.max(0, Math.min(tail, cfg.maxSpeedMs * seconds))
    vertex = { lat: lastFix.lat, lng: lastFix.lng }
    vertexTs = lastFix.timestamp
    stats.countedMeters += meters
    return meters
  }

  // After a pause/resume (or any deliberate break): start fresh from here.
  function rebase(fix) {
    state = FilterState.STATIONARY
    moveLog = []
    anchor = { lat: fix.lat, lng: fix.lng }
    lastFix = fix
    smoothed = { lat: fix.lat, lng: fix.lng }
    setVertex(fix.timestamp)
    buffer = []
    recent = []
    lowSpeedStreak = 0
  }

  return {
    process,
    rebase,
    flushTail,
    noteRejectedFix,
    getState: () => state,
    // Calibration numbers (dev/debug only): raw path length of the fixes
    // processed vs the length credited, fixes held as drift, and how many
    // fixes fell in each accuracy band.
    getStats: () => ({
      ...stats,
      histogram: [...stats.histogram],
      state,
    }),
  }
}

// Label for each calibration histogram bucket, e.g. ['<=5','<=10',...,'>30'].
export function histogramLabels(
  bounds = DISTANCE_FILTER_CONFIG.histogramBoundsM
) {
  return [...bounds.map((b) => `<=${b}`), `>${bounds[bounds.length - 1]}`]
}
