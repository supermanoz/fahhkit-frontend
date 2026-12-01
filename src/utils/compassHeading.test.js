import { describe, expect, it } from 'vitest'
import { compassFromEvent } from './compassHeading'

describe('compassFromEvent', () => {
  it('iOS: webkitCompassHeading; invalid when uncalibrated; reports accuracy', () => {
    expect(
      compassFromEvent({ webkitCompassHeading: 123, beta: 80, gamma: 0 }, 0)
    ).toEqual({ deg: 123, accuracyDeg: null })
    expect(
      compassFromEvent(
        { webkitCompassHeading: 123, webkitCompassAccuracy: 12, beta: 80 },
        0
      )
    ).toEqual({ deg: 123, accuracyDeg: 12 })
    expect(
      compassFromEvent({ webkitCompassHeading: 123, webkitCompassAccuracy: -1 })
    ).toBeNull()
  })

  it('Android flat in portrait: counter-clockwise alpha -> clockwise heading', () => {
    const flat = { absolute: true, beta: 0, gamma: 0 }
    expect(compassFromEvent({ ...flat, alpha: 270 }, 0).deg).toBeCloseTo(90)
    expect(compassFromEvent({ ...flat, alpha: 0 }, 0).deg).toBeCloseTo(0)
  })

  it('flat phone in landscape: the screen top is turned by the screen angle', () => {
    const flat = { absolute: true, beta: 0, gamma: 0, alpha: 0 }
    expect(compassFromEvent(flat, 90).deg).toBeCloseTo(90)
    expect(compassFromEvent(flat, 270).deg).toBeCloseTo(270)
  })

  it('upright phone: the direction the back points, whatever the screen angle', () => {
    // Held upright facing east (back points east): alpha 270, beta 90.
    const e = { absolute: true, alpha: 270, beta: 90, gamma: 0 }
    expect(compassFromEvent(e, 0).deg).toBeCloseTo(90)
    expect(compassFromEvent(e, 90).deg).toBeCloseTo(90)
  })

  it('ignores relative (non-absolute) orientation events', () => {
    expect(compassFromEvent({ absolute: false, alpha: 10 })).toBeNull()
    expect(compassFromEvent(null)).toBeNull()
  })
})
