// @vitest-environment node
import { describe, expect, it, beforeEach } from 'vitest'
import {
  checkLoopBeforeSubmit,
  preSubmitCopy,
  PreSubmitIssue,
  resetTerritoryRules,
} from './territoryRules'

const BASE = Date.UTC(2026, 0, 1, 7)
const LAT0 = 27.7
const LNG0 = 85.3
const M_LAT = 111_320
const M_LNG = 111_320 * Math.cos((LAT0 * Math.PI) / 180)

function walk(corners, { gapAt = null } = {}) {
  const pts = []
  let t = 0
  for (let i = 0; i < corners.length - 1; i++) {
    const [x1, y1] = corners[i]
    const [x2, y2] = corners[i + 1]
    const n = Math.max(1, Math.round(Math.hypot(x2 - x1, y2 - y1) / 5))
    for (let k = i === 0 ? 0 : 1; k <= n; k++) {
      const f = k / n
      pts.push({
        lat: LAT0 + (y1 + (y2 - y1) * f) / M_LAT,
        lng: LNG0 + (x1 + (x2 - x1) * f) / M_LNG,
        timestamp: BASE + 2000 * t++ + (gapAt != null && t > gapAt ? 60000 : 0),
      })
    }
  }
  return pts
}

const square = (side, endShort = 0) =>
  walk([
    [0, 0],
    [side, 0],
    [side, side],
    [0, side],
    [0, endShort],
  ])

beforeEach(() => resetTerritoryRules())

describe('checkLoopBeforeSubmit', () => {
  it('passes a big closed loop', () => {
    expect(checkLoopBeforeSubmit(square(100))).toBeNull()
  })
  it('too small: reports the area', () => {
    const c = checkLoopBeforeSubmit(square(30))
    expect(c.issue).toBe(PreSubmitIssue.TOO_SMALL)
    expect(c.areaSqMeters).toBeGreaterThan(500)
    expect(preSubmitCopy(c).why).toMatch(/You need at least 2,000 m²/)
  })
  it('not closed: reports the gap from the start', () => {
    const c = checkLoopBeforeSubmit(square(100, 40))
    expect(c.issue).toBe(PreSubmitIssue.NOT_CLOSED)
    expect(Math.round(c.gapMeters)).toBe(40)
    expect(preSubmitCopy(c)).toEqual({
      title: 'Loop not closed',
      why: 'You ended 40 m from the start. Get within 25 m.',
    })
  })
  it('a GPS gap (long pause between fixes) does not trigger a false warning', () => {
    expect(
      checkLoopBeforeSubmit(
        square(100, 0).length
          ? walk(
              [
                [0, 0],
                [100, 0],
                [100, 100],
                [0, 100],
                [0, 0],
              ],
              { gapAt: 40 }
            )
          : []
      )
    ).toBeNull()
  })
  it('unsure -> null: no usable fixes, or too few raw points', () => {
    expect(checkLoopBeforeSubmit([])).toBeNull()
    expect(checkLoopBeforeSubmit(square(100).slice(0, 1))).toBeNull()
  })
})
