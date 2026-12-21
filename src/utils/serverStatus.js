// ONE source of truth for "is OUR SERVER down?" - not the same question as
// utils/connectivity.js ("can this device reach the internet?").
//
//   device offline  (navigator.onLine === false / airplane mode)
//                   -> NOT server-down: the existing offline banner/queues
//                      handle it, this store stays quiet (and clears itself).
//   device online, API failing -> server down -> the maintenance screen
//                      (components/ServerStatusGate.jsx).
//
// What counts as a failure (only while the device is online):
//   - a request that got no answer at all: network error or our own timeout;
//   - an HTTP 502 / 503 / 504 / 520-524 (Cloudflare answers those with an HTML
//     page, so only the STATUS is read, never the body).
// 4xx (401/403/404 ...) is an answer from a live server: never downtime, and
// like any non-gateway answer it resets the count.
//
// DOWN = FAILURES_TO_DOWN failures in a row, OR a failed health check (a CORS
// readable GET to GET /v1/health, run at launch and as soon as a failure is
// seen), OR the health answer itself saying maintenance:
//   { status: 200, data: { status: 'UP', maintenance: true, message: '...' } }
// -> down, with `message` (the server's own words) for the maintenance screen.
// While down it re-checks every 10-15 s (gentle backoff) and the moment the
// app returns to the foreground / the device regains a connection. The first
// answer that is not a gateway failure ends it and fires RECOVERED_EVENT so
// screens can refresh.
//
// Nothing here touches the session, storage or any user data: a server error
// must never sign anyone out (api/client.js already treats 5xx as "unknown").
import { isAppActive, onAppActivityChange } from './appActivity'

export const FAILURES_TO_DOWN = 3
export const RETRY_FIRST_MS = 10_000
export const RETRY_MAX_MS = 15_000
const RETRY_GROWTH = 1.25
const HEALTH_TIMEOUT_MS = 5000
export const RECOVERED_EVENT = 'fahhkit:server-recovered'

const DOWN_STATUSES = new Set([502, 503, 504, 520, 521, 522, 523, 524])
export function isServerDownStatus(status) {
  return DOWN_STATUSES.has(status)
}

// Delay before health check number `attempt` (0-based) while down.
export function retryDelayMs(attempt) {
  const grown = Math.round(RETRY_FIRST_MS * RETRY_GROWTH ** attempt)
  return Math.min(RETRY_MAX_MS, grown)
}

function deviceOffline() {
  return typeof navigator !== 'undefined' && navigator.onLine === false
}

let state = { down: false, since: null, runActive: false, message: null }
let failures = 0
let attempt = 0
let retryTimer = null
let checking = null
let started = false
let healthUrl = () => null
let fetchImpl = null // tests
const listeners = new Set()

function set(patch) {
  const next = { ...state, ...patch }
  if (
    next.down === state.down &&
    next.runActive === state.runActive &&
    next.since === state.since &&
    next.message === state.message
  )
    return
  state = next
  listeners.forEach((fn) => fn(state))
}

