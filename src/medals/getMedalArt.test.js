import { describe, expect, it } from 'vitest'
import { getMedalArt, sortMedalsDefault } from './getMedalArt'

describe('getMedalArt', () => {
  it('maps place medals by name', () => {
    expect(getMedalArt({ name: 'Season 2 1st Place Medal' }).key).toBe('first')
    expect(getMedalArt({ name: 'Season 2 2nd Place Medal' }).key).toBe('second')
    expect(getMedalArt({ name: 'Season 4 3rd Place Medal' }).key).toBe('third')
  })
  it('season 1 trophy is beta tester, later trophies fall back to the icon', () => {
    expect(getMedalArt({ name: 'Season 1 Trophy', seasonNumber: 1 }).key).toBe(
      'beta_tester'
    )
    expect(
      getMedalArt({ name: 'Season 3 Trophy', seasonNumber: 3 }).key
    ).toBeNull()
  })
  it('prefers seasonAwardRank when present', () => {
    expect(
      getMedalArt({ name: 'Whatever', seasonNumber: 5, seasonAwardRank: 2 }).key
    ).toBe('second')
  })
  it('default order: places first, then trophies, newest season first', () => {
    const l = sortMedalsDefault([
      { storeItem: { name: 'Season 3 Trophy' } },
      { storeItem: { name: 'Season 1 3rd Place Medal' } },
      { storeItem: { name: 'Season 2 1st Place Medal' } },
      { storeItem: { name: 'Season 2 Trophy' } },
    ]).map((m) => m.storeItem.name)
    expect(l).toEqual([
      'Season 2 1st Place Medal',
      'Season 1 3rd Place Medal',
      'Season 3 Trophy',
      'Season 2 Trophy',
    ])
  })
})
