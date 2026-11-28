// Animated avatar borders: one entry per bundled sprite sheet (converted from
// the design hand-off's manifest.json). Sheets are 6 columns x 4 rows of
// 192px frames; `file` is the sheet URL and `still` a single-frame image.
// Matched to store items by name only (see borderSlug.js) - the backend has no
// animation data.

import fire_inferno_sheet from '../assets/avatar-borders/fire-inferno.webp'
import fire_inferno_still from '../assets/avatar-borders/fire-inferno-still.webp'
import thunder_lord_sheet from '../assets/avatar-borders/thunder-lord.webp'
import thunder_lord_still from '../assets/avatar-borders/thunder-lord-still.webp'
import phantom_aura_sheet from '../assets/avatar-borders/phantom-aura.webp'
import phantom_aura_still from '../assets/avatar-borders/phantom-aura-still.webp'
import solar_shine_sheet from '../assets/avatar-borders/solar-shine.webp'
import solar_shine_still from '../assets/avatar-borders/solar-shine-still.webp'
import cyclone_flow_sheet from '../assets/avatar-borders/cyclone-flow.webp'
import cyclone_flow_still from '../assets/avatar-borders/cyclone-flow-still.webp'
import conqueror_banner_sheet from '../assets/avatar-borders/conqueror-banner.webp'
import conqueror_banner_still from '../assets/avatar-borders/conqueror-banner-still.webp'
import seasonal_bloom_sheet from '../assets/avatar-borders/seasonal-bloom.webp'
import seasonal_bloom_still from '../assets/avatar-borders/seasonal-bloom-still.webp'
import celestial_fall_sheet from '../assets/avatar-borders/celestial-fall.webp'
import celestial_fall_still from '../assets/avatar-borders/celestial-fall-still.webp'
import snow_fall_sheet from '../assets/avatar-borders/snow-fall.webp'
import snow_fall_still from '../assets/avatar-borders/snow-fall-still.webp'

/**
 * @typedef {Object} BorderSpec
 * @property {string} name        Store item name, e.g. "Fire Inferno".
 * @property {string} slug        Lower-case hyphenated name.
 * @property {string} file        Sprite sheet URL (bundled).
 * @property {string} still       Still image URL (bundled).
 * @property {number} cols
 * @property {number} rows
 * @property {number} frames
 * @property {number} frameSize   Frame edge in px.
 * @property {number} fps
 * @property {number} centerX     Ring centre inside a frame, px.
 * @property {number} centerY
 * @property {number} outerRadius Ring outer radius inside a frame, px.
 * @property {number} idleStart   First frame of the idle loop.
 * @property {number} idleEnd     Last frame of the idle loop.
 * @property {'loop'|'pingpong'} loop
 * @property {number} stillFrame  Frame the reduced-motion/still image shows.
 * @property {boolean} overlay    True for Snow Fall (no ring).
 * @property {number} [fit]       Optional per-border override of FIT.
 */

/** @type {BorderSpec[]} */
export const BORDERS = [
  {
    name: 'Fire Inferno',
    slug: 'fire-inferno',
    file: fire_inferno_sheet,
    still: fire_inferno_still,
    cols: 6,
    rows: 4,
    frames: 24,
    frameSize: 192,
    fps: 12,
    centerX: 99.0,
    centerY: 104.0,
    outerRadius: 89.3,
    idleStart: 16,
    idleEnd: 23,
    loop: 'pingpong',
    stillFrame: 16,
    overlay: false,
  },
  {
    name: 'Thunder Lord',
    slug: 'thunder-lord',
    file: thunder_lord_sheet,
    still: thunder_lord_still,
    cols: 6,
    rows: 4,
    frames: 24,
    frameSize: 192,
    fps: 12,
    centerX: 95.5,
    centerY: 98.0,
    outerRadius: 89.7,
    idleStart: 0,
    idleEnd: 23,
    loop: 'loop',
    stillFrame: 15,
    overlay: false,
  },
  {
    name: 'Phantom Aura',
    slug: 'phantom-aura',
    file: phantom_aura_sheet,
    still: phantom_aura_still,
    cols: 6,
    rows: 4,
    frames: 24,
    frameSize: 192,
    fps: 12,
    centerX: 88.9,
    centerY: 103.4,
    outerRadius: 93.0,
    idleStart: 0,
    idleEnd: 23,
    loop: 'loop',
    stillFrame: 14,
    overlay: false,
  },
  {
    name: 'Solar Shine',
    slug: 'solar-shine',
    file: solar_shine_sheet,
    still: solar_shine_still,
    cols: 6,
    rows: 4,
    frames: 24,
    frameSize: 192,
    fps: 12,
    centerX: 93.5,
    centerY: 95.8,
    outerRadius: 89.2,
    idleStart: 0,
    idleEnd: 23,
    loop: 'loop',
    stillFrame: 14,
    overlay: false,
  },
  {
    name: 'Cyclone Flow',
    slug: 'cyclone-flow',
    file: cyclone_flow_sheet,
    still: cyclone_flow_still,
    cols: 6,
    rows: 4,
    frames: 24,
    frameSize: 192,
    fps: 12,
    centerX: 99.4,
    centerY: 97.4,
    outerRadius: 88.3,
    idleStart: 0,
    idleEnd: 23,
    loop: 'pingpong',
    stillFrame: 15,
    overlay: false,
  },
  {
    name: 'Conqueror Banner',
    slug: 'conqueror-banner',
    file: conqueror_banner_sheet,
    still: conqueror_banner_still,
    cols: 6,
    rows: 4,
    frames: 24,
    frameSize: 192,
    fps: 12,
    centerX: 96.0,
    centerY: 107.8,
    outerRadius: 91.6,
    idleStart: 0,
    idleEnd: 23,
    loop: 'loop',
    stillFrame: 15,
    overlay: false,
  },
  {
    name: 'Seasonal Bloom',
    slug: 'seasonal-bloom',
    file: seasonal_bloom_sheet,
    still: seasonal_bloom_still,
    cols: 6,
    rows: 4,
    frames: 24,
    frameSize: 192,
    fps: 12,
    centerX: 97.9,
    centerY: 102.6,
    outerRadius: 90.1,
    idleStart: 0,
    idleEnd: 23,
    loop: 'pingpong',
    stillFrame: 10,
    overlay: false,
  },
  {
    name: 'Celestial Fall',
    slug: 'celestial-fall',
    file: celestial_fall_sheet,
    still: celestial_fall_still,
    cols: 6,
    rows: 4,
    frames: 24,
    frameSize: 192,
    fps: 12,
    centerX: 103.1,
    centerY: 111.9,
    outerRadius: 83.0,
    idleStart: 0,
    idleEnd: 23,
    loop: 'loop',
    stillFrame: 14,
    overlay: false,
  },
  {
    name: 'Snow Fall',
    slug: 'snow-fall',
    file: snow_fall_sheet,
    still: snow_fall_still,
    cols: 6,
    rows: 4,
    frames: 24,
    frameSize: 192,
    fps: 12,
    centerX: 96.0,
    centerY: 96.0,
    outerRadius: 88.4,
    idleStart: 0,
    idleEnd: 23,
    loop: 'pingpong',
    stillFrame: 0,
    overlay: true,
  },
]

/** Fit constant: the ring's outer edge sits this much past the avatar's edge. */
export const FIT = 1.18

/** Snow Fall has no ring: it is clipped to a circle this much bigger than the avatar. */
export const OVERLAY_CLIP = 1.12

export const BORDER_BY_SLUG = new Map(BORDERS.map((b) => [b.slug, b]))
