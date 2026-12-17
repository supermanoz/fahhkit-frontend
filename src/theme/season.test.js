// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { isSeasonActive, OVERRIDE_KEY } from './season'

const at = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min)

describe('isSeasonActive', () => {
  afterEach(() => localStorage.removeItem(OVERRIDE_KEY))

  it('is off before Dec 1', () => {
    expect(isSeasonActive(at(2026, 11, 30, 23, 59), 'winter')).toBe(false)
  })
  it('is on inside the window', () => {
    expect(isSeasonActive(at(2026, 12, 1, 0, 0), 'winter')).toBe(true)
    expect(isSeasonActive(at(2026, 12, 25), 'winter')).toBe(true)
  })
  it('is still on Jan 2 evening', () => {
    expect(isSeasonActive(at(2027, 1, 2, 23, 59), 'winter')).toBe(true)
  })
  it('is off Jan 3', () => {
    expect(isSeasonActive(at(2027, 1, 3, 0, 0), 'winter')).toBe(false)
  })
  it('is off when ACTIVE_SEASON is null', () => {
    expect(isSeasonActive(at(2026, 12, 25), null)).toBe(false)
  })
  it('override on forces it on, off forces it off', () => {
    localStorage.setItem(OVERRIDE_KEY, 'on')
    expect(isSeasonActive(at(2026, 6, 1))).toBe(true)
    localStorage.setItem(OVERRIDE_KEY, 'off')
    expect(isSeasonActive(at(2026, 12, 25))).toBe(false)
  })
})
