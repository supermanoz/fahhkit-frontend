// Season medal sprites. The hand-off manifest is the single source of truth
// (frame grid, fps); this module only adds the image URLs.
//
//   src/assets/medals/manifest.json
//   src/assets/medals/sheets/<slug>.webp   animated sheets (lazy-loaded)
//   src/assets/medals/posters/<slug>.png   single frame for static spots
//
// The PNG sheets live in assets-src/medals and are never bundled.

import manifest from '../assets/medals/manifest.json'

const posterUrls = import.meta.glob('../assets/medals/posters/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
})
// Not eager: a sheet's URL (and so the download) is only resolved when a
// medal actually animates.
const sheetLoaders = import.meta.glob('../assets/medals/sheets/*.webp', {
  query: '?url',
  import: 'default',
})

/** @type {Map<string, object>} keyed by manifest key: beta_tester|first|second|third */
export const MEDAL_SPRITES = new Map(
  manifest.map((m) => [
    m.key,
    {
      ...m,
      poster: posterUrls[`../assets/medals/posters/${m.poster}`],
      loadSheet: sheetLoaders[`../assets/medals/sheets/${m.sheet}`],
    },
  ])
)
