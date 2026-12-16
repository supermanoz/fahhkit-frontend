import podiumDefault from '../assets/podiums/podium-default.webp'
import podiumBlaze from '../assets/podiums/podium-blaze.webp'
import podiumPhantom from '../assets/podiums/podium-phantom.webp'

// Which podium image each hero stands on (Shop > Heroes, and the Me / player
// profile screens - all through components/HeroPodium.jsx).
//
// To give a new hero its own podium: drop the PNG in src/assets/podiums/,
// import it above and add ONE line to PODIUM_BY_HERO below. Keys are the hero
// name (lowercase) or the hero id (as a string); anything not listed uses
// podium-default.
//
// All podium images share the same 1199x1312 canvas, and the platform's top
// surface sits at the same spot in each (see PODIUM_FEET below), so the hero
// anchor is one shared constant, not per-image.
export const PODIUM_ASPECT = 1199 / 1312

export const PODIUM_BY_HERO = Object.freeze({
  blaze: podiumBlaze,
  phantom: podiumPhantom,
})

export const DEFAULT_PODIUM = podiumDefault

// Where the hero's feet land, as a fraction of the container, and how tall the
// hero is relative to the container height.
export const PODIUM_FEET = Object.freeze({ x: 0.5, y: 0.72 })
export const PODIUM_HERO_HEIGHT = 0.52

// `hero` is a hero object ({ name, id }) or just the hero's name.
export function getHeroPodium(hero) {
  const name = typeof hero === 'string' ? hero : hero?.name
  const id = typeof hero === 'string' ? undefined : hero?.id
  const byName =
    PODIUM_BY_HERO[
      String(name || '')
        .trim()
        .toLowerCase()
    ]
  const byId = PODIUM_BY_HERO[String(id ?? '')]
  return byName || byId || DEFAULT_PODIUM
}
