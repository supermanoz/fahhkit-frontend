/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useEffect } from 'react'
import { useMap } from 'react-leaflet'
import L from 'leaflet'
import { buildRevealCells } from '../utils/territoryHexReveal'
import { sinceTap as sinceTapMs } from '../utils/focusTiming'
import { logEvent } from '../utils/crashLog'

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

const DURATION_MS = 1700
const OUTLINE_END = 0.38 // outline finishes tracing at 40% of the run
const HEX_START = 0.28
const HEX_SPREAD = 0.42 // start offset between the nearest and farthest cell
const HEX_FADE = 0.2 // how long one wave takes to fade in
const OVERLAY_FADE_FROM = 0.88 // overlay fades out over the last 12%
const WAVES = 16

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
  polygons,
  color,
  origin,
  onDone,
}) {
  const map = useMap()

  useEffect(() => {
    if (!points || points.length < 3 || prefersReducedMotion()) {
      onDone?.()
      return
    }

    // Outline of EVERY piece (one ring each), not only the first.
    const latlngs = (polygons?.length ? polygons.map((q) => q.outer) : [points])
      .filter((r) => r?.length >= 3)
      .map((r) => r.map((p) => [p.lat, p.lng]))
    const common = { interactive: false, color, lineJoin: 'round' }
    const layers = []
    let frame = 0
    let cancelled = false

    function start() {
      if (cancelled) return
      const mountedAt = performance.now()
      // "Neon" without an SVG filter (a blur per frame is slow on Android
      // WebViews): a wide faint stroke under a thin bright one reads as a glow.
      const { glow, core } = neonColors(color)

      // 1. COMPUTE EVERYTHING FIRST (cached per geometry), before any layer is
      // added and before the clock exists: the animation timeline starts at
      // the first painted frame, so a slow build can't eat the 1.7 s and make
      // the reveal jump to its end state.
      const pieces = polygons?.length ? polygons : [{ outer: points, holes }]
      let built = { cells: [], failed: [], perPiece: [], ms: 0, cached: false }
      try {
        built = buildRevealCells(pieces, origin)
      } catch (error) {
        // Not swallowed: logged, and every piece falls back to a plain fill.
        built.failed = pieces.map((_, piece) => ({ piece, error }))
      }
      for (const f of built.failed) {
        const msg = `hex build failed piece=${f.piece}: ${f.error?.message || f.error}`
        logEvent('focus', msg)
        console.error('[focus]', msg, f.error)
      }
      // A piece with no cells (failed, or too small for any) still plays: a
      // plain fill of that piece fades in with the first wave.
      const plain = pieces.filter(
        (_, i) => built.failed.some((f) => f.piece === i) || !built.perPiece[i]
      )
      const waves = Array.from({ length: WAVES }, () => [])
      for (const cell of built.cells)
        waves[Math.min(WAVES - 1, Math.floor(cell.d * WAVES))].push(
          ...cell.polygons
        )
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
        for (const [lyr, st] of [
          [halo, start],
          [layer, start],
        ]) {
          layers.push(lyr)
          const el = lyr.getElement()
          if (el) el.style.opacity = '0'
          waveEls.push({ el, start: st })
        }
      })
      if (plain.length) {
        const layer = L.polygon(
          plain.map((pc) => [
            pc.outer.map((p) => [p.lat, p.lng]),
            ...(pc.holes || []).map((h) => h.map((p) => [p.lat, p.lng])),
          ]),
          {
            ...common,
            color: core,
            weight: 1,
            opacity: 0.6,
            fillColor: color,
            fillOpacity: 0.25,
            className: 'territory-reveal-hex',
          }
        ).addTo(map)
        layers.push(layer)
        const el = layer.getElement()
        if (el) el.style.opacity = '0'
        waveEls.push({ el, start: 0 })
      }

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
      const readyAt = performance.now()

      // 2. THE CLOCK STARTS AT THE FIRST FRAME (t0 = that frame's timestamp).
      let t0 = null
      function tick(now) {
        if (cancelled) return
        if (t0 === null) {
          t0 = now
          const sinceTap = sinceTapMs()
          // A second rAF runs after the first frame has been painted.
          requestAnimationFrame(() => {
            const parts = [
              `reveal first frame painted +${Math.round(performance.now() - mountedAt)}ms after mount`,
              sinceTap === null ? null : `+${sinceTapMs()}ms after tap`,
              `hexBuild=${built.ms.toFixed(1)}ms${built.cached ? '(cached)' : ''}`,
              `layers=${(readyAt - mountedAt - built.ms).toFixed(1)}ms`,
              `pieces=${pieces.length} cells/piece=${built.perPiece.join('+') || 0}`,
              `plainFill=${plain.length} failed=${built.failed.length}`,
            ].filter(Boolean)
            logEvent('focus', parts.join(' '))
          })
        }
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
          logEvent(
            'focus',
            `reveal end after ${Math.round(now - t0)}ms (timeline)`
          )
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

    // Starts at once, even mid-fly: the layers are lat/lng-anchored, so they
    // stay glued to the territory while the camera moves (waiting for the fly
    // and the tiles made the reveal feel late).
    start()
    return cleanup
    // Runs once per mounted tap: the parent re-keys this component on every
    // tap (that is what restarts it for the same territory), and `onDone` is a
    // fresh arrow every render - re-running on it would restart the animation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map])

  return null
}
