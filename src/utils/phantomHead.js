// The head inside one 240x295 sheet cell, in sheet pixels.
export const PHANTOM_HEAD = { x: 50, y: 6, w: 140 }
export const FALLBACK_HERO = 'phantom'
export const FALLBACK_EMOTE = 'emote5'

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
