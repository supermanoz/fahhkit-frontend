// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ZOOM_SETTLE_MS,
  afterZoomSettled,
  beginZoom,
  endZoom,
  isZooming,
  onZoomSettled,
  resetZoomGate,
  throttleFrame,
} from './mapZoomGate'

describe('zoom gate', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    resetZoomGate()
    vi.useRealTimers()
  })

  it('stays "zooming" until 300 ms after zoomend, then notifies once', () => {
    const fn = vi.fn()
    onZoomSettled(fn)
    beginZoom()
    expect(isZooming()).toBe(true)
    endZoom()
    vi.advanceTimersByTime(ZOOM_SETTLE_MS - 1)
    expect(isZooming()).toBe(true)
    vi.advanceTimersByTime(2)
    expect(isZooming()).toBe(false)
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('a new zoomstart inside the settle window keeps it going', () => {
    const fn = vi.fn()
    onZoomSettled(fn)
    beginZoom()
    endZoom()
    vi.advanceTimersByTime(200)
    beginZoom()
    endZoom()
    vi.advanceTimersByTime(200)
    expect(isZooming()).toBe(true)
    vi.advanceTimersByTime(200)
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('afterZoomSettled runs now when idle, later when zooming', () => {
    const now = vi.fn()
    afterZoomSettled(now)
    expect(now).toHaveBeenCalledTimes(1)
    const later = vi.fn()
    beginZoom()
    afterZoomSettled(later)
    expect(later).not.toHaveBeenCalled()
    endZoom()
    vi.advanceTimersByTime(ZOOM_SETTLE_MS + 1)
    expect(later).toHaveBeenCalledTimes(1)
  })
})

describe('throttleFrame', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('requestAnimationFrame', (cb) => setTimeout(cb, 0))
    vi.stubGlobal('cancelAnimationFrame', (id) => clearTimeout(id))
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('runs at most once a second with the latest arguments', () => {
    const fn = vi.fn()
    const t = throttleFrame(fn, 1000)
    t(1)
    vi.advanceTimersByTime(10)
    expect(fn).toHaveBeenCalledTimes(1)
    t(2)
    t(3)
    vi.advanceTimersByTime(500)
    expect(fn).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(600)
    expect(fn).toHaveBeenCalledTimes(2)
    expect(fn).toHaveBeenLastCalledWith(3)
  })

  it('cancel drops the pending call', () => {
    const fn = vi.fn()
    const t = throttleFrame(fn, 1000)
    t()
    t.cancel()
    vi.advanceTimersByTime(2000)
    expect(fn).not.toHaveBeenCalled()
  })
})
