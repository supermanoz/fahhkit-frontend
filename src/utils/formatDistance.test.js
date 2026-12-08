import { describe, expect, it } from 'vitest'
import { formatKm } from './formatDistance'

describe('formatKm', () => {
  it('formats lifetime km', () => {
    expect(formatKm(0)).toBe('0 km')
    expect(formatKm(null)).toBe('0 km')
    expect(formatKm(undefined)).toBe('0 km')
    expect(formatKm(5.5)).toBe('5.5 km')
    expect(formatKm(128.43)).toBe('128.4 km')
    expect(formatKm(1200.9)).toBe('1,200.9 km')
  })
})
