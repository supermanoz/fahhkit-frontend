import { describe, expect, it } from 'vitest'
import { rowsForTapped, rowTitleLabel } from './territoryHistory'

const ring = [
  { lat: 1, lng: 1 },
  { lat: 1, lng: 2 },
  { lat: 2, lng: 2 },
]
const mk = (id, area) => ({
  id,
  areaSqMeters: area,
  outline: [
    [0, 0],
    [0, 1],
    [1, 1],
  ],
  isCurrent: true,
  occurredAt: null,
})

describe('rowsForTapped', () => {
  it('puts the tapped parcel first as the only current row', () => {
    const out = rowsForTapped([mk('a', 10), mk('b', 20)], {
      ids: ['b'],
      area: 20,
      points: ring,
    })
    expect(out.map((r) => r.id)).toEqual(['b', 'a'])
    expect(rowTitleLabel(out[0])).toBe('Current territory')
    expect(rowTitleLabel(out[1])).toBe('Previous territory')
    expect(out[0].areaSqMeters).toBe(20)
    expect(out[0].outline[0]).toEqual([1, 1])
  })
  it('single territory: one row', () => {
    const out = rowsForTapped([mk('a', 10)], {
      ids: ['a'],
      area: 10,
      points: ring,
    })
    expect(out).toHaveLength(1)
  })
  it('missing tapped data hides the current row', () => {
    const out = rowsForTapped([mk('a', 10)], {
      ids: ['b'],
      area: null,
      points: ring,
    })
    expect(out.map((r) => r.id)).toEqual(['a'])
    expect(rowTitleLabel(out[0])).toBe('Previous territory')
  })
})
