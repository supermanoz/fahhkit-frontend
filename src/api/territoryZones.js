import { getJsonConditional } from './client'

// GET /v1/territory/rollout/zones - any logged-in player. Wrapped like every
// endpoint (client.js unwraps .data):
//   { matchRadiusMeters: 15000, updatedAt,
//     cities: [{ cityId, cityName, latitude, longitude }] }
// for the ENABLED cities only. The zone is every point within
// matchRadiusMeters of any listed city centre; the server only checks where a
// run STARTS. See utils/territoryZone.js for the geometry.
//
// Sent with If-None-Match: a 304 means "the copy you have is current".

export const ZONES_PATH = '/v1/territory/rollout/zones'

// Keeps only what the zone maths can use. Returns null for a payload that
// isn't a zone list at all (so it never replaces a good cached one).
export function normalizeZones(data) {
  if (!data || !Number.isFinite(data.matchRadiusMeters)) return null
  if (data.matchRadiusMeters <= 0 || !Array.isArray(data.cities)) return null
  return {
    matchRadiusMeters: data.matchRadiusMeters,
    updatedAt: data.updatedAt ?? null,
    cities: data.cities
      .map((c) => ({
        cityId: c?.cityId ?? null,
        cityName: c?.cityName ?? null,
        latitude: Number(c?.latitude),
        longitude: Number(c?.longitude),
      }))
      .filter(
        (c) =>
          Number.isFinite(c.latitude) &&
          Number.isFinite(c.longitude) &&
          Math.abs(c.latitude) <= 90 &&
          Math.abs(c.longitude) <= 180
      ),
  }
}

// -> { notModified: true, etag } | { notModified: false, etag, zones }
// Throws on a network/HTTP error or a malformed body (callers keep their cache).
export async function fetchTerritoryZones(etag = null) {
  // The server allows a 5-minute private cache; revalidate every time (a cheap
  // 304 when unchanged) so a toggled city shows up right away.
  const res = await getJsonConditional(ZONES_PATH, etag, { noCache: true })
  if (res.notModified) return { notModified: true, etag: res.etag ?? etag }
  const zones = normalizeZones(res.data)
  if (!zones) throw new Error('Malformed territory zones response')
  return { notModified: false, etag: res.etag ?? null, zones }
}
