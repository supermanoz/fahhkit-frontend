import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSmoothedNumber } from './useSmoothedNumber'

describe('useSmoothedNumber', () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['performance', 'requestAnimationFrame', 'cancelAnimationFrame'],
    })
  })
  afterEach(() => vi.useRealTimers())
  const run = (ms) => act(() => vi.advanceTimersByTime(ms))

  it('starts at the target and eases to a new one over ~400 ms', () => {
    const { result, rerender } = renderHook(({ t }) => useSmoothedNumber(t), {
      initialProps: { t: 100 },
    })
    expect(result.current).toBe(100)
    rerender({ t: 200 })
    run(200)
    expect(result.current).toBeGreaterThan(100)
    expect(result.current).toBeLessThan(200)
    run(300)
    expect(result.current).toBe(200)
  })

  it('monotonic never shows a lower value, snaps on resetKey', () => {
    const { result, rerender } = renderHook(
      ({ t, k }) => useSmoothedNumber(t, { monotonic: true, resetKey: k }),
      { initialProps: { t: 500, k: 'a' } }
    )
    rerender({ t: 400, k: 'a' })
    run(500)
    expect(result.current).toBe(500)
    rerender({ t: 0, k: 'b' })
    expect(result.current).toBe(0)
  })

  it('null stays null', () => {
    const { result, rerender } = renderHook(({ t }) => useSmoothedNumber(t), {
      initialProps: { t: 5 },
    })
    rerender({ t: null })
    expect(result.current).toBeNull()
  })
})
