import { describe, expect, it } from 'vitest'
import {
  CLOUD_SPRITE_PX,
  LOCK_MAX,
  buildCloudField,
  supportPx,
} from './cloudField'
import { haversineDistance } from './run'
import { buildZoneOverlay } from './territoryZoneOverlay'
import {
  destinationPoint,
  isInZone,
  signedDistanceToZone,
} from './territoryZone'

const city = (latitude, longitude) => ({ latitude, longitude })
const zonesOf = (cities, r = 15000) => ({ matchRadiusMeters: r, cities })
const kathmandu = zonesOf([city(27.7172, 85.324)])
const group = () => {
  const b = destinationPoint(27.7, 85.3, 90, 12000)
  return zonesOf([city(27.7, 85.3), city(b.lat, b.lng), city(28.4, 84.1)])
}
// The overlay builder passes the true zone outline in; reuse its edge.
const fieldOf = (z) => {
  const o = buildZoneOverlay(z)
  return { o, clouds: o.clouds.features, locks: o.locks.features }
}
const allClouds = (z) => fieldOf(z).clouds.filter((f) => f.properties.k === 'c')
// the ground-sized bank (l/o/m/f); the low-zoom fixed-size tiers are p0, p1
const cloudsOf = (z) =>
  allClouds(z).filter((f) => 'lomf'.includes(f.properties.g))
const pxOf = (z) => allClouds(z).filter((f) => f.properties.g[0] === 'p')

