import { haversineDistance } from './run'

// THE one source of truth for "is this point inside the rolled-out territory
// zone?". The server (GET /v1/territory/rollout/zones) describes the zone as
// every point within `matchRadiusMeters` of any listed city centre, and only
// checks where a run STARTS. Everything on the client - the gray map overlay,
// the "not rolled out here" chip, the start confirm and the in-run warning -
// asks this file, so none of them can disagree.
//
// `zones` is { matchRadiusMeters, updatedAt, cities: [{cityId, cityName,
// latitude, longitude}] } (state/territoryZoneStore.js), or null/undefined
// when no zone list has ever loaded. NOTE: "no zones" is UNKNOWN, not
// "outside" - callers gate on hasZones() before treating a point as outside.

const EARTH_RADIUS_METERS = 6371000
const toRad = (deg) => (deg * Math.PI) / 180
const toDeg = (rad) => (rad * 180) / Math.PI

function validCities(zones) {
  if (!zones || !Array.isArray(zones.cities)) return []
  return zones.cities.filter(
    (c) =>
      c &&
      Number.isFinite(c.latitude) &&
      Number.isFinite(c.longitude) &&
      Math.abs(c.latitude) <= 90
  )
}

// True when there is at least one usable city AND a usable radius.
export function hasZones(zones) {
  return (
    Boolean(zones) &&
    Number.isFinite(zones.matchRadiusMeters) &&
    zones.matchRadiusMeters > 0 &&
    validCities(zones).length > 0
  )
}

// Metres from the point to the nearest zone EDGE: negative inside, positive
// outside (0 on the edge). null when there is no zone to measure against.
export function signedDistanceToZone(lat, lng, zones) {
  if (!hasZones(zones) || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null
  }
  let best = Infinity
  for (const c of validCities(zones)) {
    const d = haversineDistance(
      { lat, lng },
      { lat: c.latitude, lng: c.longitude }
    )
    if (d < best) best = d
  }
  return best - zones.matchRadiusMeters
}

// The exact server rule: inside = within matchRadiusMeters (inclusive) of any
// city centre. An empty/missing list is never inside.
export function isInZone(lat, lng, zones) {
  const signed = signedDistanceToZone(lat, lng, zones)
  return signed !== null && signed <= 0
}

// Metres you would have to travel to get back into the zone (0 when inside,
// null when unknown).
export function distanceToZone(lat, lng, zones) {
  const signed = signedDistanceToZone(lat, lng, zones)
  return signed === null ? null : Math.max(0, signed)
}

// Initial great-circle bearing from a to b, degrees clockwise from north.
export function bearingBetween(a, b) {
  const p1 = toRad(a.lat)
  const p2 = toRad(b.lat)
  const dl = toRad(b.lng - a.lng)
  const y = Math.sin(dl) * Math.cos(p2)
  const x =
    Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl)
  return (toDeg(Math.atan2(y, x)) + 360) % 360
}

// Point `meters` from (lat, lng) along `bearingDeg` on the sphere.
export function destinationPoint(lat, lng, bearingDeg, meters) {
  const ang = meters / EARTH_RADIUS_METERS
  const brg = toRad(bearingDeg)
  const p1 = toRad(lat)
  const l1 = toRad(lng)
  const p2 = Math.asin(
    Math.sin(p1) * Math.cos(ang) + Math.cos(p1) * Math.sin(ang) * Math.cos(brg)
  )
  const l2 =
    l1 +
    Math.atan2(
      Math.sin(brg) * Math.sin(ang) * Math.cos(p1),
      Math.cos(ang) - Math.sin(p1) * Math.sin(p2)
    )
  return { lat: toDeg(p2), lng: toDeg(l2) }
}

// The closest point of the zone to (lat, lng): the point itself when inside,
// else the spot on the nearest city's edge, straight toward the player's side.
// -> { lat, lng, distanceMeters, bearingDeg } (bearing: from the player to the
// point, clockwise from north) or null when there is no zone.
export function nearestZonePoint(lat, lng, zones) {
  if (!hasZones(zones) || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null
  }
  let nearest = null
  let best = Infinity
  for (const c of validCities(zones)) {
    const d = haversineDistance(
      { lat, lng },
      { lat: c.latitude, lng: c.longitude }
    )
    if (d < best) {
      best = d
      nearest = c
    }
  }
  const radius = zones.matchRadiusMeters
  if (best <= radius) {
    return { lat, lng, distanceMeters: 0, bearingDeg: 0 }
  }
  const centre = { lat: nearest.latitude, lng: nearest.longitude }
  const edge = destinationPoint(
    centre.lat,
    centre.lng,
    bearingBetween(centre, { lat, lng }),
    radius
  )
  return {
    lat: edge.lat,
    lng: edge.lng,
    distanceMeters: best - radius,
    bearingDeg: bearingBetween({ lat, lng }, edge),
  }
}
