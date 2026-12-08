import { describe, expect, it } from 'vitest'
import {
  bearingBetween,
  destinationPoint,
  distanceToZone,
  hasZones,
  isInZone,
  nearestZonePoint,
  signedDistanceToZone,
} from './territoryZone'
import { haversineDistance } from './run'

const KTM = {
  cityId: 1,
  cityName: 'Kathmandu',
  latitude: 27.7172,
  longitude: 85.324,
}
const POK = {
  cityId: 2,
  cityName: 'Pokhara',
  latitude: 28.2096,
  longitude: 83.9856,
}
const zones = (cities, r = 15000) => ({
  matchRadiusMeters: r,
  updatedAt: 'x',
  cities,
})
const at = (city, bearing, meters) =>
  destinationPoint(city.latitude, city.longitude, bearing, meters)

describe('isInZone (the server rule: within matchRadiusMeters of any centre)', () => {
  const z = zones([KTM])

  it('inside', () => {
    expect(isInZone(27.72, 85.33, z)).toBe(true)
    expect(isInZone(KTM.latitude, KTM.longitude, z)).toBe(true)
  })

  it('outside', () => {
    expect(isInZone(28.2, 83.98, z)).toBe(false)
  })

  it('edge: just inside / just outside the radius', () => {
    const inside = at(KTM, 40, 14990)
    const outside = at(KTM, 40, 15010)
    expect(isInZone(inside.lat, inside.lng, z)).toBe(true)
    expect(isInZone(outside.lat, outside.lng, z)).toBe(false)
  })

  it('exactly on the radius counts as inside (<=, same as the server)', () => {
    const p = at(KTM, 120, 15000)
    const r = haversineDistance(p, { lat: KTM.latitude, lng: KTM.longitude })
    const exact = zones([KTM], r)
    expect(isInZone(p.lat, p.lng, exact)).toBe(true)
  })

  it('multi-city: inside if within ANY city', () => {
    const multi = zones([KTM, POK])
    const nearPokhara = at(POK, 200, 9000)
    expect(isInZone(nearPokhara.lat, nearPokhara.lng, multi)).toBe(true)
    expect(isInZone(nearPokhara.lat, nearPokhara.lng, z)).toBe(false)
    expect(isInZone(27.0, 84.5, multi)).toBe(false) // between them
  })

  it('empty / missing list is never inside, and is "unknown" not "outside"', () => {
    for (const bad of [zones([]), null, undefined, { cities: [KTM] }]) {
      expect(isInZone(27.7, 85.3, bad)).toBe(false)
      expect(hasZones(bad)).toBe(false)
      expect(distanceToZone(27.7, 85.3, bad)).toBeNull()
      expect(nearestZonePoint(27.7, 85.3, bad)).toBeNull()
    }
  })

  it('ignores cities with unusable coordinates', () => {
    const mixed = zones([{ latitude: null, longitude: 1 }, KTM])
    expect(isInZone(KTM.latitude, KTM.longitude, mixed)).toBe(true)
  })
})

describe('distanceToZone / signedDistanceToZone', () => {
  const z = zones([KTM])

  it('is 0 inside and the metres past the edge outside', () => {
    expect(distanceToZone(KTM.latitude, KTM.longitude, z)).toBe(0)
    const p = at(KTM, 270, 16000)
    expect(distanceToZone(p.lat, p.lng, z)).toBeCloseTo(1000, -1)
    expect(signedDistanceToZone(p.lat, p.lng, z)).toBeCloseTo(1000, -1)
  })

  it('is negative inside (depth below the edge)', () => {
    const p = at(KTM, 10, 14000)
    expect(signedDistanceToZone(p.lat, p.lng, z)).toBeCloseTo(-1000, -1)
  })

  it('uses the nearest of several cities', () => {
    const p = at(POK, 90, 15700)
    expect(distanceToZone(p.lat, p.lng, zones([KTM, POK]))).toBeCloseTo(700, -1)
  })
})

describe('nearestZonePoint', () => {
  const z = zones([KTM])

  it('is the player themself (0 m) when inside', () => {
    expect(nearestZonePoint(27.72, 85.33, z)).toMatchObject({
      lat: 27.72,
      lng: 85.33,
      distanceMeters: 0,
    })
  })

  it('lands on the zone edge, straight back toward the city', () => {
    const p = at(KTM, 90, 18000) // 3 km east of the edge
    const n = nearestZonePoint(p.lat, p.lng, z)
    expect(n.distanceMeters).toBeCloseTo(3000, -1)
    // The point is on the edge: exactly the radius from the centre...
    expect(
      haversineDistance(n, { lat: KTM.latitude, lng: KTM.longitude })
    ).toBeCloseTo(15000, -1)
    // ...3 km from the player, and the bearing points west (back to the zone).
    expect(haversineDistance(p, n)).toBeCloseTo(3000, -1)
    expect(Math.abs(n.bearingDeg - 270)).toBeLessThan(2)
    expect(isInZone(n.lat, n.lng, zones([KTM], 15001))).toBe(true)
  })

  it('picks the closest city', () => {
    const p = at(POK, 0, 17000) // north of Pokhara
    const n = nearestZonePoint(p.lat, p.lng, zones([KTM, POK]))
    expect(n.distanceMeters).toBeCloseTo(2000, -1)
    expect(Math.abs(n.bearingDeg - 180)).toBeLessThan(2)
  })
})

describe('bearingBetween', () => {
  it('cardinal directions', () => {
    const o = { lat: 10, lng: 10 }
    expect(bearingBetween(o, { lat: 11, lng: 10 })).toBeCloseTo(0, 3)
    expect(bearingBetween(o, { lat: 10, lng: 11 })).toBeCloseTo(90, 0)
    expect(bearingBetween(o, { lat: 9, lng: 10 })).toBeCloseTo(180, 3)
    expect(bearingBetween(o, { lat: 10, lng: 9 })).toBeCloseTo(270, 0)
  })
})
