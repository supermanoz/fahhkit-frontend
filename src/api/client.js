import { trackEnd, trackStart } from '../utils/netStats'
import { harvestBorders } from '../avatarBorders/harvestBorders'
import { dedupe } from '../utils/requestCache'
import {
  harvestNicknames,
  clearNicknameDirectory,
} from '../utils/nicknameDirectory'
import {
  MAX_UPLOAD_BYTES,
  compressFormDataImages,
  formDataFileBytes,
} from '../utils/imageCompress'
import { googleSignOut } from '../utils/googleSession'
import { logEvent } from '../utils/crashLog'
import { buildLoginPath } from '../utils/safeNext'
import {
  TOKEN_KEY,
  USER_KEY,
  mirrorRemove,
  mirrorSet,
} from '../utils/authStorage'
import {
  isTokenExpired,
  isTokenUsable,
  tokenExpiryMs,
} from '../utils/jwtExpiry'
import {
  API_BASE_URL,
  API_FALLBACK_URL,
  FILE_BASE_URL,
} from '../config/backend'
import {
  reportNetworkFailure,
  reportNetworkSuccess,
  setProbeUrlProvider,
} from '../utils/connectivity'
import {
  reportApiFailure,
  reportApiResponse,
  setHealthUrlProvider,
} from '../utils/serverStatus'
import {
  noteRequestError,
  setMaintenanceUrlProvider,
} from '../utils/maintenanceWindow'

// All backend URLs come from config/backend.js (per-mode env files).
const PRIMARY_API_BASE_URL = API_BASE_URL
const FALLBACK_API_BASE_URL = API_FALLBACK_URL
const ACTIVE_BASE_URL_KEY = 'fahhkit_active_api_base_url'

// The connectivity store probes the API host we actually talk to.
// (/v1/ping needn't exist - any HTTP answer, even a 404, proves we're online.)
setProbeUrlProvider(() => `${getActiveApiBaseUrl()}/v1/ping`)

// "Is our server down / in maintenance?" asks GET /v1/health, a public GET whose
// real status and body it can read (the /v1/ping probe above is no-cors, so a
// Cloudflare 522 looks like success to it). Any answer that isn't 502/503/504/
// 520-524 means up - unless its body says maintenance: true (utils/serverStatus.js).
setHealthUrlProvider(
  () =>
    `${getActiveApiBaseUrl()}${import.meta.env.VITE_HEALTH_PATH || '/v1/health'}`
)

setMaintenanceUrlProvider(() => `${getActiveApiBaseUrl()}/v1/maintenance`)

const REQUEST_TIMEOUT_MS = 45_000

// AbortSignal.timeout is missing on older WebViews - then no timeout (as before).
function timeoutSignal(ms = REQUEST_TIMEOUT_MS) {
  return typeof AbortSignal !== 'undefined' && AbortSignal.timeout
    ? AbortSignal.timeout(ms)
    : undefined
}

// A caller's AbortSignal (map requests cancelled by the next one) plus the
// usual timeout, so a cancellable request can still not hang forever.
function withTimeout(signal, ms) {
  const timeout = timeoutSignal(ms)
  if (!signal) return timeout
  if (timeout && typeof AbortSignal.any === 'function') {
    return AbortSignal.any([signal, timeout])
  }
  return signal
}

// At most MAX_CONCURRENT_REQUESTS API calls in flight; the rest wait their
// turn (a cancelled one leaves the queue). Session recovery (refresh/probe)
// calls fetchWithFallback directly and is never queued behind them.
const MAX_CONCURRENT_REQUESTS = 6
let activeRequests = 0
const waitingRequests = []

function limited(task, signal) {
  return new Promise((resolve, reject) => {
    const run = () => {
      if (signal?.aborted) {
        reject(new DOMException('Aborted', 'AbortError'))
        drain()
        return
      }
      activeRequests++
      task()
        .then(resolve, reject)
        .finally(() => {
          activeRequests--
          drain()
        })
    }
    if (activeRequests < MAX_CONCURRENT_REQUESTS) run()
    else waitingRequests.push(run)
  })
}

