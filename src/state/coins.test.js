import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../api/territory', () => ({
  getTerritoryProfile: vi.fn(),
}))
vi.mock('../utils/appActivity', () => {
  let active = true
  const fns = new Set()
  return {
    isAppActive: () => active,
    onAppActivityChange: (f) => (fns.add(f), () => fns.delete(f)),
    __set: (v) => {
      active = v
      fns.forEach((f) => f())
    },
  }
})

import * as store from './coins'
import * as activity from '../utils/appActivity'

let fetch
beforeEach(() => {
  vi.useFakeTimers()
  fetch = vi.fn().mockResolvedValue(100)
  store.__resetForTests({ fetch })
  store.bindUser('u1')
})
afterEach(() => vi.useRealTimers())

describe('fahhcoin store', () => {
  it('claim answer updates every reader at once', () => {
    const seen = vi.fn()
    store.subscribe(() => seen(store.getCoins()))
    store.setCoins(1520, 'daily-claim')
    expect(store.getCoins()).toBe(1520)
    expect(seen).toHaveBeenCalledWith(1520)
  })

  it('dedupes in-flight refreshes and throttles to one per 5s', async () => {
    await Promise.all([store.refresh(), store.refresh(), store.refresh()])
    expect(fetch).toHaveBeenCalledTimes(1)
    await store.refresh()
    expect(fetch).toHaveBeenCalledTimes(1) // inside the gap
    vi.advanceTimersByTime(5001)
    await store.refresh()
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('a forced refresh inside the gap runs once when it ends', async () => {
    await store.refresh()
    store.refresh({ force: true })
    store.refresh({ force: true })
    await vi.advanceTimersByTimeAsync(5100)
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('a failed refresh keeps the last known balance', async () => {
    store.setCoins(300)
    fetch.mockRejectedValueOnce(new Error('offline'))
    await store.refresh()
    expect(store.getCoins()).toBe(300)
  })

  it('a bad value never zeroes the balance', async () => {
    store.setCoins(300)
    fetch.mockResolvedValueOnce(undefined)
    await store.refresh()
    expect(store.getCoins()).toBe(300)
  })

  it('an older read cannot overwrite a newer claim answer', async () => {
    let resolve
    fetch.mockReturnValueOnce(new Promise((r) => (resolve = r)))
    const p = store.refresh()
    store.setCoins(1520, 'daily-claim') // claim answered meanwhile
    resolve(1500) // stale profile read lands afterwards
    await p
    expect(store.getCoins()).toBe(1520)
  })

  it('returning to the app refetches', async () => {
    await store.refresh()
    const off = store.startResumeRefresh()
    vi.advanceTimersByTime(6000)
    activity.__set(false)
    activity.__set(true)
    await vi.advanceTimersByTimeAsync(0)
    expect(fetch).toHaveBeenCalledTimes(2)
    off()
  })

  it('a different user never sees the previous balance', () => {
    store.setCoins(300)
    store.bindUser('u2')
    expect(store.getCoins()).toBeNull()
  })

  it('two consumers show the same number after a claim and after a PvP result', () => {
    const a = () => store.getCoins()
    const b = () => store.getCoins()
    store.setCoins(1500, 'profile')
    store.setCoins(1520, 'daily-claim')
    expect([a(), b()]).toEqual([1520, 1520])
    store.setCoins(1520 + 40, 'pvp-result')
    expect([a(), b()]).toEqual([1560, 1560])
  })

  it('applyDelta writes now; a read that started before it is ignored', async () => {
    store.setCoins(100, 'profile')
    let resolve
    fetch.mockReturnValueOnce(new Promise((r) => (resolve = r)))
    const p = store.refresh()
    store.applyDelta(-20, 'club-donate')
    resolve(100) // stale: does not include the donation
    await p
    expect(store.getCoins()).toBe(80)
  })

  it('logout resets the balance; so does an account switch', () => {
    store.setCoins(300, 'profile')
    store.bindUser(null)
    expect(store.getCoins()).toBeNull()
    store.bindUser('u2')
    store.setCoins(5, 'profile')
    store.bindUser('u3')
    expect(store.getCoins()).toBeNull()
  })

  it('logs every update with source, old and new', () => {
    store.setCoins(10, 'profile')
    store.applyDelta(5, 'test')
    expect(store.coinLog.slice(-2)).toMatchObject([
      { source: 'profile', old: null, next: 10 },
      { source: 'test', old: 10, next: 15 },
    ])
  })

  it('a mail balance older than the last ACTION write is ignored', () => {
    store.setCoins(500, 'daily-claim')
    expect(store.setCoinsIfNewer(900, Date.now() - 60000, 'mail-pvp')).toBe(
      false
    )
    expect(store.getCoins()).toBe(500)
    expect(store.setCoinsIfNewer(900, Date.now() + 1000, 'mail-pvp')).toBe(true)
    expect(store.getCoins()).toBe(900)
  })

  it('a stale profile read written AFTER the payout push does not block the payout mail', () => {
    // The bug: the push made the app re-read the profile before the server
    // committed the payout; that stale write then outranked the mail.
    const mailCreated = Date.now() - 1000
    store.setCoins(500, 'profile') // stale read, written after the mail was created
    expect(store.setCoinsIfNewer(700, mailCreated, 'mail-pvp')).toBe(true)
    expect(store.getCoins()).toBe(700)
  })
})

describe('settle / afterCoinChange', () => {
  const tick = (ms) => vi.advanceTimersByTimeAsync(ms)

  it('PvP win, payload carries the balance: set at once, no request', async () => {
    store.setCoins(100, 'profile')
    const ok = await store.afterCoinChange({ newBalance: 160 }, 'pvp')
    expect(ok).toBe(true)
    expect(store.getCoins()).toBe(160)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('payload without a balance: re-reads at 0.5 / 1.5 / 3 s until it changes', async () => {
    store.setCoins(100, 'profile')
    fetch
      .mockResolvedValueOnce(100) // pre-commit read: still the old number
      .mockResolvedValueOnce(100)
      .mockResolvedValueOnce(160) // payout committed
    const p = store.settle()
    await tick(500)
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(store.getCoins()).toBe(100)
    await tick(1500)
    expect(fetch).toHaveBeenCalledTimes(2)
    await tick(3000)
    expect(fetch).toHaveBeenCalledTimes(3)
    expect(await p).toEqual({ balance: 160, changed: true })
    expect(store.getCoins()).toBe(160)
  })

  it('stops as soon as the balance moves (no further reads)', async () => {
    store.setCoins(100, 'profile')
    fetch.mockResolvedValue(160)
    const p = store.settle()
    await tick(500)
    expect(await p).toEqual({ balance: 160, changed: true })
    await tick(10000)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('the payout mail landing mid-settle ends it without more reads', async () => {
    store.setCoins(100, 'profile')
    fetch.mockResolvedValue(100)
    const p = store.settle()
    store.setCoinsIfNewer(160, Date.now() + 1, 'mail-pvp')
    await tick(500)
    expect(await p).toEqual({ balance: 160, changed: true })
    expect(fetch).not.toHaveBeenCalled()
  })

  it('the same balance arriving twice (response + event) is never counted twice', () => {
    store.setCoins(100, 'profile')
    const seen = vi.fn()
    store.subscribe(() => seen(store.getCoins()))
    store.applyServerBalance({ newBalance: 160 }, 'pvp-response')
    store.applyServerBalance({ data: { newBalance: 160 } }, 'pvp-event')
    expect(store.getCoins()).toBe(160)
    expect(seen).toHaveBeenCalledTimes(1)
  })

  it('failing reads leave the balance alone and never throw', async () => {
    store.setCoins(100, 'profile')
    fetch.mockRejectedValue(new Error('offline'))
    const p = store.settle()
    await tick(5200)
    expect(await p).toEqual({ balance: 100, changed: false })
    expect(store.getCoins()).toBe(100)
  })

  it('a loss (no change expected) is one confirming read, not three', async () => {
    store.setCoins(100, 'profile')
    fetch.mockResolvedValue(100)
    const p = store.settle({ expectChange: false })
    await tick(5200)
    expect((await p).changed).toBe(false)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('a treasury "balance" key is NOT mistaken for the wallet', () => {
    store.setCoins(100, 'profile')
    expect(store.balanceFrom({ balance: 9999, clubId: 'c' })).toBeNull()
    expect(store.applyServerBalance({ balance: 9999 }, 'club-donate')).toBe(
      false
    )
    expect(store.getCoins()).toBe(100)
  })
})
