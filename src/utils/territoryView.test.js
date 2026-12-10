import { describe, expect, it } from 'vitest'
import {
  MAX_VISIBLE_TERRITORIES,
  selectTerritories,
  simplifyRing,
} from './territoryView'

const square = (lat, lng, d = 0.001, id = `${lat}-${lng}`, ownerId = 'o') => ({
  id,
  ownerId,
  area: d,
  points: [
    { lat, lng },
    { lat, lng: lng + d },
    { lat: lat + d, lng: lng + d },
    { lat: lat + d, lng },
    { lat, lng },
  ],
})

describe('simplifyRing', () => {
  it('drops near-collinear vertices, keeps corners', () => {
    const pts = []
    for (let i = 0; i <= 50; i += 1) pts.push({ lat: 0, lng: i * 0.0001 })
    pts.push({ lat: 0.01, lng: 0.005 }, { lat: 0, lng: 0 })
    const out = simplifyRing(pts, 5)
    expect(out.length).toBeLessThan(10)
    expect(out[0]).toEqual(out[out.length - 1])
  })
  it('leaves small rings alone', () => {
    const t = square(0, 0).points
    expect(simplifyRing(t, 50)).toBe(t)
  })
})

describe('selectTerritories', () => {
  const view = {
    bounds: { s: 0, w: 0, n: 1, e: 1 },
    zoom: 13,
    center: { lat: 0.5, lng: 0.5 },
  }
  it('keeps only territories in the viewport', () => {
    const list = [square(0.5, 0.5), square(5, 5)]
    expect(selectTerritories(list, { view })).toHaveLength(1)
  })
  it('caps the count, own territory first', () => {
    const list = Array.from({ length: 500 }, (_, i) =>
      square(
        0.1 + (i % 50) * 0.01,
        0.1 + Math.floor(i / 50) * 0.01,
        0.001,
        `t${i}`,
        i === 499 ? 'me' : 'o'
      )
    )
    const out = selectTerritories(list, { view, currentUserId: 'me' })
    expect(out).toHaveLength(MAX_VISIBLE_TERRITORIES)
    expect(out.some((t) => t.id === 't499')).toBe(true)
  })
  it('in a run below zoom 14 only the own territory is drawn', () => {
    const list = [
      square(0.5, 0.5, 0.001, 'a', 'me'),
      square(0.6, 0.6, 0.001, 'b', 'x'),
    ]
    const run = selectTerritories(list, {
      view,
      runActive: true,
      currentUserId: 'me',
    })
    expect(run.map((t) => t.id)).toEqual(['a'])
    const near = selectTerritories(list, {
      view: { ...view, zoom: 15 },
      runActive: true,
      currentUserId: 'me',
    })
    expect(near).toHaveLength(2)
  })
  it('skips bad territories instead of throwing', () => {
    const good = square(0.5, 0.5, 0.001, 'good')
    const bad = [
      null,
      undefined,
      { id: 'nopoints', ownerId: 'o' },
      { id: 'empty', ownerId: 'o', points: [] },
      { id: 'two', ownerId: 'o', points: good.points.slice(0, 2) },
      {
        id: 'nan',
        ownerId: 'o',
        points: [...good.points.slice(0, 3), { lat: NaN, lng: 0.5 }],
      },
      { id: 'nullpt', ownerId: 'o', points: [null, ...good.points] },
      { id: 'undef', ownerId: 'o', points: [{}, {}, {}] },
    ]
    let skipped = 0
    for (const v of [view, null]) {
      const out = selectTerritories([...bad, good], {
        view: v,
        onSkip: (n) => {
          skipped = n
        },
      })
      expect(out.map((t) => t.id)).toEqual(['good'])
    }
    expect(skipped).toBe(bad.length)
    expect(selectTerritories(undefined, { view })).toEqual([])
  })
  it('sorts with missing area / NaN centre without throwing', () => {
    const list = Array.from({ length: 350 }, (_, i) => ({
      ...square(
        0.1 + (i % 50) * 0.01,
        0.1 + Math.floor(i / 50) * 0.01,
        0.001,
        `t${i}`
      ),
      area: i % 3 ? undefined : NaN,
    }))
    const out = selectTerritories(list, {
      view: { ...view, center: { lat: NaN, lng: NaN } },
    })
    expect(out).toHaveLength(MAX_VISIBLE_TERRITORIES)
  })
})
