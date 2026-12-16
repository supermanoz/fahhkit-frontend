import { getJson, postJson } from './client'
import { cached, forgetMatching } from '../utils/requestCache'
import { fetchWithCache } from '../utils/offlineCache'
import { rememberCatalogItems } from '../avatarBorders/borderStore'

// Cosmetics store (see StoreController in the FahhKit backend). Categories
// are HERO, AVATAR_BORDER, TERRITORY_SHADE, TRAIL_COLOR, PROFILE_BACKGROUND,
// TERRITORY_EMOJI, PHRASE — HERO is the real, server-synced avatar
// character (an assetUrl image); the rest layer onto the athlete's real
// profile picture instead of standing in for one.

// How long a just-answered owned-items / heroes response is shared with the
// next caller (startup fires the same read from a few places back to back).
const STARTUP_SHARE_MS = 1500

export function getStoreCatalog(pageNumber = 1, noOfRecords = 200) {
  // Short TTL cache: the catalog barely changes, every mutation below drops it.
  return cached(
    `store:catalog:${pageNumber}:${noOfRecords}`,
    () =>
      postJson('/v1/store/catalog/find', { pageNumber, noOfRecords }).then(
        (page) => {
          // id -> name, so an avatarBorder that carries only an id resolves.
          rememberCatalogItems(page?.content)
          return page
        }
      ),
    { ttlMs: 60_000 }
  )
}

export function purchaseStoreItem(storeItemId) {
  forgetMatching('store:')
  return postJson('/v1/store/purchase', { storeItemId }).finally(() =>
    forgetMatching('store:')
  )
}

export function equipStoreItem(id) {
  return postJson(`/v1/store/${id}/equip`).finally(() =>
    forgetMatching('store:')
  )
}

export function unequipStoreItem(id) {
  return postJson(`/v1/store/${id}/unequip`).finally(() =>
    forgetMatching('store:')
  )
}

// Offline: the last answer (what the player owns / wears) is used instead.
export function getOwnedStoreItems() {
  // Startup asks from several places (the map's own refresh, the shop loader,
  // the medal store). `cached` shares an in-flight request AND a just-answered
  // one for 1.5 s, so they all get the same response. A purchase / equip /
  // mail claim drops it (forgetMatching).
  return cached(
    'store:owned',
    () =>
      fetchWithCache('owned_items', () => getJson('/v1/store/owned')).then(
        (owned) => {
          if (Array.isArray(owned))
            rememberCatalogItems(owned.map((o) => o?.storeItem))
          return owned
        }
      ),
    { ttlMs: STARTUP_SHARE_MS }
  )
}

export function getEquippedStoreItems() {
  return getJson('/v1/store/equipped')
}

// Hero roster (see HeroController in the FahhKit backend) - each hero has
// up to two small score abilities, and HERO-category store items point back
// at their hero through heroId.
export function findHeroes(pageNumber = 1, noOfRecords = 50, searchText = '') {
  return cached(
    `store:heroes:${pageNumber}:${noOfRecords}:${searchText}`,
    () =>
      postJson('/v1/store/heroes/find', {
        pageNumber,
        noOfRecords,
        search: searchText ? [{ field: 'name', value: searchText }] : undefined,
      }),
    { ttlMs: STARTUP_SHARE_MS }
  )
}

export function getHero(id) {
  return getJson(`/v1/store/heroes/${id}`)
}

// Admin/moderator only - create/edit a hero's codex entry (name, tagline,
// backstory, portrait, limited flag). There's no delete; `active: false` on
// update is the only way to retire one, but browseHeroes (the endpoint
// behind findHeroes above, shared with the player-facing Shop) only ever
// returns active heroes - deactivating one here would make it unreachable
// through this same list again, so the admin UI deliberately never sends
// that flag.
export function createHero(hero) {
  return postJson('/v1/store/admin/heroes', hero)
}

export function updateHero(heroId, hero) {
  return postJson('/v1/store/admin/heroes/update', { heroId, ...hero })
}

// Attach-only - no update or delete endpoint for an existing ability, and
// the server rejects a second ability on the same componentType (max 2 per
// hero, multiplier clamped to 0.90-1.10 - see HeroAbilityProperties).
export function attachHeroAbility(heroId, componentType, multiplier) {
  return postJson(`/v1/store/admin/heroes/${heroId}/abilities`, {
    componentType,
    multiplier,
  })
}

// Admin/moderator only - create a new catalog row for any category (see
// EmoteAdminPanel.jsx, which uses this for EMOTE). HERO, SKIN and EMOTE all
// require heroId; every other category rejects one. No update or delete
// endpoint exists for a plain item the way there is for a hero - a mistake
// here is permanent, so the admin UI confirms before calling this.
export function createStoreItem(item) {
  return postJson('/v1/store/admin/items', item)
}

// Free (price 0) items are owned by rule even with no UserStoreItem row, but
// the backend's equip / club-war lock-in need a row. Claiming = a free
// purchase; "already owned" just means the row exists, which is the goal.
export async function claimFreeItem(storeItemId) {
  try {
    await purchaseStoreItem(storeItemId)
  } catch (err) {
    if (!/already own/i.test(err?.message || '')) throw err
  }
}

// Medal showcase (max 5, ordered, owned MEDAL items only). Errors carry
// errorCode: SHOWCASE_LIMIT_EXCEEDED, DUPLICATE_SHOWCASE_ITEM, NOT_OWNED,
// NOT_A_MEDAL. An empty list clears it.
export function getMedalShowcase() {
  return getJson('/v1/store/medals/showcase')
}

export function saveMedalShowcase(storeItemIds) {
  return postJson('/v1/store/medals/showcase', { storeItemIds })
}
