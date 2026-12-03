/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useEffect } from 'react'
import { useMap } from 'react-leaflet'
import L from 'leaflet'
import { buildHexCells } from '../utils/territoryHexReveal'

// Territory reveal: the tapped territory's outline traces around the polygon,
// then a hex grid fades in cell by cell, spreading out from the tap point, and
// the whole overlay fades away onto the normal territory fill underneath.
//
// Frame work is DOM-only (no React state, no Leaflet geometry updates): the
// outline and the hex "waves" are real Leaflet paths drawn ONCE, and a
// requestAnimationFrame loop only writes style on those few <path> elements.
// The hex cells are grouped into WAVES paths by distance from the tap, so a
// 300-cell territory is ~16 elements, not 300.
//
// The outline uses SVG pathLength="1", so its dash progress is a 0..1 fraction
// that stays correct when the map re-renders at a new zoom mid-animation (the
// map flies to the tapped territory right after the tap).

const DURATION_MS = 1800
const OUTLINE_END = 0.38 // outline finishes tracing at 40% of the run
const HEX_START = 0.28
const HEX_SPREAD = 0.42 // start offset between the nearest and farthest cell
const HEX_FADE = 0.2 // how long one wave takes to fade in
const OVERLAY_FADE_FROM = 0.88 // overlay fades out over the last 12%
const WAVES = 16
const MOVE_WAIT_MS = 1200 // longest wait for a camera fly to end
const TILE_WAIT_MS = 350 // longest wait for basemap tiles after it

const clamp01 = (v) => Math.min(1, Math.max(0, v))
const easeInOut = (t) => 0.5 - Math.cos(Math.PI * t) / 2

// Neon: the owner's hue, pushed bright and saturated (glow + line), with a
// near-white core so a thin line still reads as lit. Owner colours are earthy
// and dark; the fill keeps the plain owner colour.
function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex).trim())
  if (!m) return [255, 255, 255]
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1]
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))
}
function toHex(rgb) {
  return `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`
}
function rgbToHsl([r, g, b]) {
  r /= 255
  g /= 255
  b /= 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  if (!d) return [0, 0, l]
  const s = d / (1 - Math.abs(2 * l - 1))
  const h =
    max === r
      ? ((g - b) / d) % 6
      : max === g
        ? (b - r) / d + 2
        : (r - g) / d + 4
  return [(h * 60 + 360) % 360, s, l]
}
function hslToRgb([h, s, l]) {
  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = l - c / 2
  const [r, g, b] =
    h < 60
      ? [c, x, 0]
      : h < 120
        ? [x, c, 0]
        : h < 180
          ? [0, c, x]
          : h < 240
            ? [0, x, c]
            : h < 300
              ? [x, 0, c]
              : [c, 0, x]
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255]
}
function neonColors(color) {
  const [h, s] = rgbToHsl(hexToRgb(color))
  const glow = toHex(hslToRgb([h, Math.max(0.85, s), 0.6]))
  const core = toHex(hexToRgb(glow).map((v) => v + (255 - v) * 0.55))
  return { glow, core }
}

function prefersReducedMotion() {
  return Boolean(
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  )
}