export function getServerStatus() {
  return state
}
export function subscribeServerStatus(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

// api/client.js tells us which host to ask (avoids a circular import).
export function setHealthUrlProvider(fn) {
  healthUrl = fn
}
export function __setFetchForTests(fn) {
  fetchImpl = fn
}

// A run is being recorded: the maintenance screen must never cover it.
export function setRunActive(active) {
  set({ runActive: Boolean(active) })
}

function clearRetry() {
  clearTimeout(retryTimer)
  retryTimer = null
}

function scheduleRetry() {
  clearRetry()
  retryTimer = setTimeout(() => {
    retryTimer = null
    if (!state.down) return
    // In the background the foreground hook does the check instead.
    if (!isAppActive()) return scheduleRetry()
    checkHealth()
  }, retryDelayMs(attempt++))
}

function markDown(message = null) {
  failures = FAILURES_TO_DOWN
  if (!state.down) {
    attempt = 0
    set({ down: true, since: Date.now(), message })
  } else if (state.message !== message) {
    set({ message })
  }
  if (!retryTimer) scheduleRetry()
}

function markUp() {
  failures = 0
  attempt = 0
  clearRetry()
  if (!state.down) return
  set({ down: false, since: null, message: null })
  try {
    window.dispatchEvent(new Event(RECOVERED_EVENT))
  } catch {
    // no window (tests/SSR)
  }
}

// The device went offline: that is the offline path's business, not ours.
function standDown() {
  failures = 0
  attempt = 0
  clearRetry()
  set({ down: false, since: null, message: null })
}

// ---- reports from api/client.js -------------------------------------------

// Any HTTP answer. Gateway failures count as failures; everything else
// (200, 4xx, 500 from the app itself...) proves the server is answering.
export function reportApiResponse(status) {
  if (isServerDownStatus(status)) return reportApiFailure()
  failures = 0
  if (state.down) markUp()
}

// No answer: timeout / network error. Ignored while the device is offline.
export function reportApiFailure() {
  if (deviceOffline()) return
  if (state.down) return
  failures += 1
  if (failures >= FAILURES_TO_DOWN) markDown()
  else checkHealth() // a failure is confirmed by the health check
}

// ---- health check ----------------------------------------------------------

// The health body is the API's usual envelope { status, data: {...} }; a bare
// { maintenance, message } is read too. Anything unreadable = no maintenance
// flag (an answer that is not a gateway failure still means "up").
export function parseHealthBody(body) {
  const d = body && typeof body === 'object' ? (body.data ?? body) : null
  if (!d || typeof d !== 'object' || d.maintenance !== true) {
    return { maintenance: false, message: null }
  }
  const message =
    typeof d.message === 'string' && d.message.trim() ? d.message.trim() : null
  return { maintenance: true, message }
}

// -> { result: 'up' | 'down' | 'maintenance' | 'unknown', message }
async function askHealth() {
  const url = healthUrl()
  if (!url) return { result: 'unknown', message: null }
  const run = fetchImpl || ((u, o) => fetch(u, o))
  const ctrl =
    typeof AbortController !== 'undefined' ? new AbortController() : null
  const timer = setTimeout(() => ctrl?.abort(), HEALTH_TIMEOUT_MS)
  try {
    const res = await run(url, {
      method: 'GET',
      cache: 'no-store',
      signal: ctrl?.signal,
    })
    if (isServerDownStatus(res.status)) return { result: 'down', message: null }
    if (res.ok && typeof res.json === 'function') {
      try {
        const h = parseHealthBody(await res.json())
        if (h.maintenance) return { result: 'maintenance', message: h.message }
      } catch {
        // not JSON: the server answered, so it is up
      }
    }
    return { result: 'up', message: null }
  } catch {
    return { result: 'down', message: null }
  } finally {
    clearTimeout(timer)
  }
}

export function checkHealth() {
  if (checking) return checking
  if (deviceOffline()) return Promise.resolve('unknown')
  checking = askHealth()
    .then(({ result, message }) => {
      // The device dropped offline while we were asking: not our verdict.
      if (deviceOffline()) return 'unknown'
      if (result === 'maintenance') {
        markDown(message)
        return 'down'
      }
      if (result === 'down') markDown()
      else if (result === 'up') markUp()
      return result
    })
    .finally(() => {
      checking = null
    })
  return checking
}

export function start() {
  if (started || typeof window === 'undefined') return
  started = true
  window.addEventListener('offline', standDown)
  window.addEventListener('online', () => {
    if (state.down) checkHealth()
  })
  onAppActivityChange((active) => {
    if (active && state.down) checkHealth()
  })
  // Game start: ask the server right away, so a dead server shows the
  // maintenance screen at once instead of after a spinning loading screen.
  // (Skipped offline - checkHealth() ignores a device with no connection.)
  checkHealth()
}

export function __setServerStateForTests(patch) {
  set(patch)
}

export function __resetForTests() {
  clearRetry()
  state = { down: false, since: null, runActive: false, message: null }
  failures = 0
  attempt = 0
  checking = null
  started = false
  fetchImpl = null
  healthUrl = () => null
  listeners.clear()
}
