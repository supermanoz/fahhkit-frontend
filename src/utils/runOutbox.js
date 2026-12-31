// The outbox: finished runs that haven't been accepted by the server yet.
// One record per run, keyed by clientRunId, tagged with the account that
// recorded it (a run is only ever sent by - and shown to - its own account;
// logging out never deletes it).
//
//   status: 'waiting' | 'uploading' | 'done' | 'failed'
//   record: { clientRunId, userId, status, attempts, nextAttemptAt, createdAt,
//             updatedAt, error: {message,status}|null, result: {id,avgPace}|null,
//             summary: {mode,distance,duration,startedAt,endedAt,pointCount},
//             payload: <POST /v1/run body>, meta: {device,...} }
//
// Durability: every write goes to IndexedDB and is read back. If that fails,
// the record is written to localStorage instead and the player is warned; the
// copy is only removed once a later IndexedDB write has been read back.
import { getDb, STORE_OUTBOX } from './offlineDb'
import { logEvent } from './crashLog'
import { clearStorageProblem, reportStorageProblem } from './storageHealth'

export const RUN_STATUS = Object.freeze({
  WAITING: 'waiting',
  UPLOADING: 'uploading',
  DONE: 'done',
  FAILED: 'failed',
})
export const DONE_KEEP_MS = 24 * 60 * 60 * 1000

export const BACKUP_PREFIX = 'fahhkit_outbox_'

function readBackups() {
  const out = new Map()
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (!key?.startsWith(BACKUP_PREFIX)) continue
      try {
        const r = JSON.parse(localStorage.getItem(key))
        if (r?.clientRunId) out.set(r.clientRunId, r)
      } catch {
        // unreadable - left in place, never deleted
      }
    }
  } catch {
    // storage blocked
  }
  return out
}

function removeBackup(clientRunId) {
  try {
    localStorage.removeItem(BACKUP_PREFIX + clientRunId)
  } catch {
    // storage blocked
  }
}

// A backup only exists when the latest IndexedDB write failed, so it wins a tie.
const newer = (stored, backup) =>
  !backup || (stored && stored.updatedAt > backup.updatedAt) ? stored : backup

// Throws only when the record could not be saved anywhere durable.
async function persist(record) {
  const id = record.clientRunId
  let verified = false
  try {
    const db = getDb()
    await db.put(STORE_OUTBOX, id, record)
    const back = await db.get(STORE_OUTBOX, id)
    verified =
      !db.volatile &&
      back?.updatedAt === record.updatedAt &&
      back?.status === record.status
  } catch (e) {
    console.warn('[outbox] database write failed', e)
  }
  if (verified) {
    removeBackup(id)
    clearStorageProblem('outbox')
    return
  }
  try {
    localStorage.setItem(BACKUP_PREFIX + id, JSON.stringify(record))
  } catch (e) {
    logEvent('idb', `run backup write failed too: ${e?.name}`)
    reportStorageProblem('full', 'outbox')
    throw e
  }
  logEvent('idb', 'run not verified in the database, kept in localStorage')
  reportStorageProblem('db', 'outbox')
}

async function allRecords() {
  const backups = readBackups()
  let stored = []
  try {
    stored = await getDb().all(STORE_OUTBOX)
  } catch (e) {
    console.warn('[outbox] database read failed', e)
    reportStorageProblem('db', 'outbox')
  }
  for (const r of stored) {
    backups.set(r.clientRunId, newer(r, backups.get(r.clientRunId)))
  }
  return [...backups.values()]
}

async function removeRecord(clientRunId) {
  try {
    await getDb().del(STORE_OUTBOX, clientRunId)
  } catch (e) {
    console.warn('[outbox] database delete failed', e)
  }
  removeBackup(clientRunId)
}

// "A run was just queued, send it now" (hooks/useRunSync.js).
const uploadRequests = new Set()
export function subscribeUploadRequests(fn) {
  uploadRequests.add(fn)
  return () => uploadRequests.delete(fn)
}
export function requestUpload() {
  uploadRequests.forEach((fn) => fn())
}

const listeners = new Set()
function notify() {
  listeners.forEach((fn) => fn())
}
export function subscribeOutbox(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export async function enqueueRun(record, now = Date.now()) {
  const full = {
    status: RUN_STATUS.WAITING,
    attempts: 0,
    nextAttemptAt: 0,
    error: null,
    result: null,
    meta: {},
    ...record,
    createdAt: record.createdAt ?? now,
    updatedAt: now,
  }
  await persist(full)
  notify()
  return full
}

export async function getOutboxRun(clientRunId) {
  const backup = readBackups().get(clientRunId)
  let stored
  try {
    stored = await getDb().get(STORE_OUTBOX, clientRunId)
  } catch (e) {
    console.warn('[outbox] database read failed', e)
  }
  return newer(stored, backup)
}

// When the run itself ended (the server scores queued runs oldest first, and
// so do we send them): falls back to when it was queued.
export function runEndedAtMs(r) {
  const t = new Date(r?.summary?.endedAt).getTime()
  return Number.isFinite(t) ? t : (r?.createdAt ?? 0)
}

// Oldest run first - the order they were RUN is the order they are sent.
export async function listOutbox(userId) {
  const all = await allRecords()
  return all
    .filter((r) => !userId || r.userId === userId)
    .sort(
      (a, b) =>
        runEndedAtMs(a) - runEndedAtMs(b) ||
        (a.createdAt ?? 0) - (b.createdAt ?? 0)
    )
}

export async function updateOutboxRun(clientRunId, patch, now = Date.now()) {
  const current = await getOutboxRun(clientRunId)
  if (!current) return null
  const next = { ...current, ...patch, updatedAt: now }
  await persist(next)
  notify()
  return next
}

// Late detail (the pedometer's final count) for a run not yet tried.
export async function patchQueuedRun(clientRunId, { payload, summary }) {
  const current = await getOutboxRun(clientRunId)
  if (!current || current.attempts > 0) return null
  if (![RUN_STATUS.WAITING, RUN_STATUS.FAILED].includes(current.status))
    return null
  return updateOutboxRun(clientRunId, {
    payload: { ...current.payload, ...payload },
    summary: { ...current.summary, ...summary },
  })
}

export async function removeOutboxRun(clientRunId) {
  await removeRecord(clientRunId)
  notify()
}

// Failed -> waiting again (the player's Retry).
export function retryOutboxRun(clientRunId) {
  return updateOutboxRun(clientRunId, {
    status: RUN_STATUS.WAITING,
    attempts: 0,
    nextAttemptAt: 0,
    error: null,
  })
}

export async function pruneDone(now = Date.now()) {
  const all = await allRecords()
  const old = all.filter(
    (r) =>
      r.status === RUN_STATUS.DONE &&
      now - (r.syncedAt ?? r.updatedAt) > DONE_KEEP_MS
  )
  await Promise.all(old.map((r) => removeRecord(r.clientRunId)))
  if (old.length) notify()
}

// When the oldest run still waiting to upload ended (ms), or null when none.
export function oldestPendingEndedAt(runs) {
  const ts = (runs ?? [])
    .filter(
      (r) =>
        r.status === RUN_STATUS.WAITING || r.status === RUN_STATUS.UPLOADING
    )
    .map(runEndedAtMs)
  return ts.length ? Math.min(...ts) : null
}

// Everything the server has not confirmed: still to be sent, or refused.
export function pendingCount(runs) {
  return runs.filter((r) => r.status !== RUN_STATUS.DONE).length
}
