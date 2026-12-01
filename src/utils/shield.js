import { ApiError, isNetworkError } from '../api/client'
import { formatAreaCompact } from './formatArea'
import { parseSeasonDateTime } from './seasonCountdown'

// Territory shields (backend: store category SHIELD + /v1/territory/parcel/{id}/shield).
// Pure helpers only: tiers, price math, remaining-time text, error copy.

export const SHIELD_CATEGORY = 'SHIELD'
export const isShieldItem = (item) => item?.category === SHIELD_CATEGORY

// `shieldedUntil` is a zone-less LocalDateTime string, exactly like the season
// dates, so it goes through the same reader (parseSeasonDateTime: a value with
// a zone is taken as is, a naive one is the server's Asia/Kathmandu wall clock).
// Returns epoch ms, or null (= not shielded / unreadable).
export function parseShieldedUntil(value) {
  if (value == null || value === '') return null
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  return parseSeasonDateTime(String(value))
}

// ms left on the shield, 0 when there is none or it has run out.
export function shieldRemainingMs(untilMs, now = Date.now()) {
  return typeof untilMs === 'number' && untilMs > now ? untilMs - now : 0
}

// "5h 12m" / "42m" / "24h 0m" / "2d 3h" (days from 48h). Counts DOWN to the minute, rounded up so
// the label never reads 0 while the shield is still active.
export function formatShieldRemaining(ms) {
  if (!(ms > 0)) return ''
  const totalMin = Math.max(1, Math.ceil(ms / 60_000))
  if (totalMin < 60) return `${totalMin}m`
  const h = Math.floor(totalMin / 60)
  const m = totalMin % 60
  // Hours up to 48h so a fresh 24h shield reads "24h 0m", not "1d 0h".
  if (h < 48) return `${h}h ${m}m`
  return `${Math.floor(h / 24)}d ${h % 24}h`
}

export function formatShieldExpiry(untilMs) {
  return new Date(untilMs).toLocaleString(undefined, {
    weekday: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })
}

// Smallest tier first.
export function sortShieldTiers(items) {
  return [...items].sort(
    (a, b) => (a.shieldMaxAreaSqMeters ?? 0) - (b.shieldMaxAreaSqMeters ?? 0)
  )
}

// Display names per tier. The catalog still sends "Small/Medium/Large Shield
// (up to ...)", so those are mapped here; any other name is shown as sent.
const TIER_NAMES = {
  small: 'Shield of Ajex',
  medium: 'Srivatsa',
  large: 'Aegis',
}
export function shieldDisplayName(item) {
  const name = String(item?.name ?? '')
  const tier = /^\s*(small|medium|large)\s+shield\b/i.exec(name)
  if (tier) return TIER_NAMES[tier[1].toLowerCase()]
  return name.replace(/\s*[([][^()[\]]*[)\]]\s*$/, '').trim() || name
}

// Which art tier (0 small, 1 medium, 2 large) a shield uses, from its area.
export function shieldTierIndex(item) {
  const max = Number(item?.shieldMaxAreaSqMeters) || 0
  if (max >= 5_000_000) return 2
  if (max >= 1_000_000) return 1
  return 0
}

export const shieldPrice = (item) => Number(item?.priceFahhcoin) || 0
export const shieldTotal = (item, qty) => shieldPrice(item) * qty

export function shieldSizeLabel(item) {
  return `Up to ${formatAreaCompact(item.shieldMaxAreaSqMeters)}`
}
export function shieldDurationLabel(item) {
  return `${item.shieldDurationHours ?? 24}h`
}

// Why a shield cannot go on this parcel (null = it fits).
export function shieldTooSmallReason(item, areaSqMeters) {
  const max = Number(item?.shieldMaxAreaSqMeters)
  if (Number.isFinite(max) && Number(areaSqMeters) > max) {
    return 'Too small for this territory'
  }
  return null
}

const APPLY_ERRORS = {
  NOT_PARCEL_OWNER: 'You can only shield your own territory.',
  SHIELD_PARCEL_TOO_LARGE:
    'This territory is too big for that shield. Pick a bigger one.',
  SHIELD_NOT_IN_INVENTORY: 'You don’t have that shield any more.',
  PARCEL_NON_EXISTENT: 'This territory no longer exists.',
}

export function applyShieldErrorMessage(err) {
  if (isNetworkError(err)) return 'No connection. Nothing was used. Try again.'
  const mapped = err instanceof ApiError && APPLY_ERRORS[err.errorCode]
  if (mapped) return mapped
  return 'Could not apply the shield. Nothing was used. Try again.'
}

export function buyErrorMessage(err) {
  if (isNetworkError(err)) return 'No connection.'
  return err instanceof ApiError && err.message
    ? err.message
    : 'Could not complete the purchase.'
}

// Buys `qty` shields ONE AT A TIME (the endpoint buys one per call), stops at
// the first failure. `buyOne(id)` does one purchase and returns its response;
// `onEach(resp, n)` runs after every success (coin store update).
export async function buyShieldsSequentially(item, qty, buyOne, onEach) {
  let bought = 0
  for (let i = 0; i < qty; i++) {
    try {
      const resp = await buyOne(item.id)
      bought += 1
      // Awaited: the coin store is up to date before the next purchase starts.
      await onEach?.(resp, bought)
    } catch (err) {
      return { bought, error: err }
    }
  }
  return { bought, error: null }
}
