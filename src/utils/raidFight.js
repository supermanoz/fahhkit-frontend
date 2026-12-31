import { PERMANENT_RUN_CODES } from './runErrors'
import { loadActiveRun } from './run'
import { listOutbox } from './runOutbox'
import {
  hasAttackTomorrow,
  isAttackedToday,
  isRaidLive,
  nepalDayKey,
  startedToday,
} from './raidState'
import { isRaidStarted } from './raidVisibility'
import { attackMarkerBlocks, readAttackMarker } from './raidAttackMarker'

// The rules around the boss raid's ONE ATTACK PER CALENDAR DAY. Once the
// server has saved today's run it is spent (even if anti-cheat zeroes its
// damage). So the app must not start a second fight the same Nepal day, and
// never throws a recorded run away by itself. Yesterday's runs never block. Everything here is the shared answer for the Fight button,
// the Fight tap, and the screens that could delete a run.

// ---- is this a raid run? ---------------------------------------------------

// A tracker / pending run ({ isRaid, eventId }).
export const isRaidRun = (run) => Boolean(run?.isRaid && run?.eventId)

// An outbox record (summary.mode 'raid' + the event it was logged against).
export const isRaidRecord = (record) =>
  record?.summary?.mode === 'raid' && Boolean(record?.summary?.eventId)

// ---- may a fight start? -----------------------------------------------------

// Why a new fight must NOT start, or null:
//   'running'  a raid run is being recorded (or is stored as active) - always,
//              whatever day it started
//   'pending'  a finished raid run STARTED TODAY waits to be submitted
//   'queued'   an outbox record STARTED TODAY: waiting, uploading or FAILED
//              (a failed one is still today's run: Retry only)
//   'today'    the server says attackedToday, or a finished (DONE) outbox
//              record started today, or the phone's "attacked today" marker
//              (utils/raidAttackMarker.js - it outlives the outbox record).
//              The server's answer wins: attackedToday === false (read today)
//              lifts the DONE-record and marker blocks, never an unsent run.
// A run that started on an earlier Nepal date never blocks.
// `tracker`: { status, isRaid, eventId, pendingRun } from useRunTracker.
// `activeRun`: what is stored on disk (utils/run.js loadActiveRun()).
// `outbox`: the account's outbox records. `raid`: the latest raid answer.
export function fightBlockReason({
  eventId,
  tracker = null,
  activeRun = null,
  outbox = [],
  raid = null,
  marker = null,
  now = Date.now(),
} = {}) {
  if (!eventId) return null
  const mine = (run) => isRaidRun(run) && run.eventId === eventId
  if (
    tracker &&
    tracker.status !== 'idle' &&
    tracker.isRaid &&
    (tracker.eventId == null || tracker.eventId === eventId)
  ) {
    return 'running'
  }
  const pend = tracker?.pendingRun
  if (mine(pend) && startedToday(pend.startedAt, now)) return 'pending'
  if (mine(activeRun)) {
    if (!activeRun.stopped) return 'running'
    if (startedToday(activeRun.startedAt, now)) return 'pending'
  }
  const todays = outbox.filter(
    (r) =>
      isRaidRecord(r) &&
      r.summary.eventId === eventId &&
      // A second attack the server refused spent nothing of its own.
      r.error?.errorCode !== 'RAID_ALREADY_FOUGHT_TODAY' &&
      startedToday(r.summary.startedAt ?? r.createdAt, now)
  )
  const unsent = todays.filter((r) => r.status !== 'done')
  // Refused by the server: it will not send itself, so say so.
  if (unsent.length && unsent.every(isRejectedRaidRecord)) return 'refused'
  if (unsent.length) return 'queued'
  if (isAttackedToday(raid, now)) return 'today'
  // A DONE record / the marker is today's attack already counted - unless the
  // server, when it tells us for today, says it did not (its answer wins).
  const serverSaysNo =
    raid?.attackedToday === false &&
    (raid.attackedDay == null || raid.attackedDay === nepalDayKey(now))
  if (serverSaysNo) return null
  if (todays.length > 0) return 'today'
  if (attackMarkerBlocks(marker, now)) return 'today'
  return null
}

