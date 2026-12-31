import { useEffect } from 'react'
import { getHero } from '../api/store'
import { raidHeroMults, setRaidHeroMults } from '../utils/raidHero'

// Keeps the damage estimate's hero bonus in step with the equipped hero.
// `ownedLoaded`: the owned items have answered, so "no hero" is really none.
export function useRaidHeroBonus(heroId, ownedLoaded) {
  useEffect(() => {
    if (!heroId) {
      if (ownedLoaded) setRaidHeroMults(raidHeroMults([]))
      return undefined
    }
    let cancelled = false
    getHero(heroId)
      .then((hero) => {
        if (!cancelled) setRaidHeroMults(raidHeroMults(hero?.abilities))
      })
      // Offline: the last bonus read stays.
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [heroId, ownedLoaded])
}
