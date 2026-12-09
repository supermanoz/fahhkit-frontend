import { describe, expect, it } from 'vitest'
import {
  getStageKey,
  stageAt,
  stageForFrame,
  STAGE_ANCHORS,
} from './stageAnchors'

describe('stageAnchors', () => {
  it('maps heroes to stages, default for everyone else', () => {
    expect(getStageKey('Blaze')).toBe('blaze')
    expect(getStageKey('phantom')).toBe('phantom')
    expect(getStageKey('comet')).toBe('default')
    expect(getStageKey(undefined)).toBe('default')
  })

  it.each(Object.keys(STAGE_ANCHORS))(
    '%s: platform spans the frame, feet at (W/2, 0.88H)',
    (key) => {
      const a = STAGE_ANCHORS[key]
      const s = stageForFrame(a, 180, 240)
      expect(s.width).toBeCloseTo(180 / a.platformW)
      expect(s.height).toBeCloseTo((s.width * 1312) / 1199)
      expect(s.left).toBeCloseTo(90 - a.feetX * s.width)
      expect(s.top).toBeCloseTo(0.88 * 240 - a.feetY * s.height)
      expect(s.heroH).toBeCloseTo(0.65 * 180)
      expect(s.shadowW).toBeCloseTo(0.45 * 180)
    }
  )

  it('caps the hero so it fits a short frame', () => {
    const s = stageForFrame(STAGE_ANCHORS.default, 400, 150)
    expect(s.heroH).toBeLessThanOrEqual(0.84 * 150 + 0.001)
  })

  it('stageAt gives the same feet point from a laid-out stage', () => {
    const a = STAGE_ANCHORS.blaze
    const s = stageAt(a, 300, 10, 20)
    expect(s.feet.x).toBeCloseTo(10 + a.feetX * 300)
    expect(s.heroH).toBeCloseTo(0.65 * a.platformW * 300)
  })
})