export const FIGHT_BLOCK_COPY = Object.freeze({
  running: 'Your boss fight is already running.',
  pending: 'Your boss fight is finished. Submit it to land the hit.',
  queued: 'Your boss fight is saved on this phone and will be sent.',
  today: 'You already attacked the boss today. Come back tomorrow!',
  refused:
    'The server refused your boss run. Retry or discard it in Pending runs.',
})

// The same message, honest about tomorrow: when the raid ends before the next
// attack opens there is nothing to come back to.
export const ATTACK_USED_COPY =
  'You already attacked the boss today. No more attacks in this raid.'
export function fightBlockCopy(reason, raid = null, now = Date.now()) {
  if (reason === 'today' && raid && !hasAttackTomorrow(raid, now)) {
    return ATTACK_USED_COPY
  }
  return PREFLIGHT_COPY[reason]
}

// Blocks that mean "today's attack is already made" (the raid screen shows the
// grey "Attacked today" state for these; 'running' keeps the Fight button).
export const ATTACKED_TODAY_BLOCKS = Object.freeze([
  'today',
  'pending',
  'queued',
])

// Reads the disk at the moment of the tap (the screens' own state can lag).
export async function readFightBlock({
  eventId,
  userId,
  tracker = null,
  raid = null,
  now = Date.now(),
}) {
  let outbox = []
  try {
    outbox = userId ? await listOutbox(userId) : []
  } catch {
    // An unreadable outbox must not let a second fight through.
    return 'queued'
  }
  return fightBlockReason({
    eventId,
    tracker,
    activeRun: loadActiveRun(),
    outbox,
    raid,
    marker: readAttackMarker(userId, eventId),
    now,
  })
}

// ---- the Fight tap -----------------------------------------------------------

// What the player is told when the tap is refused.
export const PREFLIGHT_COPY = Object.freeze({
  offline: "You're offline. Connect to the internet to start the boss fight.",
  unreachable: "Couldn't reach the server. Try again in a moment.",
  none: 'This raid is no longer available.',
  ended: 'This raid has ended.',
  'not-started': "This raid hasn't started yet.",
  'not-registered': "You haven't joined this raid yet.",
  ...FIGHT_BLOCK_COPY,
})

// The check made at the Fight tap, before anything is shown or started:
// a connection, a FRESH read of the raid (never the cached one), and the
// local one-attack-a-day guard. -> { ok: true, raid } | { ok: false, reason }
//   refresh({fresh:true}) -> the raid or null (hooks/useRaid.js)
export async function preflightFight({
  offline,
  refresh,
  userId,
  tracker = null,
  now = Date.now(),
}) {
  if (offline) return { ok: false, reason: 'offline' }
  const raid = await refresh({ fresh: true })
  if (!raid) return { ok: false, reason: 'unreachable' }
  if (!isRaidLive(raid, now)) return { ok: false, reason: 'ended' }
  if (!isRaidStarted(raid, now)) return { ok: false, reason: 'not-started' }
  if (isAttackedToday(raid, now)) return { ok: false, reason: 'today' }
  if (!raid.iAmRegistered) return { ok: false, reason: 'not-registered' }
  const blocked = await readFightBlock({
    eventId: raid.eventId,
    userId,
    tracker,
    raid,
    now,
  })
  if (blocked) return { ok: false, reason: blocked }
  return { ok: true, raid }
}

// ---- may a raid run be thrown away? -----------------------------------------

