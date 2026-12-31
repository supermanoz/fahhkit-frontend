import { clearStorageProblem, reportStorageProblem } from './storageHealth'
import { getUser } from '../api/client'
import { getDb, STORE_ACTIVE } from './offlineDb'
import { clientRunIdOf } from './clientRunId'
import { ZOOM_SETTLE_MS, isZooming } from './mapZoomGate'
import { getDebugFlag } from './mapDebugFlags'

// Points noisier than this (in meters) are dropped client-side. It was 20 to
// mirror the backend's MAX_ACCEPTABLE_ACCURACY_METERS; now 25 so more of a run
// at poor GPS is credited. The server still applies its own gate to the
// uploaded points, so fixes between the two limits may count live but not
// there.
export const MAX_ACCEPTABLE_ACCURACY_METERS = 25

// A sanity floor, not fraud-proofing - both minimums are enforced
// independently, so a run must clear each one on its own to save.
export const MIN_VALID_RUN_DISTANCE_METERS = 100
export const MIN_VALID_RUN_DURATION_SECONDS = 30

// Pace (time/distance) over a few GPS fixes is meaningless noise — hold off
// showing a live pace until the runner has actually covered some ground.
export const MIN_DISTANCE_FOR_PACE_METERS = 100

const EARTH_RADIUS_METERS = 6371000

export function haversineDistance(a, b) {
  const toRad = (deg) => (deg * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const lat1 = toRad(a.lat)
  const lat2 = toRad(b.lat)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(h))
}

export function formatDuration(totalSeconds) {
  const seconds = Math.max(0, Math.round(totalSeconds || 0))
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  const mm = String(m).padStart(2, '0')
  const ss = String(s).padStart(2, '0')
  return h > 0 ? `${h}:${mm}:${ss}` : `${m}:${ss}`
}

// Time as it is written on run images and share captions: unit letters, no
// leading zeros, seconds always shown ("25s", "47m 25s", "1h 5m 12s",
// "12m 0s"). Separate from formatDuration, which keeps the "m:ss" clock
// format the in-game timers and lists use.
export function formatDurationLabel(totalSeconds) {
  const n = Number(totalSeconds)
  const seconds = Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  if (h > 0) return `${h}h ${m}m ${s}s`
  if (m > 0) return `${m}m ${s}s`
  return `${s}s`
}

export function formatDistance(meters) {
  if (meters == null || Number.isNaN(meters)) return '--'
  return `${(meters / 1000).toFixed(2)} km`
}

// avgPace is minutes per km (matches RunSummaryResponse/RunDetailResponse.avgPace)
export function formatPace(minutesPerKm) {
  if (!minutesPerKm || !Number.isFinite(minutesPerKm)) return '--'
  const totalSeconds = Math.round(minutesPerKm * 60)
  const m = Math.floor(totalSeconds / 60)
  const s = totalSeconds % 60
  return `${m}:${String(s).padStart(2, '0')} /km`
}

// Moving-time duration (what gets submitted with the run as `duration`) -
// wall clock between start/end minus every pause's own span (see
// useRunTracker.js's pause()/resume()) so pace stays honest. Identical to
// the plain "endedAt - startedAt" a run always used before pause existed,
// for any run that never paused (pausedMs stays 0) - Conquer/PvP/Club War
// never call pause(), so this is a safe drop-in, not Training-only math.
export function computeRunDurationSeconds(
  startedAtMs,
  endedAtMs,
  pausedMs = 0
) {
  return Math.max(0, Math.round((endedAtMs - startedAtMs - pausedMs) / 1000))
}

export function calculatePaceMinPerKm(distanceMeters, durationSeconds) {
  if (!distanceMeters || distanceMeters <= 0 || !durationSeconds) return null
  const distanceKm = distanceMeters / 1000
  return durationSeconds / 60 / distanceKm
}

