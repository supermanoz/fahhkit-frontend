// Uploads the outbox. Rules:
//  - one run at a time, oldest first;
//  - the run's clientRunId is its idempotency key, so a retry after a lost
//    response returns the run the server already has - never a duplicate;
//  - really offline           -> back to 'waiting', stop (resumes when online);
//  - 401/403 (token expired / logged out) -> 'waiting', stop, NO penalty: the
//    queue is kept and sent after the next login;
//  - 5xx / 408 / 413 / 425 / 429, a timeout, a failed request while the
//    internet is up, or a 2xx that is not a real run -> 'waiting' with backoff,
//    retried for as long as it takes. A later run never overtakes during the
//    first AUTO_TRIES_BEFORE_SYNC tries; after that it may, so one run that
//    cannot get through does not hold the others back;
//  - any other 4xx (validation, anti-cheat, too old...) -> 'failed' with the
//    server's reason, never retried automatically, and the next run continues.
// Nothing here removes a run the server has not confirmed.
// `attempts` counts automatic tries only: a manual Sync never adds to it.
// Every attempt is appended to the record's `attemptLog` (last 5) for support.
import { logEvent } from './crashLog'
import { noteRaidAttack } from './raidAttackMarker'
import { addPending, dropPending, markPendingUploaded } from './raidPending'
import { RUN_STATUS, listOutbox, pruneDone, updateOutboxRun } from './runOutbox'
import { PERMANENT_RUN_CODES, runErrorMessage } from './runErrors'
import {
  alreadyAttackedToday,
  alreadyUploaded,
  isRaidRecord,
  ATTACKED_TODAY_MESSAGE,
} from './raidFight'

export const BACKOFF_STEPS_MS = [5000, 10_000, 30_000, 120_000, 600_000]
export const BACKOFF_BASE_MS = BACKOFF_STEPS_MS[0]
export const BACKOFF_MAX_MS = BACKOFF_STEPS_MS.at(-1)
export const AUTO_TRIES_BEFORE_SYNC = 3
const ATTEMPT_LOG_MAX = 5

export function backoffMs(attempts) {
  const i = Math.min(Math.max(0, attempts), BACKOFF_STEPS_MS.length - 1)
  return BACKOFF_STEPS_MS[i]
}

const isTemporaryStatus = (status) =>
  status === 408 ||
  status === 413 ||
  status === 425 ||
  status === 429 ||
  status >= 500

// A 'failed' record that was never really refused (older app versions gave up
// after three tries; a 413 is a server limit that can be raised).
export function isAutoRetryable(record) {
  const e = record?.error
  if (record?.status !== RUN_STATUS.FAILED || !e) return false
  if (e.errorCode && PERMANENT_RUN_CODES.has(e.errorCode)) return false
  return Boolean(e.stuck) || isTemporaryStatus(Number(e.status) || 0)
}

// -> { kind: 'network' | 'auth' | 'retry' | 'permanent', message }
export function classifyError(err) {
  const status = err?.status ?? 0
  // Plain language by the backend's errorCode (never a raw code).
  const message = runErrorMessage(err)
  if (status === 0) {
    // Only an unknown / offline failure waits for the internet for free. A
    // timeout or a failure while online is a real error for this run.
    if (['timeout', 'network', 'bad-response'].includes(err?.kind))
      return { kind: 'retry', message }
    return { kind: 'network', message }
  }
  // RUN_TOO_OLD & co. can never be accepted: never retried, whatever the status.
  if (err?.errorCode && PERMANENT_RUN_CODES.has(err.errorCode))
    return { kind: 'permanent', message }
  if (status === 401 || status === 403) return { kind: 'auth', message }
  if (isTemporaryStatus(status)) {
    return { kind: 'retry', message }
  }
  return { kind: 'permanent', message }
}

let flushing = null
let again = false

// send(payload, clientRunId) -> the created run ({id, avgPace...}); throws
// ApiError. onSynced(record, result) fires after each accepted run.
// -> { sent: number, failed: number, nextDueAt: number | null }
// `force` (the player's Sync): don't wait for a backoff delay, don't count.
// `immediate` (app start, login, foreground, back online): don't wait either.
// `stillCurrent()` false = the signed-in account changed: stop.
export function flushOutbox(options) {
  const { userId } = options
  if (!userId) return Promise.resolve({ sent: 0, failed: 0, nextDueAt: null })
  // Asked while a pass is running: run one more, for anything queued meanwhile.
  if (flushing) {
    again = true
    return flushing
  }
  flushing = (async () => {
    const tried = new Set()
    const total = await run({ ...options, tried })
    while (again) {
      again = false
      const more = await run({
        ...options,
        tried,
        force: false,
        immediate: false,
      })
      total.sent += more.sent
      total.failed += more.failed
      total.nextDueAt = more.nextDueAt
    }
    return total
  })().finally(() => {
    flushing = null
    again = false
  })
  return flushing
}

// What the record keeps about one failed attempt (debugging / support).
function attemptEntry(err, at) {
  return {
    at,
    status: err?.status ?? 0,
    kind: err?.kind ?? null,
    errorCode: err?.errorCode ?? null,
    bytes: err?.bytes ?? null,
    ms: err?.ms ?? null,
  }
}

// Today's boss attack is made (uploaded / already counted): remember it past
// the outbox record's life.
function noteAttack(userId, record) {
  if (!isRaidRecord(record)) return
  noteRaidAttack(
    userId,
    record.summary.eventId,
    record.summary.startedAt ?? record.createdAt
  )
}

