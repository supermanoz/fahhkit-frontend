// Network meter: how many bytes and requests the app really moves, per minute
// and (persisted) per hour, grouped by what is asking. Loaded from main.jsx
// when `import.meta.env.DEV`, VITE_NET_METER=true, or - in a release build -
// the hidden switch is on (tap the version in Settings 7 times; stored in
// localStorage `fahhkit_net_meter`). Off by default: a normal player never
// loads this file or has fetch/XHR/WebSocket wrapped.
//
// Hourly totals (last 48 h) survive app restarts (localStorage
// `fahhkit_net_hours`), together with per-hour event counts: socket connects /
// reconnects, failed requests and how many were retries of an earlier failure,
// app foreground/background transitions. `buildReport()` renders them as text
// for the "Share usage report" button.
//
// Sources:
//   fetch / XHR     response bytes (read from a clone of the body, so it is
//                   exact even for cross-origin tiles that hide their size
//                   from PerformanceObserver) + request-body bytes
//   WebSocket       every message in and out (STOMP frames), connects, closes
//   PerformanceObserver('resource')  images, sprites, audio, CSS/JS - anything
//                   that is NOT a fetch/XHR (those are counted above)
//
// Groups: tiles:<host> (map tiles / style / glyphs / sprites), api:<METHOD
// /path> (ids collapsed to :id), socket, images:<host>, media:<host>,
// other:<host>.
//
// Console:  __net.summary()  table of the top consumers, MB/hour
//           __net.top(5)     the same as data
//           __net.perMinute() bytes per minute per group
//           __net.show() / __net.hide()  small on-screen panel
//           __net.reset(), __net.dump() (JSON, e.g. for the e2e simulation)
// URL flag: ?netmeter shows the panel at start.
import { netStats } from '../utils/netStats'
import { onAppActivityChange } from '../utils/appActivity'

const MINUTE = 60_000
const HOUR = 3_600_000
import { FLAG_KEY, HOURS_KEY } from './netMeterKeys'
const KEEP_HOURS = 48
const MAX_GROUPS_PER_HOUR = 60
const FLUSH_EVERY_MS = 30_000
let enabled = true
const startedAt = Date.now()
// group -> { bytesIn, bytesOut, count, perMinute: Map<minuteIdx, {bytes,count}> }
let groups = new Map()
let sockets = { opened: 0, closed: 0 }
let resetAt = startedAt

const minuteOf = (t = Date.now()) => Math.floor((t - startedAt) / MINUTE)

// ---- persisted per-hour totals -------------------------------------------
// hours[hourStartEpochMs] = { g: { group: [in, out, count, failed, retries] },
//                             ev: { name: n } }
let hours = {}
let dirty = false
let flushTimer = null

function loadHours() {
  try {
    const raw = JSON.parse(localStorage.getItem(HOURS_KEY) || '{}')
    hours = raw && typeof raw === 'object' ? raw.hours || {} : {}
  } catch {
    hours = {}
  }
  pruneHours()
}
function pruneHours() {
  const cutoff = Date.now() - KEEP_HOURS * HOUR
  for (const k of Object.keys(hours)) if (Number(k) < cutoff) delete hours[k]
}
export function flushHours() {
  if (!dirty) return
  dirty = false
  pruneHours()
  try {
    localStorage.setItem(HOURS_KEY, JSON.stringify({ v: 1, hours }))
  } catch {
    // Storage full: drop the oldest half and try once more, never throw.
    const keys = Object.keys(hours).sort()
    keys.slice(0, Math.ceil(keys.length / 2)).forEach((k) => delete hours[k])
    try {
      localStorage.setItem(HOURS_KEY, JSON.stringify({ v: 1, hours }))
    } catch {
      // give up quietly
    }
  }
}
function hourSlot(t = Date.now()) {
  const k = String(Math.floor(t / HOUR) * HOUR)
  return (hours[k] ||= { g: {}, ev: {} })
}
function touch() {
  dirty = true
  if (!flushTimer) {
    flushTimer = setTimeout(() => {
      flushTimer = null
      flushHours()
    }, FLUSH_EVERY_MS)
  }
}
function hourRecord(
  group,
  { bytesIn = 0, bytesOut = 0, count = 1, failed = 0, retries = 0 }
) {
  const slot = hourSlot()
  let key = group
  if (!slot.g[key] && Object.keys(slot.g).length >= MAX_GROUPS_PER_HOUR) {
    key = 'other:overflow'
  }
  const a = (slot.g[key] ||= [0, 0, 0, 0, 0])
  a[0] += bytesIn
  a[1] += bytesOut
  a[2] += count
  a[3] += failed
  a[4] += retries
  touch()
}
export function noteEvent(name, n = 1) {
  if (!enabled) return
  const slot = hourSlot()
  slot.ev[name] = (slot.ev[name] || 0) + n
  touch()
}

