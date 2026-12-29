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

describe('getMedalArt trophies', () => {
  it.each([
    ['Season 1 Trophy', 1],
    ['Season 3 Trophy', 3],
    ['Season Trophy', null],
  ])('%s uses the beta tester art', (name, season) => {
    const art = getMedalArt({ name, seasonNumber: season })
    expect(art.key).toBe('beta_tester')
    expect(art.season).toBe(season)
  })
  it('captions a trophy with no season as just "Trophy"', () => {
    const art = getMedalArt({ name: 'Season Trophy', seasonNumber: null })
    expect(art.caption).toBe('Trophy')
    expect(art.howEarned).toBe('Awarded for running at least once in a season.')
  })
  it('leaves place medals unchanged', () => {
    const art = getMedalArt({ name: 'Season 2 1st Place Medal' })
    expect(art.key).toBe('first')
    expect(art.caption).toBe('Season 2 · 1st')
  })
  it('gives an unknown item no art', () => {
    expect(getMedalArt({ name: 'Neon Border' }).key).toBeNull()
  })
})
