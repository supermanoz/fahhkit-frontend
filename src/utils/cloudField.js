import { haversineDistance } from './run'
import { isInZone, signedDistanceToZone } from './territoryZone'

// Where the cartoon clouds go. Pure and deterministic: the same zones always
// give the same points (seeded jitter, so clouds never jump between sessions),
// built once per zones update and never from a zoom/pan handler.
//
// Clouds are SIZED BY GEOGRAPHY (zoneFogLayers.js scales the icon with the map,
// exponentially, so a cloud always spans the same ground): the bank stays dense
// and touching at every zoom. Points are sampled ALONG THE MERGED OUTLINE at
// fixed spacing, then pushed outward along the outline's normal by the cloud's
// own half-extent (in metres), in rows:
//
//   front   on the rim, biggest (~2.5 km wide), spacing 1.2 km +-15% jitter
//   mid     1.5 km further out, spacing 2 km, smaller and semi-transparent
//
// Both rows are STATIC (a gentle bob only, cloudMotion.js): they never drift.
// The drifting fill over the rest of the outside is cloudFill.js.
//
// LOW ZOOM (MapLibre 7.5-10.8): 2.5 km is only ~10-35 px there, so below the
// ground-sized bank's own start zoom the same rows are drawn as FIXED-SIZE
// sprites (~50-70 px) anchored on the outline and pushed outward in screen px
// (icon-offset) by their own half-extent - they cannot cross inside at any
// zoom, and density tiers keep them touching. They cross-fade into the
// ground-sized bank, which takes over from CLOUD_MIN_ZOOM.
//
// A cloud whose centre would lie inside the zone (or too close to its edge,
// e.g. in a concave seam) is skipped. Visual only: the zone logic (isInZone
// etc.) never looks at any of this.

// Sprite canvas, image px (drawn at pixelRatio 2) - cloudSprites.js.
export const CLOUD_SPRITE_PX = { s: 192, m: 288, l: 384 }
export const CLOUD_ASPECT = 0.72 // canvas height / width (body + shadow band)
export const FRONT_WIDTH_M = 2500
export const FRONT_SPACING_M = 1200
export const JITTER = 0.15
export const MID_SPACING_M = 1500
export const MID_OUT_M = 900
export const GAP_M = 80 // front clouds keep this between the rim and sprite
export const TOTAL_MAX = 200
export const SPARKLES = 12
export const LOCK_MAX = 1
// Back to front.
export const CLOUD_GROUPS = ['m', 'f']
export const GROUP_OPACITY = { m: 0.8, f: 1 }
export const GROUP_Z = { m: 2, f: 3 }
// Clouds show from this MapLibre zoom (Leaflet - 1) and fade out close in.
export const CLOUD_MIN_ZOOM = 10
export const CLOUD_FADE_IN = 0.6
export const CLOUD_FADE_OUT_FROM = 12.5
export const CLOUD_MAX_ZOOM = 14

