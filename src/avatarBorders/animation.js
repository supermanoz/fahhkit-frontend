import { useEffect, useSyncExternalStore } from 'react'
import { BORDERS } from './manifest'

// ---- the one generated stylesheet ---------------------------------------
// One @keyframes per border (idle loop, plus a full 0..frames-1 intro) and one
// class per border carrying the sheet / still image URLs. Every frame is a
// discrete step (steps(1)) of background-position over a 600% x 400% box, so
// the browser animates it - no per-frame JavaScript. Sprites of the same
// border share one image URL, so one decoded sheet.

const pct = (n) => +n.toFixed(4)

function frameStops(frames) {
  return frames.map((f, k) => {
    const col = f % 6
    const row = Math.floor(f / 6)
    return `${pct((k * 100) / frames.length)}%{background-position:${pct((col * 100) / 5)}% ${pct((row * 100) / 3)}%}`
  })
}
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i)

export const INTRO_SLUGS = new Set(['fire-inferno'])

export function buildBorderCss() {
  const out = []
  for (const b of BORDERS) {
    const s = b.slug
    const idleFrames = range(b.idleStart, b.idleEnd)
    const idleSecs = pct(idleFrames.length / b.fps)
    out.push(
      `@keyframes ab-${s}-idle{${frameStops(idleFrames).join('')}100%{background-position:${pct(((b.idleEnd % 6) * 100) / 5)}% ${pct((Math.floor(b.idleEnd / 6) * 100) / 3)}%}}`
    )
    const dir = b.loop === 'pingpong' ? 'alternate' : 'normal'
    const idleAnim = `ab-${s}-idle ${idleSecs}s steps(1,end) infinite ${dir}`
    out.push(
      `.ab-sheet-${s}{background-image:url("${b.file}");animation:${idleAnim}}`
    )
    out.push(`.ab-still-${s}{background-image:url("${b.still}")}`)
    if (INTRO_SLUGS.has(s)) {
      const all = range(0, b.frames - 1)
      const introSecs = pct(all.length / b.fps)
      out.push(
        `@keyframes ab-${s}-intro{${frameStops(all).join('')}100%{background-position:${pct(((b.frames - 1) % 6) * 20)}% ${pct((Math.floor((b.frames - 1) / 6) * 100) / 3)}%}}`
      )
      // Plays once, then the idle loop takes over after the intro's duration.
      out.push(
        `.ab-sheet-${s}.ab-intro{animation:ab-${s}-intro ${introSecs}s steps(1,end) 1 both,ab-${s}-idle ${idleSecs}s steps(1,end) ${introSecs}s infinite ${dir}}`
      )
    }
  }
  return out.join('\n')
}

let installed = false
export function installBorderStyles() {
  if (installed || typeof document === 'undefined') return
  installed = true
  const el = document.createElement('style')
  el.setAttribute('data-avatar-borders', '')
  el.textContent = buildBorderCss()
  document.head.appendChild(el)
}

// ---- how many borders may animate at once -------------------------------
// About 8 on screen; the rest show their still frame. Slots are handed out
// first-come and passed on in order when one is released.

export const MAX_ANIMATED = 8
const granted = new Set()
const queue = []
const slotListeners = new Set()
const emit = () => slotListeners.forEach((fn) => fn())

function request(id) {
  if (granted.has(id) || queue.includes(id)) return
  if (granted.size < MAX_ANIMATED) granted.add(id)
  else queue.push(id)
  emit()
}
function release(id) {
  const qi = queue.indexOf(id)
  if (qi >= 0) queue.splice(qi, 1)
  if (granted.delete(id)) {
    while (granted.size < MAX_ANIMATED && queue.length) {
      granted.add(queue.shift())
    }
  }
  emit()
}
const subscribeSlots = (fn) => {
  slotListeners.add(fn)
  return () => slotListeners.delete(fn)
}

// True while `id` holds an animation slot. `wanted` false releases it.
export function useAnimationSlot(id, wanted) {
  useEffect(() => {
    if (!wanted) return undefined
    request(id)
    return () => release(id)
  }, [id, wanted])
  return useSyncExternalStore(
    subscribeSlots,
    () => wanted && granted.has(id),
    () => false
  )
}
