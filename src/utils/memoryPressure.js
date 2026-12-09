// One switch for "this device is short on memory": heavy, decorative layers
// (drifting clouds, mist, the hidden globe, hero sprite animation, the CSS
// ambience filter) check it and degrade or turn off.
//
// It turns ON when
//   * native code reports a memory warning / low-memory trim (iOS
//     didReceiveMemoryWarning, Android onTrimMemory) -> 'fahhkit:memory-warning'
//   * the WebView's render process was killed on the previous run (the next
//     start comes up already degraded, so it does not die the same way)
//   * the device reports <= 2 GB (navigator.deviceMemory)
// and stays on for COOLDOWN_MS (persisted, so it survives the restart), then
// the next launch is back to full quality. <html data-low-memory> mirrors it
// for CSS.
import { useSyncExternalStore } from 'react'
import { logEvent } from './crashLog'

export const MEMORY_WARNING_EVENT = 'fahhkit:memory-warning'
const UNTIL_KEY = 'fahhkit_low_mem_until'
export const COOLDOWN_MS = 30 * 60 * 1000

const listeners = new Set()
let lowUntil = 0

function readPersisted() {
  try {
    return Number(localStorage.getItem(UNTIL_KEY)) || 0
  } catch {
    return 0
  }
}

function apply(on) {
  if (typeof document === 'undefined') return
  if (on) document.documentElement.dataset.lowMemory = '1'
  else delete document.documentElement.dataset.lowMemory
}

export function isLowMemory(now = Date.now()) {
  if (typeof navigator !== 'undefined' && navigator.deviceMemory <= 2) {
    return true
  }
  return lowUntil > now
}

export function markMemoryPressure(source = 'unknown', now = Date.now()) {
  const was = isLowMemory(now)
  lowUntil = now + COOLDOWN_MS
  try {
    localStorage.setItem(UNTIL_KEY, String(lowUntil))
  } catch {
    // not persisted - still degraded for this session
  }
  apply(true)
  logEvent('memory', `pressure from ${source}; degrading heavy layers`)
  if (!was) listeners.forEach((fn) => fn(true))
}

// fn(true) fires once when the device enters low-memory mode.
export function onMemoryPressure(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function useLowMemory() {
  return useSyncExternalStore(
    (cb) => onMemoryPressure(cb),
    () => isLowMemory(),
    () => false
  )
}

export function installMemoryPressure() {
  lowUntil = readPersisted()
  apply(isLowMemory())
  if (typeof window === 'undefined') return
  window.addEventListener(MEMORY_WARNING_EVENT, (e) =>
    markMemoryPressure(e?.detail?.source || 'native')
  )
}
