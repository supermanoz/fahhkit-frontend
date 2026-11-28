import { getEquippedStoreItems } from '../api/store'
import { dedupe } from '../utils/requestCache'
import {
  getMine,
  getMyUserId,
  rememberUserBorder,
  setMine,
} from './borderStore'
import { DEFAULT_BORDER, slugOrDefault } from './slug'

// My equipped border: one shared value fed by GET /v1/store/equipped, cached
// (memory TTL + localStorage so it is right offline), and updated the moment I
// equip something - optimistic, with a rollback if the server says no.

const TTL_MS = 60_000
const LS_KEY = 'fahhkit:my-avatar-border'
let fetchedAt = 0
let hydrated = false

function readCache() {
  try {
    const c = JSON.parse(localStorage.getItem(LS_KEY) || 'null')
    return c && c.userId === getMyUserId() ? c : null
  } catch {
    return null
  }
}
function writeCache(item) {
  try {
    localStorage.setItem(
      LS_KEY,
      JSON.stringify({ userId: getMyUserId(), item: item || null })
    )
  } catch {
    // Quota/private mode - only an optimisation.
  }
}

function apply(item, { persist = true } = {}) {
  const slug = item?.name ? slugOrDefault(item.name) : DEFAULT_BORDER
  setMine({ slug, item: item || null })
  const id = getMyUserId()
  if (id != null) rememberUserBorder(id, slug)
  if (persist) writeCache(item)
}

// Paint the last known border straight away (offline start, before any request).
export function hydrateMyBorder() {
  if (hydrated || getMyUserId() == null) return
  hydrated = true
  const c = readCache()
  if (c) apply(c.item, { persist: false })
}

const borderOf = (list) =>
  (Array.isArray(list) ? list : [])
    .map((e) => e?.storeItem || e)
    .find((i) => i?.category === 'AVATAR_BORDER') || null

// GET /v1/store/equipped, at most one request per minute (`force` skips that).
export function loadMyBorder({ force = false } = {}) {
  hydrateMyBorder()
  if (getMyUserId() == null) return Promise.resolve()
  if (!force && getMine().loaded && Date.now() - fetchedAt < TTL_MS) {
    return Promise.resolve()
  }
  return dedupe('my-border', () => getEquippedStoreItems())
    .then((list) => {
      fetchedAt = Date.now()
      apply(borderOf(list))
    })
    .catch(() => {
      // Offline / server hiccup: keep whatever we already show.
    })
}

// The Shop's owned list also says what is equipped: keep my border in step
// with it (no extra request).
export function syncMyBorderFromOwned(ownedItems) {
  if (!Array.isArray(ownedItems) || getMyUserId() == null) return
  const item = ownedItems.find(
    (o) => o?.equipped && o.storeItem?.category === 'AVATAR_BORDER'
  )?.storeItem
  fetchedAt = Date.now()
  apply(item || null)
}

// Optimistic change: show it now, return a rollback for the failure path.
// `item` null = unequip.
export function setMyBorderOptimistic(item) {
  const before = getMine()
  const prev = { slug: before.slug, item: before.item, loaded: before.loaded }
  apply(item)
  return function rollback() {
    if (prev.loaded) apply(prev.item)
    else setMine({ slug: prev.slug, item: prev.item })
  }
}