function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function seedOf(cities, radius) {
  let h = 2166136261
  const s = `${radius}|${cities.map((c) => `${c.latitude.toFixed(4)},${c.longitude.toFixed(4)}`).join(';')}`
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

const r5 = (x) => Math.round(x * 1e5) / 1e5
const kxAt = (lat) => 111320 * Math.cos((lat * Math.PI) / 180)
const KY = 110574

// Half-extent (m) of a cloud `w` metres wide, from its centre along a unit
// outward normal (nx east, ny north): the support function of the sprite's
// canvas ellipse, a hair inside the canvas so the cloud's real edge meets it.
export function supportM(w, nx, ny) {
  const a = 0.5 * w * 0.9
  const b = 0.5 * w * CLOUD_ASPECT * 0.9
  return Math.hypot(a * nx, b * ny)
}

// Samples every `spacingM` along each outline ring (jittered by +-jitter of a
// step): [{lng, lat, nx, ny}], with the unit OUTWARD normal (the zone is on
// the left of a ring's direction, for outer rings and holes alike, so outward
// is the right-hand side).
export function sampleOutline(rings, spacingM, rnd, meanLat, jitter = 0) {
  const kx = kxAt(meanLat)
  const out = []
  for (const ring of rings) {
    const seg = []
    let total = 0
    for (let i = 0; i < ring.length - 1; i++) {
      const dx = (ring[i + 1][0] - ring[i][0]) * kx
      const dy = (ring[i + 1][1] - ring[i][1]) * KY
      const len = Math.hypot(dx, dy)
      seg.push({ dx, dy, len, at: total })
      total += len
    }
    if (total === 0) continue
    const n = Math.max(1, Math.round(total / spacingM))
    const step = total / n
    const phase = rnd() * step
    let j = 0
    for (let s = 0; s < n; s++) {
      const d =
        (phase + s * step + (rnd() - 0.5) * 2 * jitter * step + total) % total
      // segments are in order; find the one holding d
      if (d < seg[j].at) j = 0
      while (j < seg.length - 1 && seg[j].at + seg[j].len < d) j++
      const g = seg[j]
      if (g.len === 0) continue
      const f = Math.min(1, Math.max(0, (d - g.at) / g.len))
      const lng = ring[j][0] + (ring[j + 1][0] - ring[j][0]) * f
      const lat = ring[j][1] + (ring[j + 1][1] - ring[j][1]) * f
      if (Math.abs(lat) > 84) continue
      out.push({ lng, lat, nx: g.dy / g.len, ny: -g.dx / g.len })
    }
  }
  return out
}

function perimeterOf(rings, meanLat) {
  const kx = kxAt(meanLat)
  let t = 0
  for (const ring of rings) {
    for (let i = 0; i < ring.length - 1; i++) {
      t += Math.hypot(
        (ring[i + 1][0] - ring[i][0]) * kx,
        (ring[i + 1][1] - ring[i][1]) * KY
      )
    }
  }
  return t
}

// Cloud feature at `at`, `dist` metres out along (nx, ny) from `p`. `m` is the
// icon-size base: icon-size = m * 2^zoom / 78271.5 spans `width` metres.
// Fixed-size low-zoom tiers: [first zoom, last zoom, front spacing (m), cap].
export const PX_TIERS = [
  { from: 7.5, to: 9.2, spacingM: 11400, cap: 60 },
  { from: 9, to: 10.8, spacingM: 4000, cap: 140 },
]
export const PX_GROUPS = PX_TIERS.map((_, i) => `p${i}`)
export const PX_SCALE = 0.36 // icon-size: l ~69 px, m ~52 px, s ~35 px
export const PX_GAP = 8 // unscaled image px between the rim and the sprite
export const PX_FADE = 0.4
// Distance (unscaled image px, icon-offset is scaled by icon-size) from a
// sprite's centre to a line touching it along the outward normal (nx, ny).
export function supportPx(kind, sc, nx, ny) {
  const w = (CLOUD_SPRITE_PX[kind] / 2) * sc
  return Math.hypot(0.5 * w * 0.9 * nx, 0.5 * w * CLOUD_ASPECT * 0.9 * ny)
}
function pxCloud(p, tier, row, kind, sc, variant, dist, rnd, op) {
  return {
    type: 'Feature',
    properties: {
      k: 'c',
      g: `p${tier}`,
      kind,
      sc: Math.round(sc * 100) / 100,
      img: `${kind}${variant}`,
      off: [
        Math.round(p.nx * dist * 10) / 10,
        Math.round(-p.ny * dist * 10) / 10,
      ],
      op,
      z: row * 200 + (90 - p.lat) + rnd() * 0.01,
    },
    geometry: { type: 'Point', coordinates: [r5(p.lng), r5(p.lat)] },
  }
}

function cloud(p, group, kind, width, variant, dist, rnd, zones) {
  const lat = p.lat + (p.ny * dist) / KY
  const lng = p.lng + (p.nx * dist) / kxAt(p.lat)
  // never inside, never closer than ~a third of its width to the edge
  if (isInZone(lat, lng, zones)) return null
  if (signedDistanceToZone(lat, lng, zones) < 0.3 * width) return null
  return {
    type: 'Feature',
    properties: {
      k: 'c',
      g: group,
      kind,
      img: `${kind}${variant}`,
      w: Math.round(width),
      // true ground metres per px shrink with cos(lat)
      m:
        Math.round(
          (width /
            ((CLOUD_SPRITE_PX[kind] / 2) * Math.cos((lat * Math.PI) / 180))) *
            1000
        ) / 1000,
      op: GROUP_OPACITY[group],
      z: GROUP_Z[group] * 200 + (90 - lat) + rnd() * 0.01,
    },
    geometry: { type: 'Point', coordinates: [r5(lng), r5(lat)] },
  }
}

export function buildCloudField(zones, cities, zoneRings = []) {
  const R = zones.matchRadiusMeters
  const rnd = mulberry32(seedOf(cities, R))
  const rings = zoneRings.flatMap((polygon) => polygon)
  const meanLat = cities.reduce((a, c) => a + c.latitude, 0) / cities.length
  const perimeter = perimeterOf(rings, meanLat)
  // a big zone thins the rows instead of exceeding the cap
  const want = perimeter / FRONT_SPACING_M + perimeter / MID_SPACING_M
  const thin = Math.max(1, want / (TOTAL_MAX - SPARKLES - 8))
  const variant = () => (rnd() < 0.5 ? 'a' : 'b')
  const features = []
  const push = (f) => f && features.push(f)

  const front = sampleOutline(
    rings,
    FRONT_SPACING_M * thin,
    rnd,
    meanLat,
    JITTER
  )
  for (const p of front) {
    const kind = rnd() < 0.55 ? 'l' : 'm'
    const w = FRONT_WIDTH_M * (0.9 + rnd() * 0.2)
    push(
      cloud(
        p,
        'f',
        kind,
        w,
        variant(),
        supportM(w, p.nx, p.ny) + GAP_M,
        rnd,
        zones
      )
    )
  }
  for (const p of sampleOutline(
    rings,
    MID_SPACING_M * thin,
    rnd,
    meanLat,
    JITTER
  )) {
    const kind = rnd() < 0.5 ? 'l' : 'm'
    const w = FRONT_WIDTH_M * (0.7 + rnd() * 0.12)
    const dist = supportM(FRONT_WIDTH_M, p.nx, p.ny) + GAP_M + MID_OUT_M
    push(cloud(p, 'm', kind, w, variant(), dist, rnd, zones))
  }
  // Low-zoom fixed-size tiers (front / mid / outer rows, like the bank above)
  PX_TIERS.forEach((tier, t) => {
    const s = Math.max(tier.spacingM, perimeter / tier.cap)
    for (const p of sampleOutline(rings, s, rnd, meanLat, JITTER)) {
      const kind = rnd() < 0.55 ? 'l' : 'm'
      const sc = 0.95 + rnd() * 0.15
      features.push(
        pxCloud(
          p,
          t,
          2,
          kind,
          sc,
          variant(),
          supportPx(kind, sc, p.nx, p.ny) + PX_GAP,
          rnd,
          1
        )
      )
    }
    for (const p of sampleOutline(rings, s * 1.2, rnd, meanLat, JITTER)) {
      const kind = rnd() < 0.5 ? 'l' : 'm'
      const sc = 0.9 + rnd() * 0.12
      const dist =
        supportPx('l', 1, p.nx, p.ny) * 1.75 +
        supportPx(kind, sc, p.nx, p.ny) * 0.4 +
        PX_GAP
      features.push(pxCloud(p, t, 1, kind, sc, variant(), dist, rnd, 0.9))
    }
    for (const p of sampleOutline(rings, s * 2.4, rnd, meanLat, JITTER)) {
      const kind = rnd() < 0.6 ? 's' : 'm'
      const sc = 0.65 + rnd() * 0.25
      const dist = supportPx('l', 1, p.nx, p.ny) * (2.9 + rnd() * 1.4) + PX_GAP
      features.push(pxCloud(p, t, 0, kind, sc, variant(), dist, rnd, 0.6))
    }
  })

  // A few twinkles on the rim itself (two phases, alternating)
  const every = Math.max(1, Math.floor(front.length / SPARKLES))
  for (let i = 0, n = 0; i < front.length; i += every, n++) {
    features.push({
      type: 'Feature',
      properties: { k: 'sp', ph: n % 2 },
      geometry: {
        type: 'Point',
        coordinates: [r5(front[i].lng), r5(front[i].lat)],
      },
    })
  }

  const locks = []
  const badge = badgeSpot(cities, R, zones, rings, meanLat, rnd)
  if (badge) {
    locks.push({
      type: 'Feature',
      properties: { k: 'lock' },
      geometry: { type: 'Point', coordinates: [r5(badge.lng), r5(badge.lat)] },
    })
  }
  return {
    clouds: { type: 'FeatureCollection', features },
    locks: { type: 'FeatureCollection', features: locks },
  }
}

// The largest cluster of cities whose circles touch (<= 2R apart), by count.
function largestCluster(cities, R) {
  const seen = new Set()
  let best = []
  for (const c of cities) {
    if (seen.has(c)) continue
    const group = [c]
    seen.add(c)
    for (let i = 0; i < group.length; i++) {
      for (const o of cities) {
        if (seen.has(o)) continue
        const d = haversineDistance(
          { lat: group[i].latitude, lng: group[i].longitude },
          { lat: o.latitude, lng: o.longitude }
        )
        if (d <= 2 * R) {
          seen.add(o)
          group.push(o)
        }
      }
    }
    if (group.length > best.length) best = group
  }
  return best
}

// One badge: the busiest 45-degree sector of the outline around the largest
// group of zones, a little out from the rim (always outside the zone).
function badgeSpot(cities, R, zones, rings, meanLat, rnd) {
  const cluster = largestCluster(cities, R)
  if (cluster.length === 0 || rings.length === 0) return null
  const mid = {
    lat: cluster.reduce((a, c) => a + c.latitude, 0) / cluster.length,
    lng: cluster.reduce((a, c) => a + c.longitude, 0) / cluster.length,
  }
  const pts = sampleOutline(rings, Math.max(R / 6, 500), rnd, meanLat).filter(
    (p) => haversineDistance(mid, p) <= 3 * R
  )
  if (pts.length === 0) return null
  const sectors = Array.from({ length: 8 }, () => [])
  for (const p of pts) {
    const ang = (Math.atan2(p.lng - mid.lng, p.lat - mid.lat) * 180) / Math.PI
    sectors[Math.floor((((ang % 360) + 360) % 360) / 45)].push(p)
  }
  const top = sectors.reduce((a, b) => (b.length > a.length ? b : a), [])
  const cx = top.reduce((a, p) => a + p.lng, 0) / top.length
  const cy = top.reduce((a, p) => a + p.lat, 0) / top.length
  const nx = top.reduce((a, p) => a + p.nx, 0) / top.length
  const ny = top.reduce((a, p) => a + p.ny, 0) / top.length
  const nl = Math.hypot(nx, ny) || 1
  const kx = kxAt(meanLat)
  for (let out = 0.3; out <= 1.5; out += 0.3) {
    const lng = cx + ((nx / nl) * R * out) / kx
    const lat = cy + ((ny / nl) * R * out) / KY
    if (!isInZone(lat, lng, zones)) return { lng, lat }
  }
  return null
}
