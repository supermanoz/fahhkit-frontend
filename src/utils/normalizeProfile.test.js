import { describe, expect, it } from 'vitest'
import {
  equippedHeroName,
  normalizeProfile,
  normalizeProgress,
  profileDisplayName,
  toNumber,
} from './normalizeProfile'

describe('normalizeProfile', () => {
  it('null / undefined / junk -> a full level-1 player, wallet unknown', () => {
    for (const bad of [null, undefined, 0, 'x', []]) {
      const p = normalizeProfile(bad)
      expect(p.level).toBe(1)
      expect(p.xp).toBe(0)
      expect(p.totalAreaSqMeters).toBe(0)
      expect(p.parcelCount).toBe(0)
      expect(p.clubName).toBeNull()
      expect(p.medals).toEqual([])
      expect(p.equippedCosmetics).toEqual([])
      expect(p.heroName).toBe('Comet')
      expect(p.fahhcoinBalance).toBeNull() // never a made-up 0
    }
  })

  it('a brand-new account with null progress fields (backend: no row yet)', () => {
    const p = normalizeProfile({
      userId: 'u1',
      level: null,
      xp: null,
      totalAreaSqMeters: null,
      parcelCount: null,
      fahhcoinBalance: null,
      equippedCosmetics: null,
      medals: null,
      clubName: null,
    })
    expect(p).toMatchObject({
      userId: 'u1',
      level: 1,
      xp: 0,
      totalAreaSqMeters: 0,
      parcelCount: 0,
      fahhcoinBalance: null,
      heroName: 'Comet',
    })
  })

  it('0 is a value, not "missing": 0 xp, 0 area, a real 0 balance', () => {
    const p = normalizeProfile({
      level: 1,
      xp: 0,
      totalAreaSqMeters: 0,
      fahhcoinBalance: 0,
    })
    expect(p.xp).toBe(0)
    expect(p.fahhcoinBalance).toBe(0) // a known zero stays zero
  })

  it('legacy shapes: string numbers, other casing, snake_case, nested wallet', () => {
    expect(
      normalizeProfile({ Level: '7', XP: '1,250', fahhcoin_balance: ' 300 ' })
    ).toMatchObject({ level: 7, xp: 1250, fahhcoinBalance: 300 })
    expect(
      normalizeProfile({
        total_area_sq_meters: '1200.5',
        parcel_count: '3',
        wallet: { balance: '42' },
      })
    ).toMatchObject({
      totalAreaSqMeters: 1200.5,
      parcelCount: 3,
      fahhcoinBalance: 42,
    })
  })

  it('never takes a generic "balance" (a club treasury) as the wallet', () => {
    expect(normalizeProfile({ balance: 9999 }).fahhcoinBalance).toBeNull()
  })

  it('clamps nonsense: level < 1, negative xp, NaN', () => {
    expect(normalizeProfile({ level: 0, xp: -5 })).toMatchObject({
      level: 1,
      xp: 0,
    })
    expect(normalizeProfile({ level: NaN, xp: 'abc' })).toMatchObject({
      level: 1,
      xp: 0,
    })
    expect(normalizeProfile({ fahhcoinBalance: -10 }).fahhcoinBalance).toBe(0)
  })

  it('keeps extra fields (parcels, profilePictureUrl) and list shapes', () => {
    const p = normalizeProfile({
      profilePictureUrl: '/a.png',
      parcels: [{ id: 1 }],
    })
    expect(p.profilePictureUrl).toBe('/a.png')
    expect(p.parcels).toEqual([{ id: 1 }])
    expect(normalizeProfile({}).parcels).toBeNull()
  })

  it('equipped hero: first real HERO item, placeholder / none -> Comet', () => {
    const hero = (name, equipped = true) => ({
      equipped,
      storeItem: { category: 'HERO', name },
    })
    expect(equippedHeroName([hero('Nova')])).toBe('Nova')
    expect(equippedHeroName([hero('Default Hero')])).toBe('Comet')
    expect(equippedHeroName([hero('Nova', false)])).toBe('Comet')
    expect(equippedHeroName([null, { storeItem: null }])).toBe('Comet')
    expect(
      normalizeProfile({ equippedCosmetics: [hero('Blaze')] }).heroIsDefault
    ).toBe(false)
  })

  it('normalizeProgress + profileDisplayName', () => {
    expect(normalizeProgress({ level: null, xp: undefined })).toEqual({
      level: 1,
      xp: 0,
    })
    expect(normalizeProgress(null)).toEqual({ level: 1, xp: 0 })
    expect(profileDisplayName({ nickname: ' Zed ', fullName: 'A B' })).toBe(
      'Zed'
    )
    expect(profileDisplayName({ fullName: 'Asha Rai' })).toBe('Asha')
    expect(profileDisplayName(null)).toBe('Runner')
  })

  it('toNumber', () => {
    expect(toNumber('1,000')).toBe(1000)
    expect(toNumber('')).toBeNull()
    expect(toNumber(null)).toBeNull()
    expect(toNumber(Infinity)).toBeNull()
  })
})
