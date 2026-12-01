import { DEFAULT_HERO_NAME, isPlaceholderHero } from './hero'
import { getDisplayName } from './playerName'

// ONE place that turns whatever a profile endpoint (or a cache, or a legacy
// account) returned into the shape every screen assumes. A player with no
// progress row yet is a normal player: level 1, 0 XP, 0 area, no club, no
// equipped hero (-> Comet, the default hero). Nothing here throws, and a
// missing/zero/"0"/null value is a value, never an error.
//
// The ONE exception is the wallet: an unknown balance stays `null` (shown as
// a dash / skeleton, never a made-up 0 - see useCoins / CoinAmount).

// Field-name variants seen in the wild (snake_case from raw DB/legacy
// exports, PascalCase / UPPER from older clients). First hit wins.
const ALIASES = {
  userId: ['userId', 'user_id', 'UserId', 'id'],
  fullName: ['fullName', 'full_name', 'FullName', 'name'],
  nickname: ['nickname', 'nickName', 'Nickname', 'nick_name'],
  level: ['level', 'Level', 'LEVEL', 'playerLevel'],
  xp: ['xp', 'XP', 'Xp', 'totalXp', 'experience'],
  area: [
    'totalAreaSqMeters',
    'total_area_sq_meters',
    'TotalAreaSqMeters',
    'areaSqMeters',
  ],
  parcels: ['parcelCount', 'parcel_count', 'ParcelCount'],
  balance: [
    'fahhcoinBalance',
    'fahhcoin_balance',
    'FahhcoinBalance',
    'fahhcoin',
    'fahhcoins',
  ],
}

const pick = (obj, keys) => {
  for (const k of keys)
    if (obj[k] !== undefined && obj[k] !== null) return obj[k]
  return undefined
}

// number | numeric string ("1,200", " 7 ") -> finite number, else null.
export function toNumber(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v === 'string') {
    const s = v.replace(/[,\s]/g, '')
    if (s === '') return null
    const n = Number(s)
    return Number.isFinite(n) ? n : null
  }
  return null
}

const asList = (v) => (Array.isArray(v) ? v.filter((x) => x != null) : [])
const asText = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null)

// The wallet may also come nested ({ wallet: { balance } }) on legacy shapes.
function readBalance(raw) {
  const direct = toNumber(pick(raw, ALIASES.balance))
  if (direct != null) return Math.max(0, Math.round(direct))
  const nested =
    raw.wallet && typeof raw.wallet === 'object' ? raw.wallet : null
  const w = nested ? toNumber(nested.balance ?? nested.fahhcoinBalance) : null
  return w != null ? Math.max(0, Math.round(w)) : null
}

export function equippedHeroName(cosmetics) {
  const hero = asList(cosmetics).find(
    (c) =>
      c?.storeItem?.category === 'HERO' &&
      c.equipped !== false &&
      !isPlaceholderHero(c.storeItem.name)
  )
  return asText(hero?.storeItem?.name) || DEFAULT_HERO_NAME
}

export function normalizeProfile(input) {
  const raw = input && typeof input === 'object' ? input : {}
  const level = toNumber(pick(raw, ALIASES.level))
  const xp = toNumber(pick(raw, ALIASES.xp))
  const area = toNumber(pick(raw, ALIASES.area))
  const parcelCount = toNumber(pick(raw, ALIASES.parcels))
  const equippedCosmetics = asList(raw.equippedCosmetics)
  const heroName = equippedHeroName(equippedCosmetics)
  return {
    ...raw,
    userId: pick(raw, ALIASES.userId) ?? null,
    fullName: asText(pick(raw, ALIASES.fullName)),
    nickname: asText(pick(raw, ALIASES.nickname)),
    level: level != null && level >= 1 ? Math.floor(level) : 1,
    xp: xp != null && xp >= 0 ? Math.floor(xp) : 0,
    totalAreaSqMeters: area != null && area >= 0 ? area : 0,
    parcelCount:
      parcelCount != null && parcelCount >= 0 ? Math.floor(parcelCount) : 0,
    fahhcoinBalance: readBalance(raw),
    medals: asList(raw.medals),
    equippedCosmetics,
    showcasedMedals: asList(raw.showcasedMedals),
    parcels: Array.isArray(raw.parcels) ? raw.parcels : null,
    clubName: asText(raw.clubName),
    clubRole: raw.clubRole ?? null,
    heroName,
    heroIsDefault: heroName === DEFAULT_HERO_NAME,
    // true when there was no usable payload at all (fully defaulted)
    isEmpty: !input || typeof input !== 'object',
  }
}

// Level/XP for places that only have a bare { level, xp } (rival cards, club
// members, the territory popup) - same defaults as normalizeProfile.
export function normalizeProgress(p) {
  const { level, xp } = normalizeProfile(p)
  return { level, xp }
}

// Nickname, else first name, else "Runner" - for any profile-shaped value.
export function profileDisplayName(p, fallback = 'Runner') {
  return getDisplayName(p, fallback)
}