export function formatRunDate(value) {
  if (!value) return '--'
  return new Date(value).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

// A long run's record is dominated by its points. As objects each costs ~150
// bytes of JSON (60k points = 9 MB: past the ~5 MB localStorage quota, and a
// full copy rewritten every few seconds). Persisted records therefore store
// them as arrays of rounded numbers (~60 bytes each) and unpack on read; the
// in-memory run is untouched. Only points with exactly the tracker's own
// fields are packed - anything else is stored as-is.
const POINT_KEYS = [
  'lat',
  'lng',
  'accuracy',
  'timestamp',
  'speed',
  'elevation',
  'heading',
]
const POINT_KEY_SET = new Set(POINT_KEYS)
const DECIMALS = [7, 7, 1, 0, 2, 1, 1]
const round = (v, d) =>
  typeof v === 'number' && Number.isFinite(v)
    ? Math.round(v * 10 ** d) / 10 ** d
    : (v ?? null)

function canPack(points) {
  return (
    Array.isArray(points) &&
    points.length > 0 &&
    points.every(
      (p) =>
        p &&
        typeof p.lat === 'number' &&
        typeof p.lng === 'number' &&
        Object.keys(p).every((k) => POINT_KEY_SET.has(k))
    )
  )
}
export function packRun(record) {
  if (!canPack(record?.points)) return record
  const { points, ...rest } = record
  return {
    ...rest,
    packedPoints: points.map((p) =>
      POINT_KEYS.map((k, i) => round(p[k], DECIMALS[i]))
    ),
  }
}
export function unpackRun(record) {
  if (!record || !Array.isArray(record.packedPoints)) return record
  const { packedPoints, ...rest } = record
  return {
    ...rest,
    points: packedPoints.map((row) =>
      Object.fromEntries(POINT_KEYS.map((k, i) => [k, row[i] ?? null]))
    ),
  }
}

// The bigger the run, the less often the whole record is rewritten (a write is
// O(run length)): +0.3 ms per point past 5k locally (60k points -> ~18 s), +0.5
// ms for the IndexedDB mirror (60k -> ~30 s). A crash then loses at most that
// much of a very long run; short runs keep the 2 s / 2.5 s cadence.
const SLOW_AFTER_POINTS = 5000
export const slowdownMs = (record, perPointMs, maxMs) =>
  Math.min(
    maxMs,
    Math.max(0, (record?.points?.length || 0) - SLOW_AFTER_POINTS) * perPointMs
  )

const ACTIVE_RUN_STORAGE_KEY = 'fahhkit_active_run'

// Durable copy of the in-progress run in IndexedDB (utils/offlineDb.js). The
// synchronous localStorage record stays the fast path the tracker restores
// from; this mirror is what survives a full localStorage (quota), a WebView
// that evicted it, or a bad write - see recoverActiveRun() at app start.
// Throttled (trailing) because a point arrives every second; the final record
// of a run (`stopped`) is written at once.
const MIRROR_KEY = 'current'
const MIRROR_EVERY_MS = 2500
let mirrorTimer = null
let mirrorPending = null

// Every IndexedDB op on the mirror goes through one chain, so a delete can
// never be overtaken by an earlier put (or the reverse).
let mirrorChain = Promise.resolve()
function mirrorOp(fn) {
  mirrorChain = mirrorChain.then(fn).catch(() => {})
  return mirrorChain
}

function flushMirror(force = false) {
  clearTimeout(mirrorTimer)
  mirrorTimer = null
  // Same rule as the localStorage write: not mid-zoom (the IndexedDB put
  // structured-clones the whole run). Retried once the zoom settles.
  if (mirrorPending && !force && !mirrorPending.stopped && isZooming()) {
    mirrorTimer = setTimeout(flushMirror, ZOOM_SETTLE_MS)
    return Promise.resolve()
  }
  const record = mirrorPending
  mirrorPending = null
  if (!record) return Promise.resolve()
  return mirrorOp(() => {
    // Re-checked at write time: the run may have been closed since queueing.
    if (isRunClosed(record.clientRunId)) return undefined
    return getDb().put(STORE_ACTIVE, MIRROR_KEY, packRun(record))
  })
}

function mirrorActiveRun(record) {
  let userId = null
  try {
    userId = getUser()?.id ?? null
  } catch {
    // unreadable user record - recovery just won't match an account
  }
  mirrorPending = { ...record, mirroredForUserId: userId }
  if (record.stopped) {
    flushMirror()
  } else if (!mirrorTimer) {
    mirrorTimer = setTimeout(
      flushMirror,
      MIRROR_EVERY_MS + slowdownMs(record, 0.5, 30_000)
    )
  }
}

// Tombstones: the idempotency keys (clientRunId) of runs that ended - saved,
// queued, discarded, cancelled. Written to localStorage SYNCHRONOUSLY before
// anything else is cleared, so a kill at any later point still leaves a record
// that this run is over. A write for a closed run is a no-op, and a restore
// never resumes one.
const CLOSED_KEY = 'fahhkit_closed_runs'
const CLOSED_KEEP_MS = 7 * 24 * 60 * 60 * 1000
const CLOSED_MAX = 50
// An unfinished run older than this is no longer resumed: it is closed off at
// its last point and queued for upload (utils/finishedRun.js). Never deleted.
export const MAX_ACTIVE_RUN_AGE_MS = 24 * 60 * 60 * 1000
let closedRuns = null

function closedMap() {
  if (closedRuns) return closedRuns
  closedRuns = new Map()
  try {
    const list = JSON.parse(localStorage.getItem(CLOSED_KEY) || '[]')
    const cutoff = Date.now() - CLOSED_KEEP_MS
    for (const [k, at] of Array.isArray(list) ? list : [])
      if (k && at >= cutoff) closedRuns.set(k, at)
  } catch {
    // unreadable - start empty
  }
  return closedRuns
}

export function isRunClosed(clientRunId) {
  return Boolean(clientRunId) && closedMap().has(clientRunId)
}

export function markRunClosed(clientRunId) {
  if (!clientRunId) return
  const map = closedMap()
  map.delete(clientRunId)
  map.set(clientRunId, Date.now())
  while (map.size > CLOSED_MAX) map.delete(map.keys().next().value)
  try {
    localStorage.setItem(CLOSED_KEY, JSON.stringify([...map]))
  } catch {
    // storage full - the in-memory set still guards this session
  }
}

export function __resetClosedRunsForTests() {
  closedRuns = null
}

// 'active' | 'paused' | 'stopped' - persisted on every record.
function runStatus(record) {
  return record.stopped ? 'stopped' : record.paused ? 'paused' : 'active'
}

// localStorage gets the WHOLE record, so writing it on every GPS point costs
// O(run length) each time. Point-by-point saves are therefore coalesced into
// one trailing write every LOCAL_EVERY_MS; the moments that matter (stop,
// pause, the first record of a run, the app going to the background) write at once.
// At most the last couple of seconds of a crashed run are lost - the same
// trade the IndexedDB mirror below already makes.
export const LOCAL_EVERY_MS = 2000
let localTimer = null
let localPending = null
let lastLocalWrite = 0

function writeLocalNow(force = false) {
  clearTimeout(localTimer)
  localTimer = null
  const record = localPending
  // Mid-zoom the GL canvases are being rescaled: the write (and its O(run
  // length) JSON) waits until the zoom settles. A stop / pause / the app being
  // hidden (force) never waits - those records are the ones that matter.
  if (record && !force && !record.stopped && !record.paused && isZooming()) {
    localTimer = setTimeout(writeLocalNow, ZOOM_SETTLE_MS)
    return
  }
  localPending = null
  if (!record) return
  lastLocalWrite = Date.now()
  try {
    localStorage.setItem(
      ACTIVE_RUN_STORAGE_KEY,
      JSON.stringify(packRun(record))
    )
    clearStorageProblem()
  } catch {
    // Storage full/unavailable - the IndexedDB mirror below may still have
    // it, but tell the player: the run is at risk if the app is closed.
    reportStorageProblem('full')
  }
}

// Called when the app is hidden / closing: never leave a write pending.
export function flushActiveRun() {
  writeLocalNow(true)
  if (mirrorPending) flushMirror(true)
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushActiveRun()
  })
  window.addEventListener('pagehide', flushActiveRun)
}

