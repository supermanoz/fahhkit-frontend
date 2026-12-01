// Phone compass for the heading-up map. Reads the web orientation events,
// which both Capacitor WebViews and mobile browsers give:
//   iOS:     `deviceorientation` carries webkitCompassHeading (clockwise from
//            magnetic north) and webkitCompassAccuracy (degrees of error, <0
//            = uncalibrated). Needs the Motion & Orientation permission
//            (requestCompassPermission, from a tap on web iOS).
//   Android: `deviceorientationabsolute` (alpha/beta/gamma against north).
// Both are MAGNETIC north: no web API gives true north (see the notes in
// useHeading.js).

const RAD = Math.PI / 180
export const wrap360 = (d) => ((d % 360) + 360) % 360

// Rotation of the screen against the phone's natural orientation, degrees.
export function screenAngle() {
  if (typeof window === 'undefined') return 0
  const a = window.screen?.orientation?.angle
  if (Number.isFinite(a)) return a
  return Number.isFinite(window.orientation) ? window.orientation : 0
}

// The way the PLAYER faces, from one orientation event:
//   * phone upright (the usual way to hold it while navigating): the
//     direction its back points; the same in portrait and landscape
//   * phone roughly flat: the direction the screen's top edge points,
//     corrected for screen rotation
// Returns { deg, accuracyDeg|null } or null when the event has no usable
// reading.
export function compassFromEvent(e, angle = screenAngle()) {
  if (!e) return null
  const ios = typeof e.webkitCompassHeading === 'number'
  if (!ios && !(e.absolute === true && typeof e.alpha === 'number')) return null
  const beta = (Number.isFinite(e.beta) ? e.beta : 0) * RAD
  const gamma = (Number.isFinite(e.gamma) ? e.gamma : 0) * RAD

  let accuracyDeg = null
  let top // heading of the screen's top edge (device frame)
  let back = null // heading of the back, when the phone is not flat
  if (ios) {
    if (e.webkitCompassAccuracy != null && e.webkitCompassAccuracy < 0)
      return null
    if (Number.isFinite(e.webkitCompassAccuracy))
      accuracyDeg = e.webkitCompassAccuracy
    top = back = e.webkitCompassHeading
  } else {
    const alpha = e.alpha * RAD
    const cA = Math.cos(alpha)
    const sA = Math.sin(alpha)
    const cB = Math.cos(beta)
    const sB = Math.sin(beta)
    const cG = Math.cos(gamma)
    const sG = Math.sin(gamma)
    top = Math.atan2(-sA * cB, cA * cB) / RAD
    const vx = -cA * sG - sA * sB * cG
    const vy = -sA * sG + cA * sB * cG
    back = Math.atan2(vx, vy) / RAD
  }
  // How far the back is from pointing at the ground / sky: ~0 = flat.
  const upright = Math.sqrt(
    Math.max(0, 1 - (Math.cos(beta) * Math.cos(gamma)) ** 2)
  )
  const deg = upright >= 0.5 ? back : top + angle
  if (!Number.isFinite(deg)) return null
  return { deg: wrap360(deg), accuracyDeg }
}

// iOS web asks for Motion & Orientation from a tap. Resolves 'granted',
// 'denied' or 'unsupported' (no prompt needed, or no sensor): never throws.
export async function requestCompassPermission() {
  try {
    const Ev =
      typeof DeviceOrientationEvent === 'undefined'
        ? null
        : DeviceOrientationEvent
    if (Ev && typeof Ev.requestPermission === 'function') {
      return (await Ev.requestPermission()) === 'granted' ? 'granted' : 'denied'
    }
  } catch {
    return 'denied'
  }
  return 'unsupported'
}

// cb({ deg, accuracyDeg, t }). Returns an unsubscribe function.
export function subscribeCompass(cb) {
  if (typeof window === 'undefined') return () => {}
  const onEvent = (e) => {
    const r = compassFromEvent(e)
    if (r) cb({ ...r, t: Date.now() })
  }
  window.addEventListener('deviceorientationabsolute', onEvent)
  window.addEventListener('deviceorientation', onEvent)
  return () => {
    window.removeEventListener('deviceorientationabsolute', onEvent)
    window.removeEventListener('deviceorientation', onEvent)
  }
}
