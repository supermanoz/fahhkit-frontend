// Map/geometry helpers for the Territory Run game. Territory data itself
// comes from the backend now (see api/territory.js) — this file only holds
// display math (area/perimeter formatting, GeoJSON-to-Leaflet conversion,
// owner colors) and the live in-progress-loop preview math shown while a
// GPS run is still being tracked, before it's ever submitted.
import { parseShieldedUntil } from './shield'
import polygonClipping from 'polygon-clipping'
import { haversineDistance } from './run'

// Naxal, Kathmandu — matches the address already shown on the Contact page,
// so the default map view lines up with where the club actually runs.
export const DEFAULT_CENTER = { lat: 27.7166, lng: 85.3247 }

// Loop-closure / minimum-area / minimum-points rules now live in ONE place:
// src/game/territoryRules.js (server values + the server's own algorithms).

// Radius around the player that findParcelsNear queries for territory to
// show on the map. The view itself isn't fenced to this (see
// ZoomRangeLimiter in TerritoryMap.jsx) — panning further out just shows an
// empty map past this radius until the player moves and it re-queries.
export const VIEW_RADIUS_METERS = 15000

export function boundsForRadius(center, radiusMeters) {
  const dLat = radiusMeters / 111320
  const dLng = radiusMeters / (111320 * Math.cos((center.lat * Math.PI) / 180))
  return [
    [center.lat - dLat, center.lng - dLng],
    [center.lat + dLat, center.lng + dLng],
  ]
}

// Gold ties the player's ground to the same "gold = you" language as the
// HUD coin/avatar/menu button (see style.md). Keep in sync with the
// pulse/glow colors in TerritoryMap.css.
export const PLAYER_COLOR = '#E0A537'

// Other players get a deterministic color from this earthy, Clash-of-Clans
// style palette (hashed from their userId) so the same person reads as the
// same color across the map/leaderboard without the server needing to
// assign or store one.
const OTHER_OWNER_COLORS = [
  '#4E7A3A',
  '#B5651D',
  '#5C7A8A',
  '#8B5A9E',
  '#C4553D',
  '#3D7A6E',
]

function hashString(str) {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i)
    hash |= 0
  }
  return Math.abs(hash)
}

export function colorForOwner(ownerId) {
  if (!ownerId) return OTHER_OWNER_COLORS[0]
  return OTHER_OWNER_COLORS[hashString(ownerId) % OTHER_OWNER_COLORS.length]
}

function findEquippedAsset(equippedItems, category, field) {
  return (equippedItems || []).find(
    (i) => i.equipped && i.storeItem?.category === category
  )?.storeItem?.[field]
}

// Converts a backend TerritoryParcelResponse (GeoJSON-style rings of
// [lng, lat] pairs — see TerritoryServiceImpl#toRingCoordinates) into the
// {lat, lng} point-array shape TerritoryMap already renders. Interior rings
// (holes) are NOT drawn - this game's map view doesn't render donut parcels,
// same simplification the old client-only model made - but they are kept
// (`holes`) so tap hit-testing treats a hole as not belonging to the parcel
// (see utils/territoryPicker.js: whoever sits inside the hole gets the tap).
//
// ownerEquippedItems carries the parcel owner's equipped cosmetics
// (TERRITORY_SHADE/TERRITORY_EMOJI) straight from the API - using those
// instead of always falling back to the generic per-owner hash color/badge
// is what lets someone else's bought customization actually show up on the
// map. Falls back to the existing hashed color/default badge emoji when the
// owner has nothing equipped in that category.
export function toDisplayParcel(parcel, currentUserId) {
  const exteriorRing = parcel.geometry?.[0] || []
  const isMine = Boolean(currentUserId) && parcel.ownerId === currentUserId
  const equippedShade = findEquippedAsset(
    parcel.ownerEquippedItems,
    'TERRITORY_SHADE',
    'colorValue'
  )
  const equippedEmojiUrl = findEquippedAsset(
    parcel.ownerEquippedItems,
    'TERRITORY_EMOJI',
    'assetUrl'
  )
  return {
    id: parcel.id,
    ownerId: parcel.ownerId,
    ownerName: parcel.ownerName,
    // not sent by the backend yet (TerritoryParcelResponse has ownerName only)
    ownerNickname: parcel.ownerNickname ?? null,
    color: isMine
      ? PLAYER_COLOR
      : equippedShade || colorForOwner(parcel.ownerId),
    emojiUrl: equippedEmojiUrl || null,
    // The owner's actual uploaded profile picture (not a cosmetic) - for
    // the "whose ground is this" popup's avatar (see GamePage.jsx's
    // handleParcelClick/TerritoryAvatar). TerritoryParcelResponse doesn't
    // send this field yet (as of this writing it only sends
    // ownerEquippedItems, cosmetics, not the photo) - this reads
    // `ownerProfilePictureUrl` defensively so it picks the field up the
    // moment the backend adds it (parcel.getOwner().getProfilePictureUrl()
    // is already loaded server-side in toParcelResponse, just unset on the
    // response), and falls back to null (TerritoryAvatar's own
    // colored-initial fallback) until then.
    ownerProfilePictureUrl: parcel.ownerProfilePictureUrl || null,
    points: exteriorRing.map(([lng, lat]) => ({ lat, lng })),
    holes: (parcel.geometry || [])
      .slice(1)
      .map((ring) => ring.map(([lng, lat]) => ({ lat, lng }))),
    area: parcel.areaSqMeters || 0,
    // TerritoryParcelResponse.currentScore, exactly as sent (null when
    // missing - never defaulted to 0, see parcelRunScore).
    currentScore: parcel.currentScore ?? null,
    // epoch ms the shield ends, or null. Only compared with the clock at
    // display time (a past value just means "not shielded").
    shieldedUntilMs: parseShieldedUntil(parcel.shieldedUntil),
  }
}