// Who is recording: fixed by the run's first write, so signing out mid-run
// never leaves it ownerless or hands it to another account.
let ownerRun = null
let ownerId = null
function ownerOf(clientRunId) {
  if (ownerRun !== clientRunId || ownerId == null) {
    const stored = localPending ?? readStoredRun()
    ownerRun = clientRunId
    ownerId =
      (stored?.clientRunId === clientRunId ? stored?.userId : null) ??
      getUser()?.id ??
      null
  }
  return ownerId
}

// Persists the in-progress run so a page refresh (or the tab being reopened)
// can resume tracking instead of losing everything collected so far.
export function saveActiveRun(input) {
  // A late GPS fix / pedometer read for a run that already ended must not
  // bring it back.
  if (isRunClosed(input.clientRunId)) return
  // Hidden debug switch (utils/mapDebugFlags): autosave off while bisecting.
  // The final record of a run is always written.
  if (!input.stopped && !getDebugFlag('autosave')) return
  const record = {
    ...input,
    userId: input.userId ?? ownerOf(input.clientRunId),
    status: runStatus(input),
  }
  const since = Date.now() - lastLocalWrite
  localPending = record
  const every = LOCAL_EVERY_MS + slowdownMs(record, 0.3, 20_000)
  if (record.stopped || record.paused || since >= every) {
    writeLocalNow()
  } else if (!localTimer) {
    localTimer = setTimeout(writeLocalNow, every - since)
  }
  mirrorActiveRun(record)
}

export function readStoredRun() {
  try {
    const raw = localStorage.getItem(ACTIVE_RUN_STORAGE_KEY)
    if (!raw) return null
    const parsed = unpackRun(JSON.parse(raw))
    return parsed?.startedAt ? parsed : null
  } catch {
    return null
  }
}

