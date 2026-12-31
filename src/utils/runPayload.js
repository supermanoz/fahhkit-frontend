import { Capacitor } from '@capacitor/core'
import { toLocalDateTimeString } from './run'
import { clientRunIdOf } from './clientRunId'
import { POST_RUN_MODE, postRunModeOf } from './postRun'

// The backend's explicit run mode (RunCreateRequest.mode). Only Training asks
// for one: it makes the server skip territory processing entirely. Every
// other run omits it, so Conquer / PvP / Club War are byte-for-byte what they
// always were (the server derives their mode from challengeId / clubWarId).
export const BACKEND_RUN_MODE_TRAINING = 'TRAINING'
export function backendRunModeOf(run) {
  return postRunModeOf(run) === POST_RUN_MODE.TRAINING
    ? BACKEND_RUN_MODE_TRAINING
    : undefined
}

// Steps for the request: only a real count from the phone's motion sensor.
// Absent (never 0, never a guess) when the sensor was unavailable or counted
// nothing - the server then stores null and the UI hides the row.
export function stepsForPayload(run) {
  const n = Number(run?.stepCount ?? run?.steps)
  return Number.isFinite(n) && n > 0 ? Math.round(n) : undefined
}

// Where the steps / distance came from ('pedometer' | 'accelerometer';
// indoor distance: 'pedometer' | 'steps' | 'manual'). Audit context only - the
// server has no field for `stepsSource` / `indoor` / `distanceSource` yet and ignores them (docs/indoor-training-backend-ask.md).
// Sent only when there are steps, never for a guess.
export function stepsSourceForPayload(run) {
  return stepsForPayload(run) != null && run?.stepsSource
    ? String(run.stepsSource)
    : undefined
}

// POST /v1/run refuses a run with more than this many points, and a point
// whose timestamp is outside the run by more than the slack below. A queued
// run must never be refused for size, so the list is brought inside both.
export const MAX_RUN_POINTS = 20000
export const POINT_TIME_SLACK_MS = 5 * 60 * 1000

// Evenly thins `points` to at most `max`, always keeping the first and last
// (so the start, the finish and the order of the route are untouched).
export function thinPoints(points, max = MAX_RUN_POINTS) {
  if (!Array.isArray(points) || points.length <= max) return points ?? []
  if (max < 2) return points.slice(0, max)
  const out = new Array(max)
  const last = points.length - 1
  for (let i = 0; i < max; i++)
    out[i] = points[Math.round((i * last) / (max - 1))]
  return out
}

// Drops points stamped outside [start - slack, end + slack] (a clock hiccup)
// - unless that would leave nothing to send. Points without a usable
// timestamp are kept.
export function pointsWithinRun(points, startMs, endMs) {
  if (!Array.isArray(points)) return []
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return points
  const lo = startMs - POINT_TIME_SLACK_MS
  const hi = endMs + POINT_TIME_SLACK_MS
  const kept = points.filter((p) => {
    const t = Number(p?.timestamp)
    return !Number.isFinite(t) || (t >= lo && t <= hi)
  })
  return kept.length >= 2 || kept.length === points.length ? kept : points
}

const epochMs = (v) => {
  const t = new Date(v).getTime()
  return Number.isFinite(t) ? t : undefined
}

function clientPlatform() {
  try {
    const p = Capacitor.getPlatform()
    return p === 'ios' || p === 'android' ? p : 'web'
  } catch {
    return 'web'
  }
}