function drain() {
  while (activeRequests < MAX_CONCURRENT_REQUESTS && waitingRequests.length) {
    waitingRequests.shift()()
  }
}

function getCandidateBaseUrls() {
  const candidates = [PRIMARY_API_BASE_URL, FALLBACK_API_BASE_URL].filter(
    (url, index, arr) => url && arr.indexOf(url) === index
  )
  let cached = null
  try {
    cached = sessionStorage.getItem(ACTIVE_BASE_URL_KEY)
  } catch {
    // storage blocked
  }
  if (cached && candidates.includes(cached)) {
    return [cached, ...candidates.filter((url) => url !== cached)]
  }
  return candidates
}

// Tries each configured API server in turn, falling back to the next one
// only on a network-level failure (server unreachable), not on HTTP error
// responses. Remembers whichever one last worked so subsequent calls don't
// re-probe a dead server every time.
// `noFallbackOnTimeout`: a big upload that timed out is not re-sent to the
// fallback host (it would only time out again, after another full upload).
async function fetchWithFallback(path, { noFallbackOnTimeout, ...options }) {
  const candidates = getCandidateBaseUrls()
  let lastError
  for (const baseUrl of candidates) {
    try {
      // A hung connection must fail (-> offline/queue path), not spin forever.
      const response = await fetch(`${baseUrl}${path}`, {
        ...options,
        signal: options?.signal ?? timeoutSignal(),
      })
      try {
        sessionStorage.setItem(ACTIVE_BASE_URL_KEY, baseUrl)
      } catch {
        // storage blocked
      }
      reportNetworkSuccess() // any HTTP answer = the server is reachable
      reportApiResponse(response.status) // 502-504 / 520-524 count as down
      return response
    } catch (err) {
      // The caller cancelled it (map moved on): not a dead server - no
      // fallback host, no offline probe.
      if (err?.name === 'AbortError') throw err
      lastError = err
      if (noFallbackOnTimeout && err?.name === 'TimeoutError') break
    }
  }
  reportNetworkFailure() // asks the connectivity store to confirm with a probe
  reportApiFailure() // no answer at all: counts toward "server down"
  noteRequestError()
  throw lastError
}

// Whichever API server last answered (see fetchWithFallback) - the STOMP
// socket (useGameSocket) has to connect to that same host, not blindly to
// the primary one, or a dev session on the fallback API would never hear
// anything.
export function getActiveApiBaseUrl() {
  return getCandidateBaseUrls()[0] || PRIMARY_API_BASE_URL
}

