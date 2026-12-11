import { describe, expect, it } from 'vitest'
import {
  MIN_FILL,
  meterFill,
  modeChipLabel,
  toneKey,
  trailStats,
} from './runReport'

describe('trailStats (strip hiding rules)', () => {
  it('is empty when the run measured nothing', () => {
    expect(trailStats({})).toEqual([])
    expect(trailStats(null)).toEqual([])
    expect(trailStats({ steps: 0 })).toEqual([])
  })
  it('keeps only the measured cells', () => {
    const rows = trailStats({ steps: 6585, elevationGainMeters: 40 })
    expect(rows.map((r) => r.key)).toEqual(['steps', 'gain'])
    expect(rows.map((r) => r.label)).toEqual(['Steps', 'Gain'])
  })
  it('keeps a measured 0 m elevation (flat run) but never a null one', () => {
    const rows = trailStats({
      steps: 10,
      elevationGainMeters: 0,
      elevationLossMeters: null,
    })
    expect(rows.map((r) => r.key)).toEqual(['steps', 'gain'])
    expect(rows[1].value).toBe('0 m')
  })
  it('shows all three with the formatted values', () => {
    const rows = trailStats({
      steps: 6585,
      elevationGainMeters: 40,
      elevationLossMeters: 42,
    })
    expect(rows.map((r) => r.value)).toEqual(['6,585', '40 m', '42 m'])
  })
  it('does not turn the indoor flag into a stat cell', () => {
    expect(trailStats({ isIndoor: true, mode: 'TRAINING' })).toEqual([])
  })
})

describe('meterFill', () => {
  it('is got / needed', () => {
    expect(meterFill(500, 2000)).toBeCloseTo(0.25)
    expect(meterFill(0.0002, 0.002)).toBeCloseTo(0.1)
  })
  it('has a small visible minimum', () => {
    expect(meterFill(0, 2000)).toBe(MIN_FILL)
    expect(meterFill(1, 2000)).toBe(MIN_FILL)
  })
  it('caps at 1', () => {
    expect(meterFill(5000, 2000)).toBe(1)
  })
  it('returns null for unusable numbers so the caller can fall back', () => {
    for (const [g, n] of [
      [null, 2000],
      [100, null],
      [100, 0],
      [-1, 2000],
      [NaN, 2000],
      ['5', 2000],
    ])
      expect(meterFill(g, n)).toBeNull()
  })
})

describe('modeChipLabel / toneKey', () => {
  it('names each mode', () => {
    expect(modeChipLabel({ mode: 'TERRITORY_CAPTURE' })).toBe(
      'Territory Capture'
    )
    expect(modeChipLabel({ isTraining: true })).toBe('Training')
    expect(modeChipLabel({ isRace: true })).toBe('PvP')
    expect(modeChipLabel({ isWar: true })).toBe('Club War')
    expect(modeChipLabel({})).toBe('Territory Capture')
  })
  it('falls back to info for unknown tones', () => {
    expect(toneKey('war')).toBe('war')
    expect(toneKey('nope')).toBe('info')
  })
})
