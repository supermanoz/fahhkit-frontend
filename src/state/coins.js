import { useEffect, useSyncExternalStore } from 'react'
import { getTerritoryProfile } from '../api/territory'
import { isAppActive, onAppActivityChange } from '../utils/appActivity'
import { forgetMatching } from '../utils/requestCache'

// THE one place the player's Fahhcoin balance lives. Every screen (HUD pill,
// daily-reward / welcome popups, shop, PvP, club, website pills) reads it via
// useCoins(); nothing keeps its own copy.
//
//   getCoins() / useCoins()    read (null until the first server answer)
//   setCoins(n, source)        a response carried the balance: write it now
//   applyDelta(d, source)      a known change (-20 donation...): write it now,
//                              then call refresh({ force: true }) to confirm
//   refresh({ force })         re-read from the existing profile endpoint
//                              (/v1/territory/profile -> fahhcoinBalance):
//                              in-flight deduped, max one request per 5 s
//   settle({ from })           a payout / purchase is expected: re-read with a
//                              short backoff until the balance differs from
//                              `from` (or an authoritative write lands)
//   afterCoinChange(resp, src) THE updater every coin source/sink calls:
//                              balance in the response -> set it now;
//                              otherwise settle() against the server
//   bindUser(id)               login / logout / account switch: resets
//
// No polling. Callers refresh after coin-changing actions, after login, on app
// resume (startResumeRefresh) and when a coin screen opens. A failed read never
// changes the number. A response older than the latest write is ignored.

export const MIN_GAP_MS = 5000

let state = { userId: null, balance: null }
let lastWriteAt = 0 // when the balance was last written (ms)
let seq = 0 // bumped on every write; a read started before it is stale
let lastFetchAt = -Infinity
let inflight = null
let trailing = null // timer for a forced refresh asked for inside the gap
let again = false // a forced refresh arrived while one was in flight
let fetcher = defaultFetcher
// Writes that are just a re-read of the profile. Only ACTION writes (a claim,
// a purchase, a payout pushed by the server) count as "newer than this mail":
// a plain read made before a payout was committed must not block the
// payout's own balance.
const PASSIVE_SOURCES = new Set([
  'profile',
  'refresh',
  'offline-cache',
  'settle',
])
let actionSeq = 0
const PROFILE_PATH = '/v1/territory/profile'
export const SETTLE_DELAYS_MS = [500, 1500, 3000]
let settling = null
const listeners = new Set()

// Dev log of every update: [{ source, old, next, at }] (+ console.debug).
export const coinLog = []
function log(source, old, next) {
  const entry = { source, old, next, at: Date.now() }
  coinLog.push(entry)
  if (coinLog.length > 100) coinLog.shift()
  if (import.meta.env?.DEV && import.meta.env?.MODE !== 'test') {
    console.debug(`[coins] ${source}: ${old} -> ${next}`)
  }
}

const emit = () => listeners.forEach((l) => l())
const isCount = (n) => typeof n === 'number' && Number.isFinite(n)

async function defaultFetcher(opts) {
  const profile = await getTerritoryProfile(opts)
  return profile?.fahhcoinBalance
}

