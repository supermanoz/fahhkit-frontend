// "Is the map mid-zoom?" - one answer for every part of the app that would
// otherwise move the camera, repaint overlays or write storage while the GL
// canvas is being rescaled. TerritoryMap's ZoomGate feeds it from Leaflet's
// zoomstart / zoomend; a zoom counts as over SETTLE_MS after zoomend (Leaflet
// can chain another animation straight after, and tiles are still landing).
export const ZOOM_SETTLE_MS = 300
// If zoomend never fires (interrupted gesture, destroyed map) the gate must not
// stay shut: force endZoom() this long after beginZoom().
export const ZOOM_FAILSAFE_MS = 1000

let zooming = false
let timer = null
let failsafe = null
const settledListeners = new Set()

export function isZooming() {
  return zooming
}

export function beginZoom() {
  zooming = true
  clearTimeout(timer)
  timer = null
  clearTimeout(failsafe)
  failsafe = setTimeout(() => {
    failsafe = null
    if (zooming) endZoom()
  }, ZOOM_FAILSAFE_MS)
}

export function endZoom() {
  clearTimeout(failsafe)
  failsafe = null
  clearTimeout(timer)
  timer = setTimeout(() => {
    timer = null
    zooming = false
    // Copy: a listener may unsubscribe (or subscribe) while we iterate.
    ;[...settledListeners].forEach((fn) => {
      try {
        fn()
      } catch {
        // one listener must not stop the rest
      }
    })
  }, ZOOM_SETTLE_MS)
}

// fn() runs after every zoom settles. Returns the unsubscribe.
export function onZoomSettled(fn) {
  settledListeners.add(fn)
  return () => settledListeners.delete(fn)
}

// Run fn now, or once after the current zoom settles.
export function afterZoomSettled(fn) {
  if (!zooming) {
    fn()
    return () => {}
  }
  const off = onZoomSettled(() => {
    off()
    fn()
  })
  return off
}

export function resetZoomGate() {
  clearTimeout(failsafe)
  failsafe = null
  clearTimeout(timer)
  timer = null
  zooming = false
  settledListeners.clear()
}

// At most one call to fn per `ms`, always on an animation frame, always with
// the LATEST arguments (trailing). cancel() drops a pending call.
export function throttleFrame(fn, ms = 1000) {
  let last = -Infinity
  let timeoutId = null
  let rafId = null
  let pending = null
  const run = () => {
    rafId = null
    last = performance.now()
    const args = pending
    pending = null
    if (args) fn(...args)
  }
  const call = (...args) => {
    pending = args
    if (timeoutId !== null || rafId !== null) return
    const wait = Math.max(0, last + ms - performance.now())
    if (wait === 0) {
      rafId = requestAnimationFrame(run)
    } else {
      timeoutId = setTimeout(() => {
        timeoutId = null
        rafId = requestAnimationFrame(run)
      }, wait)
    }
  }
  call.cancel = () => {
    clearTimeout(timeoutId)
    if (rafId !== null) cancelAnimationFrame(rafId)
    timeoutId = null
    rafId = null
    pending = null
  }
  return call
}
