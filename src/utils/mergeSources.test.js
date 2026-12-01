import { describe, expect, it } from 'vitest'
import { mergeTouchingParcels } from './territoryGame'

const ring = (pts) => pts.map(([lng, lat]) => ({ lat, lng }))

describe('mergeTouchingParcels source ids', () => {
  it('keeps a concave parcel as its own source (vertex average outside)', () => {
    // "C" shape: vertex average falls in the notch, outside the polygon.
    const c = {
      id: 'c',
      area: 10,
      points: ring([
        [0, 0],
        [10, 0],
        [10, 1],
        [1, 1],
        [1, 9],
        [10, 9],
        [10, 10],
        [0, 10],
        [0, 0],
      ]),
    }
    const far = {
      id: 'far',
      area: 1,
      points: ring([
        [50, 50],
        [51, 50],
        [51, 51],
        [50, 51],
        [50, 50],
      ]),
    }
    const merged = mergeTouchingParcels([c, far])
    const ids = merged.map((m) => m.sourceIds)
    expect(ids).toContainEqual(['c'])
    expect(ids).toContainEqual(['far'])
  })
})

describe('mergeTouchingParcels does not fuse', () => {
  it('keeps touching parcels as separate shapes with their own scores', () => {
    const sq = (x) => ({
      id: `p${x}`,
      area: 5,
      currentScore: 100 + x,
      points: ring([
        [x, 0],
        [x + 1, 0],
        [x + 1, 1],
        [x, 1],
        [x, 0],
      ]),
    })
    const out = mergeTouchingParcels([sq(0), sq(1)])
    expect(out).toHaveLength(2)
    expect(out.map((m) => m.sourceIds)).toEqual([['p0'], ['p1']])
    expect(out.map((m) => m.currentScore)).toEqual([100, 101])
  })
})
