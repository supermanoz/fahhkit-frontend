import { BORDER_BY_SLUG } from './manifest'

// No border at all: nothing equipped, nothing known, or an unknown name. The
// plain avatar - or, for a store item that carries one, its static assetUrl.
export const NO_BORDER = 'no-border'

// "Fire Inferno" -> "fire-inferno". Never throws.
export function slugFromName(name) {
  if (typeof name !== 'string') return ''
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

// The slug of one of the 9 bundled borders, or null.
export function knownSlug(nameOrSlug) {
  const slug = slugFromName(nameOrSlug)
  return BORDER_BY_SLUG.has(slug) ? slug : null
}

// Slug for any border name: a bundled animated one, else NO_BORDER.
export function slugOrDefault(name) {
  return knownSlug(name) || NO_BORDER
}

// The backend's seeded freebie ("Default Avatar Border"): never shown in the
// shop and never drawn. Borders are bought and equipped by the player.
export function isDefaultBorderName(name) {
  return typeof name === 'string' && /^default\b/i.test(name.trim())
}

export function isAnimatedSlug(slug) {
  return typeof slug === 'string' && BORDER_BY_SLUG.has(slug)
}
