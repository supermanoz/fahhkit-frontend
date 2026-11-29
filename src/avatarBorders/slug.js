import { BORDER_BY_SLUG } from './manifest'

// The free "Default Avatar Border" item: a bundled static image, shown ONLY
// for a player who has it equipped.
export const DEFAULT_BORDER = 'default-avatar-border'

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

// Slug for any border name: a bundled animated one, the Default Avatar
// Border, else NO_BORDER.
export function slugOrDefault(name) {
  const slug = slugFromName(name)
  if (slug === DEFAULT_BORDER) return DEFAULT_BORDER
  return knownSlug(slug) || NO_BORDER
}

export function isAnimatedSlug(slug) {
  return typeof slug === 'string' && BORDER_BY_SLUG.has(slug)
}
