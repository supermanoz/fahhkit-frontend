// @vitest-environment jsdom
// With the flag ON and no raid (none exists, the backend has no such endpoint,
// it errors, or the phone is offline) the feature must be invisible and cheap:
// nothing on screen, no error UI, no retry storm, no socket topic, no extra
// timers beyond the 5-minute poll.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'

const api = vi.hoisted(() => ({ getLatestRaid: vi.fn() }))
vi.mock('../api/raid', async () => {
  const { raidApiExtras } = await import('../test/raidApiMock')
  return { ...raidApiExtras(api.getLatestRaid), ...api }
})
const toast = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('../game/ui/Toast', () => ({ useToast: () => toast }))

import { ApiError } from '../api/client'
import {
  RAID_POLL_MS,
  useRaid,
  useRaidClock,
  useRaidLiveEventId,
} from './useRaid'
import { getRaidSnapshot, resetRaid } from '../state/raidStore'
import { raidPhase } from '../utils/raidVisibility'
import { RAID_ENABLED } from '../config/features'

const MIN = 60_000
const setHidden = (hidden) => {
  Object.defineProperty(document, 'hidden', {
    value: hidden,
    configurable: true,
  })
  document.dispatchEvent(new Event('visibilitychange'))
}

beforeEach(() => {
  globalThis.localStorage?.clear()
  vi.useFakeTimers()
  vi.clearAllMocks()
  resetRaid()
  setHidden(false)
  Object.defineProperty(navigator, 'onLine', {
    value: true,
    configurable: true,
  })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const FAILURES = [
  ['null (no raid)', () => api.getLatestRaid.mockResolvedValue(null)],
  [
    '404 (backend lacks the endpoint)',
    () => api.getLatestRaid.mockRejectedValue(new ApiError('Not found', 404)),
  ],
  [
    '500',
    () =>
      api.getLatestRaid.mockRejectedValue(new ApiError('Server error', 500)),
  ],
  [
    'network error',
    () =>
      api.getLatestRaid.mockRejectedValue(
        new ApiError('Could not reach the server', 0)
      ),
  ],
  [
    'offline',
    () => {
      Object.defineProperty(navigator, 'onLine', {
        value: false,
        configurable: true,
      })
      api.getLatestRaid.mockRejectedValue(
        new ApiError('Could not reach the server', 0, null, 'offline')
      )
    },
  ],
]

it('the feature is on by default in this build', () => {
  expect(RAID_ENABLED).toBe(true)
})

describe.each(FAILURES)('no raid: %s', (_name, arrange) => {
  // Braces: a function returned from beforeEach would be run as its teardown.
  beforeEach(() => {
    arrange()
  })

  it('nothing to show: no raid, chip hidden, no toast, no live topic', async () => {
    const live = renderHook(() => useRaidLiveEventId())
    const { result } = renderHook(() => useRaid('u1', true))
    await act(async () => {})
    expect(result.current.raid).toBeNull()
    expect(raidPhase(result.current.raid)).toBeNull()
    expect(live.result.current).toBeNull() // no socket raid subscription
    expect(toast.push).not.toHaveBeenCalled()
    expect(getRaidSnapshot().raid).toBeNull()
  })

  it('never throws into the page (the rest of the game is unaffected)', async () => {
    const { result } = renderHook(() => useRaid('u1', true))
    await expect(
      act(async () => {
        await result.current.refresh({ fresh: true })
      })
    ).resolves.not.toThrow()
    expect(result.current.raid).toBeNull()
  })

  it('no retry storm: one request at start, then only the 5-minute poll', async () => {
    renderHook(() => useRaid('u1', true))
    await act(async () => {})
    expect(api.getLatestRaid).toHaveBeenCalledTimes(1)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(RAID_POLL_MS - 1000)
    })
    expect(api.getLatestRaid).toHaveBeenCalledTimes(1)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })
    expect(api.getLatestRaid).toHaveBeenCalledTimes(2)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(RAID_POLL_MS)
    })
    expect(api.getLatestRaid).toHaveBeenCalledTimes(3)
  })

  it('coming back to the app asks once, and not more than once a minute', async () => {
    renderHook(() => useRaid('u1', true))
    await act(async () => {})
    expect(api.getLatestRaid).toHaveBeenCalledTimes(1)
    // Back within a minute: nothing.
    await act(async () => {
      setHidden(true)
      await vi.advanceTimersByTimeAsync(20_000)
      setHidden(false)
    })
    expect(api.getLatestRaid).toHaveBeenCalledTimes(1)
    // Many quick returns after a minute: one request.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2 * MIN)
    })
    const before = api.getLatestRaid.mock.calls.length
    await act(async () => {
      for (let i = 0; i < 5; i++) {
        setHidden(true)
        setHidden(false)
      }
    })
    expect(api.getLatestRaid.mock.calls.length - before).toBeLessThanOrEqual(1)
  })

  it('the app in the background makes no request at all', async () => {
    renderHook(() => useRaid('u1', true))
    await act(async () => {})
    setHidden(true)
    const n = api.getLatestRaid.mock.calls.length
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30 * MIN)
    })
    expect(api.getLatestRaid.mock.calls.length).toBe(n)
  })
})

describe('no raid: nothing extra at startup', () => {
  beforeEach(() => api.getLatestRaid.mockResolvedValue(null))

  it('the only timer the feature adds is the 5-minute poll', async () => {
    const before = vi.getTimerCount()
    renderHook(() => useRaid('u1', true))
    await act(async () => {})
    expect(vi.getTimerCount() - before).toBe(1)
  })

  it('the 30-second raid clock does not run without a raid', () => {
    const before = vi.getTimerCount()
    const { result } = renderHook(() => useRaidClock(false))
    expect(vi.getTimerCount()).toBe(before)
    expect(typeof result.current).toBe('number')
  })

  it('waits for the game to be ready: no request before then', async () => {
    renderHook(() => useRaid('u1', false))
    await act(async () => {})
    expect(api.getLatestRaid).not.toHaveBeenCalled()
  })

  it('a signed-out player makes no request and holds nothing', async () => {
    renderHook(() => useRaid(null, true))
    await act(async () => {})
    expect(api.getLatestRaid).not.toHaveBeenCalled()
  })
})

describe('a raid that errors later keeps what it had (no flicker, no error UI)', () => {
  it('a failed re-read leaves the last good raid in place', async () => {
    const raid = {
      eventId: 'e1',
      targetScore: 10,
      currentScore: 1,
      endsAt: '2099-01-01T00:00:00Z',
    }
    api.getLatestRaid.mockResolvedValueOnce(raid)
    const { result } = renderHook(() => useRaid('u1', true))
    await act(async () => {})
    expect(result.current.raid).toEqual(raid)
    api.getLatestRaid.mockRejectedValue(new ApiError('Server error', 500))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(RAID_POLL_MS)
    })
    expect(result.current.raid).toEqual(raid)
    expect(toast.push).not.toHaveBeenCalled()
  })
})
