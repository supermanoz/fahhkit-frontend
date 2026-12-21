import { formatDamage } from './raidState'

// Counts a number up / down to each new value (default ~400 ms, ease-out) with
// requestAnimationFrame and writes it straight to the DOM through `write(text)`:
// no React state, nothing per frame but one text write, and only when the
// one-decimal text actually changes. A new value mid-flight starts from where
// the number is NOW. The first value (and reduced motion) is set at once.
export const ROLL_MS = 400

// requestAnimationFrame, or a 16 ms timer where there is none (tests, SSR).
const hasRaf = () => typeof requestAnimationFrame === 'function'
const defaultRaf = (fn) =>
  hasRaf() ? requestAnimationFrame(fn) : setTimeout(fn, 16)
const defaultCancel = (id) =>
  hasRaf() ? cancelAnimationFrame(id) : clearTimeout(id)

export function createNumberRoller({
  write,
  format = formatDamage,
  duration = ROLL_MS,
  instant = false,
  raf = defaultRaf,
  cancel = defaultCancel,
  now = () => Date.now(),
} = {}) {
  let shown = null // the number on screen
  let from = 0
  let to = 0
  let startedAt = 0
  let frame = null
  let lastText = null

  const put = (n) => {
    const text = format(n)
    if (text === lastText) return
    lastText = text
    write(text)
  }
  const stop = () => {
    if (frame != null) cancel(frame)
    frame = null
  }
  function tick() {
    frame = null
    const k = Math.min(1, (now() - startedAt) / duration)
    // ease-out cubic
    const eased = 1 - (1 - k) ** 3
    shown = from + (to - from) * eased
    put(shown)
    if (k < 1) frame = raf(tick)
  }

  return {
    to(value) {
      const v = Number(value)
      if (!Number.isFinite(v)) {
        stop()
        shown = null
        lastText = null
        write(format(value))
        lastText = format(value)
        return
      }
      if (shown == null || instant || v === to) {
        if (v === to && shown != null) return
        stop()
        shown = to = from = v
        put(v)
        return
      }
      stop()
      from = shown
      to = v
      startedAt = now()
      frame = raf(tick)
    },
    stop,
    // For tests / unmount: the value the number is heading to.
    target: () => to,
  }
}
