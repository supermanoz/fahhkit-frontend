import { getJson, postJson } from './client'
import { getStoreCatalog, purchaseStoreItem } from './store'
import { fetchWithCache } from '../utils/offlineCache'
import { isShieldItem, sortShieldTiers } from '../utils/shield'

// Territory shields (StoreController + TerritoryController in the FahhKit
// backend). Tiers are SHIELD-category catalog items; they are bought one per
// call through the normal purchase endpoint and kept in a separate inventory.

export async function getShieldTiers() {
  const page = await getStoreCatalog(1, 200)
  return sortShieldTiers((page?.content || []).filter(isShieldItem))
}

export const buyShield = purchaseStoreItem

// [{ storeItem, quantity }], only quantity > 0.
export function getShieldInventory() {
  return fetchWithCache('shield_inventory', () =>
    getJson('/v1/store/shields/inventory')
  )
}

// -> { parcelId, shieldedUntil, remainingQuantity }
export function applyShield(parcelId, storeItemId) {
  return postJson(`/v1/territory/parcel/${parcelId}/shield`, { storeItemId })
}
