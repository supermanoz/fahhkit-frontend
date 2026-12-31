// THE one place that turns "what happened to this run" into player wording.
//
// Rules (see also constants/runMessages.js for the in-run / GPS wording):
//   * keyed by the server's `outcome` / `rejectionReason` / run `errorCode`,
//     NEVER by its free-text `message` (that text is for developers);
//   * every result = title + ONE sentence why + ONE sentence what to do +
//     buttons. Nothing says "checking" or "check back later" without an
//     answer; a waiting state always says the run is saved;
//   * a raw code is only ever returned in `details` - the small, copyable
//     "Details" line - never inside title / why / todo;
//   * an unknown outcome or code gets a friendly generic fallback.
//
// Every describe*() returns:
//   { kind, tone, title, why, todo, details, actions: ['ok'|'retry'|'discard'|
//     'support'], retryable }
import { logEventOnce } from './crashLog'
import { getTerritoryRules } from '../game/territoryRules'
import { formatArea } from './formatArea'
import {
  LATE_TERRITORY_COPY,
  LATE_TERRITORY_DAYS,
  MAX_SUBMISSION_AGE_DAYS,
} from './runLate'
import { GAME_CONTACT_EMAIL } from '../constants/gameLegal'

export const RUN_ACTION = Object.freeze({
  OK: 'ok',
  RETRY: 'retry',
  DISCARD: 'discard',
  SUPPORT: 'support',
})

// Seconds of "Scoring your run..." before the wording changes to "taking
// longer than usual" (polling continues in the background).
export const SLOW_PROCESSING_SECONDS = 45

export const SUPPORT_EMAIL = GAME_CONTACT_EMAIL
export const supportMailto = (subject = 'Run problem') =>
  `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}`

const OK = [RUN_ACTION.OK]

function model(kind, tone, title, why, todo, details, actions = OK, extra) {
  return {
    kind,
    tone,
    title,
    why,
    todo,
    details: details || null,
    actions,
    retryable: actions.includes(RUN_ACTION.RETRY),
    ...extra,
  }
}

const formatMeters = (m) => `${Math.round(m)} m`
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null)

// ---- mode of a scored, no-territory run -----------------------------------
// `mode` is the app's post-run mode (training / raid / club_war / pvp) or the
// server's own mode string.
function modeKey(mode) {
  const m = String(mode ?? '').toLowerCase()
  if (m.includes('train')) return 'training'
  if (m.includes('raid') || m.includes('boss')) return 'raid'
  if (m.includes('war')) return 'club_war'
  if (m.includes('pvp') || m.includes('race')) return 'pvp'
  return 'other'
}

const NON_TERRITORY = {
  training: [
    'Training run scored',
    'Training earns XP, not territory.',
    'Start a territory run to claim land.',
  ],
  raid: [
    'Raid run scored',
    'Raid runs count for the raid, not territory.',
    'Start a territory run to claim land.',
  ],
  club_war: [
    'Club war run scored',
    'War runs earn club points, not territory.',
    'Start a territory run to claim land.',
  ],
  pvp: [
    'Race run scored',
    'Races are decided by time, not territory.',
    'Start a territory run to claim land.',
  ],
  other: [
    'Run scored',
    "This run mode doesn't claim territory.",
    'Start a territory run to claim land.',
  ],
}

// ---- scoring outcome (RunScoreBreakdown, status READY) --------------------
// breakdown: { outcome, rejectionReason, loopClosureGapMeters,
//              enclosedAreaSqMeters, ... }. breakdown.message (the server's
//              own reason) is shown only for CHEAT_DETECTED.
// `loop` (optional): the client's own diagnoseLoop() of the submitted track.
// The server only says LOOP_NOT_CLOSED; this is what lets the copy tell "you
// never came back" from "your lasso closed but was too small".
export function serverReason(breakdown) {
  const text = breakdown?.message
  return typeof text === 'string' && text.trim()
    ? text.trim().slice(0, 240)
    : null
}

