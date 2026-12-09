// One switch for "this device is short on memory": heavy, decorative layers
// (the hidden globe, the CSS ambience filter, map extras) check it and degrade
// or turn off. Hero sprite animation NEVER checks it - heroes always play.
//
// It turns ON when
//   * native code reports a memory warning / low-memory trim (iOS
//     didReceiveMemoryWarning, Android onTrimMemory) -> 'fahhkit:memory-warning'
//   * the WebView's render process was killed on the previous run (the next
//     start comes up already degraded, so it does not die the same way)
//   * the device is a low-RAM one (devicePerf.js: native isLowRamDevice / < 4 GB,
//     or navigator.deviceMemory under 4)
// and stays on for COOLDOWN_MS (2 min, in memory only - a restart starts at
// full quality). <html data-low-memory> mirrors it
// for CSS.
import { useSyncExternalStore } from 'react'
import { logEvent } from './crashLog'
import { isLowRamDevice } from './devicePerf'

export const MEMORY_WARNING_EVENT = 'fahhkit:memory-warning'
const LEGACY_UNTIL_KEY = 'fahhkit_low_mem_until'
export const COOLDOWN_MS = 2 * 60 * 1000

const listeners = new Set()
let lowUntil = 0

function apply(on) {
  if (typeof document === 'undefined') return
  if (on) document.documentElement.dataset.lowMemory = '1'
  else delete document.documentElement.dataset.lowMemory
}

export function isLowMemory(now = Date.now()) {
  if (isLowRamDevice()) return true
  return lowUntil > now
}

export function markMemoryPressure(source = 'unknown', now = Date.now()) {
  const was = isLowMemory(now)
  lowUntil = now + COOLDOWN_MS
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
  // Not persisted any more: drop the old 30-minute value a previous version
  // saved, so it can't degrade a fresh launch.
  try {
    localStorage.removeItem(LEGACY_UNTIL_KEY)
  } catch {
    // ignore
  }
  lowUntil = 0
  apply(isLowMemory())
  if (typeof window === 'undefined') return
  window.addEventListener(MEMORY_WARNING_EVENT, (e) =>
    markMemoryPressure(e?.detail?.source || 'native')
  )
}
