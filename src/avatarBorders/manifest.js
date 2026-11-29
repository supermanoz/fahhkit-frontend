// Animated avatar borders. The design hand-off's manifest.json is the single
// source of truth (frame size, ring geometry, fps, loop...); this module only
// adds the bundled image URLs, so nothing is hard-coded per border here.
//
//   src/assets/avatar-borders/manifest.json
//   src/assets/avatar-borders/sheets/<slug>.webp        sprite sheets
//   src/assets/avatar-borders/stills/<slug>-still.webp  single-frame images
//
// Matched to store items by name only (see slug.js) - the backend has no
// animation data.

import manifest from '../assets/avatar-borders/manifest.json'
import defaultBorderUrl from '../assets/avatar-borders/stills/default-avatar-border.png'

const sheetUrls = import.meta.glob('../assets/avatar-borders/sheets/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
})
const stillUrls = import.meta.glob('../assets/avatar-borders/stills/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
})

const urlOf = (group, dir, file) =>
  group[`../assets/avatar-borders/${dir}/${file}`]

/**
 * @typedef {Object} BorderSpec
 * @property {string} name        Store item name, e.g. "Fire Inferno".
 * @property {string} slug        Lower-case hyphenated name.
 * @property {string} file        Sprite sheet URL (bundled).
 * @property {string} still       Still image URL (bundled).
 * @property {number} cols
 * @property {number} rows
 * @property {number} frames
 * @property {number} frameSize   Frame edge in px (differs per border).
 * @property {number} fps
 * @property {number} centerX     Ring centre inside a frame, px.
 * @property {number} centerY
 * @property {number} outerRadius Ring outer radius inside a frame, px.
 * @property {number} holeRadius  Inner (avatar) radius inside a frame, px; 0 for overlays.
 * @property {number} idleStart   First frame of the idle loop.
 * @property {number} idleEnd     Last frame of the idle loop.
 * @property {'loop'|'pingpong'} loop
 * @property {number} stillFrame  Frame the still image was cut from.
 * @property {boolean} overlay    True for Snow Fall (no ring).
 */

/** @type {BorderSpec[]} */
export const BORDERS = manifest.map((b) => ({
  ...b,
  file: urlOf(sheetUrls, 'sheets', b.file),
  still: urlOf(stillUrls, 'stills', b.still),
}))

/**
 * The "Default Avatar Border" (the free one): one 640px image, not a sheet.
 * Same geometry fields as a ring, so it is sized by its inner radius too. Its
 * decorations stick out past the ring and are never clipped.
 * @type {Pick<BorderSpec,'slug'|'still'|'frameSize'|'centerX'|'centerY'|'holeRadius'|'outerRadius'|'overlay'>}
 */
export const DEFAULT_BORDER_SPEC = {
  slug: 'default-avatar-border',
  still: defaultBorderUrl,
  frameSize: 640,
  centerX: 320,
  centerY: 320,
  holeRadius: 184,
  outerRadius: 320,
  overlay: false,
}

/** Rings: the hole sits this much inside the avatar's edge, so the art tucks over the picture's rim. */
export const HOLE_FIT = 0.97

/** Overlays (Snow Fall, no ring): outer radius sits this much past the avatar's edge. */
export const FIT = 1.18

/** Snow Fall has no ring: it is clipped to a circle this much bigger than the avatar. */
export const OVERLAY_CLIP = 1.12

export const BORDER_BY_SLUG = new Map(BORDERS.map((b) => [b.slug, b]))