export function describeRunOutcome(breakdown, { mode, loop } = {}) {
  const rules = getTerritoryRules()
  const outcome = breakdown?.outcome
  const reason = breakdown?.rejectionReason
  if (breakdown?.runId && outcome && !String(outcome).startsWith('SUCCESS')) {
    logEventOnce(
      'reject',
      `run ${breakdown.runId} ${outcome} ${reason ?? '-'} "${breakdown.message ?? ''}"`
    )
  }
  switch (outcome) {
    case 'SUCCESS':
      return model(
        'SUCCESS',
        'success',
        'Territory claimed!',
        'Your loop closed. This ground is yours.',
        'Keep running to defend it.',
        null
      )
    case 'SUCCESS_NO_CAPTURE':
      return model(
        'SUCCESS_NO_CAPTURE',
        'info',
        'Loop counted',
        'A stronger score holds this area.',
        'Run harder or bigger to take it.',
        outcome
      )
    case 'CHEAT_DETECTED':
      return model(
        'CHEAT_DETECTED',
        'warning',
        "Run couldn't be counted",
        serverReason(breakdown) ??
          'Speed looked like a vehicle, or GPS jumped.',
        'Run again in open sky.',
        outcome
      )
    case 'NON_TERRITORY_SCORED': {
      const [title, why, todo] = NON_TERRITORY[modeKey(mode)]
      return model('NON_TERRITORY_SCORED', 'success', title, why, todo, null)
    }
    case 'TERRITORY_NOT_ROLLED_OUT':
      return model(
        'TERRITORY_NOT_ROLLED_OUT',
        'info',
        'Not live in your area yet',
        'Scored on pace and effort only.',
        'Request your area below.',
        outcome,
        OK,
        { isRolloutRejection: true }
      )
    case 'LATE_NO_TERRITORY':
      return model(
        'LATE_NO_TERRITORY',
        'info',
        'Uploaded too late for territory',
        LATE_TERRITORY_COPY.message,
        `Upload within ${LATE_TERRITORY_DAYS} days to claim land.`,
        outcome
      )
    case 'LOOP_NOT_CLOSED':
      return describeLoopReason(
        reason || 'LOOP_NOT_CLOSED',
        breakdown,
        rules,
        loop
      )
    default:
      // A rejection reason without a recognised outcome still gets its own
      // wording; anything else is the generic fallback.
      if (reason) return describeLoopReason(reason, breakdown, rules, loop)
      return describeUnknownOutcome(outcome)
  }
}

function describeLoopReason(reason, breakdown, rules, loop) {
  switch (reason) {
    case 'NOT_ENOUGH_POINTS':
      return model(
        'NOT_ENOUGH_POINTS',
        'warning',
        'Too few GPS points',
        `Not enough points to draw a loop (${rules.minPoints} needed).`,
        'Check GPS and run a bit longer.',
        reason
      )
    case 'AREA_TOO_SMALL': {
      const area = num(breakdown?.enclosedAreaSqMeters)
      return model(
        'AREA_TOO_SMALL',
        'warning',
        'Loop too small',
        area != null
          ? `Your loop covered ${formatArea(area)}; ${formatArea(rules.minEnclosedAreaSqMeters)} needed.`
          : `Loops need ${formatArea(rules.minEnclosedAreaSqMeters)} to count.`,
        'Run a bigger loop.',
        reason,
        OK,
        // Real numbers for the Run Report Card's meter (null = no meter).
        {
          meter:
            area != null
              ? {
                  gotSqMeters: area,
                  neededSqMeters: num(rules.minEnclosedAreaSqMeters),
                }
              : null,
        }
      )
    }
    case 'INVALID_GEOMETRY_AFTER_REPAIR':
      return model(
        'INVALID_GEOMETRY_AFTER_REPAIR',
        'warning',
        'Route crossed itself',
        'Your path crossed itself.',
        'Run a simple loop.',
        reason
      )
    case 'LOOP_NOT_CLOSED':
    default: {
      const gap = num(breakdown?.loopClosureGapMeters)
      const limit = Math.round(rules.closureThresholdMeters)
      // A lasso whose loop closed on its own path, just too small: say so.
      const subArea = num(loop?.subLoop?.areaSqMeters)
      if (subArea != null) {
        return describeLoopReason(
          'AREA_TOO_SMALL',
          { ...breakdown, enclosedAreaSqMeters: subArea },
          rules
        )
      }
      // "Finish near the start" is only true when nothing in the track closes.
      // A closing sub-loop the server still refused (unusable shape): don't
      // point at the start. (No local track = unknown: the original copy.)
      if (loop?.subLoop) {
        return model(
          'LOOP_NOT_CLOSED',
          'warning',
          'Loop not closed',
          `The run needs a loop that closes within ${limit} m of itself.`,
          'Run a loop that meets your own path.',
          reason || 'LOOP_NOT_CLOSED'
        )
      }
      return model(
        'LOOP_NOT_CLOSED',
        'warning',
        'Loop not closed',
        gap != null
          ? `You ended ${formatMeters(gap)} from the start.`
          : 'You ended too far from the start.',
        `Finish within ${limit} m of the start.`,
        reason || 'LOOP_NOT_CLOSED'
      )
    }
  }
}

