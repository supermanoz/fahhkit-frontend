import { describe, it, expect } from 'vitest'
import {
  ownerTerritories,
  stepTerritory,
  stepFromRef,
  TERRITORY_CYCLE_CAP,
} from './territoryCycle'

const ring = [
  { lat: 0, lng: 0 },
  { lat: 0, lng: 1 },
  { lat: 1, lng: 1 },
]
const p = (id, area, ownerId = 'u1') => ({ id, area, ownerId, points: ring })

describe('ownerTerritories', () => {
  it('keeps only that owner, largest area first', () => {
    const list = ownerTerritories(
      [p('a', 10), p('b', 30), p('x', 99, 'u2'), p('c', 20)],
      'u1'
    )
    expect(list.map((t) => t.id)).toEqual(['b', 'c', 'a'])
  })
  it('breaks area ties by id and drops duplicates / ring-less parcels', () => {
    const list = ownerTerritories(
      [p('b', 5), p('a', 5), p('a', 5), { ...p('n', 50), points: [] }],
      'u1'
    )
    expect(list.map((t) => t.id)).toEqual(['a', 'b'])
  })
  it('caps the list at 50', () => {
    const many = Array.from({ length: 80 }, (_, i) => p(`t${i}`, i + 1))
    const list = ownerTerritories(many, 'u1')
    expect(list).toHaveLength(TERRITORY_CYCLE_CAP)
    expect(list[0].area).toBe(80) // the largest survive the cap
  })
  it('no owner -> empty', () => {
    expect(ownerTerritories([p('a', 1)], null)).toEqual([])
  })
})

describe('stepTerritory', () => {
  const list = ownerTerritories([p('a', 3), p('b', 2), p('c', 1)], 'u1')
  it('steps forward and back', () => {
    expect(stepTerritory(list, 'a', 1).id).toBe('b')
    expect(stepTerritory(list, 'c', -1).id).toBe('b')
  })
  it('stops at the ends (no wrap)', () => {
    expect(stepTerritory(list, 'a', -1)).toBeNull()
    expect(stepTerritory(list, 'c', 1)).toBeNull()
  })
  it('single territory: nowhere to go', () => {
    const one = ownerTerritories([p('a', 3)], 'u1')
    expect(stepTerritory(one, 'a', 1)).toBeNull()
    expect(stepTerritory(one, 'a', -1)).toBeNull()
  })
  it('unknown current id -> null', () => {
    expect(stepTerritory(list, 'zzz', 1)).toBeNull()
  })
})

describe('stepFromRef (fast taps)', () => {
  const list = ownerTerritories(
    [p('a', 4), p('b', 3), p('c', 2), p('d', 1)],
    'u1'
  )
  it('several taps before a re-render keep advancing from the last one', () => {
    const ref = { current: 'a' }
    expect(stepFromRef(list, ref, 1).id).toBe('b')
    expect(stepFromRef(list, ref, 1).id).toBe('c')
    expect(stepFromRef(list, ref, -1).id).toBe('b')
    expect(ref.current).toBe('b')
  })
  it('extra taps past the end do nothing and leave the position alone', () => {
    const ref = { current: 'c' }
    expect(stepFromRef(list, ref, 1).id).toBe('d')
    expect(stepFromRef(list, ref, 1)).toBeNull()
    expect(stepFromRef(list, ref, 1)).toBeNull()
    expect(ref.current).toBe('d')
  })
})
