// Uploads the outbox. Rules:
//  - one run at a time, oldest first (a later run never overtakes an earlier);
//  - the run's clientRunId is its idempotency key, so a retry after a lost
//    response returns the run the server already has - never a duplicate;
//  - really offline           -> back to 'waiting', stop (resumes when online);
//  - 401/403 (token expired / logged out) -> 'waiting', stop, NO penalty: the
//    queue is kept and sent after the next login;
//  - 5xx / 408 / 425 / 429, a timeout, or a failed request while the internet
//    is up (e.g. a proxy's hidden 413) -> 'waiting' with exponential backoff,
//    stop; after MAX_UPLOAD_ATTEMPTS of those -> 'failed' with `stuck: true`
//    (kept on the phone; the player can Retry, copy or share the run data);
//  - any other 4xx (validation, anti-cheat, too old...) -> 'failed' with the
//    server's reason, never retried automatically, and the next run continues.
// Every attempt is appended to the record's `attemptLog` (last 5) for support.
import { noteRaidAttack } from './raidAttackMarker'
import {
  RUN_STATUS,
  listOutbox,
  pruneDone,
  removeOutboxRun,
  updateOutboxRun,
} from './runOutbox'
import { PERMANENT_RUN_CODES, runErrorMessage } from './runErrors'
import {
  alreadyAttackedToday,
  alreadyUploaded,
  isRaidRecord,
} from './raidFight'

export const BACKOFF_BASE_MS = 5000
export const BACKOFF_MAX_MS = 5 * 60 * 1000
export const MAX_UPLOAD_ATTEMPTS = 3
const ATTEMPT_LOG_MAX = 5

export function backoffMs(attempts) {
  return Math.min(BACKOFF_BASE_MS * 2 ** Math.max(0, attempts), BACKOFF_MAX_MS)
}

// -> { kind: 'network' | 'auth' | 'retry' | 'permanent', message }
export function classifyError(err) {
  const status = err?.status ?? 0
  // Plain language by the backend's errorCode (never a raw code).
  const message = runErrorMessage(err)
  if (status === 0) {
    // Only an unknown / offline failure waits for the internet for free. A
    // timeout or a failure while online is a real error for this run.
    if (err?.kind === 'timeout' || err?.kind === 'network')
      return { kind: 'retry', message }
    return { kind: 'network', message }
  }
  // RUN_TOO_OLD & co. can never be accepted: never retried, whatever the status.
  if (err?.errorCode && PERMANENT_RUN_CODES.has(err.errorCode))
    return { kind: 'permanent', message }
  if (status === 401 || status === 403) return { kind: 'auth', message }
  if (status === 408 || status === 425 || status === 429 || status >= 500) {
    return { kind: 'retry', message }
  }
  return { kind: 'permanent', message }
}

let flushing = null

// send(payload, clientRunId) -> the created run ({id, avgPace...}); throws
// ApiError. onSynced(record, result) fires after each accepted run.
// -> { sent: number, failed: number, nextDueAt: number | null }
// `force` (the player's Sync now): don't wait for a backoff delay.
export function flushOutbox({
  userId,
  send,
  onSynced,
  onRaidDayRejected,
  now = Date.now,
  force = false,
}) {
  if (!userId) return Promise.resolve({ sent: 0, failed: 0, nextDueAt: null })
  if (flushing) return flushing
  flushing = run({
    userId,
    send,
    onSynced,
    onRaidDayRejected,
    now,
    force,
  }).finally(() => {
    flushing = null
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

async function run({ userId, send, onSynced, onRaidDayRejected, now, force }) {
  const result = { sent: 0, failed: 0, nextDueAt: null }
  await pruneDone(now())
  // An app kill mid-upload leaves 'uploading': the server either has the run
  // (the idempotent resend returns it) or doesn't (the resend creates it).
  for (const r of await listOutbox(userId)) {
    if (r.status === RUN_STATUS.UPLOADING) {
      await updateOutboxRun(r.clientRunId, { status: RUN_STATUS.WAITING })
    }
  }
  const queue = (await listOutbox(userId)).filter(
    (r) => r.status === RUN_STATUS.WAITING
  )
  for (const record of queue) {
    if (!force && record.nextAttemptAt > now()) {
      result.nextDueAt = record.nextAttemptAt
      break
    }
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
        onSynced?.(done, { id: null, alreadyExisted: true })
        continue
      }
      // The player already attacked today: this run can never be accepted and
      // gets no damage. It is DONE with: removed, no retry, and the caller
      // refreshes the raid and says so calmly.
      if (isRaidRecord(record) && alreadyAttackedToday(err)) {
        // The record goes, the marker stays: today is spent.
        noteAttack(userId, record)
        await removeOutboxRun(record.clientRunId)
        onRaidDayRejected?.(record)
        continue
      }
      const { kind, message } = classifyError(err)
      const attemptLog = [
        ...(record.attemptLog ?? []),
        attemptEntry(err, now()),
      ].slice(-ATTEMPT_LOG_MAX)
      const details = {
        kind: err?.kind ?? null,
        bytes: err?.bytes ?? null,
        timeoutMs: err?.timeoutMs ?? null,
      }
      if (kind === 'permanent') {
        await updateOutboxRun(record.clientRunId, {
          status: RUN_STATUS.FAILED,
          attemptLog,
          error: {
            message,
            status: err?.status ?? null,
            errorCode: err?.errorCode ?? null,
            ...details,
          },
        })
        result.failed += 1
        continue
      }
      const attempts = kind === 'retry' ? record.attempts + 1 : record.attempts
      if (kind === 'retry' && attempts >= MAX_UPLOAD_ATTEMPTS) {
        // Stop hammering: kept on the phone, the player decides what next.
        await updateOutboxRun(record.clientRunId, {
          status: RUN_STATUS.FAILED,
          attempts,
          nextAttemptAt: 0,
          attemptLog,
          error: {
            message,
            status: err?.status ?? 0,
            errorCode: err?.errorCode ?? null,
            stuck: true,
            ...details,
          },
        })
        result.failed += 1
        continue
      }
      const nextAttemptAt =
        kind === 'retry' ? now() + backoffMs(record.attempts) : 0
      await updateOutboxRun(record.clientRunId, {
        status: RUN_STATUS.WAITING,
        attempts,
        nextAttemptAt,
        attemptLog,
        error: {
          message,
          status: err?.status ?? 0,
          errorCode: err?.errorCode ?? null,
          ...details,
          // A bare network failure with no better clue = offline.
          ...(kind === 'network' ? { kind: 'offline' } : {}),
        },
      })
      if (kind === 'retry') result.nextDueAt = nextAttemptAt
      break
    }
  }
  return result
}