// Builds a guide route that walks a claimed territory's own boundary as a
// closed loop, starting from whichever boundary point sits nearest the
// runner right now, in whichever direction the polygon ring already winds
// (no separate "pick a sensible direction" heuristic needed - the ring
// order from toDisplayParcel is already a single consistent direction
// around the shape). Returned `points` always close the loop (first point
// repeated at the end) so it feeds straight into the exact same
// viewingRoute/followingRoute/getRouteGuidance machinery a saved route or
// PvP course already uses (see GamePage.jsx's handleRunViewedRoute) -
// nothing about running a generated loop is handled differently from
// running a saved one once this hands back a point list.
export function generateTerritoryLoopRoute(points, playerLocation) {
  if (!points || points.length < 3) return null
  // GeoJSON-derived rings already repeat their first point at the end
  // (see toDisplayParcel) - rotating needs the "open" ring instead.
  const first = points[0]
  const last = points[points.length - 1]
  const open =
    points.length > 1 && first.lat === last.lat && first.lng === last.lng
      ? points.slice(0, -1)
      : points

  let startIndex = 0
  if (playerLocation) {
    let best = Infinity
    open.forEach((p, i) => {
      const d = haversineDistance(p, playerLocation)
      if (d < best) {
        best = d
        startIndex = i
      }
    })
  }

  const rotated = [...open.slice(startIndex), ...open.slice(0, startIndex)]
  return {
    points: [...rotated, rotated[0]],
    distanceMeters: loopPerimeterMeters(rotated),
    startDistanceMeters: playerLocation
      ? haversineDistance(rotated[0], playerLocation)
      : null,
  }
}

// Initial compass bearing (0-360, 0 = north, clockwise) from a to b - used
// to point the player marker's heading cone in the direction of travel
// (course over ground from consecutive GPS fixes), Google Maps
// navigation-view style, rather than needing a device compass sensor.
export function bearingBetween(a, b) {
  const toRad = (d) => (d * Math.PI) / 180
  const toDeg = (r) => (r * 180) / Math.PI
  const dLng = toRad(b.lng - a.lng)
  const lat1 = toRad(a.lat)
  const lat2 = toRad(b.lat)
  const y = Math.sin(dLng) * Math.cos(lat2)
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng)
  return (toDeg(Math.atan2(y, x)) + 360) % 360
}

// Eases a heading toward a new reading by `factor` instead of snapping
// straight to it, so one still-slightly-noisy GPS fix doesn't jerk the
// player marker/map rotation - shortest-path across the 0/360 wraparound
// (e.g. 350 -> 10 eases through 0, a 20deg turn, not the long way through
// 180).
export function smoothAngle(current, target, factor = 0.35) {
  const diff = ((target - current + 540) % 360) - 180
  return (current + diff * factor + 360) % 360
}

