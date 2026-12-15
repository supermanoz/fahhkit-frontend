// Pure helpers for the "Territory history" section (rows, outline preview).

export const HISTORY_PAGE_SIZE = 5

const MODE_LABELS = {
  TERRITORY_CAPTURE: 'Conquer',
  TRAINING: 'Training',
  PVP: 'PvP',
  CLUB_WAR: 'Club War',
  BOSS_FIGHT: 'Boss',
}
export const modeLabel = (mode) => MODE_LABELS[mode] || (mode ? 'Run' : '')

// [[lng, lat], ...] (GeoJSON order). Anything else -> [].
function cleanRing(ring) {
  if (!Array.isArray(ring)) return []
  return ring.filter(
    (p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])
  )
}

// One history row from the endpoint (any missing field stays null).
export function normalizeHistoryRow(raw, index = 0) {
  const num = (v) =>
    Number.isFinite(Number(v)) && v != null ? Number(v) : null
  const gained = num(raw?.areaGainedSqMeters)
  const held = num(raw?.areaHeldSqMeters ?? raw?.areaSqMeters)
  return {
    id: raw?.id ?? `row-${index}`,
    occurredAt: raw?.occurredAt ?? raw?.claimedAt ?? null,
    mode: raw?.mode ?? null,
    distanceMeters: num(raw?.distanceMeters),
    areaGainedSqMeters: gained,
    // The parcel's backend currentScore when the row carries one (else null).
    currentScore: num(raw?.currentScore),
    areaSqMeters: gained ?? held,
    // true = still held, false = lost/old, null = unknown
    isCurrent:
      typeof (raw?.currentlyHeld ?? raw?.current) === 'boolean'
        ? (raw.currentlyHeld ?? raw.current)
        : null,
    capturedFrom: raw?.capturedFromNickname ?? raw?.capturedFrom ?? null,
    outline: cleanRing(raw?.outline),
    // Extra outer rings of a multipart territory (each [[lng,lat],...]).
    parts: Array.isArray(raw?.parts) ? raw.parts.map(cleanRing) : null,
    runId: raw?.runId ?? null,
  }
}

// Polygon geometry ([ring, ...holes]) -> its outer ring; MultiPolygon
// ([[ring, ...], ...]) -> first part as `outline` + every outer ring as `parts`.
function geometryOutlines(geometry) {
  if (!Array.isArray(geometry) || !geometry.length) return { outline: null }
  const isPoint = (v) => Array.isArray(v) && typeof v[0] === 'number'
  if (isPoint(geometry[0]?.[0])) return { outline: geometry[0] }
  const outers = geometry.map((poly) => poly?.[0]).filter(Boolean)
  return { outline: outers[0] ?? null, parts: outers }
}

// Fallback rows from a player's current parcels (profile/{id}.parcels or
// /parcel/find): area + outline only - no date, distance or mode.
export function rowsFromParcels(parcels) {
  return (Array.isArray(parcels) ? parcels : []).map((p, i) =>
    normalizeHistoryRow(
      {
        id: p?.id,
        areaSqMeters: p?.areaSqMeters,
        currentScore: p?.currentScore,
        ...geometryOutlines(p?.geometry),
        currentlyHeld: true,
      },
      i
    )
  )
}

// SVG path for an outline, fitted into a size x size box (equirectangular
// projection corrected by latitude). '' when there is nothing to draw.
export function outlinePath(points, size = 56, pad = 4) {
  const pts = cleanRing(points)
  if (pts.length < 3) return ''
  const midLat = pts.reduce((s, p) => s + p[1], 0) / pts.length
  const k = Math.cos((midLat * Math.PI) / 180)
  const xy = pts.map(([lng, lat]) => [lng * k, -lat])
  const xs = xy.map((p) => p[0])
  const ys = xy.map((p) => p[1])
  const minX = Math.min(...xs)
  const minY = Math.min(...ys)
  const span = Math.max(Math.max(...xs) - minX, Math.max(...ys) - minY) || 1
  const scale = (size - pad * 2) / span
  const offX = (size - (Math.max(...xs) - minX) * scale) / 2
  const offY = (size - (Math.max(...ys) - minY) * scale) / 2
  return (
    xy
      .map(
        ([x, y], i) =>
          `${i ? 'L' : 'M'}${(offX + (x - minX) * scale).toFixed(1)} ${(offY + (y - minY) * scale).toFixed(1)}`
      )
      .join('') + 'Z'
  )
}