function describeUnknownOutcome(outcome) {
  return model(
    'UNKNOWN_OUTCOME',
    'info',
    'Run saved',
    'Your run was saved and scored.',
    'See your history for the result.',
    outcome || null
  )
}

// ---- waiting / failed states ----------------------------------------------
export function describeProcessing({ slow = false } = {}) {
  return slow
    ? model(
        'PROCESSING_SLOW',
        'info',
        'Taking longer than usual',
        'Your run is saved.',
        "We'll notify you when it's done.",
        null
      )
    : model(
        'PROCESSING',
        'info',
        'Scoring your run…',
        'Your run is saved.',
        'This takes a few seconds.',
        null,
        []
      )
}

// Processing failed for good (score status FAILED).
// `canRetry`: only when the backend has a re-score endpoint (it has none yet).
export function describeFailed({ canRetry = false } = {}) {
  return model(
    'FAILED',
    'warning',
    "Couldn't score this run",
    'Your run is saved.',
    'Try later or contact support.',
    'FAILED',
    canRetry
      ? [RUN_ACTION.RETRY, RUN_ACTION.SUPPORT, RUN_ACTION.OK]
      : [RUN_ACTION.SUPPORT, RUN_ACTION.OK]
  )
}

// A boss run the server refused. The one place its free text is shown: a new
// refusal reason must reach the player without an app update.
export function describeRaidRejection({ reason, errorCode } = {}) {
  return model(
    'RAID_REJECTED',
    'warning',
    'Boss run not accepted',
    String(reason || "The server couldn't accept this run.").slice(0, 240),
    "It's in Pending runs: retry or discard it there.",
    errorCode,
    [RUN_ACTION.RETRY, RUN_ACTION.OK]
  )
}

// ---- upload / network ------------------------------------------------------
export function describeOfflineQueued({ queued = 1 } = {}) {
  const n = Math.max(1, queued)
  return model(
    'OFFLINE_QUEUED',
    'info',
    'Saved on your phone',
    n === 1
      ? 'No signal. 1 run waiting on this phone.'
      : `No signal. ${n} runs waiting on this phone.`,
    "We'll upload automatically when online.",
    null,
    OK,
    { queued: n }
  )
}

// A batch item the server asked us to retry (5xx / 408 / 429 / no signal).
export function describeRetryLater() {
  return model(
    'RETRY',
    'info',
    'No signal, run kept',
    'Your run is saved on this phone.',
    "We'll retry automatically.",
    null
  )
}

// Run error codes (RunErrorCode / ApiError.errorCode). `retry`: true when the
// same upload could work later without any change.
const UPLOAD_ERRORS = {
  EMPTY_POINTS: [
    'GPS signal too weak',
    'No route was recorded.',
    'Run again in the open.',
    { discard: true },
  ],
  NO_ACCURATE_POINTS: [
    'GPS signal too weak',
    'GPS was too weak to measure it.',
    'Run again away from tall buildings.',
    { discard: true },
  ],
  RUN_TOO_OLD: [
    'Run too old to upload',
    `Runs older than ${MAX_SUBMISSION_AGE_DAYS} days can't upload.`,
    'Upload sooner next time.',
    { discard: true },
  ],
  RUN_TIME_IN_FUTURE: [
    'Phone clock looks wrong',
    "This run's time is in the future.",
    'Set date & time to automatic.',
    { retry: true, discard: true },
  ],
  RUN_TIMES_INCONSISTENT: [
    'Phone clock looks wrong',
    "This run's times don't add up.",
    'Set date & time to automatic.',
    { retry: true, discard: true },
  ],
  RUN_POINT_TIMES_INVALID: [
    'Phone clock looks wrong',
    "The GPS times don't match the run.",
    'Set date & time to automatic.',
    { retry: true, discard: true },
  ],
  RUN_TOO_MANY_POINTS: [
    'Run too long to upload',
    'It has too many GPS points.',
    'Split long runs next time.',
    { discard: true },
  ],
  RUN_ALREADY_EXISTS: [
    'Already logged',
    'This run is already saved.',
    'Nothing more to do.',
    {},
  ],
  INVALID_RUN_MODE: [
    "Can't upload this run",
    "This run type isn't available now.",
    'Start a new run.',
    { discard: true },
  ],
  EVENT_NOT_ACTIVE: [
    'Event not running',
    'This event is closed for runs.',
    'Check the event dates.',
    { discard: true },
  ],
  EVENT_ENDED: [
    'Event has ended',
    'This event is over.',
    'Join the next one.',
    { discard: true },
  ],
  EVENT_NOT_JOINED: [
    'Event not joined',
    "You haven't joined this event.",
    'Join it, then run again.',
    { discard: true },
  ],
  EVENT_TYPE_NOT_RUN_LOGGABLE: [
    "This event doesn't take runs",
    "Runs can't be logged for this event.",
    'Nothing more to do.',
    {},
  ],
  PAID_REGISTRATION_REQUIRED: [
    'Payment needed',
    'Your entry for this event is not paid yet.',
    'Finish paying, then try again.',
    {},
  ],
  EVENT_NON_EXISTENT: [
    'Event not found',
    "This event doesn't exist any more.",
    'Nothing more to do.',
    {},
  ],
  TEMPORARILY_BUSY: [
    'Server is busy',
    "Couldn't send your run just now.",
    'Try again in a moment.',
    { retry: true },
  ],
}