export function resolveFileUrl(path) {
  if (!path) return null
  if (/^https?:\/\//i.test(path)) return path
  return `${FILE_BASE_URL.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`
}

// The app calls club roles Captain / Vice-Captain; the backend's messages
// still say leader / co-leader (and "leadership"). Reword them on the way in
// so every error the player sees uses the game's names. "leaderboard" is
// left alone.
const CLUB_ROLE_WORDS = [
  [/\bco[- ]?leaders\b/gi, 'vice-captains'],
  [/\bco[- ]?leader\b/gi, 'vice-captain'],
  [/\bleadership\b/gi, 'captaincy'],
  [/\bleaders\b/gi, 'captains'],
  [/\bleader\b/gi, 'captain'],
]

export function toClubRoleWords(text) {
  if (typeof text !== 'string') return text
  return CLUB_ROLE_WORDS.reduce(
    (out, [pattern, word]) =>
      out.replace(pattern, (match) =>
        match[0] === match[0].toUpperCase()
          ? word.replace(/(^|-)(\w)/g, (_, sep, c) => sep + c.toUpperCase())
          : word
      ),
    text
  )
}

// Why a request got no HTTP answer (status 0): 'timeout' (our own timer),
// 'offline' (the device says it has no connection) or 'network' (the device
// is online but the request failed: DNS, TLS, reset, or a proxy answer the
// WebView hides - e.g. nginx's CORS-less 413 for a too-large body).
export function networkErrorKind(err) {
  if (err?.name === 'TimeoutError') return 'timeout'
  if (typeof navigator !== 'undefined' && navigator.onLine === false)
    return 'offline'
  return 'network'
}

export class ApiError extends Error {
  // `kind`: 'http' for a real HTTP answer, else see networkErrorKind (null =
  // unknown, treated as offline).
  constructor(message, status, errorCode = null, kind = null) {
    super(toClubRoleWords(message))
    this.status = status
    this.kind = kind ?? (status > 0 ? 'http' : null)
    // The backend's stable machine code (body.errorCode, e.g. NONCE_MISMATCH),
    // when it sent one. Never shown to players; callers map it to a message.
    this.errorCode = typeof errorCode === 'string' ? errorCode : null
  }
}

// The request never got an HTTP answer (no connection, DNS, timeout, blocked):
// status 0. NOT a server error - callers queue/retry instead of reporting a
// failure, and it never signs anyone out.
export function isNetworkError(err) {
  return err instanceof ApiError && err.status === 0
}

export function getToken() {
  return localStorage.getItem(TOKEN_KEY)
}

// Pages that need a session (RequireAuth) re-check it when this fires, so a
// sign-out or an expired/rejected token in THIS tab redirects them at once,
// and the browser's own `storage` event covers a sign-out in ANOTHER tab.
export const AUTH_CHANGED_EVENT = 'fahhkit:auth-changed'

function notifyAuthChanged() {
  try {
    window.dispatchEvent(new Event(AUTH_CHANGED_EVENT))
  } catch {
    // No window (tests, SSR) - nothing is listening.
  }
}

export function subscribeAuth(onChange) {
  const onStorage = (e) => {
    if (e.key === null || e.key === TOKEN_KEY) onChange()
  }
  window.addEventListener(AUTH_CHANGED_EVENT, onChange)
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener(AUTH_CHANGED_EVENT, onChange)
    window.removeEventListener('storage', onStorage)
  }
}

export function setToken(token) {
  localStorage.setItem(TOKEN_KEY, token)
  mirrorSet(TOKEN_KEY, token)
  logTokenExpiry(token, 'new token')
  notifyAuthChanged()
}

export function clearToken() {
  clearNicknameDirectory()
  localStorage.removeItem(TOKEN_KEY)
  mirrorRemove(TOKEN_KEY)
  notifyAuthChanged()
}

export function getUser() {
  try {
    const raw = localStorage.getItem(USER_KEY)
    const user = raw ? JSON.parse(raw) : null
    return user && typeof user === 'object' ? user : null
  } catch {
    // Corrupt / unreadable stored user: treat as signed-out data, don't crash.
    return null
  }
}

export function setUser(user) {
  const raw = JSON.stringify(user)
  localStorage.setItem(USER_KEY, raw)
  mirrorSet(USER_KEY, raw)
}

export function clearUser() {
  localStorage.removeItem(USER_KEY)
  mirrorRemove(USER_KEY)
}

// Everything stored on this device that belongs to the signed-in player.
// Device settings (sound/music, theme, map style, anti-cheat toggles) and
// the per-user dismissed-broadcast list are deliberately kept. So are RUNS the
// server has not confirmed (the outbox and the run slot): each is tagged with
// its owner and only ever shown to / sent by that account.
const USER_SCOPED_KEYS = [
  TOKEN_KEY,
  USER_KEY,
  'fahhkit_territory_avatar_id',
  'fahhkit_seen_medal_ids',
  'fahhkit_pvp_discoverable',
  // Apple authorizationCode kept for account deletion (utils/appleAuthCode.js).
  'fahhkit_apple_auth',
  // Ids of this account's indoor runs (utils/indoorRuns.js).
  'fahhkit_indoor_run_ids_v1',
]
const USER_SCOPED_PREFIXES = [
  // Last-known server data kept for offline use (utils/offlineCache.js).
  'fahhkit_oc_',
  'fahhkit_profile_cache_',
  'fahhkit_club_war_last_',
  'fahhkit_tracked_events_',
]

