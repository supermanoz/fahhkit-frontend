import { useEffect, useMemo, useState } from 'react'
import { getTerritoryProfileByUserId } from '../api/territory'
import { resolveAthleteProfileHero } from '../utils/athleteProfileHero'
import { isPlaceholderHero } from '../utils/hero'

// What each leaderboard podium player is wearing: their equipped hero and
// equipped emote.
//
// BACKEND GAP: GET /v1/leaderboard/individual/top* returns only rank, userId,
// nickname, profilePictureUrl, areaSqMeters (+ avatar border). No hero, skin
// or emote - so for the top 3 ONLY we read each public profile
// (GET /v1/territory/profile/{userId} -> equippedCosmetics), the same data the
// profile popup shows. That is 3 requests, cached for the session, never one
// per row. The raw cosmetics are what is cached, so when the Shop catalog lands
// later (it backfills the heroId the profile endpoint leaves empty - see
// athleteProfileHero.js) the hero/emote re-resolve without a new request.
//
// value per userId: undefined = still loading, null = none / failed,
// { heroName, emoteName | null } otherwise (emoteName null = play idle).
const TTL_OK = 10 * 60_000
const TTL_FAIL = 60_000
export const PODIUM_MAX = 3
const cache = new Map() // userId -> { cosmetics | null, at, ttl }
const inflight = new Map() // userId -> Promise

function fresh(entry) {
  return Boolean(entry) && Date.now() - entry.at < entry.ttl
}

function load(userId) {
  if (inflight.has(userId)) return inflight.get(userId)
  const p = getTerritoryProfileByUserId(userId)
    .then((profile) => ({
      cosmetics: profile?.equippedCosmetics || [],
      ttl: TTL_OK,
    }))
    .catch(() => ({ cosmetics: null, ttl: TTL_FAIL }))
    .then((r) => {
      cache.set(userId, { cosmetics: r.cosmetics, at: Date.now(), ttl: r.ttl })
      inflight.delete(userId)
    })
  inflight.set(userId, p)
  return p
}

export function clearPodiumHeroCache() {
  cache.clear()
  inflight.clear()
}

// Pure: raw equippedCosmetics -> { heroName, emoteName } (never null for a
// loaded profile: no hero equipped plays the default hero's idle, like the
// profile popup does).
export function podiumHeroFromCosmetics(cosmetics, storeCatalog) {
  const cosmeticsHero = cosmetics.find(
    (c) =>
      c?.storeItem?.category === 'HERO' && !isPlaceholderHero(c.storeItem.name)
  )
  const { heroName, equippedEmoteName } = resolveAthleteProfileHero({
    isSelf: false,
    cosmeticsHero,
    cosmetics,
    storeCatalog,
  })
  return {
    heroName: heroName || null,
    emoteName: equippedEmoteName || null,
  }
}

// Same request and cache as the hook, for preloading before the podium renders.
// Resolves to { heroName, emoteName } or null (failed).
export async function loadPodiumHero(userId, storeCatalog) {
  if (!fresh(cache.get(userId))) await load(userId)
  const cosmetics = cache.get(userId)?.cosmetics
  return cosmetics ? podiumHeroFromCosmetics(cosmetics, storeCatalog) : null
}

export function usePodiumHeroes(userIds, { storeCatalog, enabled = true }) {
  const key = useMemo(
    () =>
      [...new Set((userIds || []).filter(Boolean))]
        .slice(0, PODIUM_MAX)
        .join(','),
    [userIds]
  )
  const [version, bump] = useState(0)
  useEffect(() => {
    if (!enabled || !key) return undefined
    let alive = true
    for (const id of key.split(',')) {
      if (!fresh(cache.get(id))) {
        load(id).then(() => alive && bump((n) => n + 1))
      }
    }
    return () => {
      alive = false
    }
  }, [key, enabled])

  return useMemo(() => {
    const out = {}
    if (!enabled) return out
    for (const id of key ? key.split(',') : []) {
      const entry = cache.get(id)
      if (!entry) out[id] = undefined
      else if (!entry.cosmetics) out[id] = null
      else out[id] = podiumHeroFromCosmetics(entry.cosmetics, storeCatalog)
    }
    return out
    // version: the module cache changed under us.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled, storeCatalog, version])
}
