// Stored-data format guard. Bump STORAGE_VERSION when a cached/derived item
// changes shape; at the next start those items are removed (they are caches
// that rebuild from the server) instead of being parsed in an old format at
// boot. The login (token, user, session) is NEVER touched here.
import { TOKEN_KEY, USER_KEY } from './authStorage'
import { logEvent } from './crashLog'

export const STORAGE_VERSION = 1
export const STORAGE_VERSION_KEY = 'fahhkit_storage_version'

// Keys (exact) and prefixes of resettable caches. Anything not listed stays.
const RESET_KEYS = [
  'shop.heroes.v1',
  'fahhkit:my-avatar-border',
  'fahhkit_territory_zones_v1',
  'territory.rules.v1',
  'fahhkit_map_view',
]
const RESET_PREFIXES = ['fahhkit_quests', 'fahhkit_profile_cache']
const PROTECTED = new Set([TOKEN_KEY, USER_KEY])

export function resetStaleStorage(storage = globalThis.localStorage) {
  try {
    if (!storage) return false
    const seen = Number(storage.getItem(STORAGE_VERSION_KEY))
    if (seen === STORAGE_VERSION) return false
    const drop = []
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i)
      if (!k || PROTECTED.has(k)) continue
      if (RESET_KEYS.includes(k) || RESET_PREFIXES.some((p) => k.startsWith(p)))
        drop.push(k)
    }
    drop.forEach((k) => storage.removeItem(k))
    storage.setItem(STORAGE_VERSION_KEY, String(STORAGE_VERSION))
    logEvent(
      'storage',
      `format v${seen || 0} -> v${STORAGE_VERSION}, reset ${drop.length} item(s)`
    )
    return true
  } catch {
    return false // storage blocked: nothing to guard
  }
}

// JSON read with a safe default; a corrupt or wrong-shape item is removed.
// `valid(parsed)` is optional. Never used for the login keys.
export function readJson(
  key,
  fallback,
  valid,
  storage = globalThis.localStorage
) {
  try {
    const raw = storage?.getItem(key)
    if (raw == null) return fallback
    const parsed = JSON.parse(raw)
    if (valid && !valid(parsed)) throw new Error('shape')
    return parsed
  } catch {
    if (!PROTECTED.has(key)) {
      try {
        storage?.removeItem(key)
      } catch {
        /* ignore */
      }
    }
    return fallback
  }
}
