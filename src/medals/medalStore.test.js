import { describe, expect, it } from 'vitest'
import { computeShown } from './medalStore'

const own = (id, name) => ({ storeItem: { id, name, category: 'MEDAL' } })
const owned = [
  own(1, 'Season 1 Trophy'),
  own(2, 'Season 1 3rd Place Medal'),
  own(3, 'Season 2 Trophy'),
  own(4, 'Season 2 2nd Place Medal'),
  own(5, 'Season 3 1st Place Medal'),
]
const ids = (list) => list.map((o) => o.storeItem.id)

describe('computeShown', () => {
  it('shows the top 3 in default order when nothing is saved', () => {
    expect(ids(computeShown(owned, []))).toEqual([5, 4, 2])
  })
  it('keeps a saved showcase of 5, in its saved order', () => {
    expect(ids(computeShown(owned, [1, 2, 3, 4, 5]))).toEqual([1, 2, 3, 4, 5])
  })
  it('shows both when only 2 are owned', () => {
    expect(ids(computeShown(owned.slice(0, 2), []))).toEqual([2, 1])
  })
})

describe('computeShown default awards', () => {
  it('leaves out items that are not season awards', () => {
    const list = [own(9, 'Founder Badge'), own(1, 'Season 1 Trophy')]
    expect(ids(computeShown(list, []))).toEqual([1])
  })
})
