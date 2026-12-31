// The equipped hero's boss-fight bonus, as the server applies it
// (HeroAbilityServiceImpl.resolveMultiplier): the hero's strongest ability
// counts in full, any other one at half. PACE scales the pace part,
// BASE_EFFORT the distance part.
export const SECONDARY_DAMPING = 0.5
const KEY = 'fahhkit:raid-hero'

export function raidHeroMults(abilities) {
  const list = (Array.isArray(abilities) ? abilities : []).filter((a) =>
    Number.isFinite(Number(a?.multiplier))
  )
  const strength = (a) => Math.abs(Number(a.multiplier) - 1)
  const primary = list.reduce(
    (best, a) => (best && strength(best) >= strength(a) ? best : a),
    null
  )
  const of = (type) => {
    const a = list.find((x) => x.componentType === type)
    if (!a) return 1
    const m = Number(a.multiplier)
    return a === primary ? m : 1 + (m - 1) * SECONDARY_DAMPING
  }
  return { heroPaceMult: of('PACE'), heroBaseEffortMult: of('BASE_EFFORT') }
}

// Remembered on the phone: the fight view and the upload queue read it without
// waiting for the hero to load.
export function setRaidHeroMults(mults) {
  try {
    localStorage.setItem(KEY, JSON.stringify(mults))
  } catch {
    // The estimate is then without the bonus.
  }
}

export function getRaidHeroMults() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY))
    if (v?.heroPaceMult > 0 && v?.heroBaseEffortMult > 0) return v
  } catch {
    // fall through
  }
  return { heroPaceMult: 1, heroBaseEffortMult: 1 }
}
