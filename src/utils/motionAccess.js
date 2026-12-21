// Motion & Orientation access, REQUIRED to start a run (the heading-up map
// and step / vehicle checks read the motion sensors).
//   iOS (Safari and the app's WebView): a system prompt, which must be
//     started from a tap, in the same tick (the activation window is short).
//     Once denied it is not shown again until the user resets it (Settings in
//     the app, site settings in Safari).
//   Android / desktop: no permission exists, so there is nothing to ask.
//
// beginMotionAccess() -> { result: Promise<Result>, cancel() }
//   'granted'     events were seen, or every requestPermission() said granted
//   'denied'      a request explicitly said 'denied' and no events arrived
//   'unknown'     a request threw (e.g. lost tap), or nothing settled in time
//   'unsupported' no prompt exists on this platform: treat as OK
// Call it synchronously from the tap handler; it never throws. It asks for
// the permission AND silently listens for real sensor events in parallel, so
// a user who already allowed motion never sees a popup. "granted" is
// remembered for the page session until the events stop arriving.

export const MOTION_SILENT_MS = 1500
export const MOTION_SETTLE_TIMEOUT_MS = 20000

let grantedThisSession = false

export function isMotionGranted() {
  return grantedThisSession
}

// Called by anything that sees a real sensor event.
export function noteMotionEvent() {
  grantedThisSession = true
}

export function resetMotionAccess() {
  grantedThisSession = false
}

export function motionAccessNeedsPrompt() {
  return (
    (typeof DeviceMotionEvent !== 'undefined' &&
      typeof DeviceMotionEvent.requestPermission === 'function') ||
    (typeof DeviceOrientationEvent !== 'undefined' &&
      typeof DeviceOrientationEvent.requestPermission === 'function')
  )
}

const EVENTS = ['deviceorientation', 'devicemotion']

export function beginMotionAccess() {
  if (!motionAccessNeedsPrompt()) {
    return { result: Promise.resolve('unsupported'), cancel() {} }
  }

  const startedAt = Date.now()
  let eventsSeen = false
  let finished = false
  let timers = []
  let resolveResult
  const result = new Promise((r) => {
    resolveResult = r
  })

  const onEvent = () => {
    eventsSeen = true
    noteMotionEvent()
    finish('granted')
  }
  const cleanup = () => {
    timers.forEach(clearTimeout)
    timers = []
    if (typeof window !== 'undefined') {
      EVENTS.forEach((n) => window.removeEventListener(n, onEvent))
    }
  }
  function finish(value) {
    if (finished) return
    finished = true
    cleanup()
    resolveResult(value)
  }

  // Already granted earlier this session: no prompt, but verify in the
  // background that events still flow; if they don't, forget the grant so the
  // next run start asks again.
  const cached = grantedThisSession

  if (typeof window !== 'undefined') {
    EVENTS.forEach((n) => window.addEventListener(n, onEvent))
  }

  if (cached) {
    resolveResult('granted')
    finished = true
    // Keep listening a moment longer just to validate the cache.
    const stale = setTimeout(() => {
      if (!eventsSeen) grantedThisSession = false
      cleanup()
    }, MOTION_SILENT_MS)
    timers.push(stale)
    return { result, cancel: cleanup }
  }

  // Same tick as the tap: ask for both types right now.
  const asks = [DeviceMotionEvent, DeviceOrientationEvent]
    .filter((E) => typeof E?.requestPermission === 'function')
    .map((E) => {
      try {
        return Promise.resolve(E.requestPermission()).then(
          (r) => (r === 'granted' ? 'granted' : 'denied'),
          () => 'rejected'
        )
      } catch {
        return Promise.resolve('rejected')
      }
    })

  Promise.all(asks).then((outcomes) => {
    if (finished) return
    const verdict = outcomes.includes('denied')
      ? 'denied'
      : outcomes.includes('rejected')
        ? 'unknown'
        : 'granted'
    if (verdict === 'granted') {
      noteMotionEvent()
      finish('granted')
      return
    }
    // Give the silent listener the rest of its window before judging.
    const wait = Math.max(0, startedAt + MOTION_SILENT_MS - Date.now())
    timers.push(
      setTimeout(() => finish(eventsSeen ? 'granted' : verdict), wait)
    )
  })

  timers.push(
    setTimeout(
      () => finish(eventsSeen ? 'granted' : 'unknown'),
      MOTION_SETTLE_TIMEOUT_MS
    )
  )

  return {
    result,
    cancel() {
      finish('unknown')
    },
  }
}
