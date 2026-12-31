// @vitest-environment jsdom
// Back from paying the raid's entry fee: ask the server NOW (fresh), and a
// couple more times if it has not seen the payment yet.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

vi.mock('../config/features', () => ({ RAID_ENABLED: true }))
const api = vi.hoisted(() => ({ getLatestRaid: vi.fn() }))
vi.mock('../api/raid', async () => {
  const { raidApiExtras } = await import('../test/raidApiMock')
  return { ...raidApiExtras(api.getLatestRaid), ...api }
})
const activity = vi.hoisted(() => ({ fns: new Set(), active: true }))
vi.mock('../utils/appActivity', () => ({
  isAppActive: () => activity.active,
  onAppActivityChange: (fn) => {
    activity.fns.add(fn)
    return () => activity.fns.delete(fn)
  },
}))

import { PAYMENT_RETRY_MS, RAID_POLL_MS, useRaid } from './useRaid'
import {
  markRaidPaymentStarted,
  resetRaid,
  takeRaidPaymentReturn,
} from '../state/raidStore'

const unpaid = {
  eventId: 'e1',
  targetScore: 10,
  currentScore: 1,
  iAmRegistered: false,
}
const paid = { ...unpaid, iAmRegistered: true }
const resume = () => act(async () => activity.fns.forEach((f) => f(true)))
const tick = (ms) => act(async () => vi.advanceTimersByTimeAsync(ms))
const freshCalls = () =>
  api.getLatestRaid.mock.calls.filter(([o]) => o?.fresh === true).length

beforeEach(() => {
  globalThis.localStorage?.clear()
  vi.useFakeTimers()
  vi.clearAllMocks()
  activity.fns.clear()
  activity.active = true
  resetRaid()
  api.getLatestRaid.mockResolvedValue(unpaid)
})
afterEach(() => vi.useRealTimers())

async function mount() {
  const hook = renderHook(() => useRaid('u1', true))
  await tick(0)
  api.getLatestRaid.mockClear()
  return hook
}

describe('returning from the payment page', () => {
  it('asks fresh straight away', async () => {
    await mount()
    markRaidPaymentStarted()
    await resume()
    expect(freshCalls()).toBe(1)
  })

  it('and the button updates when the server now says paid', async () => {
    const { result } = await mount()
    expect(result.current.raid.iAmRegistered).toBe(false)
    api.getLatestRaid.mockResolvedValue(paid)
    markRaidPaymentStarted()
    await resume()
    expect(result.current.raid.iAmRegistered).toBe(true)
  })

  it('not paid yet: asks again after 4 s and 10 s, then stops', async () => {
    await mount()
    markRaidPaymentStarted()
    await resume()
    expect(PAYMENT_RETRY_MS).toEqual([4000, 10000])
    await tick(3999)
    expect(freshCalls()).toBe(1)
    await tick(1)
    expect(freshCalls()).toBe(2)
    await tick(6000)
    expect(freshCalls()).toBe(3)
    await tick(60000)
    expect(freshCalls()).toBe(3)
  })

  it('paid on the first answer: no retries', async () => {
    await mount()
    api.getLatestRaid.mockResolvedValue(paid)
    markRaidPaymentStarted()
    await resume()
    await tick(20000)
    expect(freshCalls()).toBe(1)
  })

  it('the return is taken once: the next resume is an ordinary one', async () => {
    await mount()
    markRaidPaymentStarted()
    await resume()
    expect(takeRaidPaymentReturn()).toBe(false)
    await tick(61000)
    api.getLatestRaid.mockClear()
    await resume()
    expect(freshCalls()).toBe(0)
    expect(api.getLatestRaid).toHaveBeenCalledTimes(1)
  })

  it('leaving the game cancels the pending retries', async () => {
    const hook = await mount()
    markRaidPaymentStarted()
    await resume()
    hook.unmount()
    await tick(20000)
    expect(freshCalls()).toBe(1)
  })

  it('signing out forgets that a payment was started', async () => {
    await mount()
    markRaidPaymentStarted()
    resetRaid()
    expect(takeRaidPaymentReturn()).toBe(false)
  })
})

describe('an ordinary resume', () => {
  it('within a minute of the last read: nothing', async () => {
    await mount()
    await tick(30000)
    await resume()
    expect(api.getLatestRaid).not.toHaveBeenCalled()
  })

  it('after a minute: one plain (not forced) read', async () => {
    await mount()
    await tick(61000)
    await resume()
    expect(api.getLatestRaid).toHaveBeenCalledTimes(1)
    expect(freshCalls()).toBe(0)
  })

  it('without a started payment nothing is ever forced', async () => {
    await mount()
    await tick(RAID_POLL_MS - 1)
    await resume()
    expect(freshCalls()).toBe(0)
  })
})
