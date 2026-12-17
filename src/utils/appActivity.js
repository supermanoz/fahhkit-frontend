// Single source of truth for "is the app actually being used right now":
// false while the tab/WebView is hidden (visibilitychange) or the native app is
// backgrounded (Capacitor appStateChange - the WebView doesn't always fire
// visibilitychange there). Everything that polls, animates or samples sensors
// consults this instead of running blind in the background, which is what
// keeps the phone from heating up.
//
// It also mirrors the state onto <html data-app-hidden> so CSS can pause every
// animation at once (see index.css).
import { App as CapacitorApp } from '@capacitor/app'
import { isNative } from './geo'
import { logEvent } from './crashLog'
import { isZooming, endZoom } from './mapZoomGate'

let active = typeof document === 'undefined' ? true : !document.hidden
const listeners = new Set()
let hiddenAt = Date.now()

function set(next) {
  if (next === active) return
  active = next
  if (!next) hiddenAt = Date.now()
  logEvent(
    'app',
    next
      ? `resume from background (away ${Math.round((Date.now() - hiddenAt) / 1000)}s)`
      : 'background'
  )
  if (typeof document !== 'undefined') {
    if (active) delete document.documentElement.dataset.appHidden
    else document.documentElement.dataset.appHidden = '1'
  }
  // A zoom interrupted by the background never gets its zoomend: release it.
  if (active && isZooming()) endZoom()
  listeners.forEach((fn) => fn(active))
  if (active) restartLoopingCssAnimations()
}

// WKWebView / Android WebView can leave CSS animations frozen on one frame
// after a background (the hero "sticks"). Cancel + play every infinite one so
// its timeline restarts cleanly; one-shot animations are left alone (they'd
// replay their entrance). Runs a frame later, after data-app-hidden is gone.
function restartLoopingCssAnimations() {
  if (typeof document === 'undefined' || !document.getAnimations) return
  requestAnimationFrame(() => {
    try {
      for (const anim of document.getAnimations()) {
        const iterations = anim.effect?.getComputedTiming?.().iterations
        if (
          anim.constructor?.name === 'CSSAnimation' &&
          iterations === Infinity
        ) {
          anim.cancel()
          anim.play()
        }
      }
    } catch {
      // best effort - never break the resume path
    }
  })
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => set(!document.hidden))
  if (isNative) {
    CapacitorApp.addListener('appStateChange', (state) =>
      set(Boolean(state.isActive))
    ).catch(() => {})
  }
  if (!active) document.documentElement.dataset.appHidden = '1'
}

export function isAppActive() {
  return active
}

// Returns an unsubscribe function. fn(active: boolean).
export function onAppActivityChange(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