// Runs outlive the session, so anything stored without an owner (older app
// versions) is stamped with the account that is leaving - never adopted by the
// next one.
function claimRunsForLeavingUser() {
  const id = getUser()?.id
  if (id == null) return
  try {
    const slot = JSON.parse(localStorage.getItem('fahhkit_active_run'))
    if (slot && slot.userId == null) {
      localStorage.setItem(
        'fahhkit_active_run',
        JSON.stringify({ ...slot, userId: id })
      )
    }
  } catch {
    // unreadable slot - left as it is
  }
  try {
    const indoor = localStorage.getItem('fahhkit_indoor_run_v1')
    if (indoor) {
      localStorage.setItem(`fahhkit_indoor_run_v1_${id}`, indoor)
      localStorage.removeItem('fahhkit_indoor_run_v1')
    }
  } catch {
    // storage full - left as it is
  }
}

// Synchronous, idempotent wipe of the signed-in player's local state. Used by
// logout, the 401 auto-logout and the start of every sign-in.
export function clearSession(reason = 'unspecified') {
  logEvent('logout', `session wiped: ${reason}`)
  claimRunsForLeavingUser()
  try {
    USER_SCOPED_KEYS.forEach((key) => localStorage.removeItem(key))
    Object.keys(localStorage)
      .filter((key) => USER_SCOPED_PREFIXES.some((p) => key.startsWith(p)))
      .forEach((key) => localStorage.removeItem(key))
    sessionStorage.clear()
  } catch {
    // Storage unavailable - nothing to clear.
  }
  mirrorRemove(TOKEN_KEY)
  mirrorRemove(USER_KEY)
  notifyAuthChanged()
}

export function canManageEvents(user) {
  return user?.userType === 'ADMIN' || user?.userType === 'MODERATOR'
}

export function isAdmin(user) {
  return user?.userType === 'ADMIN'
}

// Navbar and LiveEventRunPrompt both call useCurrentUser() on every page
// (LiveEventRunPrompt is mounted globally in App.jsx, outside <Routes>), so a
// stale/expired token sitting in localStorage can make one of those
// background find/logged-in calls 401 on ANY page — including one the user
// was just client-side-navigated to mid-flow (e.g. LoginPage sending a
// first-time moderator to /update-password). A hard redirect here must never
// fire on the auth pages themselves, or it stomps that navigation (and the
// router state it carried) with a full reload back to /login.
const AUTH_FLOW_PATHS = [
  '/login',
  '/register',
  '/forgot-password',
  '/update-password',
  '/reset-password',
]

function authHeaders(token = getToken()) {
  return token ? { Authorization: `Bearer ${token}` } : {}
}

// ---------------------------------------------------------------------------
// Session recovery. A 401/403 on a request that carried a token used to wipe
// the session and hard-reload to /login on the spot. That logged players out
// for things that are not a dead session (a 403 on an action they may not do,
// a token the server rejected a moment before a refresh landed, ...). Now:
//   1. refresh the token once (single flight: parallel requests that hit a 401
//      all wait on that one refresh, then retry with the new token),
//   2. if it can't be refreshed, ask the server directly whether the session
//      is alive (GET /v1/user/find/logged-in) - the backend answers an
//      unauthenticated call with 403, the same as a forbidden action, so the
//      status alone can't tell them apart,
//   3. only a session the server confirms dead ends in sign-out.
// Network errors, timeouts and 5xx never sign anyone out.
// ---------------------------------------------------------------------------
const ME_PATH = '/v1/user/find/logged-in'
// Backend token refresh: POST /v1/auth/refresh, public, Bearer = the CURRENT
// access token (it may already be expired, up to 7 days: jwt.refresh-grace-days).
// There is no separate refresh token. It answers like /v1/authenticate:
// {data:{tokenType, tokenId, expiresIn, userType, isFirstLogin}} - a fresh
// access token each time (the old one is not revoked) - and a plain 401 when
// the token is unusable (bad signature, past the grace window, user inactive).
// A 404/405/501 is remembered for the session (older backend) and the flow
// falls through to the probe. Set VITE_AUTH_REFRESH_PATH to '' to switch off.
const REFRESH_PATH =
  import.meta.env.VITE_AUTH_REFRESH_PATH ?? '/v1/auth/refresh'
