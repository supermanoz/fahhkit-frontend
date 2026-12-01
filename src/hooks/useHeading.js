import { useEffect, useRef } from 'react'
import {
  TEST_HEADING_OVERRIDES,
  createHeadingFusion,
} from '../utils/headingFusion'
import { gpsFeedStats, subscribeFixes } from '../utils/gpsFeed'
import {
  requestCompassPermission,
  subscribeCompass,
} from '../utils/compassHeading'
import { isAppActive, onAppActivityChange } from '../utils/appActivity'
import { isMapDebugEnabled } from '../utils/mapDebug'
import { visibleInterval } from '../utils/visibleInterval'

// The one place that turns sensors into "which way the player faces" for the
// heading-up map (used by every run mode through TerritoryMap).
//
//   useHeading({ active, onHeading }) -> { current(), debug(), reset() }
//
// onHeading(degClockwiseFromNorth) is called at most ~12 times a second and
// only when the heading moved past the dead zone. Nothing is listened to
// unless `active` (a tracked run in heading-up mode), and the compass is
// detached while the app is in the background or the screen is locked.
//
// GPS tracking is untouched: this only subscribes to the raw fixes the
// tracker already publishes (utils/gpsFeed).
//
// Magnetic vs true north: the web / WebView orientation APIs only report
// magnetic north. The few degrees of declination are not corrected here; it
// would need a small native plugin (CLHeading.trueHeading on iOS,
// GeomagneticField on Android).
const COMPASS_MIN_INTERVAL_MS = 80 // sensors fire ~60 Hz; ~12 Hz is plenty

export function useHeading({ active, onHeading }) {
  // One fusion for the hook's life: switching heading-up off and on again
  // (free-look, north-up) keeps what it knows. reset() starts a new run.
  const fusionRef = useRef(null)
  if (!fusionRef.current) {
    fusionRef.current = createHeadingFusion(
      isMapDebugEnabled() ? TEST_HEADING_OVERRIDES : {}
    )
  }
  const cbRef = useRef(onHeading)
  cbRef.current = onHeading
  const api = useRef({
    current: () => fusionRef.current.current(),
    debug: () => fusionRef.current.debug(),
    reset: () => fusionRef.current.reset(),
  }).current

  useEffect(() => {
    if (!active) return undefined
    const fusion = fusionRef.current
    const emit = () => {
      const deg = fusion.poll(Date.now())
      if (deg !== null) cbRef.current?.(deg)
    }

    // Start from the latest fix so toggling heading-up mid-run is not blind.
    // Fixes are timed by ARRIVAL (the device clock), so the 2-3 s switching
    // timers and the compass samples share one clock whatever timestamp the
    // GPS chip put on the fix.
    const last = gpsFeedStats().last
    if (last && Date.now() - last.t < 4000) {
      fusion.pushFix({ ...last, t: Date.now() })
    }
    const offFixes = subscribeFixes((fix) => {
      fusion.pushFix({ ...fix, t: Date.now() })
      emit()
    })

    // Compass: only while the app is visible. A denied / missing sensor just
    // means no events: the fusion then holds the last heading while stopped.
    let offCompass = null
    let lastCompassAt = 0
    const attach = () => {
      if (offCompass) return
      requestCompassPermission().catch(() => {})
      offCompass = subscribeCompass(({ deg, accuracyDeg, t }) => {
        if (t - lastCompassAt < COMPASS_MIN_INTERVAL_MS) return
        lastCompassAt = t
        fusion.pushCompass(deg, accuracyDeg, t)
        emit()
      })
    }
    const detach = () => {
      offCompass?.()
      offCompass = null
    }
    if (isAppActive()) attach()
    const offActivity = onAppActivityChange((on) => (on ? attach() : detach()))

    // Hysteresis timers need a clock even when no sensor event arrives.
    const stopClock = visibleInterval(emit, 500, 'heading')

    return () => {
      offFixes()
      offActivity()
      stopClock()
      detach()
    }
  }, [active])

  return api
}
