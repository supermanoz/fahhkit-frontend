import { describe, expect, it, vi } from 'vitest'
import {
  MOTION_LOOPS,
  amplitudePx,
  SPARKLE_EVERY_TICKS,
  TICK_MS,
  createCloudMotion,
  motionOffset,
  sparkleOpacity,
} from './cloudMotion'

function fakeGl() {
  const handlers = {}
  const layers = new Set(
    ['p0', 'p1', 'm', 'f'].map((g) => `territory-zone-cloud-${g}`)
  )
  layers.add('territory-zone-sparkle-0')
  layers.add('territory-zone-sparkle-1')
  return {
    handlers,
    setPaintProperty: vi.fn(),
    getZoom: () => 10,
    getLayer: (id) => (layers.has(id) ? { id } : undefined),
    on: (e, fn) => (handlers[e] = fn),
    off: (e) => delete handlers[e],
  }
}
const harness = (opts = {}) => {
  const gl = fakeGl()
  let fn = null
  const m = createCloudMotion(gl, {
    isReduced: () => false,
    isHidden: () => false,
    setTimer: (f) => ((fn = f), 1),
    clearTimer: vi.fn(),
    ...opts,
  })
  return { gl, m, fire: () => fn?.() }
}

describe('cloud motion', () => {
  it('every depth drifts (icon-translate); sparkles twinkle on every 5th tick', () => {
    const { gl, m, fire } = harness()
    m.start()
    fire()
    const ids = gl.setPaintProperty.mock.calls.map((c) => c[0])
    expect(ids).toEqual([
      'territory-zone-cloud-m',
      'territory-zone-cloud-f',
      'territory-zone-cloud-p0',
      'territory-zone-cloud-p1',
    ])
    for (const c of gl.setPaintProperty.mock.calls) {
      expect(c[1]).toBe('icon-translate')
    }
    for (let i = 0; i < SPARKLE_EVERY_TICKS - 1; i++) fire()
    expect(
      gl.setPaintProperty.mock.calls.some(
        (c) => c[0] === 'territory-zone-sparkle-1'
      )
    ).toBe(true)
  })

  it('runs at about 10 fps; the static bank bobs on 100-120 s loops', () => {
    expect(1000 / TICK_MS).toBeCloseTo(10, 0)
    expect(MOTION_LOOPS.map((l) => l.periodS).sort((x, y) => x - y)).toEqual([
      100, 100, 110, 120,
    ])
    const loop = MOTION_LOOPS[0]
    expect(motionOffset(loop, 0, 10)[0]).toBe(0)
    expect(motionOffset(loop, loop.periodS, 10)[0]).toBeCloseTo(0, 1) // back where it began
    expect(sparkleOpacity(0, 3)).toBeGreaterThanOrEqual(0.1)
    expect(sparkleOpacity(0, 3)).toBeLessThanOrEqual(0.95)
  })

  it('amplitude is metres on the ground: never more than the clearance, at any zoom', () => {
    for (const loop of MOTION_LOOPS.filter((l) => l.meters !== Infinity)) {
      for (let z = 8; z <= 14; z += 0.5) {
        const px = amplitudePx(loop, z)
        expect(px * (78271.517 / 2 ** z)).toBeLessThanOrEqual(
          loop.meters + 1e-6
        )
        expect(px).toBeLessThanOrEqual(loop.maxPx)
      }
    }
    // the front bank (80 m gap) drifts well inside its gap
    expect(MOTION_LOOPS.find((l) => l.group === 'f').meters).toBeLessThan(80)
  })

  it('does nothing while the clouds are out of zoom range', () => {
    const { gl, m, fire } = harness()
    gl.getZoom = () => 6
    m.start()
    fire()
    expect(gl.setPaintProperty).not.toHaveBeenCalled()
  })

  it('reduced motion: static clouds - no timer, no property changes', () => {
    const setTimer = vi.fn()
    const { gl, m, fire } = harness({ isReduced: () => true, setTimer })
    m.start()
    fire()
    m.tick()
    expect(setTimer).not.toHaveBeenCalled()
    expect(gl.setPaintProperty).not.toHaveBeenCalled()
    expect(m.running).toBe(false)
  })

  it('pauses while the map moves and resumes where it left off', () => {
    const { gl, m, fire } = harness()
    m.start()
    fire()
    const calls = gl.setPaintProperty.mock.calls.length
    gl.handlers.movestart()
    fire()
    fire()
    expect(gl.setPaintProperty.mock.calls.length).toBe(calls)
    gl.handlers.moveend()
    fire()
    expect(gl.setPaintProperty.mock.calls.length).toBeGreaterThan(calls)
  })

  it('pauses while the app is backgrounded', () => {
    let hidden = true
    const { gl, m, fire } = harness({ isHidden: () => hidden })
    m.start()
    fire()
    expect(gl.setPaintProperty).not.toHaveBeenCalled()
    hidden = false
    fire()
    expect(gl.setPaintProperty).toHaveBeenCalled()
  })

  it('stop clears the timer and the map listeners', () => {
    const clearTimer = vi.fn()
    const { gl, m } = harness({ clearTimer })
    m.start()
    m.stop()
    expect(clearTimer).toHaveBeenCalledTimes(1)
    expect(gl.handlers.movestart).toBeUndefined()
  })
})
