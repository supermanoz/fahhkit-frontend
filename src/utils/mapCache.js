// Offline map: everything the basemap downloads (style, tile JSON, vector
// tiles, glyphs, sprites) is kept on the phone as the player looks at it, so
// the area they have already viewed still draws with no connection.
//
// MapLibre sends every request through transformRequest; ours rewrites
// http(s) URLs to `fahhmap://<real url>` and a protocol handler (registered on
// MapLibre's addProtocol) answers from the saved copy when it is fresh, or
// from the network (saving it), or - the network being down - from the saved
// copy however old. Nothing here is ever required: if a resource was never
// seen the request just fails and MapLibre draws the style's plain
// background there.
import { getDb, STORE_TILES } from './offlineDb'
import { isOnline } from './connectivity'
import { netStats, trackEnd, trackStart } from './netStats'

export const MAP_PROTOCOL = 'fahhmap'
const PREFIX = `${MAP_PROTOCOL}://`
const INDEX_KEY = '__index'
export const MAX_CACHED_ENTRIES = 2500
const TTL_MS = 7 * 24 * 3600_000
const TTL_JSON_MS = 24 * 3600_000
const FETCH_TIMEOUT_MS = 8000
const INDEX_FLUSH_EVERY = 25

// What MapLibre shows where there is nothing to draw (no saved style and no
// connection): a plain background, with routes/parcels on top as usual.
export const OFFLINE_BASEMAP_STYLE = Object.freeze({
  version: 8,
  name: 'offline',
  sources: {},
  layers: [
    {
      id: 'offline-background',
      type: 'background',
      paint: { 'background-color': '#e7e2d6' },
    },
  ],
})

export function wrapMapUrl(url) {
  return typeof url === 'string' && /^https?:\/\//i.test(url)
    ? `${PREFIX}${url}`
    : url
}
export const unwrapMapUrl = (url) =>
  url.startsWith(PREFIX) ? url.slice(PREFIX.length) : url

// Wraps an existing transformRequest (API-key appending...) so the final URL
// goes through the cache.
export function cachedTransformRequest(base) {
  return (url, resourceType) => {
    const out = (base ? base(url, resourceType) : null) || { url }
    return { ...out, url: wrapMapUrl(out.url) }
  }
}

// Recency list of cached urls (oldest first) with each entry's size in bytes,
// persisted occasionally. Capped by entry count AND total bytes: a dense city
// tile is a few hundred KB, so 2500 entries alone could fill a phone.
// Legacy indexes (a plain list of urls) load with an estimated size.
export const MAX_CACHED_BYTES = 150 * 1024 * 1024
const LEGACY_ENTRY_BYTES = 60 * 1024
let index = null // Map<url, bytes>
let totalBytes = 0
let writesSinceFlush = 0
async function loadIndex() {
  if (!index) {
    const saved = await getDb()
      .get(STORE_TILES, INDEX_KEY)
      .catch(() => null)
    index = new Map()
    totalBytes = 0
    for (const e of Array.isArray(saved) ? saved : []) {
      const [url, bytes] = Array.isArray(e) ? e : [e, LEGACY_ENTRY_BYTES]
      index.set(url, bytes)
      totalBytes += bytes
    }
  }
  return index
}
async function flushIndex() {
  writesSinceFlush = 0
  await getDb().put(STORE_TILES, INDEX_KEY, [...(await loadIndex())])
}
const byteSize = (buf) =>
  buf?.byteLength ?? (typeof buf === 'string' ? buf.length : 0)
async function remember(url, record) {
  const idx = await loadIndex()
  totalBytes -= idx.get(url) || 0
  idx.delete(url)
  const bytes = byteSize(record.buf)
  idx.set(url, bytes)
  totalBytes += bytes
  await getDb().put(STORE_TILES, url, record)
  while (idx.size > MAX_CACHED_ENTRIES || totalBytes > MAX_CACHED_BYTES) {
    const [oldest, oldBytes] = idx.entries().next().value
    idx.delete(oldest)
    totalBytes -= oldBytes
    await getDb().del(STORE_TILES, oldest)
  }
  if (++writesSinceFlush >= INDEX_FLUSH_EVERY) await flushIndex()
}

// For the usage report: how much the tile cache holds on this phone.
export async function tileCacheStats() {
  const idx = await loadIndex()
  return { entries: idx.size, bytes: totalBytes }
}

function answer(type, buf) {
  if (type === 'json') return JSON.parse(new TextDecoder().decode(buf))
  if (type === 'string') return new TextDecoder().decode(buf)
  return buf
}

async function networkFetch(url, signal) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS)
  const onAbort = () => ctrl.abort()
  signal?.addEventListener?.('abort', onAbort)
  try {
    const res = await fetch(url, { signal: ctrl.signal })
    if (!res.ok) {
      const err = new Error(`Map request failed: ${res.status}`)
      err.status = res.status
      throw err
    }
    return await res.arrayBuffer()
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener?.('abort', onAbort)
  }
}

// The base map and the labels map are two MapLibre instances on the same style,
// so each tile used to be read, fetched, parsed and saved twice. Concurrent
// requests for one url now share one load; each caller gets its own copy (the
// buffer may be transferred to a worker and detached).
const inflight = new Map()
const copyOf = (data) =>
  data instanceof ArrayBuffer
    ? data.slice(0)
    : typeof data === 'object' && data !== null
      ? structuredClone(data)
      : data

export function loadMapResource(params, abortController, now = Date.now) {
  const key = `${params.type}|${params.url}`
  const shared = inflight.get(key)
  if (shared) {
    netStats.tiles.deduped += 1
    return shared.then((r) => ({ data: copyOf(r.data) }))
  }
  trackStart('tiles')
  const p = loadMapResourceOnce(params, abortController, now).finally(() => {
    inflight.delete(key)
    trackEnd('tiles')
  })
  inflight.set(key, p)
  return p.then((r) => ({ data: copyOf(r.data) }))
}

async function loadMapResourceOnce(params, abortController, now) {
  const url = unwrapMapUrl(params.url)
  const type = params.type
  const saved = await getDb()
    .get(STORE_TILES, url)
    .catch(() => null)
  const ttl = type === 'json' ? TTL_JSON_MS : TTL_MS
  const fresh = saved && now() - saved.at < ttl
  // Fresh copy, or no connection at all: no trip to the network.
  if (saved && (fresh || !isOnline())) {
    netStats.tiles.cacheHits += 1
    return { data: answer(type, saved.buf) }
  }
  try {
    const buf = await networkFetch(url, abortController?.signal)
    // Saving never delays or fails the answer.
    remember(url, { at: now(), buf }).catch(() => {})
    return { data: answer(type, buf) }
  } catch (err) {
    // Server said no (404/204 empty tile...): not a reason to show old data.
    if (err?.status) throw err
    if (saved) return { data: answer(type, saved.buf) }
    throw err
  }
}

let registered = false
// `addProtocol` is maplibre-gl's; passed in so this file stays free of the
// (large, DOM-bound) library and testable.
export function registerMapCache(addProtocol) {
  if (registered) return
  registered = true
  addProtocol(MAP_PROTOCOL, (params, abortController) =>
    loadMapResource(params, abortController)
  )
}

export async function clearMapCache() {
  const idx = await loadIndex()
  await Promise.all([...idx.keys()].map((u) => getDb().del(STORE_TILES, u)))
  idx.clear()
  totalBytes = 0
  await flushIndex()
}

export function __resetMapCacheForTests() {
  index = null
  totalBytes = 0
  writesSinceFlush = 0
  registered = false
}