const AUTH_CODES = new Set([
  'UNAUTHORIZED',
  'TOKEN_EXPIRED',
  'INVALID_TOKEN',
  'AUTH_EXPIRED',
])

// err: ApiError-like { errorCode, status } or a bare code string.
export function describeUploadError(err) {
  const code = typeof err === 'string' ? err : err?.errorCode
  const status = typeof err === 'object' ? (err?.status ?? null) : null
  if (status === 0) return describeOfflineQueued({ queued: 1 })
  if (code && Object.hasOwn(UPLOAD_ERRORS, code)) {
    const [title, why, todo, o] = UPLOAD_ERRORS[code]
    const actions = []
    if (o.retry) actions.push(RUN_ACTION.RETRY)
    if (o.discard) actions.push(RUN_ACTION.DISCARD)
    actions.push(RUN_ACTION.OK)
    return model(code, 'warning', title, why, todo, code, actions)
  }
  if (status === 401 || status === 403 || (code && AUTH_CODES.has(code))) {
    return model(
      'AUTH_EXPIRED',
      'info',
      'Please sign in again',
      'Your session expired.',
      'Sign in to upload your run.',
      code || (status ? `HTTP ${status}` : null),
      [RUN_ACTION.RETRY, RUN_ACTION.OK]
    )
  }
  if (status != null && (status === 408 || status === 429 || status >= 500)) {
    return model(
      'SERVER_ERROR',
      'info',
      "Couldn't reach the server",
      'Your run is saved, not sent yet.',
      'Try again in a moment.',
      code || `HTTP ${status}`,
      [RUN_ACTION.RETRY, RUN_ACTION.OK]
    )
  }
  return model(
    'UNKNOWN_UPLOAD_ERROR',
    'warning',
    "Couldn't upload this run",
    'Something went wrong. Your run is saved.',
    'It stays in Pending runs.',
    code || (status ? `HTTP ${status}` : null),
    [RUN_ACTION.RETRY, RUN_ACTION.DISCARD, RUN_ACTION.OK]
  )
}

// One-line plain text of an upload error (outbox list, toasts). Never a code.
export function uploadErrorText(err) {
  const m = describeUploadError(err)
  return `${m.why} ${m.todo}`
}

// Batch item status from a bulk upload: OK / FAILED / RETRY.
export function describeBatchItem(item) {
  const status = String(item?.status ?? '').toUpperCase()
  if (status === 'OK') return describeRunOutcome(item, { mode: item?.mode })
  if (status === 'RETRY') return describeRetryLater()
  if (status === 'FAILED')
    return describeUploadError({ errorCode: item?.errorCode ?? item?.code })
  return describeUploadError(null)
}

// Upload codes that can never succeed on a retry of the same data.
export const PERMANENT_UPLOAD_CODES = new Set(
  Object.entries(UPLOAD_ERRORS)
    .filter(([, v]) => !v[3].retry)
    .map(([code]) => code)
)