// Requests made while signed OUT / signing in: a 401/403 there is a wrong
// password etc., never a dead session.
const NO_RECOVERY_PREFIXES = [
  '/v1/authenticate',
  '/v1/auth/',
  '/v1/user/forgot-password',
  '/v1/user/reset-password',
]

export function describeTokenExpiry(token, now = Date.now()) {
  const exp = tokenExpiryMs(token)
  if (exp == null) return 'no readable expiry'
  const mins = Math.round((exp - now) / 60000)
  return `expires ${new Date(exp).toISOString()} (${
    mins >= 0 ? `in ${mins} min` : `${-mins} min ago`
  })`
}

export function logTokenExpiry(token, label = 'token') {
  console.info(`[auth] ${label}: ${describeTokenExpiry(token)}`)
}

// One line per redirect to login / sign-out, with the reason.
export function logAuthRedirect(reason, detail) {
  console.warn(`[auth] redirect to login - ${reason}`, detail ?? '')
  logEvent('logout', `redirect to login: ${reason}`)
  // Kept after the wipe so "why was I logged out?" can be answered from the
  // device (DevTools / Safari inspector): localStorage.fahhkit_last_auth_end.
  try {
    localStorage.setItem(
      'fahhkit_last_auth_end',
      JSON.stringify({
        reason,
        detail: detail ?? null,
        at: new Date().toISOString(),
      })
    )
  } catch {
    // Debug aid only.
  }
}

let refreshUnsupported = false
let refreshInFlight = null

export function isRefreshSupported() {
  return Boolean(REFRESH_PATH) && !refreshUnsupported
}

// One dev-log line per token event. Never prints the token itself.
export function logAuthEvent(event, detail) {
  console.info(`[auth] ${event}`, detail ?? '')
  logEvent('auth', event)
}

// -> 'refreshed' | 'unsupported' | 'rejected' (401: the server says the token
// is unusable - the only answer that ends a session) | 'forbidden' (403: could
// be a proxy, not authoritative) | 'unreachable' (network, timeout, 5xx).
async function doRefresh(tokenUsed) {
  if (!isRefreshSupported() || !tokenUsed) return 'unsupported'
  let response
  try {
    response = await fetchWithFallback(REFRESH_PATH, {
      method: 'POST',
      headers: authHeaders(tokenUsed),
    })
  } catch {
    logAuthEvent('refresh failed: network unreachable (session kept)')
    return 'unreachable'
  }
  if ([404, 405, 501].includes(response.status)) {
    refreshUnsupported = true
    logAuthEvent('backend has no token refresh endpoint')
    return 'unsupported'
  }
  if (response.status === 401) {
    logAuthEvent('refresh rejected (401): token invalid/expired for good')
    return 'rejected'
  }
  if (response.status === 403) {
    logAuthEvent('refresh answered 403 (not authoritative)')
    return 'forbidden'
  }
  if (!response.ok) {
    logAuthEvent(`refresh failed: HTTP ${response.status} (session kept)`)
    return 'unreachable'
  }
  const body = await response.json().catch(() => null)
  const next = body?.data?.tokenId
  if (!next) {
    logAuthEvent('refresh answered without a tokenId (session kept)')
    return 'unreachable'
  }
  // The player signed out / in as someone else meanwhile: drop the result.
  if (getToken() === tokenUsed) {
    setToken(next) // logs the new expiry
    logAuthEvent('refresh ok', {
      rotated: next !== tokenUsed,
      serverExpiresIn: body.data.expiresIn ?? null,
    })
  } else {
    logAuthEvent('refresh ok but session changed meanwhile - result dropped')
  }
  return 'refreshed'
}