export function getCoins() {
  return state.balance
}
export function subscribe(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function bindUser(userId) {
  const next = userId ?? null
  if (state.userId === next) return
  clearTimeout(trailing)
  trailing = null
  again = false
  seq += 1
  lastFetchAt = -Infinity
  log(next ? 'login' : 'logout', state.balance, null)
  state = { userId: next, balance: null }
  emit()
}

export function setCoins(n, source = 'set') {
  if (!isCount(n)) return false
  seq += 1
  if (!PASSIVE_SOURCES.has(source)) {
    lastWriteAt = Date.now()
    actionSeq += 1
  }
  if (state.balance !== n) {
    log(source, state.balance, n)
    state = { ...state, balance: n }
    emit()
  }
  return true
}

// A balance a mail carried (PVP_RESULT.newBalance) is a snapshot from when the
// mail was created: ignore it if the store was written after that moment.
export function setCoinsIfNewer(n, createdAtMs, source = 'mail') {
  if (!Number.isFinite(createdAtMs) || createdAtMs < lastWriteAt) return false
  return setCoins(n, source)
}

export function applyDelta(delta, source = 'delta') {
  if (!isCount(delta) || state.balance == null) return false
  return setCoins(Math.max(0, state.balance + delta), source)
}

// For code that fetches the profile itself (GamePage.refreshProfile): take a
// token before the request and apply the answer only if nothing newer landed.
export const coinsToken = () => seq
export function setCoinsIfCurrent(token, n, source = 'profile') {
  return token === seq ? setCoins(n, source) : false
}

export function refresh({ force = false } = {}) {
  if (!state.userId) return Promise.resolve(state.balance)
  if (inflight) {
    if (force) again = true
    return inflight
  }
  const wait = lastFetchAt + MIN_GAP_MS - Date.now()
  if (wait > 0) {
    if (force && !trailing) {
      trailing = setTimeout(() => {
        trailing = null
        refresh({ force: true })
      }, wait)
    }
    return Promise.resolve(state.balance)
  }
  const uid = state.userId
  const token = seq
  lastFetchAt = Date.now()
  inflight = (async () => {
    try {
      const n = await fetcher()
      if (state.userId === uid) setCoinsIfCurrent(token, n, 'refresh')
    } catch {
      // Keep the last known balance.
    } finally {
      inflight = null
      if (again) {
        again = false
        refresh({ force: true })
      }
    }
    return state.balance
  })()
  return inflight
}

// --- the one updater ------------------------------------------------------

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// A balance the server put in a response / event. Only the names that mean
// "the player's wallet" (a `balance` key can be a club treasury's): pass
// `keys` for an endpoint known to use another one.
const WALLET_KEYS = ['newBalance', 'fahhcoinBalance', 'walletBalance']
export function balanceFrom(obj, keys = WALLET_KEYS) {
  for (const o of [obj, obj?.data]) {
    if (!o || typeof o !== 'object') continue
    for (const k of keys) {
      const v = o[k]
      if (v == null || v === '' || typeof v === 'boolean') continue
      if (isCount(Number(v))) return Number(v)
    }
  }
  return null
}

export function applyServerBalance(resp, source, { keys } = {}) {
  const n = balanceFrom(resp, keys)
  return n == null ? false : setCoins(n, source)
}

// Forget any cached / in-flight balance read, then read fresh (bypassing the
// per-5s throttle), once.
async function readNow() {
  const uid = state.userId
  const token = seq
  forgetMatching(PROFILE_PATH)
  const n = await fetcher({ fresh: true })
  if (state.userId === uid) setCoinsIfCurrent(token, n, 'settle')
  return state.balance
}

// A payout / purchase / reward is on its way and the answer did not carry the
// balance: re-read after each delay until it differs from `from`. Stops early
// when an authoritative write (the payout's mail, a claim answer) lands.
// expectChange:false (a loss: the stake was already taken) = one confirming read.
// Resolves { balance, changed }; a failed read never changes the number.
export function settle({
  from,
  delays = SETTLE_DELAYS_MS,
  expectChange = true,
} = {}) {
  if (!state.userId) return Promise.resolve({ balance: null, changed: false })
  if (settling) return settling
  const uid = state.userId
  const base = from == null ? state.balance : from
  const startAction = actionSeq
  const list = expectChange ? delays : delays.slice(0, 1)
  settling = (async () => {
    try {
      for (const d of list) {
        // Already different from before the payout (its mail / answer landed
        // first): nothing to wait for.
        if (state.balance !== base) break
        if (d > 0) await sleep(d)
        if (state.userId !== uid) break
        // An authoritative write landed while waiting: a read now could only
        // return what we already have (or something older).
        if (state.balance !== base && actionSeq !== startAction) break
        try {
          await readNow()
        } catch {
          // keep the last known balance, try the next delay
        }
        if (state.balance !== base) break
      }
    } finally {
      settling = null
    }
    return { balance: state.balance, changed: state.balance !== base }
  })()
  return settling
}

// EVERY coin source and sink (PvP result, run reward, daily claim, welcome
// bonus, purchase, club create/donate, mail reward, payment return) calls
// this with the server's answer. Never a client-side sum.
export function afterCoinChange(resp, source, { keys, delays } = {}) {
  forgetMatching(PROFILE_PATH)
  if (applyServerBalance(resp, source, { keys })) return Promise.resolve(true)
  return settle({ delays: delays || [0, ...SETTLE_DELAYS_MS] }).then(
    (r) => r.changed
  )
}

// App back in the foreground: one throttled refresh.
let unwatch = null
export function startResumeRefresh() {
  if (unwatch) return unwatch
  let last = isAppActive()
  const off = onAppActivityChange(() => {
    const now = isAppActive()
    if (now && !last) refresh()
    last = now
  })
  unwatch = () => {
    off()
    unwatch = null
  }
  return unwatch
}

export function useCoins() {
  return useSyncExternalStore(subscribe, getCoins, () => null)
}

// For screens outside the game: bind the signed-in user, read on mount.
export function useCoinsSession(userId) {
  useEffect(() => {
    bindUser(userId ?? null)
    if (userId) refresh()
  }, [userId])
  return useCoins()
}

// Tests only.
export function __resetForTests({ fetch } = {}) {
  clearTimeout(trailing)
  trailing = null
  again = false
  inflight = null
  seq = 0
  actionSeq = 0
  settling = null
  lastWriteAt = 0
  lastFetchAt = -Infinity
  state = { userId: null, balance: null }
  fetcher = fetch || defaultFetcher
  listeners.clear()
  coinLog.length = 0
}