function record(
  group,
  { bytesIn = 0, bytesOut = 0, count = 1, failed = 0, retries = 0 }
) {
  if (!enabled) return
  hourRecord(group, { bytesIn, bytesOut, count, failed, retries })
  let g = groups.get(group)
  if (!g) {
    g = { bytesIn: 0, bytesOut: 0, count: 0, perMinute: new Map() }
    groups.set(group, g)
  }
  g.bytesIn += bytesIn
  g.bytesOut += bytesOut
  g.count += count
  const m = minuteOf()
  const slot = g.perMinute.get(m) || { bytes: 0, count: 0 }
  slot.bytes += bytesIn + bytesOut
  slot.count += count
  g.perMinute.set(m, slot)
}

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|avif|svg|ico)(\?|$)/i
const MEDIA_EXT = /\.(mp3|m4a|aac|ogg|wav|mp4|webm)(\?|$)/i
const TILE_PATH = /\/(planet|tiles?|styles|fonts|sprites?)\b|\.(pbf|mvt)(\?|$)/i

function parseUrl(raw) {
  try {
    // The offline map cache wraps real URLs as fahhmap://<url>.
    return new URL(String(raw).replace(/^fahhmap:\/\//, ''), location.href)
  } catch {
    return null
  }
}

// /v1/run/123/score-breakdown -> /v1/run/:id/score-breakdown
function normalizePath(p) {
  return p
    .replace(/^.*?(\/v1\/)/, '$1')
    .replace(/\/\d+(?=\/|$)/g, '/:id')
    .replace(/\/[0-9a-f]{8}-[0-9a-f-]{27,}(?=\/|$)/gi, '/:id')
}

export function classify(rawUrl, method = 'GET', initiator = 'fetch') {
  const u = parseUrl(rawUrl)
  if (!u) return 'other:?'
  const host = u.host
  if (u.pathname.includes('/v1/')) {
    return `api:${method.toUpperCase()} ${normalizePath(u.pathname)}`
  }
  const wrapped = String(rawUrl).startsWith('fahhmap://')
  if (
    wrapped ||
    /openfreemap|openstreetmap|maptiler|mapbox|stadiamaps|tile\./i.test(host) ||
    TILE_PATH.test(u.pathname)
  ) {
    return `tiles:${host}`
  }
  if (MEDIA_EXT.test(u.pathname)) return `media:${host}`
  if (IMAGE_EXT.test(u.pathname) || initiator === 'img') {
    return `images:${host}`
  }
  return `other:${host}`
}

function bodyBytes(body) {
  if (body == null) return 0
  if (typeof body === 'string') return body.length
  if (body instanceof ArrayBuffer) return body.byteLength
  if (ArrayBuffer.isView(body)) return body.byteLength
  if (typeof Blob !== 'undefined' && body instanceof Blob) return body.size
  if (typeof URLSearchParams !== 'undefined' && body instanceof URLSearchParams)
    return body.toString().length
  if (typeof FormData !== 'undefined' && body instanceof FormData) {
    let n = 0
    body.forEach((v) => {
      n += typeof v === 'string' ? v.length : v.size || 0
    })
    return n
  }
  return 0
}

async function countStream(res) {
  try {
    const reader = res.clone().body?.getReader()
    if (!reader) return 0
    let n = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return n
      n += value.byteLength
    }
  } catch {
    return 0
  }
}

// Marks a resource-timing entry as already counted (by URL + start time) so
// the PerformanceObserver does not double-count fetch/XHR.
const countedUrls = new Map() // url -> count of fetch/XHR responses seen
const recentFailures = new Map() // 'METHOD url' -> when it last failed
const RETRY_WINDOW_MS = 10 * MINUTE

function patchFetch() {
  const orig = window.fetch.bind(window)
  window.fetch = function netMeterFetch(input, init) {
    const url = typeof input === 'string' ? input : input?.url || String(input)
    const method = init?.method || input?.method || 'GET'
    const group = classify(url, method)
    const out = bodyBytes(init?.body)
    countedUrls.set(url, (countedUrls.get(url) || 0) + 1)
    const failKey = `${method.toUpperCase()} ${url.split('?')[0]}`
    // A request repeated soon after the same one failed counts as a retry.
    const prior = recentFailures.get(failKey)
    const isRetry = prior && Date.now() - prior < RETRY_WINDOW_MS
    return orig(input, init).then(
      (res) => {
        // Bytes arrive as the body streams in; count them off a clone.
        countStream(res).then((n) => {
          const len = Number(res.headers.get('content-length')) || 0
          record(group, {
            bytesIn: n || len,
            bytesOut: out,
            failed: res.ok ? 0 : 1,
            retries: isRetry ? 1 : 0,
          })
        })
        if (res.ok) recentFailures.delete(failKey)
        else recentFailures.set(failKey, Date.now())
        return res
      },
      (err) => {
        // An aborted request (the caller moved on) is not a failure.
        const aborted = err?.name === 'AbortError'
        record(group, {
          bytesOut: out,
          failed: aborted ? 0 : 1,
          retries: isRetry && !aborted ? 1 : 0,
        })
        if (!aborted) recentFailures.set(failKey, Date.now())
        throw err
      }
    )
  }
}

function patchXhr() {
  const open = XMLHttpRequest.prototype.open
  const send = XMLHttpRequest.prototype.send
  XMLHttpRequest.prototype.open = function netMeterOpen(method, url, ...rest) {
    this.__net = { method, url: String(url) }
    return open.call(this, method, url, ...rest)
  }
  XMLHttpRequest.prototype.send = function netMeterSend(body) {
    const meta = this.__net
    if (meta) {
      const out = bodyBytes(body)
      countedUrls.set(meta.url, (countedUrls.get(meta.url) || 0) + 1)
      this.addEventListener('loadend', () => {
        let n = 0
        try {
          const r = this.response
          n =
            typeof r === 'string'
              ? r.length
              : r instanceof ArrayBuffer
                ? r.byteLength
                : r instanceof Blob
                  ? r.size
                  : Number(this.getResponseHeader('content-length')) || 0
        } catch {
          // ignore
        }
        record(classify(meta.url, meta.method, 'xhr'), {
          bytesIn: n,
          bytesOut: out,
        })
      })
    }
    return send.call(this, body)
  }
}

function patchWebSocket() {
  const Native = window.WebSocket
  const sizeOf = (d) =>
    typeof d === 'string'
      ? d.length
      : d instanceof ArrayBuffer
        ? d.byteLength
        : d instanceof Blob
          ? d.size
          : 0
  function MeteredWebSocket(url, protocols) {
    const ws =
      protocols === undefined ? new Native(url) : new Native(url, protocols)
    sockets.opened += 1
    record('socket', { count: 0 })
    noteEvent('socketConnect')
    // Every connect after the first of this app session is a reconnect.
    if (sockets.opened > 1) noteEvent('socketReconnect')
    ws.addEventListener('message', (e) =>
      record('socket', { bytesIn: sizeOf(e.data) })
    )
    ws.addEventListener('close', () => {
      sockets.closed += 1
      noteEvent('socketClose')
    })
    const send = ws.send.bind(ws)
    ws.send = (data) => {
      record('socket', { bytesOut: sizeOf(data) })
      return send(data)
    }
    return ws
  }
  MeteredWebSocket.prototype = Native.prototype
  Object.assign(MeteredWebSocket, {
    CONNECTING: 0,
    OPEN: 1,
    CLOSING: 2,
    CLOSED: 3,
  })
  window.WebSocket = MeteredWebSocket
}

function observeResources() {
  if (typeof PerformanceObserver === 'undefined') return
  const seen = new WeakSet()
  const handle = (entries) => {
    for (const e of entries) {
      if (seen.has(e)) continue
      seen.add(e)
      // fetch / XHR are counted exactly by the wrappers above.
      if (e.initiatorType === 'fetch' || e.initiatorType === 'xmlhttprequest')
        continue
      // transferSize is 0 for a cache hit; cross-origin without
      // Timing-Allow-Origin hides it too - fall back to the encoded size.
      const bytes = e.transferSize || e.encodedBodySize || 0
      if (!bytes) continue
      const group = classify(e.name, 'GET', e.initiatorType)
      // Script/CSS/link are the app's own bundle, not game traffic.
      const kind = ['script', 'link', 'css'].includes(e.initiatorType)
        ? `other:${new URL(e.name).host} (${e.initiatorType})`
        : group
      record(kind, { bytesIn: bytes })
    }
  }
  const po = new PerformanceObserver((list) => handle(list.getEntries()))
  po.observe({ type: 'resource', buffered: true })
}

const MB = 1024 * 1024
function hoursSince(t) {
  return Math.max((Date.now() - t) / 3_600_000, 1 / 3600)
}

export function top(n = 5) {
  const h = hoursSince(resetAt)
  return [...groups.entries()]
    .map(([group, g]) => ({
      group,
      MB: +((g.bytesIn + g.bytesOut) / MB).toFixed(2),
      MBperHour: +((g.bytesIn + g.bytesOut) / MB / h).toFixed(2),
      requests: g.count,
      requestsPerHour: Math.round(g.count / h),
    }))
    .sort((a, b) => b.MB - a.MB)
    .slice(0, n)
}

export function perMinute() {
  const rows = {}
  for (const [group, g] of groups) {
    rows[group] = [...g.perMinute.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([m, s]) => ({
        minute: m,
        KB: +(s.bytes / 1024).toFixed(1),
        n: s.count,
      }))
  }
  return rows
}

export function dump() {
  const totalBytes = [...groups.values()].reduce(
    (s, g) => s + g.bytesIn + g.bytesOut,
    0
  )
  return {
    seconds: Math.round((Date.now() - resetAt) / 1000),
    totalMB: +(totalBytes / MB).toFixed(2),
    totalMBperHour: +(totalBytes / MB / hoursSince(resetAt)).toFixed(2),
    groups: top(1000),
    socket: { ...sockets },
    mapCache: {
      tileLoads: netStats.tiles.total,
      deduped: netStats.tiles.deduped,
      diskCacheHits: netStats.tiles.cacheHits || 0,
    },
    perMinute: perMinute(),
  }
}

export function summary(n = 10) {
  const d = dump()

  console.log(
    `[net] ${d.seconds}s  ${d.totalMB} MB total  ${d.totalMBperHour} MB/h  ` +
      `sockets opened ${d.socket.opened} closed ${d.socket.closed}  ` +
      `tile disk-cache hits ${d.mapCache.diskCacheHits}`
  )

  console.table(top(n))
}

export function reset() {
  groups = new Map()
  sockets = { opened: 0, closed: 0 }
  resetAt = Date.now()
}

let panel = null
let panelTimer = null
export function show() {
  if (panel) return
  panel = document.createElement('pre')
  panel.style.cssText =
    'position:fixed;left:4px;bottom:4px;z-index:2147483647;margin:0;padding:6px 8px;' +
    'font:10px/1.35 monospace;color:#cfe;background:rgba(0,0,0,.78);border-radius:6px;' +
    'pointer-events:none;max-width:92vw;white-space:pre-wrap'
  document.body.appendChild(panel)
  const paint = () => {
    const d = dump()
    panel.textContent =
      `NET ${d.totalMBperHour} MB/h (${d.totalMB} MB / ${d.seconds}s)\n` +
      top(5)
        .map(
          (r) =>
            `${String(r.MBperHour).padStart(7)} MB/h  ${r.requests}x  ${r.group}`
        )
        .join('\n')
  }
  paint()
  panelTimer = setInterval(paint, 2000)
}
export function hide() {
  clearInterval(panelTimer)
  panel?.remove()
  panel = null
}

// ---- report ----------------------------------------------------------------
const fmtMB = (b) => (b / MB).toFixed(2)
const pad = (v, n) => String(v).padStart(n)
function categoryOf(group) {
  if (group.startsWith('tiles:')) return 'tiles'
  if (group.startsWith('api:')) return 'api'
  if (group === 'socket') return 'socket'
  if (group.startsWith('images:') || group.startsWith('media:'))
    return 'images/audio'
  return 'other'
}
const hourLabel = (k) => new Date(Number(k)).toISOString().slice(0, 13) + ':00Z'

// Plain-text report: summary + the last 24 h, hour by hour.
export function buildReport(nowMs = Date.now()) {
  flushHours()
  const from = nowMs - 24 * HOUR
  const keys = Object.keys(hours)
    .filter((k) => Number(k) >= from - HOUR)
    .sort()
  const total = {}
  const evTotal = {}
  let totalBytes = 0
  for (const k of keys) {
    for (const [g, a] of Object.entries(hours[k].g)) {
      const t = (total[g] ||= [0, 0, 0, 0, 0])
      a.forEach((v, i) => (t[i] += v))
      totalBytes += a[0] + a[1]
    }
    for (const [e, n] of Object.entries(hours[k].ev))
      evTotal[e] = (evTotal[e] || 0) + n
  }
  const lines = []
  lines.push('Data usage report')
  lines.push(`Generated ${new Date(nowMs).toISOString()}`)
  lines.push(
    `Meter on since ${new Date(startedAt).toISOString()} (this app start)`
  )
  lines.push(
    `Last 24 h: ${fmtMB(totalBytes)} MB over ${keys.length} hour(s) with traffic`
  )
  lines.push(
    `This session: ${dump().totalMB} MB (${dump().seconds}s). Map tile disk-cache hits ${netStats.tiles.cacheHits || 0}, network tile loads ${netStats.tiles.total}`
  )
  lines.push('')
  lines.push('== Top consumers, last 24 h ==')
  Object.entries(total)
    .sort((a, b) => b[1][0] + b[1][1] - (a[1][0] + a[1][1]))
    .slice(0, 12)
    .forEach(([g, a]) =>
      lines.push(
        `${pad(fmtMB(a[0] + a[1]), 9)} MB  ${pad(a[2], 6)} req  ${a[3]} failed (${a[4]} retries)  ${g}`
      )
    )
  lines.push('')
  lines.push('== Events, last 24 h ==')
  lines.push(
    `socket connects ${evTotal.socketConnect || 0}, reconnects ${evTotal.socketReconnect || 0}, closes ${evTotal.socketClose || 0}; ` +
      `chat refetches ${total['api:GET /v1/club-chat/messages']?.[2] || 0}; ` +
      `foreground ${evTotal.foreground || 0}, background ${evTotal.background || 0}`
  )
  lines.push('')
  lines.push('== Per hour (newest first) ==')
  for (const k of [...keys].reverse()) {
    const h = hours[k]
    const bytes = Object.values(h.g).reduce((s, a) => s + a[0] + a[1], 0)
    lines.push(`${hourLabel(k)}  ${fmtMB(bytes)} MB`)
    const byCat = {}
    for (const [g, a] of Object.entries(h.g))
      (byCat[categoryOf(g)] ||= []).push([g, a])
    for (const cat of ['tiles', 'api', 'socket', 'images/audio', 'other']) {
      const rows = (byCat[cat] || []).sort(
        (x, y) => y[1][0] + y[1][1] - (x[1][0] + x[1][1]) || y[1][2] - x[1][2]
      )
      const shown = cat === 'api' ? rows.slice(0, 8) : rows
      for (const [g, a] of shown) {
        lines.push(
          `  ${pad(fmtMB(a[0] + a[1]), 8)} MB ${pad(a[2], 5)} req` +
            `${a[3] ? `  ${a[3]} failed/${a[4]} retry` : ''}  ${g}`
        )
      }
      if (cat === 'api' && rows.length > 8)
        lines.push(`  ... ${rows.length - 8} more API paths`)
    }
    const ev = Object.entries(h.ev)
    if (ev.length)
      lines.push('  events: ' + ev.map(([e, n]) => `${e}=${n}`).join(' '))
  }
  return lines.join('\n')
}

export function isEnabled() {
  return enabled
}
export function disable() {
  enabled = false
  flushHours()
  try {
    localStorage.removeItem(FLAG_KEY)
  } catch {
    // ignore
  }
}
export function clearHours() {
  hours = {}
  dirty = true
  flushHours()
}

let installed = false
export function installNetMeter() {
  if (installed || typeof window === 'undefined') {
    enabled = true
    try {
      localStorage.setItem(FLAG_KEY, '1')
    } catch {
      // ignore
    }
    return
  }
  installed = true
  enabled = true
  try {
    localStorage.setItem(FLAG_KEY, '1')
  } catch {
    // ignore
  }
  loadHours()
  noteEvent('appStart')
  patchFetch()
  patchXhr()
  patchWebSocket()
  observeResources()
  onAppActivityChange((active) =>
    noteEvent(active ? 'foreground' : 'background')
  )
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushHours()
  })
  window.addEventListener('pagehide', flushHours)
  window.__net = {
    summary,
    top,
    perMinute,
    dump,
    reset,
    show,
    hide,
    classify,
    report: buildReport,
    clearHours,
    disable,
  }
  // A console summary every 5 minutes so a long session leaves a trail.
  setInterval(() => enabled && summary(8), 5 * MINUTE)
  if (/[?&]netmeter\b/.test(location.search)) {
    if (document.body) show()
    else window.addEventListener('DOMContentLoaded', show)
  }
}