// Today's run is the player's attack: no Discard once it is recorded. The only
// exception is a run the phone itself can never upload (too short, no usable
// GPS): the server never sees it, the fight is NOT spent, and without a way out
// the player would be stuck - and no other run could start.
//
// The other exception: the server REFUSED the run before saving it, for a
// reason that will never change (the event takes no runs, is gone, or wants a
// payment this player did not make). The fight was not used, and the run can
// never be accepted, so it may be thrown away - behind a confirm. Retryable
// failures (network, 5xx) and anything the server processed (CHEAT_DETECTED)
// never qualify: those are the player's spent or still-possible run.
export const RAID_REJECTED_DISCARD_CODES = Object.freeze([
  'PAID_REGISTRATION_REQUIRED',
  'EVENT_TYPE_NOT_RUN_LOGGABLE',
  'EVENT_NON_EXISTENT',
  'RAID_DISTANCE_MISMATCH',
  'RAID_BOSS_ALREADY_DEFEATED',
  'RAID_OUTSIDE_EVENT_WINDOW',
])
export const isRejectedRaidCode = (code) =>
  RAID_REJECTED_DISCARD_CODES.includes(code)
// A 4xx answer that is about the run itself (not sign-in, not "try again"):
// the server saved nothing, whatever code it gave - a new one included.
// Codes the app knows keep their own rule above; an unknown one must not leave
// the run stuck, so it can be discarded too.
const isUnknownRefusal = ({ status, errorCode } = {}) =>
  status >= 400 &&
  status < 500 &&
  ![401, 408, 413, 425, 429].includes(status) &&
  !PERMANENT_RUN_CODES.has(errorCode)
// A FAILED outbox record that can never be (or never was) today's attack: the
// server refused it. The player may retry it, or discard it behind a confirm.
export const isRejectedRaidRecord = (record) =>
  isRaidRecord(record) &&
  record.status === 'failed' &&
  (isRejectedRaidCode(record.error?.errorCode) ||
    record.error?.errorCode === 'RAID_ALREADY_FOUGHT_TODAY' ||
    isUnknownRefusal(record.error))

export const REJECTED_DISCARD_COPY = Object.freeze({
  title: 'Discard this run?',
  body: 'This run was rejected and did not use your fight.',
})

export function canDiscardRaidRun({
  localIssue = false,
  errorCode = null,
} = {}) {
  return Boolean(localIssue) || isRejectedRaidCode(errorCode)
}

// Server answers for a raid upload (ApiError.errorCode):
//  - RUN_ALREADY_EXISTS: the server already has the player's run -> it counts
//    as uploaded.
//  - RAID_ALREADY_FOUGHT_TODAY: the player already attacked today; this run
//    gets no damage and can never be accepted -> it is dropped, not retried.
//  - these are refused BEFORE saving, so the fight is not spent.
export const RAID_ALREADY_UPLOADED_CODE = 'RUN_ALREADY_EXISTS'
export const RAID_NOT_SPENT_CODES = Object.freeze([
  'RUN_TIME_IN_FUTURE',
  'RUN_TIMES_INCONSISTENT',
  'RUN_POINT_TIMES_INVALID',
  'INVALID_RUN_MODE',
  'EVENT_NOT_JOINED',
  'EVENT_TYPE_NOT_RUN_LOGGABLE',
  'PAID_REGISTRATION_REQUIRED',
  'EVENT_NON_EXISTENT',
  'RAID_DISTANCE_MISMATCH',
  'RAID_BOSS_ALREADY_DEFEATED',
  'RAID_OUTSIDE_EVENT_WINDOW',
])
export const alreadyUploaded = (err) =>
  err?.errorCode === RAID_ALREADY_UPLOADED_CODE
export const RAID_ALREADY_FOUGHT_TODAY_CODE = 'RAID_ALREADY_FOUGHT_TODAY'
export const alreadyAttackedToday = (err) =>
  err?.errorCode === RAID_ALREADY_FOUGHT_TODAY_CODE
export const ATTACKED_TODAY_MESSAGE = 'You already attacked the boss today'
