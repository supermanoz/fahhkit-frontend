// THE boss portrait fallback, the one place it is chosen: Phantom's 5th emote
// as the hero screen shows them (Idle, 2, 3, 5, then this; emote4 is hidden -
// utils/emotes.js), the head tilt. `sheet` indexes that emote's own sheet
// files; `head` is the square around the head inside one 163x296 cell, in
// sheet pixels, wide enough to keep it in the ring through the whole tilt.
export const BOSS_FALLBACK = {
  hero: 'phantom',
  emote: 'emote6',
  sheet: 0,
  head: { x: 27, y: 6, w: 136 },
}

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

// background-size that makes the head box exactly fill a square element.
export function headBackgroundSize(sheet, cell, head) {
  return `${((sheet.cols * cell.w) / head.w) * 100}% ${((sheet.rows * cell.h) / head.w) * 100}%`
}

// background-position of frame i, in percent: CSS reads a percentage as
// offset / (image - element), so it holds at any element size.
export function headFramePosition(i, sheet, cell, head) {
  const x = (i % sheet.cols) * cell.w + head.x
  const y = Math.floor(i / sheet.cols) * cell.h + head.y
  const pct = (offset, size) => (offset / (size - head.w)) * 100
  return `${pct(x, sheet.cols * cell.w)}% ${pct(y, sheet.rows * cell.h)}%`
}
