import { getJson, postJson } from './client'
import { fetchNearWithCache, fetchWithCache } from '../utils/offlineCache'
import { normalizeProfile } from '../utils/normalizeProfile'
import {
  rememberBorderFrom,
  rememberBordersFrom,
} from '../avatarBorders/getBorderFromPayload'

// Territory Run backend (see origin/feature/territory-game in the FahhKit
// backend repo). Territories aren't claimed directly — they're a side
// effect of completing a GPS run via createRun() in ./runs.js (no eventId),
// processed asynchronously server-side. These calls only ever read state
// the server has already computed.

// Every profile read goes through normalizeProfile: a brand-new or legacy
// account with no progress row (null/missing/"0"/odd-cased level, xp, area,
// hero, club) is level 1 / 0 XP / 0 area / Comet - a real player, not an error.
// An unknown wallet stays null (never a made-up 0).
const withLevelDefaults = (profile) =>
  profile == null ? profile : normalizeProfile(profile)

// Profiles (equippedCosmetics) and parcels (ownerEquippedItems) already say
// which border their player wears: remember it by user id so the same player
// shows it everywhere else with no extra request.
const rememberProfile = (profile) => {
  rememberBorderFrom(profile)
  return profile
}

export function getTerritoryProfile({ fresh = false } = {}) {
  return getJson('/v1/territory/profile', { fresh })
    .then(withLevelDefaults)
    .then(rememberProfile)
}

// Another player's public game profile (e.g. viewed from the leaderboard) - same shape as
// getTerritoryProfile() except fahhcoinBalance is always null (a wallet balance is private).
export function getTerritoryProfileByUserId(userId) {
  return getJson(`/v1/territory/profile/${userId}`)
    .then(withLevelDefaults)
    .then(rememberProfile)
}

// The server's own territory rule constants (closure distance, minimum area,
// minimum points, speed limits...) so the client never drifts from them.
// src/game/territoryRules.js (initTerritoryRules) loads it at startup and keeps
// its built-in defaults when this fails (offline, older server, 404).
export function fetchTerritoryRules() {
  return getJson('/v1/territory/rules')
}

// Offline, the last answer for the player's own land is shown (marked stale).
export function findMyParcels(pageNumber = 1, noOfRecords = 100) {
  return fetchWithCache(`my_parcels_${pageNumber}_${noOfRecords}`, () =>
    postJson('/v1/territory/parcel/find', { pageNumber, noOfRecords })
  )
}

// No pagination on this one server-side — it's a bounding-box lookup
// (default 500m radius, capped at 2000m), not a paged list.
// `signal` cancels the lookup (the map moved on): it then rejects with an
// AbortError, which is neither "offline" nor an error worth showing.
export function findParcelsNear(lat, lng, radiusMeters, { signal } = {}) {
  const params = new URLSearchParams({ lat: String(lat), lng: String(lng) })
  if (radiusMeters) params.set('radiusMeters', String(radiusMeters))
  return fetchNearWithCache(lat, lng, () =>
    getJson(`/v1/territory/parcel/near?${params.toString()}`, { signal })
  ).then((parcels) => {
    rememberBordersFrom(Array.isArray(parcels) ? parcels : parcels?.content)
    return parcels
  })
}

// "What pace captures this parcel with this loop?" (the capture card's search
// for a bigger loop). The four loop metrics are sent as a complete set.
// -> { ..., capturePace: { status, fastestPaceMinPerKm, slowestPaceMinPerKm } }
export function getParcelCapturePace(parcelId, loop, { signal } = {}) {
  const params = new URLSearchParams()
  ;[
    'distanceMeters',
    'areaSqMeters',
    'perimeterMeters',
    'closureGapMeters',
  ].forEach((k) => params.set(k, String(Math.round(loop[k] * 100) / 100)))
  return getJson(
    `/v1/territory/parcel/${encodeURIComponent(parcelId)}?${params.toString()}`,
    { signal }
  )
}

// "What pace captures this parcel?" No loop inputs: the server answers from
// the parcel alone. -> { status, fastestPaceMinPerKm, slowestPaceMinPerKm,
// shieldedUntil }, status = ANY_PACE | WINDOW | IMPOSSIBLE | OWN_PARCEL |
// SHIELDED. `signal` cancels it (popup closed).
export function getParcelPaceToBeat(parcelId, { signal } = {}) {
  return getJson(
    `/v1/territory/parcel/${encodeURIComponent(parcelId)}/pace-to-beat`,
    { signal }
  )
}

// Already filtered server-side to events involving the logged-in user
// (as new or previous owner) and sorted newest-first.
export function findMyTerritoryEvents(pageNumber = 1, noOfRecords = 20) {
  return postJson('/v1/territory/event/find', { pageNumber, noOfRecords })
}

export function findIndividualLeaderboard(pageNumber = 1, noOfRecords = 20) {
  return fetchWithCache(`lb_ind_${pageNumber}_${noOfRecords}`, () =>
    postJson('/v1/leaderboard/individual/find', { pageNumber, noOfRecords })
  )
}

export function findClubLeaderboard(pageNumber = 1, noOfRecords = 20) {
  return fetchWithCache(`lb_club_${pageNumber}_${noOfRecords}`, () =>
    postJson('/v1/leaderboard/club/find', { pageNumber, noOfRecords })
  )
}

// Current season's top clubs as a plain list (no paging).
export function getTopClubs(limit = 10) {
  return fetchWithCache(`lb_top_clubs_${limit}`, () =>
    getJson(`/v1/leaderboard/club/top?limit=${limit}`)
  )
}

// Global top N as a plain list (rank, userId, nickname, profilePictureUrl,
// areaSqMeters). Backend has no cap and no offset.
export function getTopIndividuals(limit = 100) {
  return fetchWithCache(`lb_top_ind_${limit}`, () =>
    getJson(`/v1/leaderboard/individual/top?limit=${limit}`)
  )
}

// Ranked within the given city only (not globally) - omit cityId to let the
// backend resolve it from the caller's own last-known GPS fix.
export function getTopIndividualsLocal(limit = 20, cityId) {
  const params = new URLSearchParams({ limit: String(limit) })
  if (cityId != null) params.set('cityId', String(cityId))
  return fetchWithCache(`lb_top_local_${limit}_${cityId ?? 'me'}`, () =>
    getJson(`/v1/leaderboard/individual/top/local?${params.toString()}`)
  )
}

// Ranked within the given country only (every city in it pooled together) -
// omit countryId to let the backend resolve it from the caller's own
// last-known GPS fix.
export function getTopClubsNational(limit = 20, countryId) {
  const params = new URLSearchParams({ limit: String(limit) })
  if (countryId != null) params.set('countryId', String(countryId))
  return fetchWithCache(`lb_top_national_${limit}_${countryId ?? 'me'}`, () =>
    getJson(`/v1/leaderboard/club/top/national?${params.toString()}`)
  )
}
