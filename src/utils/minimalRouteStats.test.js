import { describe, expect, it } from 'vitest'
import { minimalRouteStats } from './shareCanvas'

describe('minimalRouteStats', () => {
  it('has the four stats and no steps/climb', () => {
    const rows = minimalRouteStats({
      distance: 5000,
      duration: 1800,
      area: 465000,
    })
    expect(rows.map((r) => r.label)).toEqual([
      'Distance',
      'Time',
      'Avg speed',
      'Area captured',
    ])
    expect(rows[2].value).toBe('10.0 km/h')
    expect(rows[3].value).toBe('0.465 km²')
  })
  it('omits area when missing (training runs)', () => {
    const rows = minimalRouteStats({ distance: 5000, duration: 1800 })
    expect(rows.map((r) => r.label)).not.toContain('Area captured')
  })
  it('adds real Steps / Elevation, skips Mode and missing ones', () => {
    const rows = minimalRouteStats({
      distance: 5000,
      duration: 1800,
      extraStats: [
        { label: 'Mode', value: 'Indoor' },
        { label: 'Steps', value: '17,932' },
        { label: 'Climb', value: '1,221 m' },
      ],
    })
    expect(rows.map((r) => r.label)).toEqual([
      'Distance',
      'Time',
      'Avg speed',
      'Steps',
      'Elevation',
    ])
    expect(
      minimalRouteStats({ distance: 5000, duration: 1800 }).map((r) => r.label)
    ).not.toContain('Steps')
  })
})
