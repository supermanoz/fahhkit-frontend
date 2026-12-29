import { ApiError, getJson, postJson, postJsonBody, deleteJson } from './client'
import { compactRunPayload } from '../utils/runPayloadCompact'
import { logEvent } from '../utils/crashLog'
import { probe } from '../utils/connectivity'

export function getRuns(pageNumber = 1, noOfRecords = 500) {
  return postJson('/v1/run/find', { pageNumber, noOfRecords })
}

export function getRun(id) {
  return getJson(`/v1/run/${id}`)
}

// `data` may include the vehicle-detection telemetry useRunTracker's stop()
// attaches to a finished run (segments/vehicleExcludedMeters/
// vehicleSuspiciousRatio/maxSpeedMps/avgSpeedMps/stepCount/disputes) - sent
// as extra fields on the existing create payload, not a separate call. The
// backend re-validates the raw points independently either way (see
// TerritoryAntiCheatValidator) - these fields are for moderator audit, not
// the security boundary itself. See SESSION_NOTES.md's anti-cheat entry for
// the exact backend fields this expects.
//
// `data.clientRunId` is the run's idempotency key (same id -> the server
// returns the run it already created). The matching `Idempotency-Key` header is
// opt-in (VITE_IDEMPOTENCY_HEADER=true): a new request header must be on the
// backend's CORS allow-list first or every submit would fail its preflight.
const SEND_IDEMPOTENCY_HEADER =
  import.meta.env.VITE_IDEMPOTENCY_HEADER === 'true'

// Big runs need longer than the usual 45 s: 60 s + 1 s per 50 KB, max 120 s.
export const RUN_UPLOAD_MIN_TIMEOUT_MS = 60_000
export const RUN_UPLOAD_MAX_TIMEOUT_MS = 120_000
export function runUploadTimeoutMs(bytes) {
  return Math.min(
    RUN_UPLOAD_MAX_TIMEOUT_MS,
    RUN_UPLOAD_MIN_TIMEOUT_MS + Math.ceil(Math.max(0, bytes) / 50_000) * 1000
  )
}

// gzip request bodies are OFF: the backend (Spring/Tomcat) does not inflate a
// `Content-Encoding: gzip` request by default. Turn on only once it does.
const SEND_GZIP = import.meta.env.VITE_RUN_GZIP === 'true'

async function gzipBody(text) {
  if (!SEND_GZIP || typeof CompressionStream === 'undefined') return null
  try {
    const stream = new Blob([text])
      .stream()
      .pipeThrough(new CompressionStream('gzip'))
    return await new Response(stream).blob()
  } catch {
    return null
  }
}

const kb = (b) => `${Math.round(b / 1024)}KB`
let attemptSeq = 0

export async function createRun(data) {
  // Smaller body, same format (utils/runPayloadCompact.js). `data` - the
  // outbox's stored copy - is never modified.
  const { payload, stats } = compactRunPayload(data)
  // Stamped on EVERY attempt (an offline run is retried later): the server
  // compares it with its own clock to see how long the phone held the run.
  const body = { ...payload, clientSentAtEpochMs: Date.now() }
  const text = JSON.stringify(body)
  const gz = await gzipBody(text)
  const bytes = gz ? gz.size : text.length // JSON body is ASCII
  const headers = {
    ...(SEND_IDEMPOTENCY_HEADER && data?.clientRunId
      ? { 'Idempotency-Key': data.clientRunId }
      : {}),
    ...(gz ? { 'Content-Encoding': 'gzip' } : {}),
  }
  const timeoutMs = runUploadTimeoutMs(bytes)
  const n = ++attemptSeq
  const pts =
    `pts ${stats.pointsIn}->${stats.pointsOut}` +
    `${stats.toleranceM ? ` tol${stats.toleranceM}m` : ''}` +
    `${stats.distanceGuard === 'kept-all' ? ' guard:kept-all' : ''}`
  const started = Date.now()
  try {
    const created = await postJsonBody('/v1/run', gz || text, headers, {
      timeoutMs,
      noFallbackOnTimeout: true,
    })
    // A 2xx without a run id (captive portal, proxy page) saved nothing.
    if (created?.id == null)
      throw new ApiError(
        'The server did not confirm the run.',
        0,
        null,
        'bad-response'
      )
    logEvent(
      'upload',
      `#${n} OK 200 ${kb(bytes)}${gz ? ' gz' : ''} ${pts} ${Date.now() - started}ms`
    )
    return created
  } catch (err) {
    // Online-but-failed vs really offline: ask the connectivity probe. A
    // failure with the internet up (e.g. a proxy's hidden 413) must not be
    // shown as "Waiting for internet".
    if (err instanceof ApiError && err.status === 0 && err.kind === 'network') {
      const online = await probe().catch(() => true)
      if (!online) err.kind = 'offline'
    }
    if (err && typeof err === 'object') {
      err.bytes = bytes
      err.ms = Date.now() - started
      err.timeoutMs = timeoutMs
    }
    logEvent(
      'upload',
      `#${n} FAIL status=${err?.status ?? '?'} kind=${err?.kind ?? err?.name ?? '?'}` +
        `${err?.errorCode ? ` code=${err.errorCode}` : ''} ${kb(bytes)}${gz ? ' gz' : ''}` +
        ` ${pts} ${Date.now() - started}ms/${timeoutMs / 1000}s`
    )
    throw err
  }
}

export function deleteRun(id) {
  return deleteJson(`/v1/run/${id}`)
}

// Score/result of a run once the server has processed it. For a PvP run the
// answer carries `pvpResult` (my race time, whether the rival has finished,
// won/lost) and is final for MY side as soon as it is READY.
export function getRunScore(id) {
  return getJson(`/v1/run/${id}/score-breakdown`)
}
