import { describe, expect, it } from 'vitest'
import {
  addDays,
  daysInclusive,
  formatNpr,
  formatRate,
  formatRateCell,
  growthErrorMessage,
  presetRange,
  toCsv,
  validateRange,
} from './growthReport'

describe('rate formatting', () => {
  it('shows ratios as percentages', () => {
    expect(formatRate(0.1234)).toBe('12.3%')
    expect(formatRate(0)).toBe('0.0%')
    expect(formatRate(1)).toBe('100.0%')
  })
  it('treats null/undefined as not measurable yet', () => {
    expect(formatRate(null)).toBe('n/a yet')
    expect(formatRate(undefined)).toBe('n/a yet')
    expect(formatRateCell(null)).toBe('-')
    expect(formatRateCell(0.5)).toBe('50.0%')
  })
  it('formats NPR', () => {
    expect(formatNpr(null)).toBe('—')
    expect(formatNpr('1500.00')).toMatch(/^NPR 1.?500$/)
  })
})

describe('range presets', () => {
  it('7d/30d/90d are inclusive and end today', () => {
    for (const [id, n] of [
      ['7d', 7],
      ['30d', 30],
      ['90d', 90],
    ]) {
      const r = presetRange(id, '2026-12-07')
      expect(r.to).toBe('2026-12-07')
      expect(daysInclusive(r.from, r.to)).toBe(n)
    }
    expect(presetRange('7d', '2026-12-07').from).toBe('2026-12-01')
  })
  it('defaults to 30d for an unknown id', () => {
    expect(
      daysInclusive(...Object.values(presetRange('x', '2026-12-07')))
    ).toBe(30)
  })
  it('crosses month/year boundaries', () => {
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31')
  })
  it('validates custom ranges (max 366 days)', () => {
    expect(validateRange('2026-01-01', '2026-01-31')).toBeNull()
    expect(validateRange('2026-02-01', '2026-01-01')).toMatch(/on or before/)
    expect(validateRange('', '2026-01-01')).toMatch(/both/)
    expect(validateRange('2025-01-01', '2025-12-31')).toBeNull() // 365
    expect(validateRange('2024-01-01', '2024-12-31')).toBeNull() // 366
    expect(validateRange('2025-01-01', '2026-01-02')).toMatch(/at most 366/)
  })
})

describe('errors and csv', () => {
  it('maps backend error codes', () => {
    expect(growthErrorMessage({ errorCode: 'INVALID_DATE_RANGE' })).toMatch(
      /not valid/
    )
    expect(growthErrorMessage({ errorCode: 'DATE_RANGE_TOO_LARGE' })).toMatch(
      /too long/
    )
    expect(growthErrorMessage({ message: 'boom' })).toBe('boom')
  })
  it('escapes csv and blanks nulls', () => {
    const csv = toCsv(
      [
        { header: 'a', value: (r) => r.a },
        { header: 'b', value: (r) => r.b },
      ],
      [{ a: 'x,"y"', b: null }]
    )
    expect(csv).toBe('a,b\n"x,""y""",')
  })
})