// Single flight: every caller during a refresh gets the same answer.
export function refreshSession(tokenUsed = getToken()) {
  if (!refreshInFlight) {
    refreshInFlight = doRefresh(tokenUsed).finally(() => {
      refreshInFlight = null
    })
  }
  return refreshInFlight
}

// A rejection must be CONFIRMED before it ends a session: the backend's JwtFilter
// keeps the request's token in shared instance fields, so under parallel
// requests a perfectly good token can be answered 401/403 now and then. Ask
// up to PROBE_ATTEMPTS times, a moment apart; one 200 = alive, any
// network/5xx answer = unknown (never a sign-out), only every attempt being
// rejected = dead.
const PROBE_ATTEMPTS = 3
let probeDelayMs = 700
export function __setProbeDelayForTests(ms) {
  probeDelayMs = ms
}

// -> 'alive' | 'dead' | 'unknown'
async function probeSession(token) {
  for (let attempt = 0; attempt < PROBE_ATTEMPTS; attempt++) {
    if (attempt > 0) {
      await new Promise((resolve) => setTimeout(resolve, probeDelayMs))
      // Signed out / replaced while waiting: nothing left to confirm.
      if (getToken() !== token) return 'unknown'
    }
    try {
      const response = await fetchWithFallback(ME_PATH, {
        headers: authHeaders(token),
      })
      if (response.ok) return 'alive'
      if (response.status !== 401 && response.status !== 403) return 'unknown'
    } catch {
      return 'unknown'
    }
  }
  logAuthEvent(`probe: ${PROBE_ATTEMPTS} rejections in a row - session dead`)
  return 'dead'
}

const verifying = new Map()

// -> 'retry' (a newer token exists - resend), 'dead', 'alive', 'unknown' or
// 'gone' (already signed out meanwhile).
async function doVerify(tokenUsed, background = false) {
  const current = getToken()
  if (current !== tokenUsed) return current ? 'retry' : 'gone'
  const refreshed = await refreshSession(tokenUsed)
  if (refreshed === 'refreshed') return 'retry'
  // The refresh endpoint itself said 401: that is the authoritative answer
  // (the backend's JwtFilter race is fixed), no second opinion needed.
  if (refreshed === 'rejected') return 'dead'
  // Network/5xx on refresh: unknown, never a sign-out - not even for a token
  // whose clock says it is long dead (a phone offline for 8 days still owns its
  // session until the SERVER says otherwise).
  if (refreshed === 'unreachable') return 'unknown'
  // A map / read / background request never ends a session on anything but
  // the refresh endpoint's own 401 (handled above): a 403 or a 401 under a
  // flood of parallel calls is not proof the session is gone.
  if (background) {
    logAuthEvent(`background request rejected, refresh -> ${refreshed}: kept`)
    return 'unknown'
  }
  // Past expiry AND past the grace window: the server could not refresh it.
  if (!isTokenUsable(tokenUsed)) {
    logAuthEvent('token unusable (past expiry + grace): treated as dead')
    return 'dead'
  }
  // Old backend without a refresh endpoint, or a 403: ask the server whether
  // the session is alive.
  return probeSession(tokenUsed)
}

function verifySession(tokenUsed, background = false) {
  if (!verifying.has(tokenUsed)) {
    verifying.set(
      tokenUsed,
      doVerify(tokenUsed, background).finally(() => verifying.delete(tokenUsed))
    )
  }
  return verifying.get(tokenUsed)
}