// The server has the raid run: its damage is pending until the HP shows it. (A
// retried run has to be counted again - its refusal cleared it.)
function notePendingUpload(userId, record, runId) {
  if (!isRaidRecord(record)) return
  addPending(userId, {
    id: record.clientRunId,
    eventId: record.summary.eventId,
    distanceMeters: record.payload?.distance,
    movingSeconds: record.payload?.duration,
  })
  markPendingUploaded(userId, { id: record.clientRunId, runId })
}

async function run({
  userId,
  send,
  onSynced,
  onRaidDayRejected,
  stillCurrent,
  tried,
  now = Date.now,
  force = false,
  immediate = false,
}) {
  const result = { sent: 0, failed: 0, nextDueAt: null }
  const dueAt = (t) => {
    result.nextDueAt = Math.min(result.nextDueAt ?? t, t)
  }
  await pruneDone(now())
  // An app kill mid-upload leaves 'uploading': the server either has the run
  // (the idempotent resend returns it) or doesn't (the resend creates it).
  for (const r of await listOutbox(userId)) {
    if (r.status === RUN_STATUS.UPLOADING) {
      await updateOutboxRun(r.clientRunId, { status: RUN_STATUS.WAITING })
    } else if (isAutoRetryable(r)) {
      await updateOutboxRun(r.clientRunId, {
        status: RUN_STATUS.WAITING,
        nextAttemptAt: 0,
      })
    }
  }
  const queue = (await listOutbox(userId)).filter(
    (r) => r.status === RUN_STATUS.WAITING
  )
  for (const record of queue) {
    const mayOvertake = record.attempts >= AUTO_TRIES_BEFORE_SYNC
    const notDue = !force && !immediate && record.nextAttemptAt > now()
    if (notDue) dueAt(record.nextAttemptAt)
    if (notDue || tried.has(record.clientRunId)) {
      if (mayOvertake) continue
      break
    }
    if (stillCurrent && !stillCurrent()) break
    tried.add(record.clientRunId)
    await updateOutboxRun(record.clientRunId, { status: RUN_STATUS.UPLOADING })
    try {
      const created = await send(record.payload, record.clientRunId)
      const done = await updateOutboxRun(record.clientRunId, {
        status: RUN_STATUS.DONE,
        syncedAt: now(),
        error: null,
        result: { id: created?.id ?? null, avgPace: created?.avgPace ?? null },
      })
      result.sent += 1
      noteAttack(userId, record)
      notePendingUpload(userId, record, created?.id ?? null)
      onSynced?.(done, created)
    } catch (err) {
      // A raid run is the player's one run: "already exists" means the server
      // HAS it (e.g. an earlier attempt landed but its answer was lost), so it
      // counts as uploaded - never as a failure, never retried.
      if (isRaidRecord(record) && alreadyUploaded(err)) {
        const done = await updateOutboxRun(record.clientRunId, {
          status: RUN_STATUS.DONE,
          syncedAt: now(),
          error: null,
          result: { id: null, avgPace: null, alreadyExisted: true },
        })
        result.sent += 1
        noteAttack(userId, record)
        notePendingUpload(userId, record, null)
        onSynced?.(done, { id: null, alreadyExisted: true })
        continue
      }
      // The player already attacked today: this run can never be accepted as
      // an attack. It stays listed (the player may delete it), never retried,
      // and the caller refreshes the raid and says so calmly.
      const dayRejected = isRaidRecord(record) && alreadyAttackedToday(err)
      let { kind, message } = dayRejected
        ? { kind: 'permanent', message: ATTACKED_TODAY_MESSAGE }
        : classifyError(err)
      // A raid refusal shows the server's own reason, a code this app does not
      // know included. A 403 naming a reason is not a sign-in problem.
      if (isRaidRecord(record)) {
        if (err?.status === 403 && err?.errorCode) kind = 'permanent'
        if (kind === 'permanent' && err?.message) {
          message = String(err.message).slice(0, 240)
        }
      }
      const attemptLog = [
        ...(record.attemptLog ?? []),
        attemptEntry(err, now()),
      ].slice(-ATTEMPT_LOG_MAX)
      const error = {
        message,
        // The server's own words, for the Pending row.
        serverMessage:
          err?.status > 0 ? String(err.message ?? '').slice(0, 240) : null,
        status: err?.status ?? 0,
        errorCode: err?.errorCode ?? null,
        kind: err?.kind ?? null,
        bytes: err?.bytes ?? null,
        timeoutMs: err?.timeoutMs ?? null,
        // A bare network failure with no better clue = offline.
        ...(kind === 'network' ? { kind: 'offline' } : {}),
      }
      if (kind === 'permanent') {
        logEvent(
          'reject',
          `upload ${error.status} ${error.errorCode ?? '-'} "${error.serverMessage || message}"`
        )
        await updateOutboxRun(record.clientRunId, {
          status: RUN_STATUS.FAILED,
          attemptLog,
          error,
        })
        result.failed += 1
        // Refused: it will never be damage, so nothing is pending for it.
        if (isRaidRecord(record)) dropPending(userId, record.clientRunId)
        if (dayRejected) {
          noteAttack(userId, record)
          onRaidDayRejected?.(record)
        }
        continue
      }
      const counts = kind === 'retry' && !force
      const attempts = record.attempts + (counts ? 1 : 0)
      const nextAttemptAt =
        kind === 'retry' ? now() + backoffMs(record.attempts) : 0
      await updateOutboxRun(record.clientRunId, {
        status: RUN_STATUS.WAITING,
        attempts,
        nextAttemptAt,
        attemptLog,
        error,
      })
      if (kind !== 'retry') break
      dueAt(nextAttemptAt)
      if (attempts < AUTO_TRIES_BEFORE_SYNC) break
    }
  }
  return result
}
