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

const DURATION_MS = 1600
const OUTLINE_END = 0.4 // outline finishes tracing at 40% of the run
const HEX_START = 0.28
const HEX_SPREAD = 0.42 // start offset between the nearest and farthest cell
const HEX_FADE = 0.2 // how long one wave takes to fade in
const OVERLAY_FADE_FROM = 0.88 // overlay fades out over the last 12%
const WAVES = 16

const clamp01 = (v) => Math.min(1, Math.max(0, v))
const easeInOut = (t) => 0.5 - Math.cos(Math.PI * t) / 2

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

    // Hex waves first (underneath), outline on top.
    const waves = Array.from({ length: WAVES }, () => [])
    for (const cell of buildHexCells(points, holes, origin)) {
      waves[Math.min(WAVES - 1, Math.floor(cell.d * WAVES))].push(
        ...cell.polygons
      )
    }
    const waveEls = []
    waves.forEach((polys, i) => {
      if (!polys.length) return
      const layer = L.polygon(polys, {
        ...common,
        weight: 1,
        opacity: 0.85,
        fillColor: color,
        fillOpacity: 0.2,
        className: 'territory-reveal-hex',
      }).addTo(map)
      layers.push(layer)
      waveEls.push({ el: layer.getElement(), start: i / (WAVES - 1) })
    })

    const outline = L.polygon(latlngs, {
      ...common,
      weight: 4,
      opacity: 1,
      fill: false,
      className: 'territory-reveal-outline',
    }).addTo(map)
    layers.push(outline)
    const outlineEl = outline.getElement()
    outlineEl?.setAttribute('pathLength', '1')
    if (outlineEl) outlineEl.style.strokeDasharray = '1 1'

    // Start hidden before the first paint.
    if (outlineEl) outlineEl.style.strokeDashoffset = '1'
    for (const w of waveEls) if (w.el) w.el.style.opacity = '0'

    const t0 = performance.now()
    function tick(now) {
      if (cancelled) return
      const t = clamp01((now - t0) / DURATION_MS)
      const overlay =
        1 - clamp01((t - OVERLAY_FADE_FROM) / (1 - OVERLAY_FADE_FROM))
      if (outlineEl) {
        outlineEl.style.strokeDashoffset = String(
          1 - easeInOut(clamp01(t / OUTLINE_END))
        )
        outlineEl.style.opacity = String(overlay)
      }
      for (const w of waveEls) {
        if (!w.el) continue
        const begin = HEX_START + HEX_SPREAD * w.start
        w.el.style.opacity = String(clamp01((t - begin) / HEX_FADE) * overlay)
      }
      if (t < 1) frame = requestAnimationFrame(tick)
      else onDone?.()
    }
    frame = requestAnimationFrame(tick)

    return () => {
      cancelled = true
      cancelAnimationFrame(frame)
      for (const layer of layers) {
        try {
          layer.remove()
        } catch {
          /* map already torn down */
        }
      }
    }
    // Runs once per mounted tap: the parent re-keys this component on every
    // tap (that is what restarts it for the same territory), and `onDone` is a
    // fresh arrow every render - re-running on it would restart the animation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map])

  return null
}