describe('cloud field', () => {
  it('is deterministic: same zones, same clouds (no jumping between sessions)', () => {
    const a = buildZoneOverlay(kathmandu).clouds
    const b = buildZoneOverlay(zonesOf([city(27.7172, 85.324)])).clouds
    expect(b).toEqual(a)
    expect(a.features.length).toBeGreaterThan(50)
  })

  it('different zones give a different scatter', () => {
    const a = cloudsOf(kathmandu).map((f) => f.geometry.coordinates.join())
    const b = cloudsOf(group()).map((f) => f.geometry.coordinates.join())
    expect(b).not.toEqual(a)
  })

  it('NEVER INSIDE THE ZONE: every cloud centre is outside the union and a third of its width from the edge', () => {
    for (const z of [kathmandu, group()]) {
      for (const f of cloudsOf(z)) {
        const [lng, lat] = f.geometry.coordinates
        expect(isInZone(lat, lng, z)).toBe(false)
        expect(signedDistanceToZone(lat, lng, z)).toBeGreaterThanOrEqual(
          0.3 * f.properties.w - 5
        )
      }
    }
  })

  it('front bank: ~70+ points around a 15 km zone, ~2.5 km wide, overlapping neighbours (no gaps)', () => {
    const f = cloudsOf(kathmandu).filter((c) => c.properties.g === 'f')
    expect(f.length).toBeGreaterThanOrEqual(70)
    expect(f.length).toBeLessThanOrEqual(90)
    for (const c of f) {
      expect(c.properties.w).toBeGreaterThanOrEqual(2250)
      expect(c.properties.w).toBeLessThanOrEqual(2750)
    }
    // spacing along the edge ~1.2 km (+-15% jitter): nearest neighbour well
    // inside a cloud's width, so every cloud overlaps the next
    const pts = f.map((c) => c.geometry.coordinates)
    const near = pts.map((p, i) =>
      Math.min(
        ...pts
          .filter((_, j) => j !== i)
          .map((q) =>
            haversineDistance(
              { lng: p[0], lat: p[1] },
              { lng: q[0], lat: q[1] }
            )
          )
      )
    )
    near.sort((x, y) => x - y)
    const med = near[Math.floor(near.length / 2)]
    expect(med).toBeGreaterThan(700)
    expect(med).toBeLessThan(1700)
    expect(near.at(-1)).toBeLessThan(2000) // no hole in the bank
  })

  it('two overlapping static rows hug the rim: the mid row sits a little further out, smaller and semi-transparent', () => {
    const cs = cloudsOf(kathmandu)
    const by = (g) => cs.filter((c) => c.properties.g === g)
    expect(new Set(cs.map((c) => c.properties.g))).toEqual(new Set(['f', 'm']))
    const dist = (g) => {
      const d = by(g).map((c) =>
        signedDistanceToZone(
          c.geometry.coordinates[1],
          c.geometry.coordinates[0],
          kathmandu
        )
      )
      return d.reduce((a, x) => a + x, 0) / d.length
    }
    expect(dist('m') - dist('f')).toBeGreaterThan(600)
    expect(dist('m') - dist('f')).toBeLessThan(1400)
    // both rows are dense (~1.2-1.5 km spacing), so they overlap each other
    expect(by('f').length).toBeGreaterThanOrEqual(70)
    expect(by('m').length).toBeGreaterThanOrEqual(50)
    expect(by('m').every((c) => c.properties.w < 2250)).toBe(true)
    expect(by('m').every((c) => c.properties.op < 1)).toBe(true)
    expect(by('f').every((c) => c.properties.op === 1)).toBe(true)
  })

  it('capped at about 200 features overall, even for a big multi-city zone', () => {
    for (const z of [kathmandu, group()]) {
      expect(
        cloudsOf(z).length +
          fieldOf(z).clouds.filter((f) => f.properties.k === 'sp').length
      ).toBeLessThanOrEqual(200)
      // the low-zoom tiers add at most ~220 more, shown only below zoom 11
      expect(fieldOf(z).clouds.length).toBeLessThanOrEqual(420)
    }
    const many = zonesOf(
      Array.from({ length: 12 }, (_, i) => city(27 + i * 0.5, 85 + i * 0.7))
    )
    expect(cloudsOf(many).length).toBeLessThanOrEqual(200)
  })

  it('draw order: mid row first, then the front bank (symbol-sort-key)', () => {
    const cs = cloudsOf(kathmandu)
    const lo = (g) =>
      Math.min(
        ...cs.filter((f) => f.properties.g === g).map((f) => f.properties.z)
      )
    expect(lo('m')).toBeLessThan(lo('f'))
  })

  it('props the layers need: sprite id, ground width, icon-size base, opacity, group', () => {
    for (const f of cloudsOf(kathmandu)) {
      const p = f.properties
      expect(p.img).toMatch(/^[sml][ab]$/)
      expect(CLOUD_SPRITE_PX[p.kind]).toBeGreaterThan(0)
      // m x sprite css width = ground width
      const lat = f.geometry.coordinates[1]
      expect(
        p.m * (CLOUD_SPRITE_PX[p.kind] / 2) * Math.cos((lat * Math.PI) / 180)
      ).toBeCloseTo(p.w, -1)
      expect('mf').toContain(p.g)
    }
  })

  it('low-zoom tiers: fixed-size sprites anchored ON the rim, pushed outward in px, denser at higher zoom', () => {
    for (const z of [kathmandu, group()]) {
      const px = pxOf(z)
      const n = (g) => px.filter((f) => f.properties.g === g).length
      expect(n('p0')).toBeGreaterThan(5)
      expect(n('p1')).toBeGreaterThan(n('p0'))
      for (const f of px) {
        const [lng, lat] = f.geometry.coordinates
        const { off, kind, sc, g } = f.properties
        // the anchor is on the outline (a hair inside is polygon sag)
        expect(Math.abs(signedDistanceToZone(lat, lng, z))).toBeLessThan(80)
        // the offset points AWAY from the zone ...
        const len = Math.hypot(off[0], off[1])
        const bearing =
          ((Math.atan2(off[0] / len, -off[1] / len) * 180) / Math.PI + 360) %
          360
        const out = destinationPoint(lat, lng, bearing, 800)
        expect(isInZone(out.lat, out.lng, z)).toBe(false)
        // ... by at least the sprite's half-extent (unscaled px)
        const need = supportPx(kind, sc, off[0] / len, -off[1] / len)
        expect(len).toBeGreaterThanOrEqual(need - 0.2)
        expect(g).toMatch(/^p[01]$/)
      }
    }
  })

  it('sparkles ride the rim, two phases', () => {
    const sp = fieldOf(kathmandu).clouds.filter((f) => f.properties.k === 'sp')
    expect(sp.length).toBeGreaterThan(5)
    expect(new Set(sp.map((f) => f.properties.ph))).toEqual(new Set([0, 1]))
  })

  it('exactly ONE badge, outside every zone', () => {
    for (const z of [kathmandu, group()]) {
      const { locks } = fieldOf(z)
      expect(locks).toHaveLength(1)
      expect(LOCK_MAX).toBe(1)
      const [lng, lat] = locks[0].geometry.coordinates
      expect(isInZone(lat, lng, z)).toBe(false)
    }
  })

  it('the badge goes to the LARGEST clouded area (the biggest group of overlapping zones)', () => {
    const z = group() // two touching cities + one far-off city
    const [lng, lat] = fieldOf(z).locks[0].geometry.coordinates
    expect(Math.hypot(lat - 27.7, lng - 85.35)).toBeLessThan(
      Math.hypot(lat - 28.4, lng - 84.1)
    )
  })

  it('a zone with no rings gives no clouds', () => {
    const out = buildCloudField(kathmandu, kathmandu.cities, [])
    expect(out.clouds.features).toEqual([])
    expect(out.locks.features).toEqual([])
  })
})
