// The maintenance window a moderator announced ahead of time
// (GET /v1/maintenance, public). Separate from utils/serverStatus.js, which
// only knows whether the server answers right now.
//
// Checked at launch, every few minutes, on resume / reconnect and after a
// failed request. The last window is kept on the device: during maintenance
// the server may not answer at all. All times are compared in SERVER time, so
// a wrong phone clock does not move the window.
import { isAppActive, onAppActivityChange } from './appActivity'

export const POLL_MS = 3 * 60_000
export const ERROR_CHECK_GAP_MS = 20_000
const TIMEOUT_MS = 5000
const CACHE_KEY = 'fahhkit:maintenance-window'

let window_ = null // { startsAt, endsAt, message, offset } (epoch ms)
let url = () => null
let checking = null
let lastCheck = 0
let started = false
let pollTimer = null
const listeners = new Set()

export const getMaintenanceWindow = () => window_
export function subscribeMaintenance(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
// api/client.js tells us which host to ask (avoids a circular import).
export function setMaintenanceUrlProvider(fn) {
  url = fn
}

// -> 'UPCOMING' | 'ACTIVE' | null (none, or over)
export function maintenancePhase(win, now = Date.now()) {
  if (!win) return null
  const serverNow = now + win.offset
  if (serverNow >= win.endsAt) return null
  return serverNow >= win.startsAt ? 'ACTIVE' : 'UPCOMING'
}

// The response's `data` -> a window, or null when nothing is scheduled.
export function parseWindow(data, now = Date.now()) {
  const startsAt = Number(data?.startsAtEpochMillis)
  const endsAt = Number(data?.endsAtEpochMillis)
  if (!(startsAt > 0) || !(endsAt > startsAt)) return null
  const server = Number(data.serverTimeEpochMillis)
  const message = typeof data.message === 'string' ? data.message.trim() : ''
  return {
    startsAt,
    endsAt,
    message: message || null,
    offset: server > 0 ? server - now : 0,
  }
}

function set(next) {
  if (JSON.stringify(next) === JSON.stringify(window_)) return
  window_ = next
  try {
    if (next) localStorage.setItem(CACHE_KEY, JSON.stringify(next))
    else localStorage.removeItem(CACHE_KEY)
  } catch {
    // Storage blocked: memory still holds it.
  }
  listeners.forEach((fn) => fn())
}

async function ask(target) {
  const ctrl =
    typeof AbortController !== 'undefined' ? new AbortController() : null
  const timer = setTimeout(() => ctrl?.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(target, { cache: 'no-store', signal: ctrl?.signal })
    if (!res.ok) return
    const body = await res.json()
    // Only a real API envelope may clear the window we hold.
    if (body?.status !== 200) return
    set(parseWindow(body.data))
  } catch {
    // Unreachable or unreadable: keep what we hold.
  } finally {
    clearTimeout(timer)
  }
}

export function checkMaintenance() {
  const target = url()
  if (!target || navigator.onLine === false) return Promise.resolve()
  if (checking) return checking
  lastCheck = Date.now()
  checking = ask(target).finally(() => {
    checking = null
  })
  return checking
}

// A request just failed: maybe maintenance began. Rate limited.
export function noteRequestError() {
  if (!started || Date.now() - lastCheck < ERROR_CHECK_GAP_MS) return
  checkMaintenance()
}

export function startMaintenanceWatch() {
  if (started || typeof window === 'undefined') return
  started = true
  try {
    const held = JSON.parse(localStorage.getItem(CACHE_KEY))
    if (maintenancePhase(held)) window_ = held
  } catch {
    // Unreadable cache: wait for the server.
  }
  pollTimer = setInterval(() => {
    if (isAppActive()) checkMaintenance()
  }, POLL_MS)
  window.addEventListener('online', checkMaintenance)
  onAppActivityChange((active) => {
    if (active) checkMaintenance()
  })
  checkMaintenance()
}

export function __resetMaintenanceForTests() {
  clearInterval(pollTimer)
  window.removeEventListener('online', checkMaintenance)
  window_ = null
  url = () => null
  checking = null
  lastCheck = 0
  started = false
  listeners.clear()
}