export function loadActiveRun() {
  const record =
    localPending?.startedAt && !isRunClosed(localPending.clientRunId)
      ? localPending
      : readStoredRun()
  if (!record) return null
  if (!isRunClosed(record.clientRunId)) return record
  // Already saved, queued or discarded: nothing left to keep.
  clearActiveRun()
  return null
}

// Ends the run for good: tombstone first (sync), then both stores, and the
// returned promise resolves only once IndexedDB has really dropped the mirror.
// Callers that report "done" to the player should await it.
export function clearActiveRun() {
  const key = localPending?.clientRunId ?? readStoredRun()?.clientRunId
  markRunClosed(key)
  clearTimeout(localTimer)
  localTimer = null
  localPending = null
  lastLocalWrite = 0
  try {
    localStorage.removeItem(ACTIVE_RUN_STORAGE_KEY)
  } catch {
    // no-op
  }
  clearTimeout(mirrorTimer)
  mirrorTimer = null
  mirrorPending = null
  return mirrorOp(() => getDb().del(STORE_ACTIVE, MIRROR_KEY))
}

// The IndexedDB mirror's record, or null.
export async function readMirrorRun() {
  try {
    await mirrorChain
    return unpackRun(await getDb().get(STORE_ACTIVE, MIRROR_KEY)) ?? null
  } catch {
    return null
  }
}

// Puts a recovered record back where the tracker restores from.
export function writeStoredRun(record) {
  localStorage.setItem(ACTIVE_RUN_STORAGE_KEY, JSON.stringify(packRun(record)))
}

// This run is safely somewhere else (the outbox): free the slot and the mirror.
// Unlike clearActiveRun() it never touches another run's data.
export function releaseActiveRun(clientRunId) {
  if (!clientRunId) return Promise.resolve()
  markRunClosed(clientRunId)
  if (localPending?.clientRunId === clientRunId) {
    clearTimeout(localTimer)
    localTimer = null
    localPending = null
    lastLocalWrite = 0
  }
  // Records from older versions have no id of their own (legacy id).
  const isThis = (rec) =>
    Boolean(rec?.startedAt || rec?.clientRunId) &&
    clientRunIdOf(rec) === clientRunId
  if (isThis(readStoredRun())) {
    try {
      localStorage.removeItem(ACTIVE_RUN_STORAGE_KEY)
    } catch {
      // no-op
    }
  }
  if (mirrorPending?.clientRunId === clientRunId) {
    clearTimeout(mirrorTimer)
    mirrorTimer = null
    mirrorPending = null
  }
  return mirrorOp(async () => {
    const held = await getDb().get(STORE_ACTIVE, MIRROR_KEY)
    if (isThis(held)) await getDb().del(STORE_ACTIVE, MIRROR_KEY)
  })
}

const TRACKED_EVENT_IDS_KEY_PREFIX = 'fahhkit_tracked_events_'

// Per-user record of event ids already tracked via the live-event prompt, so
// a refresh within the same 1-hour window doesn't re-show the full-screen
// tracker for an event the athlete already ran. This is a same-device
// stopgap, not a durable fact — the backend Run entity has no eventId link,
// so there's nothing server-side to check instead. No pruning needed: the
// 1-hour live window already makes stale ids irrelevant, and the list stays
// tiny (a handful of ids per athlete).
export function loadTrackedEventIds(userId) {
  if (!userId) return []
  try {
    const raw = localStorage.getItem(`${TRACKED_EVENT_IDS_KEY_PREFIX}${userId}`)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function saveTrackedEventIds(userId, ids) {
  if (!userId) return
  try {
    localStorage.setItem(
      `${TRACKED_EVENT_IDS_KEY_PREFIX}${userId}`,
      JSON.stringify(Array.from(ids))
    )
  } catch {
    // Storage full/unavailable — the prompt may reappear after a refresh, not fatal.
  }
}

// Serializes to the same offset-less "yyyy-MM-ddTHH:mm:ss" shape the backend's
// LocalDateTime fields expect (see the datetime-local inputs on CreateEventPage) —
// Date#toISOString() appends a "Z"/UTC offset that Jackson's default LocalDateTime
// deserializer rejects.
export function toLocalDateTimeString(date) {
  const pad = (n) => String(n).padStart(2, '0')
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  )
}

// "1.25 km" -> { value: '1.25', unit: 'km' }; "13:13 /km" -> { value: '13:13',
// unit: '/km' }; "1:05:09" or "--" -> no unit. Lets a stat tile show the unit
// small on its own line so a long value never has to share a row with it.
export function splitUnit(text) {
  const m = /^(.+?)\s+(\/?km)$/.exec(String(text ?? ''))
  return m
    ? { value: m[1], unit: m[2] }
    : { value: String(text ?? '--'), unit: null }
}
