import { haversineDistance } from './run'
import { bearingBetween } from './territoryGame'
import { estimateSpeed } from './speedEstimate'

// Which way the player faces, for the heading-up map. Pure (no DOM, no
// timers): the caller feeds GPS fixes and compass samples and polls poll() on
// its own clock, so every rule here is unit-testable.
//
// Two sources, one at a time:
//   'gps'     moving: the GPS course (direction of travel)
//   'compass' slow / stopped / no valid course: the phone compass
// The switch has hysteresis: entering 'gps' needs speed >= enterSpeedMps WITH
// a valid course for enterMs; leaving it needs speed < leaveSpeedMps (or no
// course) for leaveMs. The heading is then low-pass filtered on the circular
// angle and only reported when it moved more than the dead zone.
export const HEADING_CONFIG = {
  enterSpeedMps: 1.0,
  leaveSpeedMps: 0.6,
  enterMs: 2000,
  leaveMs: 3000,
  // A fix worse than this has no trustworthy course / speed.
  maxFixAccuracyM: 35,
  // No fix for this long counts as speed 0 and no course.
  staleFixMs: 4000,
  // Device gives no course: take it from the last ~8+ m of travel instead.
  derivedCourseMinM: 8,
  derivedCourseMaxAgeMs: 8000,
  // The compass is ignored above this error estimate (degrees) and when older
  // than compassMaxAgeMs.
  compassMaxAccuracyDeg: 30,
  compassMaxAgeMs: 2000,
  // Circular low-pass time constants (a sample dt later moves
  // 1 - exp(-dt / tau) of the way to the new value).
  tauCompassMs: 250,
  tauCourseMs: 500,
  // Changes smaller than this are not reported (no jitter) ...
  deadZoneDeg: 4,
  // ... and reports come at most this often (~12 per second).
  minEmitIntervalMs: 80,
}

// Only while the hidden debug switch is on (utils/mapDebug.js): a slow walk
// already counts as moving.
export const TEST_HEADING_OVERRIDES = {
  enterSpeedMps: 0.3,
  leaveSpeedMps: 0.15,
}

export const wrap360 = (d) => ((d % 360) + 360) % 360
// Signed shortest arc from a to b, in (-180, 180].
export function angleDiff(a, b) {
  const d = ((((b - a) % 360) + 540) % 360) - 180
  return d === -180 ? 180 : d
}

const validCourse = (h) => Number.isFinite(h) && h >= 0 && h <= 360

export function createHeadingFusion(overrides = {}) {
  const cfg = { ...HEADING_CONFIG, ...overrides }
  let source = 'compass'
  let history = [] // accepted fixes, newest last
  let fix = null // latest accepted fix { speed, course, derived, t }
  let compass = null // { deg, accuracyDeg, t }
  let compassPoor = false
  let enterSince = null
  let leaveSince = null
  let smoothed = null
  let lastSampleAt = null
  let output = null
  let lastEmitAt = null
  let switchReason = 'start: compass'

  function filter(candidate, tau, t) {
    if (smoothed === null) {
      smoothed = wrap360(candidate)
    } else {
      const dt = Math.max(1, Math.min(1000, t - (lastSampleAt ?? t)))
      const a = 1 - Math.exp(-dt / tau)
      smoothed = wrap360(smoothed + angleDiff(smoothed, candidate) * a)
    }
    lastSampleAt = t
  }

  const fixSpeed = (now) =>
    fix && now - fix.t <= cfg.staleFixMs ? fix.speed : 0
  const fixCourse = (now) =>
    fix && now - fix.t <= cfg.staleFixMs ? fix.course : null

  function evaluate(now) {
    const speed = fixSpeed(now)
    const hasCourse = fixCourse(now) !== null
    if (source === 'compass') {
      leaveSince = null
      if (speed >= cfg.enterSpeedMps && hasCourse) {
        if (enterSince === null) enterSince = now
        if (now - enterSince >= cfg.enterMs) {
          source = 'gps'
          enterSince = null
          switchReason = `moving ${speed.toFixed(1)} m/s with a course`
        }
      } else {
        enterSince = null
      }
    } else {
      enterSince = null
      if (speed < cfg.leaveSpeedMps || !hasCourse) {
        if (leaveSince === null) leaveSince = now
        if (now - leaveSince >= cfg.leaveMs) {
          source = 'compass'
          leaveSince = null
          switchReason = hasCourse
            ? `slow ${speed.toFixed(1)} m/s`
            : 'no valid course'
        }
      } else {
        leaveSince = null
      }
    }
  }

  return {
    // f: { lat, lng, accuracy?, speed?, heading?, t (ms) }
    pushFix(f) {
      if (
        !f ||
        !Number.isFinite(f.lat) ||
        !Number.isFinite(f.lng) ||
        !Number.isFinite(f.t)
      )
        return
      if (f.accuracy != null && f.accuracy > cfg.maxFixAccuracyM) return
      history.push({ lat: f.lat, lng: f.lng, t: f.t, accuracy: f.accuracy })
      history = history.filter((p) => f.t - p.t <= 40000).slice(-30)
      const speed = estimateSpeed(f, history).speed
      let course = validCourse(f.heading) ? wrap360(f.heading) : null
      let derived = false
      if (course === null && speed >= cfg.enterSpeedMps) {
        for (let i = history.length - 2; i >= 0; i -= 1) {
          if (f.t - history[i].t > cfg.derivedCourseMaxAgeMs) break
          if (haversineDistance(history[i], f) >= cfg.derivedCourseMinM) {
            course = bearingBetween(history[i], f)
            derived = true
            break
          }
        }
      }
      fix = { speed, course, derived, t: f.t }
      evaluate(f.t)
      if (source === 'gps' && course !== null) {
        filter(course, cfg.tauCourseMs, f.t)
      }
    },

    // Degrees clockwise from north (already corrected for screen rotation),
    // accuracyDeg = the platform's error estimate or null when it gives none.
    pushCompass(deg, accuracyDeg, t) {
      if (!Number.isFinite(deg) || !Number.isFinite(t)) return
      compassPoor =
        accuracyDeg != null && accuracyDeg > cfg.compassMaxAccuracyDeg
      compass = { deg: wrap360(deg), accuracyDeg, t }
      if (source === 'compass' && !compassPoor) {
        filter(compass.deg, cfg.tauCompassMs, t)
      }
    },

    // Call on the caller's clock. Returns the heading in [0,360) when the map
    // should move, otherwise null.
    poll(now) {
      evaluate(now)
      if (smoothed === null) return null
      if (lastEmitAt !== null && now - lastEmitAt < cfg.minEmitIntervalMs)
        return null
      if (
        output !== null &&
        Math.abs(angleDiff(output, smoothed)) < cfg.deadZoneDeg
      )
        return null
      output = smoothed
      lastEmitAt = now
      return output
    },

    current() {
      return output
    },
    debug(now = Date.now()) {
      return {
        source,
        switchReason,
        speed: fixSpeed(now),
        course: fixCourse(now),
        courseDerived: fix?.derived ?? false,
        compass: compass ? compass.deg : null,
        compassAccuracy: compass ? compass.accuracyDeg : null,
        compassPoor,
        compassAgeMs: compass ? now - compass.t : null,
        smoothed,
        output,
      }
    },
    reset() {
      source = 'compass'
      history = []
      fix = compass = null
      compassPoor = false
      enterSince = leaveSince = null
      smoothed = output = lastSampleAt = lastEmitAt = null
      switchReason = 'start: compass'
    },
  }
}
