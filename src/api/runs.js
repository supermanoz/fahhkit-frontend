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

// Big runs need longer than the usual 45 s: 60 s + 1 s per 6 KB (a weak
// mobile uplink), max 180 s.
export const RUN_UPLOAD_MIN_TIMEOUT_MS = 60_000
export const RUN_UPLOAD_MAX_TIMEOUT_MS = 180_000
export function runUploadTimeoutMs(bytes) {
  return Math.min(
    RUN_UPLOAD_MAX_TIMEOUT_MS,
    RUN_UPLOAD_MIN_TIMEOUT_MS + Math.ceil(Math.max(0, bytes) / 6000) * 1000
  )
}

// Small bodies are sent as they are: nothing to gain.
export const GZIP_MIN_BYTES = 32_000
// A server (or its CORS rules) that cannot take a gzip body answers one of
// these, or the request just fails: the same body then goes once as plain JSON.
const GZIP_REFUSED_STATUSES = new Set([400, 413, 415])
let gzipRefused = false
export function __resetGzipForTests() {
  gzipRefused = false
}

async function gzipBody(text) {
  if (gzipRefused || text.length < GZIP_MIN_BYTES) return null
  if (typeof CompressionStream === 'undefined') return null
  try {
    const stream = new Blob([text])
      .stream()
      .pipeThrough(new CompressionStream('gzip'))
    return await new Response(stream).blob()
  } catch {
    return null
  }
}

// A 413 is retried at once with about half the points, this many times.
const TOO_LARGE_RETRIES = 2

const kb = (b) => `${Math.round(b / 1024)}KB`
let attemptSeq = 0

// One POST. Throws ApiError with the request's size and duration on it.
async function send(body, headers, bytes, gz, pts) {
  const timeoutMs = runUploadTimeoutMs(bytes)
  const n = ++attemptSeq
  const started = Date.now()
  try {
    const created = await postJsonBody('/v1/run', body, headers, {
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
        ` ${pts} ${Date.now() - started}ms/${timeoutMs / 1000}s` +
        `${err?.status > 0 ? ` "${err.message}"` : ''}`
    )
    throw err
  }
}

// Gzip when possible, with one plain-JSON retry if the gzip body is refused.
async function sendBody(text, headers, pts) {
  const gz = await gzipBody(text)
  if (!gz) return send(text, headers, text.length, false, pts)
  try {
    return await send(
      gz,
      { ...headers, 'Content-Encoding': 'gzip' },
      gz.size,
      true,
      pts
    )
  } catch (err) {
    const refused =
      GZIP_REFUSED_STATUSES.has(err?.status) ||
      (err?.status === 0 && err?.kind === 'network')
    if (!refused) throw err
    // JSON body is ASCII: its length is its size.
    const created = await send(text, headers, text.length, false, pts)
    // Plain worked where gzip did not: stop trying gzip until restart.
    gzipRefused = true
    logEvent('upload', 'gzip refused by the server, sending plain JSON')
    return created
  }
}

export async function createRun(data) {
  const headers =
    SEND_IDEMPOTENCY_HEADER && data?.clientRunId
      ? { 'Idempotency-Key': data.clientRunId }
      : {}
  let budgetBytes
  let previousPoints = Infinity
  for (let retry = 0; ; retry++) {
    // Smaller body, same format (utils/runPayloadCompact.js). `data` - the
    // outbox's full copy - is never modified.
    const { payload, stats } = compactRunPayload(
      data,
      budgetBytes ? { budgetBytes } : undefined
    )
    const pts =
      `pts ${stats.pointsIn}->${stats.pointsOut}` +
      `${stats.toleranceM ? ` tol${stats.toleranceM}m` : ''}` +
      `${stats.distanceGuard === 'forced' ? ` forced loss${stats.lossPct}%` : ''}`
    // Stamped on EVERY attempt (an offline run is retried later): the server
    // compares it with its own clock to see how long the phone held the run.
    const text = JSON.stringify({
      ...payload,
      clientSentAtEpochMs: Date.now(),
    })
    try {
      return await sendBody(text, headers, pts)
    } catch (err) {
      const canShrink =
        err?.status === 413 &&
        retry < TOO_LARGE_RETRIES &&
        stats.pointsOut > 2 &&
        stats.pointsOut < previousPoints
      if (!canShrink) throw err
      previousPoints = stats.pointsOut
      budgetBytes = Math.ceil(stats.pointBytes / 2)
    }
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
