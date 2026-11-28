import { BORDER_BY_SLUG } from './manifest'

// The "no animated border" value. Players on it (and every unknown border
// name) get the plain avatar - or, for a store item that carries one, the
// static assetUrl image.
export const DEFAULT_BORDER = 'default-avatar-border'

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

// Slug for any border name: a bundled one, else the default.
export function slugOrDefault(name) {
  return knownSlug(name) || DEFAULT_BORDER
}

export function isAnimatedSlug(slug) {
  return typeof slug === 'string' && BORDER_BY_SLUG.has(slug)
}
