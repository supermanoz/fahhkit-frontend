// The head inside one 240x295 sheet cell, in sheet pixels.
export const PHANTOM_HEAD = { x: 50, y: 6, w: 140 }
export const FALLBACK_HERO = 'phantom'
export const FALLBACK_EMOTE = 'emote5'

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

// background-position of frame i for a head box scaled by s.
export function headFramePosition(i, cols, cell, head, s) {
  const c = i % cols
  const r = Math.floor(i / cols)
  return `${-(c * cell.w + head.x) * s}px ${-(r * cell.h + head.y) * s}px`
}
