import { SPARKLE_PHASES, cloudLayerId, sparkleLayerId } from './zoneFogLayers'
import { FILL_LAYERS, LOOP_S, fillLayerId } from './cloudFill'

// The slow life of the clouds, with no per-frame animation loop: a ~10 Hz timer
// sets icon-translate on the three cloud layers (a slow drift) and, every half
// second, the twinkle opacity of the sparkle layers. MapLibre repaints only
// when a value changes.
//
//  - the cloud FILL drifts right, one grid spacing per 20 s loop (below); the
//    static edge bank only bobs. Old note: drift loops, one per depth; each
//    cloud layer moves as a whole, sideways with a slight rise and fall
//  - amplitudes are defined in METRES on the ground and turned into pixels at
//    the current zoom (capped): never more than the clearance from the rim
//  - prefers-reduced-motion: nothing moves
//  - paused while the map is moving or zooming (movestart..moveend) and while
//    the page is hidden or the app is in the background; time only advances
//    while running, so it resumes where it was

export const TICK_MS = 100
export const SPARKLE_EVERY_TICKS = 5
// Amplitudes are METRES on the ground, turned into px at the current zoom and
// capped, so a cloud can never drift further than the clearance it was given in
// cloudField.js (front bank 80 m from the rim, the rest well over a km).
export const MOTION_LOOPS = [
  { group: 'm', periodS: 100, meters: 150, maxPx: 3, dir: 1 },
  { group: 'f', periodS: 120, meters: 50, maxPx: 2, dir: -1 },
  // low-zoom fixed-size tiers: a couple of screen px, inside their 8 px gap
  { group: 'p0', periodS: 100, meters: Infinity, maxPx: 2, dir: 1 },
  { group: 'p1', periodS: 110, meters: Infinity, maxPx: 2, dir: -1 },
]
const METERS_PER_PX_AT_Z0 = 78271.517 // widest (equator), MapLibre 512px tiles
const r2 = (x) => Math.round(x * 20) / 20

export function amplitudePx(loop, zoom) {
  return Math.min(loop.maxPx, loop.meters / (METERS_PER_PX_AT_Z0 / 2 ** zoom))
}

export function motionOffset(loop, t, zoom) {
  const amp = amplitudePx(loop, zoom)
  const a = (2 * Math.PI * t) / loop.periodS
  return [r2(loop.dir * amp * Math.sin(a)), r2(-amp * 0.35 * Math.sin(a * 0.5))]
}

// The fill drifts RIGHT, linearly, by exactly one grid spacing per LOOP_S
// seconds and then wraps to 0. Its grid repeats every spacing (cloudFill.js), so
// the wrap is seamless. Web Mercator: one degree of longitude is
// 512 * 2^zoom / 360 px at any latitude, so the px value only depends on zoom
// (recomputed every tick, hence correct right after a zoom ends).
// Layer speeds come from their spacings: back 0.5x, mid 0.75x, front 1x.
export const lngDegToPx = (deg, zoom) => (deg * 512 * 2 ** zoom) / 360
export function fillOffsetPx(spacingDeg, t, zoom) {
  const phase = (t % LOOP_S) / LOOP_S
  return [Math.round(lngDegToPx(spacingDeg, zoom) * phase * 10) / 10, 0]
}

export function sparkleOpacity(ph, t) {
  const s = Math.sin((2 * Math.PI * (t / 4 + ph / 2)) % (2 * Math.PI))
  return Math.round((0.1 + 0.85 * Math.max(0, s) ** 3) * 100) / 100
}

export const prefersReducedMotion = () =>
  Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)

export function createCloudMotion(
  glMap,
  {
    fill = null,
    isReduced = prefersReducedMotion,
    isHidden = () => globalThis.document?.hidden === true,
    setTimer = (fn, ms) => globalThis.setInterval(fn, ms),
    clearTimer = (id) => globalThis.clearInterval(id),
  } = {}
) {
  let t = 0
  let n = 0
  let moving = false
  let timer = null

  const tick = () => {
    if (moving || isHidden() || isReduced()) return
    t += TICK_MS / 1000
    n += 1
    const zoom = glMap.getZoom?.() ?? 10
    // The clouds only show from zoom 7; skip the work (and the repaints)
    // while they are out of range.
    if (zoom < 7) return
    for (const loop of MOTION_LOOPS) {
      const id = cloudLayerId(loop.group)
      if (glMap.getLayer(id)) {
        glMap.setPaintProperty(
          id,
          'icon-translate',
          motionOffset(loop, t, zoom)
        )
      }
    }
    const spacing = fill?.getSpacingDeg()
    if (spacing) {
      for (const L of FILL_LAYERS) {
        const id = fillLayerId(L.key)
        if (glMap.getLayer(id) && spacing[L.key]) {
          glMap.setPaintProperty(
            id,
            'icon-translate',
            fillOffsetPx(spacing[L.key], t, zoom)
          )
        }
      }
    }
    if (zoom < 9 || n % SPARKLE_EVERY_TICKS !== 0) return
    for (const ph of SPARKLE_PHASES) {
      const id = sparkleLayerId(ph)
      if (glMap.getLayer(id)) {
        glMap.setPaintProperty(id, 'icon-opacity', sparkleOpacity(ph, t))
      }
    }
  }
  const onStart = () => {
    moving = true
  }
  const onEnd = () => {
    moving = false
  }

  return {
    start() {
      if (timer !== null || isReduced()) return
      glMap.on('movestart', onStart)
      glMap.on('moveend', onEnd)
      timer = setTimer(tick, TICK_MS)
    },
    tick,
    stop() {
      if (timer === null) return
      clearTimer(timer)
      timer = null
      glMap.off('movestart', onStart)
      glMap.off('moveend', onEnd)
    },
    get running() {
      return timer !== null
    },
  }
}