// The session is confirmed dead: wipe it and show sign-in again. In the
// native app the in-game auth gate is reactive (useCurrentUser subscribes to
// the token), so no page reload - the reload is what used to look like a
// "redirect to login loop". On the website, send them to the login page.
function endSession(reason, detail) {
  logAuthRedirect(reason, detail)
  clearSession(reason)
  googleSignOut()
  if (import.meta.env.VITE_APP_SHELL === 'true') return
  if (
    !AUTH_FLOW_PATHS.some((path) => window.location.pathname.startsWith(path))
  ) {
    window.location.href = buildLoginPath(
      `${window.location.pathname}${window.location.search}${window.location.hash}`
    )
  }
}

// `conditional`: the caller sent If-None-Match, so a 304 is an ANSWER ("your
// copy is current"), not an error (fetch's `ok` is false for it), and the
// result carries the ETag header: { notModified, etag, data }.
async function parseResponse(response, conditional = false) {
  if (conditional && response.status === 304) {
    return {
      notModified: true,
      etag: response.headers.get('ETag'),
      data: null,
    }
  }
  const body = await response.json().catch(() => null)
  if (!response.ok) {
    throw new ApiError(
      body?.errorMessage || 'Something went wrong. Please try again.',
      response.status,
      body?.errorCode
    )
  }
  harvestNicknames(body?.data)
  harvestBorders(body?.data)
  if (conditional) {
    return {
      notModified: false,
      etag: response.headers.get('ETag'),
      data: body?.data,
    }
  }
  return body?.data
}

// Every API call goes through here (counted for utils/mapStats.js).
async function request(path, opts) {
  trackStart('api')
  try {
    return await requestInner(path, opts)
  } finally {
    trackEnd('api')
  }
}

async function requestInner(
  path,
  {
    method,
    headers = {},
    body,
    unreachable,
    conditional = false,
    cache,
    signal,
    background = false,
    timeoutMs,
    noFallbackOnTimeout = false,
  }
) {
  const sent = getToken()
  const send = (token) =>
    limited(
      () =>
        fetchWithFallback(path, {
          method,
          headers: { ...headers, ...authHeaders(token) },
          ...(cache ? { cache } : {}),
          ...(body === undefined ? {} : { body }),
          signal: withTimeout(signal, timeoutMs),
          noFallbackOnTimeout,
        }),
      signal
    ).catch((err) => {
      if (err?.name === 'AbortError') throw err
      throw new ApiError(unreachable, 0, null, networkErrorKind(err))
    })
  // Reads and map lookups are "background": see doVerify.
  const isBackground =
    background || method === 'GET' || path.startsWith('/v1/territory/parcel')

  // An already-expired token is refreshed BEFORE the call (the backend would
  // answer it as anonymous and we would only learn that after a wasted trip).
  let first = sent
  if (
    sent &&
    isTokenExpired(sent) &&
    isRefreshSupported() &&
    !NO_RECOVERY_PREFIXES.some((p) => path.startsWith(p))
  ) {
    if ((await refreshSession(sent)) === 'refreshed') first = getToken()
  }
  const response = await send(first)
  const rejected = response.status === 401 || response.status === 403
  if (
    !rejected ||
    !first ||
    NO_RECOVERY_PREFIXES.some((p) => path.startsWith(p))
  ) {
    return parseResponse(response, conditional)
  }

  console.warn(
    `[auth] ${response.status} ${method} ${path} - token ${describeTokenExpiry(first)}`
  )
  // Path only: no query string, no body, no token.
  logEvent('http', `${response.status} ${method} ${path.split('?')[0]}`)
  const verdict = await verifySession(first, isBackground)
  if (verdict === 'retry') {
    return parseResponse(await send(getToken()), conditional)
  }
  // Only the first request to learn the session is dead ends it; the rest
  // find the token already gone (or replaced by a new sign-in) and just fail.
  if (verdict === 'dead' && getToken() === first) {
    endSession(`server rejected the session (${response.status} on ${path})`)
  }
  // 'alive' / 'unknown' / 'gone': a plain error for this call, session kept.
  return parseResponse(response, conditional)
}