export function formatDistanceKm(meters) {
  if (meters == null) return null
  return `${(meters / 1000).toFixed(meters < 10000 ? 2 : 1)} km`
}

export function formatHistoryDate(iso) {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  return d.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

// "Current territory" | "Captured 20 Nov 2026" | "Previous territory · 20 Nov 2026"
export function rowTitleLabel(row) {
  const date = formatHistoryDate(row.occurredAt)
  if (row.isCurrent === false)
    return date ? `Previous territory · ${date}` : 'Previous territory'
  if (date) return `Captured ${date}`
  return 'Current territory'
}

// A row can be shown on the map only with a real outline (3+ points).
export const hasOutline = (row) => cleanRing(row?.outline).length >= 3

// Bounds of an outline in map terms ({lat,lng} corners + center), for the
// map focus. null when there is no usable outline.
export function outlineBounds(outline) {
  const pts = cleanRing(outline)
  if (pts.length < 3) return null
  const lngs = pts.map((p) => p[0])
  const lats = pts.map((p) => p[1])
  const west = Math.min(...lngs)
  const east = Math.max(...lngs)
  const south = Math.min(...lats)
  const north = Math.max(...lats)
  return {
    south,
    west,
    north,
    east,
    center: { lat: (south + north) / 2, lng: (west + east) / 2 },
  }
}

// What the map needs to draw/fly to a history row ({lat,lng} points).
export function focusFromRow(row, { name, color } = {}) {
  const pts = cleanRing(row.outline)
  if (pts.length < 3) return null
  const date = formatHistoryDate(row.occurredAt)
  const ghost = row.isCurrent === false
  return {
    key: `${row.id}`,
    points: pts.map(([lng, lat]) => ({ lat, lng })),
    // Every outer ring (multipart); the map fits all of them.
    rings:
      Array.isArray(row.parts) && row.parts.some((r) => r.length >= 3)
        ? row.parts
            .filter((r) => r.length >= 3)
            .map((r) => r.map(([lng, lat]) => ({ lat, lng })))
        : null,
    // Pieces with their own holes, for the hex reveal (when the row has them).
    polygons: Array.isArray(row.polygons) ? row.polygons : null,
    // Inner rings (holes) of the shape, unfilled by the map overlay.
    holes: Array.isArray(row.holes)
      ? row.holes
          .filter((r) => r?.length >= 3)
          .map((r) => r.map(([lng, lat]) => ({ lat, lng })))
      : [],
    bounds: outlineBounds(pts),
    color: color || null,
    ghost,
    label: ghost
      ? `${name || 'Player'} - ${date ? `captured ${date}` : 'previous territory'}`
      : null,
  }
}

// Whether "Show on map" may run right now (it must never hijack the map
// during a run, and the map tiles need internet).
export function mapFocusBlockedReason({ runBusy, offline }) {
  if (runBusy) return 'Finish your run first.'
  if (offline) return 'Needs internet'
  return null
}

// History rows for the territory the user TAPPED. `tapped` = { ids, area,
// points } from the tapped shape (area = the backend areaSqMeters as sent,
// points = [{lat,lng}] ring). The tapped parcel is always the one "Current
// territory" row (its own outline + area, first); every other row of the
// owner is demoted to a normal history item ("Previous territory"). With no
// tapped data there is no current row at all - never another parcel's.
export function rowsForTapped(rows, tapped) {
  if (!tapped) return rows
  const ids = new Set((tapped.ids || []).filter(Boolean).map(String))
  const others = rows
    .filter((r) => !ids.has(String(r.id)))
    .map((r) => ({ ...r, isCurrent: false }))
  const area =
    Number.isFinite(Number(tapped.area)) && tapped.area != null
      ? Number(tapped.area)
      : null
  const outline = (tapped.points || [])
    .filter((p) => Number.isFinite(p?.lng) && Number.isFinite(p?.lat))
    .map((p) => [p.lng, p.lat])
  if (area == null || outline.length < 3) return others
  const own = rows.find((r) => ids.has(String(r.id)))
  return [
    {
      id: tapped.ids?.[0] ?? 'tapped',
      occurredAt: null, // title must read "Current territory", not a date
      mode: null,
      distanceMeters: null,
      areaGainedSqMeters: null,
      currentScore: own?.currentScore ?? tapped.score ?? null,
      areaSqMeters: area,
      isCurrent: true,
      capturedFrom: null,
      outline,
      runId: null,
    },
    ...others,
  ]
}
