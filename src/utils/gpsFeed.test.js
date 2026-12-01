// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  gpsFeedStats,
  publishFix,
  resetGpsFeedStats,
  subscribeFixes,
} from './gpsFeed'
import {
  isMapDebugEnabled,
  setMapDebugEnabled,
  toggleMapDebug,
} from './mapDebug'

beforeEach(() => {
  resetGpsFeedStats()
  localStorage.clear()
  setMapDebugEnabled(false)
})

describe('gpsFeed', () => {
  it('delivers every raw fix to subscribers and counts speed / course', () => {
    const cb = vi.fn()
    const off = subscribeFixes(cb)
    publishFix({
      lat: 1,
      lng: 2,
      speed: 1.2,
      heading: null,
      accuracy: 25,
      t: 1,
    })
    publishFix({ lat: 1, lng: 2, speed: null, heading: 90, accuracy: 5, t: 2 })
    off()
    publishFix({
      lat: 1,
      lng: 2,
      speed: null,
      heading: null,
      accuracy: 5,
      t: 3,
    })
    expect(cb).toHaveBeenCalledTimes(2)
    expect(gpsFeedStats()).toMatchObject({
      total: 3,
      withSpeed: 1,
      withCourse: 1,
    })
  })
})

describe('map debug switch', () => {
  it('is off by default and toggles (remembered)', () => {
    expect(isMapDebugEnabled()).toBe(false)
    expect(toggleMapDebug()).toBe(true)
    expect(localStorage.getItem('fahhkit_debug_map')).toBe('1')
    expect(toggleMapDebug()).toBe(false)
  })
})