// Standard ray-casting point-in-polygon test on {lat,lng} points - used to
// detect the player physically stepping into a claimed parcel while moving
// around the map, not just tapping one.
export function pointInPolygon(point, polygonPoints) {
  let inside = false
  for (
    let i = 0, j = polygonPoints.length - 1;
    i < polygonPoints.length;
    j = i++
  ) {
    const xi = polygonPoints[i].lng
    const yi = polygonPoints[i].lat
    const xj = polygonPoints[j].lng
    const yj = polygonPoints[j].lat
    const intersects =
      yi > point.lat !== yj > point.lat &&
      point.lng < ((xj - xi) * (point.lat - yi)) / (yj - yi) + xi
    if (intersects) inside = !inside
  }
  return inside
}

// Shoelace formula on a local equirectangular projection (meters, scaled by
// cos(latitude)) — accurate enough for loops a few hundred meters across,
// which is the entire range this game deals in. Display math for merged
// parcels only - a run's loop area comes from game/territoryRules.js, which
// follows the server's simplify/repair algorithm.
export function polygonAreaSqMeters(points) {
  if (!points || points.length < 3) return 0
  const R = 6371000
  const refLat = (points[0].lat * Math.PI) / 180
  const xy = points.map((p) => [
    ((p.lng * Math.PI) / 180) * R * Math.cos(refLat),
    ((p.lat * Math.PI) / 180) * R,
  ])
  let sum = 0
  for (let i = 0; i < xy.length; i++) {
    const [x1, y1] = xy[i]
    const [x2, y2] = xy[(i + 1) % xy.length]
    sum += x1 * y2 - x2 * y1
  }
  return Math.abs(sum / 2)
}

function centroidOf(points) {
  const lat = points.reduce((sum, p) => sum + p.lat, 0) / points.length
  const lng = points.reduce((sum, p) => sum + p.lng, 0) / points.length
  return { lat, lng }
}

function ringArea(ring) {
  let sum = 0
  for (let i = 0; i < ring.length - 1; i++) {
    sum += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1]
  }
  return Math.abs(sum) / 2
}

// Index of the union output polygon that `parcel` overlaps most (by
// intersection area); falls back to the vertex-average test, then -1.
function clusterIndexOf(parcel, unioned) {
  const ring = parcel.points.map((pt) => [pt.lat, pt.lng])
  let best = -1
  let bestArea = 0
  unioned.forEach((polygon, idx) => {
    try {
      const inter = polygonClipping.intersection([ring], polygon)
      const area = inter.reduce((sum, poly) => sum + ringArea(poly[0]), 0)
      if (area > bestArea) {
        bestArea = area
        best = idx
      }
    } catch {
      // degenerate ring - handled by the fallback below
    }
  })
  if (best !== -1) return best
  const c = centroidOf(parcel.points)
  return unioned.findIndex((polygon) =>
    pointInPolygon(
      c,
      polygon[0].map(([lat, lng]) => ({ lat, lng }))
    )
  )
}

