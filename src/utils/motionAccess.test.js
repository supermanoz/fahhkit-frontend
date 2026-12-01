// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ensureMotionAccess } from './motionAccess'

afterEach(() => vi.unstubAllGlobals())

const stub = (motion, orientation) => {
  vi.stubGlobal('DeviceMotionEvent', { requestPermission: motion })
  vi.stubGlobal('DeviceOrientationEvent', { requestPermission: orientation })
}

describe('ensureMotionAccess', () => {
  it('no prompt on this platform (Android / desktop): unsupported = OK', async () => {
    vi.stubGlobal('DeviceMotionEvent', class {})
    vi.stubGlobal('DeviceOrientationEvent', class {})
    expect(await ensureMotionAccess()).toBe('unsupported')
  })
  it('iOS: granted only when both are granted', async () => {
    stub(
      vi.fn(async () => 'granted'),
      vi.fn(async () => 'granted')
    )
    expect(await ensureMotionAccess()).toBe('granted')
  })
  it('iOS: any decline (or a throw) is denied', async () => {
    stub(
      vi.fn(async () => 'granted'),
      vi.fn(async () => 'denied')
    )
    expect(await ensureMotionAccess()).toBe('denied')
    stub(
      vi.fn(async () => {
        throw new Error('no gesture')
      }),
      vi.fn(async () => 'granted')
    )
    expect(await ensureMotionAccess()).toBe('denied')
  })
})