const UNREACHABLE = 'Could not reach the server. Please try again in a moment.'

// `keepImages`: send the images exactly as given (they were already prepared,
// e.g. transparent PNGs that must never be re-encoded as JPEG - see
// utils/alphaImage.js); the size check below still applies.
export async function postForm(path, rawFormData, { keepImages = false } = {}) {
  const formData = keepImages
    ? rawFormData
    : await compressFormDataImages(rawFormData)
  const fileBytes = formDataFileBytes(formData)
  if (fileBytes > MAX_UPLOAD_BYTES) {
    throw new ApiError(
      'Those images are too chunky for the server — try smaller photos (under ~1 MB total).',
      413
    )
  }
  return request(path, {
    method: 'POST',
    body: formData,
    // An over-size body gets a CORS-less 413 from nginx, which the browser
    // reports as a network failure — so hint at size when files were sent.
    unreachable:
      fileBytes > 0
        ? 'Could not upload — the server may have rejected the image size. Try a smaller photo.'
        : UNREACHABLE,
  })
}

// POST with a body that is already serialised (a JSON string, or a gzip Blob
// with its Content-Encoding header) - for uploads that measure their size.
// opts: { timeoutMs, noFallbackOnTimeout }.
export function postJsonBody(path, body, extraHeaders = {}, opts = {}) {
  return request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...extraHeaders },
    body,
    unreachable: UNREACHABLE,
    timeoutMs: opts.timeoutMs,
    noFallbackOnTimeout: Boolean(opts.noFallbackOnTimeout),
  })
}

export function postJson(path, payload, extraHeaders = {}) {
  return request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...extraHeaders },
    body: JSON.stringify(payload),
    unreachable: UNREACHABLE,
  })
}

// Concurrent identical GETs (same path, same session) share one request.
// `fresh` skips the sharing: the caller needs an answer to a request made NOW
// (e.g. a balance read right after a payout), not one already in flight.
export function getJson(path, { fresh = false, signal } = {}) {
  // A cancellable request is never shared: aborting it must not cancel
  // someone else's identical call.
  if (fresh || signal) {
    return request(path, { method: 'GET', unreachable: UNREACHABLE, signal })
  }
  return dedupe(`GET ${getToken() || ''} ${path}`, () =>
    request(path, { method: 'GET', unreachable: UNREACHABLE })
  )
}

// GET with If-None-Match. Resolves { notModified: true, etag } on a 304 (never
// throws for it) or { notModified: false, etag, data }. The ETag header must
// be exposed by the server's CORS config (Access-Control-Expose-Headers: ETag)
// for a web build to read it; without it etag is null and every call is a 200.
export function getJsonConditional(path, etag, { noCache = false } = {}) {
  return request(path, {
    method: 'GET',
    ...(noCache ? { cache: 'no-cache' } : {}),
    headers: etag ? { 'If-None-Match': etag } : {},
    unreachable: UNREACHABLE,
    conditional: true,
  })
}

export function putJson(path, payload) {
  return request(path, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    unreachable: UNREACHABLE,
  })
}

export function deleteJson(path, extraHeaders = {}) {
  return request(path, {
    method: 'DELETE',
    headers: extraHeaders,
    unreachable: UNREACHABLE,
  })
}

// Fire-and-forget GET for tracking pings (banner clicks): never awaited by
// the caller, never throws, survives the page/app navigating away
// (keepalive), and doesn't follow redirects (redirect: 'manual') - the
// tracked-redirect endpoint answers 302 to a third-party site that has no
// CORS headers; the server-side count has already happened by then.
export function pingGet(path) {
  try {
    fetch(`${getActiveApiBaseUrl()}${path}`, {
      method: 'GET',
      headers: { ...authHeaders() },
      keepalive: true,
      redirect: 'manual',
    }).catch(() => {})
  } catch {
    // Tracking must never break the tap that triggered it.
  }
}
