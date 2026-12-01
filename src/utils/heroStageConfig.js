// Shop > Heroes stage card: per-hero look + the one shared "feet" anchor.
//
// Every hero's stage.webp (src/assets/heroes/<hero>/stage.webp, 1000x778) is
// the same artwork in a different colour: a glow dome with a platform at the
// bottom. The platform's top surface is centred at PLATFORM_CENTER_Y of the
// image height (measured from the top). The stage card anchors that image to
// its bottom-centre and every hero's FEET land on that one point:
//
//   figure bottom = platform centre - feetMargin * heroHeight + feetOffsetY
//
//  - glow:        the hero's glow colour; tints the card backdrop.
//  - feetMargin:  fraction of the idle frame's height below the feet (the
//                 transparent margin under the boots) - measured from each
//                 hero's idle poster. Same for all heroes within ~1%.
//  - feetOffsetY: manual nudge in px for an image that needs it (+ = down).
export const STAGE_ASPECT = 1000 / 778
export const PLATFORM_CENTER_Y = 0.845

const DEFAULT = { glow: '#8d5bdf', feetMargin: 0.05, feetOffsetY: 0 }

export const HERO_STAGE = Object.freeze({
  blaze: { glow: '#e3592f', feetMargin: 0.052, feetOffsetY: 0 },
  bolt: { glow: '#e08a1e', feetMargin: 0.052, feetOffsetY: 0 },
  comet: { glow: '#0e92f4', feetMargin: 0.052, feetOffsetY: 0 },
  cyclone: { glow: '#dc6825', feetMargin: 0.052, feetOffsetY: 0 },
  nova: { glow: '#8d5bdf', feetMargin: 0.05, feetOffsetY: 0 },
  phantom: { glow: '#05a0ee', feetMargin: 0.029, feetOffsetY: 0 },
  pulse: { glow: '#16b061', feetMargin: 0.05, feetOffsetY: 0 },
})

export function getHeroStageConfig(name) {
  return { ...DEFAULT, ...(HERO_STAGE[String(name || '').toLowerCase()] || {}) }
}

// CSS custom properties for the stage card (see HeroGallery.css).
export function heroStageStyle(name) {
  const c = getHeroStageConfig(name)
  return {
    '--glow': c.glow,
    '--feet-margin': c.feetMargin,
    '--feet-offset': `${c.feetOffsetY}px`,
  }
}
