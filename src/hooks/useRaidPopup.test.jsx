// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

const flag = vi.hoisted(() => ({ on: true }))
vi.mock('../config/features', () => ({
  get RAID_ENABLED() {
    return flag.on
  },
}))

import { useRaidPopup } from './useRaidPopup'
import { hasSeenDefeat } from '../utils/raidPopup'

const raid = (o = {}) => ({
  eventId: 'e1',
  defeated: true,
  iHaveFought: true,
  hasPendingRewardChoice: false,
  ...o,
})
const setup = (props = {}) =>
  renderHook((p) => useRaidPopup(p), {
    initialProps: { userId: 'u1', raid: raid(), blocked: false, ...props },
  })

beforeEach(() => {
  localStorage.clear()
  flag.on = true
})

describe('useRaidPopup: the defeat popup', () => {
  it('shows for a defeated raid I fought', () => {
    expect(setup().result.current.kind).toBe('defeat')
  })
  it.each([
    ['I did not fight', { iHaveFought: false }],
    ['the boss is alive', { defeated: false }],
  ])('never when %s', (_n, patch) => {
    const h = setup({ raid: raid(patch) })
    expect(h.result.current.kind).toBeNull()
    expect(h.result.current.holdsQueue).toBe(false)
  })
  it('no raid, no user, or the flag off: nothing', () => {
    expect(setup({ raid: null }).result.current.kind).toBeNull()
    expect(setup({ userId: null }).result.current.kind).toBeNull()
    flag.on = false
    expect(setup().result.current.kind).toBeNull()
  })
  it('waits while something else holds the screen, and still holds the queue', () => {
    const h = setup({ blocked: true })
    expect(h.result.current.kind).toBeNull()
    expect(h.result.current.holdsQueue).toBe(true) // the daily popup waits for it
    h.rerender({ userId: 'u1', raid: raid(), blocked: false })
    expect(h.result.current.kind).toBe('defeat')
  })
  it('once only: showing it marks it seen, and a new session never shows it again', () => {
    const h = setup()
    expect(h.result.current.kind).toBe('defeat')
    expect(hasSeenDefeat('u1', 'e1')).toBe(true)
    act(() => h.result.current.closeDefeat())
    expect(h.result.current.kind).toBeNull()
    expect(h.result.current.holdsQueue).toBe(false)
    // "App restart": a fresh hook, same storage.
    expect(setup().result.current.kind).toBeNull()
  })
  it('seen is per player and per raid', () => {
    setup()
    expect(setup({ userId: 'u2' }).result.current.kind).toBe('defeat')
    expect(setup({ raid: raid({ eventId: 'e2' }) }).result.current.kind).toBe(
      'defeat'
    )
  })
  it('killed with the popup open: it is already remembered', () => {
    const h = setup()
    h.unmount()
    expect(setup().result.current.kind).toBeNull()
  })
  it('blocked and never shown: not marked seen', () => {
    setup({ blocked: true })
    expect(hasSeenDefeat('u1', 'e1')).toBe(false)
  })
})

describe('useRaidPopup: the reward picker', () => {
  const pending = (o) => raid({ hasPendingRewardChoice: true, ...o })
  it('comes after the defeat popup', () => {
    const h = setup({ raid: pending() })
    expect(h.result.current.kind).toBe('defeat')
    act(() => h.result.current.closeDefeat())
    expect(h.result.current.kind).toBe('picker')
    expect(h.result.current.holdsQueue).toBe(true)
  })
  it('straight away when the defeat popup was seen on an earlier visit', () => {
    setup({ raid: pending() })
    expect(setup({ raid: pending() }).result.current.kind).toBe('picker')
  })
  it('closing it does not nag again this session', () => {
    setup({ raid: pending() })
    const h = setup({ raid: pending() })
    act(() => h.result.current.closePicker())
    expect(h.result.current.kind).toBeNull()
    expect(h.result.current.holdsQueue).toBe(false)
  })
  it('opens from the raid screen even while "blocked" (the raid screen is up)', () => {
    setup({ raid: pending() })
    const h = setup({ raid: pending(), blocked: true })
    expect(h.result.current.kind).toBeNull()
    act(() => h.result.current.openPicker())
    expect(h.result.current.kind).toBe('picker')
    act(() => h.result.current.closePicker())
    expect(h.result.current.kind).toBeNull()
  })
  it('goes away by itself once the choice is made (flag cleared by the server)', () => {
    setup({ raid: pending() })
    const h = setup({ raid: pending() })
    expect(h.result.current.kind).toBe('picker')
    h.rerender({ userId: 'u1', raid: raid(), blocked: false })
    expect(h.result.current.kind).toBeNull()
  })
  it('a manual open with nothing waiting shows nothing', () => {
    const h = setup({ raid: raid() })
    act(() => h.result.current.openPicker())
    expect(h.result.current.kind).not.toBe('picker')
  })
})
