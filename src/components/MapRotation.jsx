/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import { useMap } from 'react-leaflet'
import { IconCompassNeedle } from './GameIcons'
import { useHeading } from '../hooks/useHeading'
import { installRotationSupport } from '../utils/leafletRotation'
import { isNative } from '../utils/geo'
import { logEvent } from '../utils/crashLog'
import { isMapDebugEnabled } from '../utils/mapDebug'
import { afterZoomSettled, isZooming } from '../utils/mapZoomGate'
import { mapPixelRatio } from '../utils/devicePerf'
import { RECENTER_MAX_MS, RUN_PITCH } from '../game/mapCamera'
import {
  hasSeenRotationHint,
  markRotationHintSeen,
} from '../utils/mapRotationSetting'

// Heading-up map for an active run (Conquer, Training, PvP, Club War: they
// all run through TerritoryMap). The heading itself comes from
// hooks/useHeading (GPS course while moving, phone compass otherwise); this
// file only turns the map.
//
// How it turns the map: the map (.territory-map-tilt, the "rotor") is turned
// with a CSS transform; Leaflet keeps working in its own unrotated space.
// Markers counter-rotate (CSS `rotate: var(--map-counter)`) so the hero,
// flag etc. always stay upright. Taps and drags are un-rotated by
// installRotationSupport. The angle is eased with ONE requestAnimationFrame
// loop that only runs while the map is actually moving (~250 ms per heading
// step); React only hears about rare, bucketed changes, never per frame.
//
// While a run is tracked the rotor is made large enough that its corners never
// show (a circle around the screen, plus the lower-third shift): that is the
// extra tile / canvas cost, and it is only paid during a run.

const ROTOR_STEP_MS = 150 // gap between the staged steps of turning rotation on
const STEP_MS = 250 // one heading step
const MODE_MS = RECENTER_MAX_MS // switching heading-up <-> north-up (never the run start or end)
// Flat = no rotateX at all: even rotateX(0deg) makes the rotor a 3D layer
// (under .territory-map's perspective), and WebKit can then drop the hero sprite.
const PITCH_CSS = RUN_PITCH ? `rotateX(${RUN_PITCH}deg) ` : ''
const REVEAL_MS = 180 // fade-in of the map after the instant reset at the end of a run
const GL_MAX_PIXEL_RATIO = 1.5 // the bigger canvas must not blow memory
const PLAYER_ROW = 2 / 3 // heading-up: player sits this far down the visible map
const norm360 = (d) => ((d % 360) + 360) % 360
const shortArc = (from, to) => ((((to - from) % 360) + 540) % 360) - 180
const easeOut = (p) => 1 - (1 - p) ** 3

function readSheetH(root) {
  const v = parseFloat(getComputedStyle(root).getPropertyValue('--sheet-h'))
  return Number.isFinite(v) ? v : 90
}

const reducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export function MapRotationController({
  rotorRef,
  rootRef,
  glMapRef,
  enabled, // setting on AND a run is being tracked
  following, // the camera is following the player (not free-look)
  headingUp, // true: heading-up, false: follow with north up
  debugRef, // optional: filled with () => snapshot for the debug panel
  onInfo,
}) {
  const map = useMap()
  const st = useRef({
    rot: 0, // unwrapped CSS rotation of the map, degrees
    shiftNow: 0, // current lower-third offset, px
    big: false,
    shift: 0, // offset when heading-up, px
    reported: null,
    shrinkTimer: null,
    raf: 0,
    hinted: false,
    needle: null,
    applied: false, // the first heading of a run has been put on the map
  })
  const [grown, setGrown] = useState(false)
  const enabledRef = useRef(enabled)
  enabledRef.current = enabled
  const followingRef = useRef(following)
  followingRef.current = following
  const headingUpRef = useRef(headingUp)
  headingUpRef.current = headingUp
  const infoRef = useRef(onInfo)
  infoRef.current = onInfo

  // Taps / drags / pinch centre must undo the rotation.
  useEffect(() => {
    if (!rotorRef.current) return undefined
    return installRotationSupport(map, rotorRef.current, L)
  }, [map, rotorRef])

  // Buckets keep React quiet during a turn. "Turned or not" is part of the key
  // so settling back at north always reports (the north indicator hides).
  function report(force = false) {
    const s = st.current
    const turned = Math.abs(shortArc(0, norm360(s.rot))) > 1
    const key = `${Math.round(s.rot / 10)}|${turned}`
    if (!force && s.reported === key) return
    s.reported = key
    infoRef.current?.({ rot: s.rot })
  }

  function write() {
    const s = st.current
    const rotor = rotorRef.current
    const root = rootRef.current
    if (!rotor || !root) return
    // Rotation and shift are frozen for the length of a zoom (and 300 ms
    // after); the latest angle is applied once when the zoom settles.
    if (isZooming()) {
      if (!s.writeWait) {
        s.writeWait = afterZoomSettled(() => {
          s.writeWait = null
          write()
        })
      }
      return
    }
    // Pitch is a constant (RUN_PITCH, 0 = flat) and is never animated.
    rotor.style.transform = `translateY(${s.shiftNow}px) ${PITCH_CSS}rotate(${s.rot}deg)`
    root.style.setProperty('--map-counter', `${-s.rot}deg`)
    if (!s.needle?.isConnected) {
      s.needle = root.querySelector('.territory-map-compass-needle')
    }
    if (s.needle) s.needle.style.rotate = `${s.rot}deg`
    report()
  }

  // Ease the map to (rot, shift) in durMs on one rAF loop; a new target simply
  // restarts the ease from wherever the map is now.
  function animateTo(rot, shift, durMs) {
    const s = st.current
    cancelAnimationFrame(s.raf)
    s.raf = 0
    if (durMs <= 0 || reducedMotion()) {
      s.rot = rot
      s.shiftNow = shift
      write()
      return
    }
    const from = { rot: s.rot, shift: s.shiftNow }
    const t0 = performance.now()
    const step = (now) => {
      const p = Math.min(1, (now - t0) / durMs)
      const e = easeOut(p)
      s.rot = from.rot + (rot - from.rot) * e
      s.shiftNow = from.shift + (shift - from.shift) * e
      write()
      s.raf = p < 1 ? requestAnimationFrame(step) : 0
    }
    s.raf = requestAnimationFrame(step)
  }

  // Size the rotor to cover the screen at ANY angle, centred on the player.
  function growRotor() {
    const rotor = rotorRef.current
    const root = rootRef.current
    if (!rotor || !root) return
    const s = st.current
    const W = root.clientWidth
    const H = root.clientHeight
    if (!W || !H) return
    const visible = Math.max(H - readSheetH(root), H * 0.5)
    s.shift = Math.max(0, Math.round(visible * PLAYER_ROW - H / 2))
    const size = Math.ceil(2 * (Math.hypot(W, H) / 2 + s.shift) + 8)
    rotor.style.setProperty('--rotor-size', `${size}px`)
    if (!s.big) {
      s.big = true
      rotor.classList.add('is-rotor')
    }
    map.invalidateSize({ animate: false })
  }

  // Step 1 of turning the rotation on: the canvases get the lower pixel ratio
  // FIRST (that frees memory), the container is enlarged in a later step
  // (growRotor), so the two GL resizes never land in the same frame.
  function lowerPixelRatio() {
    const s = st.current
    const gl = glMapRef?.current
    if (s.pixelRatio == null && gl?.setPixelRatio) {
      s.pixelRatio = gl.getPixelRatio?.() ?? window.devicePixelRatio
      gl.setPixelRatio(mapPixelRatio(GL_MAX_PIXEL_RATIO))
    }
  }

  function shrinkRotor() {
    const rotor = rotorRef.current
    const s = st.current
    if (!rotor || !s.big) return
    s.big = false
    rotor.classList.remove('is-rotor')
    rotor.style.removeProperty('--rotor-size')
    rotor.style.removeProperty('transform')
    const gl = glMapRef?.current
    if (gl?.setPixelRatio && s.pixelRatio) gl.setPixelRatio(s.pixelRatio)
    s.pixelRatio = null
    map.invalidateSize({ animate: false })
  }

  // North is the nearest whole turn, so a long run never spins backwards.
  const northRot = () => Math.round(st.current.rot / 360) * 360

  function applyHeading(deg, durMs = STEP_MS) {
    const s = st.current
    // The very first heading of a run is a jump, not a turn from north.
    const dur = s.applied ? durMs : 0
    s.applied = true
    animateTo(s.rot + shortArc(norm360(s.rot), norm360(-deg)), s.shift, dur)
    if (!s.hinted && Math.abs(s.rot) > 5 && !hasSeenRotationHint()) {
      s.hinted = true
      markRotationHintSeen()
      infoRef.current?.({ rot: s.rot, hint: true })
    }
  }

  const heading = useHeading({
    active: Boolean(enabled && following && headingUp),
    onHeading: (deg) => applyHeading(deg),
  })

  function resetNow() {
    const s = st.current
    const rotor = rotorRef.current
    cancelAnimationFrame(s.raf)
    s.raf = 0
    cancelAnimationFrame(s.revealRaf)
    if (rotor) {
      rotor.style.transition = 'none'
      rotor.style.opacity = '0'
    }
    s.rot = 0
    s.shiftNow = 0
    s.applied = false
    // Straight onto the node: write() would wait out a zoom in flight.
    const root = rootRef.current
    if (rotor)
      rotor.style.transform = `translateY(0px) ${PITCH_CSS}rotate(0deg)`
    root?.style.setProperty('--map-counter', '0deg')
    if (s.needle) s.needle.style.rotate = '0deg'
    shrinkRotor()
    report(true)
    if (rotor) {
      // Two frames: the reset has painted (hidden) before the fade starts.
      s.revealRaf = requestAnimationFrame(() => {
        s.revealRaf = requestAnimationFrame(() => {
          rotor.style.transition = `opacity ${REVEAL_MS}ms ease-out`
          rotor.style.opacity = '1'
          setTimeout(() => {
            rotor.style.removeProperty('transition')
            rotor.style.removeProperty('opacity')
          }, REVEAL_MS + 40)
        })
      })
    }
  }

  // Run starts / ends.
  useEffect(() => {
    const s = st.current
    clearTimeout(s.shrinkTimer)
    if (enabled) {
      heading.reset() // a new run starts with a clean heading
      st.current.applied = false
      // Staged, never one spike: pixel ratio now, container 150 ms later and
      // not while a zoom is moving, and only then the heading is applied.
      try {
        lowerPixelRatio()
      } catch (err) {
        logEvent('runstart', `pixel ratio step failed: ${err?.message || err}`)
      }
      let cancelStep = () => {}
      const t = setTimeout(() => {
        cancelStep = afterZoomSettled(() => {
          try {
            growRotor()
            report(true)
            logEvent('runstart', 'rotor grown')
          } catch (err) {
            // Stay on the flat, north-up map; the run goes on.
            logEvent('runstart', `rotor failed: ${err?.message || err}`)
          }
          setGrown(true)
        })
      }, ROTOR_STEP_MS)
      return () => {
        clearTimeout(t)
        cancelStep()
      }
    }
    setGrown(false)
    if (!s.big && s.pixelRatio != null) {
      // Turned off before the rotor grew: give the canvases their ratio back.
      glMapRef?.current?.setPixelRatio?.(s.pixelRatio)
      s.pixelRatio = null
    }
    if (s.big) {
      // The run is over: back to north, centred and full size in ONE step
      // (never an animation the player can watch). The map is hidden for
      // that step and faded back in afterwards.
      resetNow()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled])

  // Mode: heading-up turns with the player (shifted to the lower third),
  // follow keeps north up. Free-look (not following) leaves the map as it is.
  useEffect(() => {
    const s = st.current
    if (!enabled || !following || !grown || !s.big) return
    if (headingUp) {
      const h = heading.current()
      if (h !== null) applyHeading(h, MODE_MS)
      else animateTo(s.rot, s.shift, s.applied ? MODE_MS : 0) // wait for the first heading; the shift itself is a jump
    } else {
      animateTo(northRot(), 0, MODE_MS)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, following, headingUp, grown])

  // Keep the cover correct if the screen changes size (rotate device, keyboard).
  useEffect(() => {
    const onResize = () => {
      // Never re-size the map container mid-zoom.
      if (st.current.big) afterZoomSettled(growRotor)
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Debug panel snapshot (read on demand, never per frame).
  useEffect(() => {
    if (!debugRef) return undefined
    debugRef.current = () => ({
      ...heading.debug(),
      mapBearing: norm360(-st.current.rot),
      mode: !enabledRef.current
        ? 'off'
        : !followingRef.current
          ? 'free-look'
          : headingUpRef.current
            ? 'heading-up'
            : 'north-up',
      native: isNative,
      testMode: isMapDebugEnabled(),
    })
    return () => {
      debugRef.current = null
    }
  }, [debugRef, heading])

  useEffect(
    () => () => {
      clearTimeout(st.current.shrinkTimer)
      cancelAnimationFrame(st.current.raf)
      cancelAnimationFrame(st.current.revealRaf)
    },
    []
  )
  return null
}

// Small game-style compass: the needle shows where north is on screen. Only
// there while the map is turned. Display only: tapping it does nothing.
export function MapCompass({ visible, rot = 0 }) {
  if (!visible) return null
  return (
    <div
      className="territory-map-compass"
      role="img"
      aria-label="Compass: north"
      data-testid="map-compass"
    >
      <IconCompassNeedle
        className="territory-map-compass-needle"
        style={{ rotate: `${rot}deg` }}
      />
    </div>
  )
}

// One-time tip, shown once ever (see mapRotationSetting).
export function RotationHint({ onDone }) {
  useEffect(() => {
    const t = setTimeout(onDone, 6500)
    return () => clearTimeout(t)
  }, [onDone])
  return (
    <div
      className="territory-map-rotation-hint"
      role="status"
      data-testid="map-rotation-hint"
    >
      Map turns the way you face.
    </div>
  )
}