// color: the owner colour (outline, hex lines and fill share it). origin is
// the tapped {lat, lng}; the grid spreads from it (centroid when outside).
export default function TerritoryReveal({
  points,
  holes,
  color,
  origin,
  onDone,
  glMapRef = null,
}) {
  const map = useMap()

  useEffect(() => {
    if (!points || points.length < 3 || prefersReducedMotion()) {
      onDone?.()
      return
    }

    const latlngs = points.map((p) => [p.lat, p.lng])
    const common = { interactive: false, color, lineJoin: 'round' }
    const layers = []
    let frame = 0
    let cancelled = false

    let started = false
    function start() {
      // idle + its timeout fallback can both land: only ever start once
      if (cancelled || started) return
      started = true
      // Hex waves first (underneath), outline on top.
      const waves = Array.from({ length: WAVES }, () => [])
      for (const cell of buildHexCells(points, holes, origin)) {
        waves[Math.min(WAVES - 1, Math.floor(cell.d * WAVES))].push(
          ...cell.polygons
        )
      }
      // "Neon" without an SVG filter (a blur per frame is slow on Android
      // WebViews): a wide faint stroke under a thin bright one reads as a glow.
      const { glow, core } = neonColors(color)
      const waveEls = []
      waves.forEach((polys, i) => {
        if (!polys.length) return
        const start = i / (WAVES - 1)
        const halo = L.polygon(polys, {
          ...common,
          color: glow,
          weight: 5,
          opacity: 0.22,
          fill: false,
          className: 'territory-reveal-glow',
        }).addTo(map)
        const layer = L.polygon(polys, {
          ...common,
          color: core,
          weight: 1.2,
          opacity: 0.95,
          fillColor: color,
          fillOpacity: 0.2,
          className: 'territory-reveal-hex',
        }).addTo(map)
        layers.push(halo, layer)
        waveEls.push(
          { el: halo.getElement(), start },
          { el: layer.getElement(), start }
        )
      })

      // Outline: two glow strokes + a bright core, all drawn on together.
      const outlineEls = []
      for (const [weight, opacity, stroke, className] of [
        [16, 0.14, glow, 'territory-reveal-glow'],
        [8, 0.3, glow, 'territory-reveal-glow'],
        [2.5, 1, core, 'territory-reveal-outline'],
      ]) {
        const path = L.polygon(latlngs, {
          ...common,
          color: stroke,
          weight,
          opacity,
          fill: false,
          className,
        }).addTo(map)
        layers.push(path)
        const el = path.getElement()
        if (el) {
          el.setAttribute('pathLength', '1')
          // Start hidden before the first paint.
          el.style.strokeDasharray = '1 1'
          el.style.strokeDashoffset = '1'
          outlineEls.push({ el, base: opacity })
        }
      }
      for (const w of waveEls) if (w.el) w.el.style.opacity = '0'

      const t0 = performance.now()
      function tick(now) {
        if (cancelled) return
        const t = clamp01((now - t0) / DURATION_MS)
        const overlay =
          1 - clamp01((t - OVERLAY_FADE_FROM) / (1 - OVERLAY_FADE_FROM))
        // Write only what changed: most waves are idle (not started yet, or
        // fully faded in) on any given frame, and a style write on a path that
        // spans the whole screen costs a repaint.
        const drawn = (1 - easeInOut(clamp01(t / OUTLINE_END))).toFixed(4)
        const ov = overlay.toFixed(3)
        for (const o of outlineEls) {
          if (o.dash !== drawn) o.el.style.strokeDashoffset = o.dash = drawn
          if (o.op !== ov) o.el.style.opacity = o.op = ov
        }
        for (const w of waveEls) {
          if (!w.el) continue
          const begin = HEX_START + HEX_SPREAD * w.start
          const v = (clamp01((t - begin) / HEX_FADE) * overlay).toFixed(3)
          if (w.op !== v) w.el.style.opacity = w.op = v
        }
        if (t < 1) frame = requestAnimationFrame(tick)
        else {
          // Finished: drop the layers now - a parent that keeps this mounted
          // (the territory view) must not be left holding invisible paths.
          cleanup()
          onDone?.()
        }
      }
      frame = requestAnimationFrame(tick)
    }

    function cleanup() {
      cancelled = true
      cancelAnimationFrame(frame)
      for (const layer of layers) {
        try {
          layer.remove()
        } catch {
          /* map already torn down */
        }
      }
      layers.length = 0
    }

    // Don't animate while the camera is still flying or the basemap is still
    // blank: the hex build and the two GL redraws would land on the same
    // frames (the stutter), and the reveal would play over nothing. Wait for
    // the move to end and the tiles to load - each wait is capped, so a slow
    // network can delay the reveal but never lose it.
    let moving = false
    const timers = new Set()
    const later = (fn, ms) => {
      const id = setTimeout(() => {
        timers.delete(id)
        fn()
      }, ms)
      timers.add(id)
    }
    let settled = false
    const gl = glMapRef?.current ?? null
    let offIdle = () => {}
    function whenTilesReady() {
      if (cancelled || settled) return
      settled = true
      // two frames: the GL canvas re-syncs to the new camera on the next one
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (cancelled) return
          if (!gl || gl.loaded?.() !== false) return start()
          const go = () => {
            offIdle()
            start()
          }
          gl.once('idle', go)
          offIdle = () => gl.off('idle', go)
          later(go, TILE_WAIT_MS)
        })
      )
    }
    const onMoveStart = () => {
      moving = true
    }
    const onMoveEnd = () => {
      if (moving) {
        moving = false
        whenTilesReady()
      }
    }
    map.on('movestart zoomstart', onMoveStart)
    map.on('moveend zoomend', onMoveEnd)
    // The fly (if any) is kicked off by sibling effects in this same commit:
    // give it a moment to start before deciding there is nothing to wait for.
    later(() => {
      if (!moving) whenTilesReady()
    }, 80)
    later(whenTilesReady, MOVE_WAIT_MS)

    const stopCleanup = cleanup
    return () => {
      map.off('movestart zoomstart', onMoveStart)
      map.off('moveend zoomend', onMoveEnd)
      timers.forEach(clearTimeout)
      offIdle()
      stopCleanup()
    }
    // Runs once per mounted tap: the parent re-keys this component on every
    // tap (that is what restarts it for the same territory), and `onDone` is a
    // fresh arrow every render - re-running on it would restart the animation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map])

  return null
}
