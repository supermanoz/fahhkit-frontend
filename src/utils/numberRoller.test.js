import { describe, expect, it, vi } from 'vitest'
import { ROLL_MS, createNumberRoller } from './numberRoller'

// a hand-driven requestAnimationFrame
function harness(opts = {}) {
  let t = 0
  let next = 1
  const frames = new Map()
  const written = []
  const roller = createNumberRoller({
    write: (text) => written.push(text),
    raf: (fn) => {
      const id = next++
      frames.set(id, fn)
      return id
    },
    cancel: (id) => frames.delete(id),
    now: () => t,
    ...opts,
  })
  const advance = (ms) => {
    t += ms
    const due = [...frames.entries()]
    frames.clear()
    due.forEach(([, fn]) => fn())
  }
  return { roller, written, advance, frames, time: () => t }
}

describe('numberRoller', () => {
  it('the first value is written at once, with one decimal', () => {
    const h = harness()
    h.roller.to(12.34)
    expect(h.written).toEqual(['12.3'])
    expect(h.frames.size).toBe(0)
  })
  it('counts up to a new value over ~400 ms and lands exactly on it', () => {
    const h = harness()
    h.roller.to(0)
    h.roller.to(24)
    h.advance(100)
    const mid = Number(h.written.at(-1))
    expect(mid).toBeGreaterThan(0)
    expect(mid).toBeLessThan(24)
    h.advance(ROLL_MS) // past the end
    expect(h.written.at(-1)).toBe('24.0')
    expect(h.frames.size).toBe(0) // the loop stops by itself
  })
  it('counts down too, and never overshoots', () => {
    const h = harness()
    h.roller.to(30)
    h.roller.to(20)
    const seen = []
    for (let i = 0; i < 12; i++) {
      h.advance(40)
      seen.push(Number(h.written.at(-1)))
    }
    expect(Math.min(...seen)).toBeGreaterThanOrEqual(20)
    expect(Math.max(...seen)).toBeLessThanOrEqual(30)
    expect(seen.at(-1)).toBe(20)
    // monotonic on the way down
    for (let i = 1; i < seen.length; i++) {
      expect(seen[i]).toBeLessThanOrEqual(seen[i - 1])
    }
  })
  it('a new value mid-flight starts from where the number is now', () => {
    const h = harness()
    h.roller.to(0)
    h.roller.to(10)
    h.advance(200)
    const at200 = Number(h.written.at(-1))
    h.roller.to(2)
    h.advance(16)
    expect(Number(h.written.at(-1))).toBeLessThanOrEqual(at200)
    h.advance(ROLL_MS)
    expect(h.written.at(-1)).toBe('2.0')
  })
  it('writes only when the one-decimal text changes, no state, one frame at a time', () => {
    const h = harness()
    h.roller.to(0)
    h.roller.to(0.04)
    h.advance(ROLL_MS)
    expect(h.written).toEqual(['0.0']) // 0.04 still reads 0.0
    h.roller.to(0.04)
    expect(h.frames.size).toBe(0)
  })
  it('the same value again does nothing', () => {
    const h = harness()
    h.roller.to(5)
    h.roller.to(5)
    expect(h.written).toEqual(['5.0'])
    expect(h.frames.size).toBe(0)
  })
  it('instant (reduced motion) jumps', () => {
    const h = harness({ instant: true })
    h.roller.to(0)
    h.roller.to(24)
    expect(h.written.at(-1)).toBe('24.0')
    expect(h.frames.size).toBe(0)
  })
  it('stop() cancels the pending frame', () => {
    const h = harness()
    h.roller.to(0)
    h.roller.to(9)
    expect(h.frames.size).toBe(1)
    h.roller.stop()
    expect(h.frames.size).toBe(0)
    const before = h.written.length
    h.advance(1000)
    expect(h.written.length).toBe(before)
  })
  it('uses requestAnimationFrame by default', () => {
    const raf = vi.fn(() => 1)
    const cancel = vi.fn()
    vi.stubGlobal('requestAnimationFrame', raf)
    vi.stubGlobal('cancelAnimationFrame', cancel)
    const r = createNumberRoller({ write: () => {} })
    r.to(0)
    r.to(5)
    expect(raf).toHaveBeenCalled()
    r.stop()
    expect(cancel).toHaveBeenCalled()
    vi.unstubAllGlobals()
  })
})
