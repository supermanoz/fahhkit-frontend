// Tiny promise wrapper over IndexedDB for the offline stores: `activeRun` (a
// durable mirror of the in-progress run), `outbox` (finished runs waiting to
// upload, keyed by clientRunId) and `tiles` (the map cache). When IndexedDB
// does not exist (unit tests, some private modes) an in-memory Map stands in,
// marked `volatile`.
import { logEventOnce } from './crashLog'

const DB_NAME = 'fahhkit-offline'
const DB_VERSION = 2
export const STORE_ACTIVE = 'activeRun'
export const STORE_OUTBOX = 'outbox'
// Map tiles / styles / glyphs seen by the player (utils/mapCache.js).
export const STORE_TILES = 'tiles'

export function createMemoryDb() {
  const stores = {
    [STORE_ACTIVE]: new Map(),
    [STORE_OUTBOX]: new Map(),
    [STORE_TILES]: new Map(),
  }
  const clone = (v) => (v === undefined ? v : structuredClone(v))
  return {
    kind: 'memory',
    async get(store, key) {
      return clone(stores[store].get(key))
    },
    async put(store, key, value) {
      stores[store].set(key, clone(value))
    },
    async del(store, key) {
      stores[store].delete(key)
    },
    async all(store) {
      return [...stores[store].values()].map(clone)
    },
  }
}

// A request that never answers (seen on iOS WebKit) counts as a failure.
const OP_TIMEOUT_MS = 8000

function openIdb(onLost) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_ACTIVE))
        db.createObjectStore(STORE_ACTIVE)
      if (!db.objectStoreNames.contains(STORE_OUTBOX))
        db.createObjectStore(STORE_OUTBOX)
      if (!db.objectStoreNames.contains(STORE_TILES))
        db.createObjectStore(STORE_TILES)
    }
    req.onsuccess = () => {
      const db = req.result
      db.onclose = onLost
      db.onversionchange = () => {
        db.close()
        onLost()
      }
      resolve(db)
    }
    req.onerror = () => reject(req.error)
  })
}

function withDeadline(promise) {
  let timer
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(
        () => reject(new Error('IndexedDB timed out')),
        OP_TIMEOUT_MS
      )
    }),
  ]).finally(() => clearTimeout(timer))
}

// The connection is opened on demand and dropped after any failure, so the
// next call tries a fresh one instead of staying broken for the session.
function wrap() {
  let dbPromise = null
  const reset = () => {
    dbPromise = null
  }
  const tx = (store, mode, fn) => {
    dbPromise ??= openIdb(reset)
    return withDeadline(
      dbPromise.then(
        (db) =>
          new Promise((resolve, reject) => {
            const t = db.transaction(store, mode)
            const out = fn(t.objectStore(store))
            t.oncomplete = () => resolve(out?.result)
            t.onerror = () => reject(t.error)
            t.onabort = () => reject(t.error)
          })
      )
    ).catch((e) => {
      logEventOnce('idb', `${mode} ${store} failed: ${e?.name}: ${e?.message}`)
      reset()
      throw e
    })
  }
  return {
    kind: 'indexeddb',
    get: (store, key) => tx(store, 'readonly', (s) => s.get(key)),
    put: (store, key, value) =>
      tx(store, 'readwrite', (s) => s.put(value, key)),
    del: (store, key) => tx(store, 'readwrite', (s) => s.delete(key)),
    all: (store) => tx(store, 'readonly', (s) => s.getAll()),
  }
}

let instance = null
export function getDb() {
  if (instance) return instance
  if (typeof indexedDB === 'undefined') {
    // `volatile`: a write here does not survive the app closing.
    instance = { ...createMemoryDb(), volatile: true }
  } else {
    const db = wrap()
    const mem = createMemoryDb()
    // Runs (outbox, active run) NEVER fall back to memory silently: the error
    // reaches the caller, which keeps its own durable copy (utils/runOutbox.js).
    // Only the map tile cache does.
    const guard =
      (name) =>
      async (store, ...args) => {
        try {
          return await db[name](store, ...args)
        } catch (e) {
          if (store !== STORE_TILES) throw e
          console.warn('[offline] IndexedDB failed, using memory', e)
          return mem[name](store, ...args)
        }
      }
    instance = {
      kind: 'indexeddb',
      get: guard('get'),
      put: guard('put'),
      del: guard('del'),
      all: guard('all'),
    }
  }
  return instance
}

export function __setDbForTests(db) {
  instance = db
}
