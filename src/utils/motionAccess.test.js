// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  beginMotionAccess,
  isMotionGranted,
  resetMotionAccess,
  MOTION_SILENT_MS,
  MOTION_SETTLE_TIMEOUT_MS,
} from './motionAccess'

beforeEach(() => {
  vi.useFakeTimers()
  resetMotionAccess()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const stub = (motion, orientation) => {
  vi.stubGlobal('DeviceMotionEvent', { requestPermission: motion })
  vi.stubGlobal('DeviceOrientationEvent', { requestPermission: orientation })
}
const resolves = (v) => vi.fn(() => Promise.resolve(v))
const rejects = () => vi.fn(() => Promise.reject(new Error('no gesture')))
const pending = () => vi.fn(() => new Promise(() => {}))

describe('beginMotionAccess', () => {
  it('no prompt on this platform (Android / desktop): unsupported = OK', async () => {
    vi.stubGlobal('DeviceMotionEvent', class {})
    vi.stubGlobal('DeviceOrientationEvent', class {})
    expect(await beginMotionAccess().result).toBe('unsupported')
  })

  it('asks for both types synchronously, in the tap tick', () => {
    const m = resolves('granted')
    const o = resolves('granted')
    stub(m, o)
    beginMotionAccess()
    expect(m).toHaveBeenCalledTimes(1)
    expect(o).toHaveBeenCalledTimes(1)
  })

  it('both granted -> granted, and remembered', async () => {
    stub(resolves('granted'), resolves('granted'))
    expect(await beginMotionAccess().result).toBe('granted')
    expect(isMotionGranted()).toBe(true)
  })

  it('events seen -> granted even while the request is still pending', async () => {
    stub(pending(), pending())
    const { result } = beginMotionAccess()
    window.dispatchEvent(new Event('devicemotion'))
    expect(await result).toBe('granted')
    expect(isMotionGranted()).toBe(true)
  })

  it('events seen beat an explicit denial inside the silent window', async () => {
    stub(resolves('denied'), resolves('denied'))
    const { result } = beginMotionAccess()
    await Promise.resolve()
    window.dispatchEvent(new Event('deviceorientation'))
    expect(await result).toBe('granted')
  })

  it('cached: no second prompt', async () => {
    stub(resolves('granted'), resolves('granted'))
    await beginMotionAccess().result
    const m = resolves('denied')
    stub(m, m)
    expect(await beginMotionAccess().result).toBe('granted')
    expect(m).not.toHaveBeenCalled()
  })

  it('cached grant is dropped when no events arrive', async () => {
    stub(resolves('granted'), resolves('granted'))
    await beginMotionAccess().result
    beginMotionAccess()
    vi.advanceTimersByTime(MOTION_SILENT_MS + 1)
    expect(isMotionGranted()).toBe(false)
  })

  it('real denial (no events) -> denied, after the silent window', async () => {
    stub(resolves('denied'), resolves('denied'))
    const p = beginMotionAccess().result
    await vi.advanceTimersByTimeAsync(MOTION_SILENT_MS)
    expect(await p).toBe('denied')
    expect(isMotionGranted()).toBe(false)
  })

  it('rejected request (lost gesture) -> unknown, not denied', async () => {
    stub(rejects(), rejects())
    const p = beginMotionAccess().result
    await vi.advanceTimersByTimeAsync(MOTION_SILENT_MS)
    expect(await p).toBe('unknown')
  })

  it('mixed: granted + denied -> denied; granted + rejected -> unknown', async () => {
    stub(resolves('granted'), resolves('denied'))
    let p = beginMotionAccess().result
    await vi.advanceTimersByTimeAsync(MOTION_SILENT_MS)
    expect(await p).toBe('denied')
    stub(resolves('granted'), rejects())
    p = beginMotionAccess().result
    await vi.advanceTimersByTimeAsync(MOTION_SILENT_MS)
    expect(await p).toBe('unknown')
  })

  it('nothing settles in time -> unknown', async () => {
    stub(pending(), pending())
    const p = beginMotionAccess().result
    await vi.advanceTimersByTimeAsync(MOTION_SETTLE_TIMEOUT_MS)
    expect(await p).toBe('unknown')
  })
})
