// Motion & Orientation access, REQUIRED to start a run (the heading-up map
// and step / vehicle checks read the motion sensors).
//   iOS (Safari and the app's WebView): a system prompt, which must be
//     started from a tap. Once denied it is not shown again until the user
//     resets it (Settings in the app, site settings in Safari).
//   Android / desktop: no permission exists, so there is nothing to ask.
//
// ensureMotionAccess() -> 'granted' | 'denied' | 'unsupported'
// 'unsupported' means "no prompt exists on this platform": treat as OK.
// Call it synchronously from the tap handler; it never throws.
export function motionAccessNeedsPrompt() {
  return (
    (typeof DeviceMotionEvent !== 'undefined' &&
      typeof DeviceMotionEvent.requestPermission === 'function') ||
    (typeof DeviceOrientationEvent !== 'undefined' &&
      typeof DeviceOrientationEvent.requestPermission === 'function')
  )
}

export async function ensureMotionAccess() {
  if (!motionAccessNeedsPrompt()) return 'unsupported'
  // Both requests are started in the same tick so the tap still counts as the
  // user gesture for each; iOS shows one prompt for the pair.
  const asks = [DeviceMotionEvent, DeviceOrientationEvent]
    .filter((E) => typeof E?.requestPermission === 'function')
    .map((E) =>
      E.requestPermission().then(
        (r) => r === 'granted',
        () => false
      )
    )
  const results = await Promise.all(asks)
  return results.every(Boolean) ? 'granted' : 'denied'
}
