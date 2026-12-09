// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  COOLDOWN_MS,
  isLowMemory,
  markMemoryPressure,
  onMemoryPressure,
} from './memoryPressure'

describe('memoryPressure', () => {
  beforeEach(() => localStorage.clear())
  it('turns on at a warning, notifies once, expires after the cooldown', () => {
    const fn = vi.fn()
    const off = onMemoryPressure(fn)
    const t = Date.now()
    markMemoryPressure('test', t)
    markMemoryPressure('test', t + 1)
    expect(fn).toHaveBeenCalledTimes(1)
    expect(isLowMemory(t + 10)).toBe(true)
    expect(document.documentElement.dataset.lowMemory).toBe('1')
    expect(isLowMemory(t + COOLDOWN_MS + 10)).toBe(false)
    off()
  })
})
