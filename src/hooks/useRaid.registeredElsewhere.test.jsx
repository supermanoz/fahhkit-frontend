// @vitest-environment jsdom
// A player who registered outside the app sees Fight without restarting it:
// the 5-minute poll and the app-resume read keep working with no payment
// flag set.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

vi.mock('../config/features', () => ({ RAID_ENABLED: true }))
const api = vi.hoisted(() => ({ getLatestRaid: vi.fn() }))
vi.mock('../api/raid', async () => {
  const { raidApiExtras } = await import('../test/raidApiMock')
  return { ...raidApiExtras(api.getLatestRaid), ...api }
})
const activity = vi.hoisted(() => ({ fns: new Set() }))
vi.mock('../utils/appActivity', () => ({
  isAppActive: () => true,
  onAppActivityChange: (fn) => {
    activity.fns.add(fn)
    return () => activity.fns.delete(fn)
  },
}))

import { RAID_POLL_MS, useRaid } from './useRaid'
import { resetRaid } from '../state/raidStore'

const base = { eventId: 'e1', targetScore: 10, currentScore: 1 }
const tick = (ms) => act(async () => vi.advanceTimersByTimeAsync(ms))
const resume = () => act(async () => activity.fns.forEach((f) => f(true)))

beforeEach(() => {
  globalThis.localStorage?.clear()
  vi.useFakeTimers()
  vi.clearAllMocks()
  activity.fns.clear()
  resetRaid()
  api.getLatestRaid.mockResolvedValue({ ...base, iAmRegistered: false })
})
afterEach(() => vi.useRealTimers())

describe('registered elsewhere', () => {
  it('the 5-minute poll picks it up', async () => {
    const { result } = renderHook(() => useRaid('u1', true))
    await tick(0)
    expect(result.current.raid.iAmRegistered).toBe(false)
    api.getLatestRaid.mockResolvedValue({ ...base, iAmRegistered: true })
    await tick(RAID_POLL_MS)
    expect(result.current.raid.iAmRegistered).toBe(true)
  })

  it('coming back to the app picks it up (after the one-minute gap)', async () => {
    const { result } = renderHook(() => useRaid('u1', true))
    await tick(0)
    api.getLatestRaid.mockResolvedValue({ ...base, iAmRegistered: true })
    await tick(61 * 1000)
    await resume()
    expect(result.current.raid.iAmRegistered).toBe(true)
  })
})