// The exact POST /v1/run body for a finished run (shared by the normal submit
// and the offline outbox, so both send the same thing). `clientRunId` is the
// idempotency key (created at run start; legacy runs derive one from startedAt).
// Every point carries `elevation` (GPS altitude, null when the phone has none).
// `offline: true` marks a run that was queued because the phone had no
// connection (the server stores it and applies its late-run rules);
// `clientSentAtEpochMs` is added at send time (api/runs.js createRun).
export function buildRunPayload(run, { offline = false } = {}) {
  const version = import.meta.env.VITE_APP_VERSION
  return {
    // Only the boss raid fight is logged against an event from here (that
    // run is the one a player gets); every other run stays eventId: null.
    // Never combined with `mode`: the server routes it by the event.
    eventId: run.isRaid && run.eventId ? run.eventId : null,
    // Every point: this is what the outbox keeps. Thinned only when sent
    // (utils/runPayloadCompact.js).
    points: pointsWithinRun(
      run.points,
      epochMs(run.startedAt),
      epochMs(run.endedAt)
    ),
    // One decimal (duration is already whole seconds): no 16-digit floats.
    distance: Math.round(run.distance * 10) / 10,
    duration: run.duration,
    // The tracker's own numbers, unrounded, for the server to keep next to
    // its own: distance as the distance filter credited it, `duration` named
    // for what it is (moving time), and wall clock minus manual pauses. The
    // server ignores fields it does not know yet.
    clientDistance: run.distance,
    movingTimeSeconds: run.duration,
    elapsedSeconds: run.elapsedSeconds,
    startedAt: toLocalDateTimeString(new Date(run.startedAt)),
    endedAt: toLocalDateTimeString(new Date(run.endedAt)),
    // Time-zone-safe times: the strings above carry no offset, the server
    // prefers these when present.
    startedAtEpochMs: epochMs(run.startedAt),
    endedAtEpochMs: epochMs(run.endedAt),
    challengeId: run.challengeId || undefined,
    clubWarId: run.clubWarId || undefined,
    clientRunId: clientRunIdOf(run),
    mode: backendRunModeOf(run),
    steps: stepsForPayload(run),
    stepsSource: stepsSourceForPayload(run),
    // Indoor (treadmill) Training: a TRAINING run with no points, whose
    // distance the player confirmed from the treadmill display. The server has
    // no field for this yet - it is sent so it can be stored/capped (see
    // docs/indoor-training-backend-ask.md); today it is ignored.
    indoor: run.isIndoor ? true : undefined,
    distanceSource: run.isIndoor ? run.distanceSource || 'manual' : undefined,
    // Whole-run audit flag from stop() (fast on average, no running gait);
    // absent when unknown.
    suspectedVehicle:
      typeof run.suspectedVehicle === 'boolean'
        ? run.suspectedVehicle
        : undefined,
    offline: Boolean(offline),
    appVersion: version ? String(version).slice(0, 32) : undefined,
    platform: clientPlatform(),
  }
}

// What the UI needs to list a queued run without opening its (large) payload.
export function buildRunSummary(run) {
  return {
    mode: postRunModeOf(run),
    isTraining: Boolean(run.isTraining),
    isIndoor: Boolean(run.isIndoor),
    distance: run.distance,
    duration: run.duration,
    startedAt: new Date(run.startedAt).toISOString(),
    endedAt: new Date(run.endedAt).toISOString(),
    pointCount: run.points?.length ?? 0,
    // The phone's own step count (null when the sensor had none).
    steps: stepsForPayload(run) ?? null,
    challengeId: run.challengeId || null,
    clubWarId: run.clubWarId || null,
    // The raid's event for the one-run guard (null for every other run).
    eventId: run.isRaid && run.eventId ? run.eventId : null,
  }
}

// Context recorded for audit/anti-cheat review. The server never trusts any of
// it for rewards; `queuedAtClientMs` lets it notice a device clock that was
// changed while offline (compare with its own receive time).
export function buildRunMeta({ heroId = null } = {}) {
  let platform = 'web'
  try {
    platform = Capacitor.getPlatform()
  } catch {
    // not available - stay 'web'
  }
  return {
    heroId,
    platform,
    userAgent: (typeof navigator !== 'undefined'
      ? navigator.userAgent
      : ''
    ).slice(0, 200),
    appVersion: import.meta.env.VITE_APP_VERSION || null,
    tzOffsetMinutes: new Date().getTimezoneOffset(),
    queuedAtClientMs: Date.now(),
  }
}