// The backend stores one TerritoryParcel row per claimed loop, so a player
// who's run two adjacent loops holds two separate parcels that happen to
// share an edge. Presented as-is (map polygons, the Me tab's "My
// Territories" list) that seam/split reads as two territories where it's
// really one connected patch of ground. This merges a same-owner parcel
// list into its geometric union: parcels that actually touch/overlap fuse
// into a single shape, while separate (non-touching) clusters the owner
// holds elsewhere stay distinct - polygon-clipping's union does that
// automatically, no adjacency check needed up front. Used by both
// TerritoryMap.jsx's per-owner rendering and GamePage.jsx's "My
// Territories" list so the two always agree on what counts as one
// territory. sourceIds tracks which original parcel ids fed into each
// merged shape, so a highlight/focus targeting one specific original
// parcel still resolves to whichever merged shape now contains it.
export function mergeTouchingParcels(parcels) {
  if (parcels.length <= 1) {
    return parcels.map((p) => ({ ...p, sourceIds: [p.id] }))
  }
  let unioned
  try {
    unioned = polygonClipping.union(
      ...parcels.map((p) => [p.points.map((pt) => [pt.lat, pt.lng])])
    )
  } catch {
    // Malformed/self-intersecting loop (bad GPS data) - fall back to
    // treating these parcels as unmerged rather than losing them entirely.
    unioned = parcels.map((p) => [p.points.map((pt) => [pt.lat, pt.lng])])
  }
  return unioned.map((polygon, i) => {
    const points = polygon[0].map(([lat, lng]) => ({ lat, lng }))
    const holes = polygon
      .slice(1)
      .map((ring) => ring.map(([lat, lng]) => ({ lat, lng })))
    // Which parcels fed this output shape: each parcel belongs to the shape
    // it overlaps most (see belongsToCluster) - NOT "vertex average inside
    // the shape", which fails for concave parcels and left a shape with no
    // source ids (so no score/area could be looked up for it).
    const sources = parcels.filter((p) => clusterIndexOf(p, unioned) === i)
    const sourceIds = sources.map((p) => p.id)
    // The number shown is the backend's own areaSqMeters of the parcel(s)
    // behind this shape - never re-measured from the polygon on the client
    // (that gave a different figure than the profile/leaderboard). The backend
    // merges touching loops itself, so a shape is normally one parcel; a
    // client-fused cluster has no backend figure of its own, so it carries
    // its parcels' backend areas added up (the only such case).
    const backendArea = sources.reduce((sum, p) => sum + (p.area || 0), 0)
    // A fused shape is only as shielded as its weakest part: all parts must
    // be shielded, and it ends when the first one does.
    const ends = sources.map((p) => p.shieldedUntilMs)
    const shieldedUntilMs =
      ends.length && ends.every((t) => typeof t === 'number')
        ? Math.min(...ends)
        : null
    return {
      id: `merged-${i}`,
      points,
      holes,
      area: backendArea || polygonAreaSqMeters(points),
      sourceIds,
      shieldedUntilMs,
    }
  })
}

// "Run score" for the territory popup/list: each parcel's own `currentScore`
// as sent by the backend. A merged shape (several touching parcels) shows
// the sum of its parcels' scores as one figure. Never defaulted to 0:
// returns null ("—") when there are no parcels or any parcel's score is
// missing, so a partial total is never passed off as the real one.
export function parcelRunScore(parcels) {
  if (!parcels?.length) return null
  let total = 0
  for (const p of parcels) {
    const v = p?.currentScore
    if (typeof v !== 'number' || !Number.isFinite(v)) return null
    total += v
  }
  return total
}

// Whole-number display of a run score; "—" when unknown (never "0").
export function formatRunScore(score) {
  return typeof score === 'number' && Number.isFinite(score)
    ? Math.round(score).toLocaleString('en-US')
    : '—'
}

export function loopPerimeterMeters(points) {
  if (!points || points.length < 2) return 0
  let total = 0
  for (let i = 0; i < points.length - 1; i++) {
    total += haversineDistance(points[i], points[i + 1])
  }
  total += haversineDistance(points[points.length - 1], points[0])
  return total
}

// Area text lives in ./formatArea (one formatter, backend m² shown as km²).
export { formatArea } from './formatArea'

// Mirrors the backend's level curve (TerritoryXpServiceImpl.levelForXp /
// territory.xp.level-curve-base, defaulting to 100): level(xp) = 1 +
// floor(sqrt(xp / LEVEL_CURVE_BASE)), so cumulative XP to reach level L is
// LEVEL_CURVE_BASE * (L - 1)^2. There's no API field for "XP to next level",
// so this inverts that same formula client-side to drive the XP progress
// bar. Keep in sync if the server-side base ever changes.
const LEVEL_CURVE_BASE = 100

export function xpFloorForLevel(level) {
  return LEVEL_CURVE_BASE * (level - 1) ** 2
}

// Tally-style flags: one flag icon reads as 5 held territories instead of 1,
// so a player with dozens of parcels doesn't need a wall of flag glyphs.
// Shared by the Me tab and other players' profiles.
export const PARCELS_PER_FLAG = 5

// How far into the current level a player's XP sits, as both raw numbers
// (for a "1,234 / 2,000 XP" style label) and a 0-1 fill fraction for a bar.
export function levelProgress(level, xp) {
  const floor = xpFloorForLevel(level)
  const ceiling = xpFloorForLevel(level + 1)
  const span = Math.max(1, ceiling - floor)
  const into = Math.max(0, (xp || 0) - floor)
  return { into, span, pct: Math.min(1, into / span) }
}
