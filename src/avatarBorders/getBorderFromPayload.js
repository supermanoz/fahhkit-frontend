import { NO_BORDER, slugOrDefault } from './slug'
import {
  lookupCatalogName,
  rememberUserBorder,
  rememberCatalogItems,
} from './borderStore'

// THE only place that reads an avatar border out of API data.
//
// Reads obj.avatarBorder ({id, name, assetUrl}, or null/missing) and returns
// a slug. Tolerant by design - never throws on a bad shape:
//   missing / null / empty / junk -> NO_BORDER (plain avatar; the default
//                                    border shows only when it is equipped)
//   a plain string                -> treated as the border's name
//   {id} only                     -> name looked up in the catalog cache
//   unknown name                  -> NO_BORDER
// Until the backend sends avatarBorder everywhere, it also understands the
// cosmetics lists some responses already carry (a territory profile's
// equippedCosmetics, a parcel's ownerEquippedItems).

function fromBorderField(b) {
  if (typeof b === 'string') return slugOrDefault(b)
  if (b && typeof b === 'object') {
    if (typeof b.name === 'string' && b.name.trim())
      return slugOrDefault(b.name)
    if (b.id != null) {
      const name = lookupCatalogName(b.id)
      if (name) return slugOrDefault(name)
    }
  }
  return NO_BORDER
}

function fromCosmetics(list) {
  for (const entry of list) {
    const item = entry?.storeItem || entry
    if (item?.category !== 'AVATAR_BORDER') continue
    if (entry?.equipped === false) continue
    return fromBorderField(item)
  }
  return NO_BORDER
}

// -> { known: boolean, slug } - `known` = the payload said something about
// borders at all (so a missing field is "unknown", not "no border").
function read(obj) {
  try {
    if (!obj || typeof obj !== 'object')
      return { known: false, slug: NO_BORDER }
    if (obj.avatarBorder !== undefined) {
      return { known: true, slug: fromBorderField(obj.avatarBorder) }
    }
    const list = Array.isArray(obj.equippedCosmetics)
      ? obj.equippedCosmetics
      : Array.isArray(obj.ownerEquippedItems)
        ? obj.ownerEquippedItems
        : null
    if (list) return { known: true, slug: fromCosmetics(list) }
  } catch {
    // fall through
  }
  return { known: false, slug: NO_BORDER }
}

export const borderSlugFromField = fromBorderField

export function getBorderFromPayload(obj) {
  return read(obj).slug
}

// { known, slug } - for the shared avatar component only (it needs to tell
// "no border" from "the response says nothing about borders").
export const getBorderInfo = read

// Which user a payload row is about (list rows, profiles, parcels, opponents).
export function playerIdOf(obj) {
  if (!obj || typeof obj !== 'object') return null
  return obj.userId ?? obj.ownerId ?? obj.id ?? null
}

// Remember the border a response carries, keyed by user id, so the same
// player shows it elsewhere with no extra request. Rows that say nothing
// about borders are ignored. Safe on any shape.
export function rememberBorderFrom(obj) {
  const id = playerIdOf(obj)
  if (id == null) return
  const { known, slug } = read(obj)
  if (known) rememberUserBorder(id, slug)
}

export function rememberBordersFrom(list) {
  if (Array.isArray(list)) list.forEach(rememberBorderFrom)
}

export { rememberCatalogItems }
