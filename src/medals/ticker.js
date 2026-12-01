// One shared clock for every animated medal. A single requestAnimationFrame
// loop runs only while at least one medal is subscribed and the app is in the
// foreground; it writes the frame straight into each element's
// background-position (no React renders, no per-medal timers). All medals on
// screen show the same frame, so they stay in step.
import { isAppActive, onAppActivityChange } from '../utils/appActivity'

const COLS = 6
const ROWS = 4
export const MAX_ANIMATED = 10

const subs = new Map() // el -> {frames, fps}
let rafId = null

const pos = (f) =>
  `${((f % COLS) * 100) / (COLS - 1)}% ${(Math.floor(f / COLS) * 100) / (ROWS - 1)}%`

function tick(now) {
  rafId = null
  if (!subs.size || !isAppActive()) return
  for (const [el, { frames, fps }] of subs) {
    const f = Math.floor((now * fps) / 1000) % frames
    if (el.dataset.mf !== String(f)) {
      el.dataset.mf = String(f)
      el.style.backgroundPosition = pos(f)
    }
  }
  rafId = requestAnimationFrame(tick)
}

function ensureRunning() {
  if (rafId == null && subs.size && isAppActive()) {
    rafId = requestAnimationFrame(tick)
  }
}

onAppActivityChange(() => {
  if (!isAppActive() && rafId != null) {
    cancelAnimationFrame(rafId)
    rafId = null
  } else ensureRunning()
})

/** Returns an unsubscribe fn, or null when too many are already animating. */
export function subscribeMedal(el, { frames = 24, fps = 12 } = {}) {
  if (subs.size >= MAX_ANIMATED && !subs.has(el)) return null
  subs.set(el, { frames, fps })
  ensureRunning()
  return () => {
    subs.delete(el)
    if (!subs.size && rafId != null) {
      cancelAnimationFrame(rafId)
      rafId = null
    }
  }
}
