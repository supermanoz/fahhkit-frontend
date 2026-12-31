// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

const flag = vi.hoisted(() => ({ on: true }))
vi.mock('../config/features', () => ({
  get RAID_ENABLED() {
    return flag.on
  },
}))
const api = vi.hoisted(() => ({ getLatestRaid: vi.fn() }))
vi.mock('../api/raid', async () => {
  const { raidApiExtras } = await import('../test/raidApiMock')
  return { ...raidApiExtras(api.getLatestRaid), ...api }
})

import { useRaid } from './useRaid'
import { resetRaid } from '../state/raidStore'

const raid = { eventId: 'e1', targetScore: 10, currentScore: 1 }

beforeEach(() => {
  globalThis.localStorage?.clear()
  vi.clearAllMocks()
  resetRaid()
  flag.on = true
  api.getLatestRaid.mockResolvedValue(raid)
})

describe('useRaid', () => {
  it('flag off: no request, nothing returned', async () => {
    flag.on = false
    const { result } = renderHook(() => useRaid('u1', true))
    await act(async () => {})
    expect(api.getLatestRaid).not.toHaveBeenCalled()
    expect(result.current.raid).toBeNull()
  })

  it('signed out: no request', async () => {
    renderHook(() => useRaid(null, true))
    await act(async () => {})
    expect(api.getLatestRaid).not.toHaveBeenCalled()
  })

  it('game not ready yet: waits', async () => {
    renderHook(() => useRaid('u1', false))
    await act(async () => {})
    expect(api.getLatestRaid).not.toHaveBeenCalled()
  })

  it('loads once and returns the raid', async () => {
    const { result } = renderHook(() => useRaid('u1', true))
    await act(async () => {})
    expect(api.getLatestRaid).toHaveBeenCalledTimes(1)
    expect(result.current.raid).toEqual(raid)
    expect(result.current.loaded).toBe(true)
  })

  it('another account never sees the previous answer', async () => {
    const a = renderHook(() => useRaid('u1', true))
    await act(async () => {})
    a.unmount()
    api.getLatestRaid.mockResolvedValue(null)
    const b = renderHook(() => useRaid('u2', true))
    expect(b.result.current.raid).toBeNull()
    await act(async () => {})
    expect(b.result.current.raid).toBeNull()
    expect(b.result.current.loaded).toBe(true)
  })

  it('refresh({fresh}) asks for this moment and resolves the raid', async () => {
    const { result } = renderHook(() => useRaid('u1', true))
    await act(async () => {})
    let got
    await act(async () => {
      got = await result.current.refresh({ fresh: true })
    })
    expect(api.getLatestRaid).toHaveBeenLastCalledWith({ fresh: true })
    expect(got).toEqual(raid)
  })
})
