// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { getRaidHeroMults, raidHeroMults, setRaidHeroMults } from './raidHero'
import { createFightEngine } from './raidFightEngine'

const a = (componentType, multiplier) => ({ componentType, multiplier })

beforeEach(() => localStorage.clear())

describe('hero bonus, as the server applies it', () => {
  it('one ability counts in full', () => {
    expect(raidHeroMults([a('BASE_EFFORT', 1.15)])).toEqual({
      heroPaceMult: 1,
      heroBaseEffortMult: 1.15,
    })
  })

  it('the weaker of two counts at half', () => {
    const m = raidHeroMults([a('PACE', 1.04), a('BASE_EFFORT', 1.1)])
    expect(m.heroBaseEffortMult).toBe(1.1)
    expect(m.heroPaceMult).toBeCloseTo(1.02)
    // A stronger ability outside the raid still demotes the raid one.
    expect(
      raidHeroMults([a('AREA', 1.1), a('PACE', 1.04)]).heroPaceMult
    ).toBeCloseTo(1.02)
  })

  it('is remembered for the in-run estimate', () => {
    expect(getRaidHeroMults().heroPaceMult).toBe(1)
    setRaidHeroMults(raidHeroMults([a('PACE', 1.05)]))
    const engine = createFightEngine({
      targetScore: 5000,
      ...getRaidHeroMults(),
    })
    engine.sample({ distance: 5000, movingSeconds: 1800 })
    expect(engine.getView().damage).toBeCloseTo(15 * 1.05 + 10)
  })
})
