import { describe, expect, it } from 'vitest'
import {
  LATE_TERRITORY_COPY,
  LATE_TERRITORY_DAYS,
  LATE_TERRITORY_HOURS,
  hoursLeftForTerritory,
  isLateForTerritory,
  formatRunAge,
  isUploadSoon,
  runAgeHours,
} from './runLate'

const NOW = Date.parse('2026-03-10T12:00:00Z')
const ago = (h) => new Date(NOW - h * 3600 * 1000).toISOString()

describe('late territory rule (7 days)', () => {
  it('a run under 7 days old can still claim territory', () => {
    expect(isLateForTerritory(ago(LATE_TERRITORY_HOURS - 0.1), NOW)).toBe(false)
    expect(Math.round(hoursLeftForTerritory(ago(160), NOW))).toBe(8)
  })
  it('7 days or older cannot (matches the server: >= late-max-age-hours)', () => {
    expect(isLateForTerritory(ago(LATE_TERRITORY_HOURS), NOW)).toBe(true)
    expect(isLateForTerritory(ago(200), NOW)).toBe(true)
    expect(hoursLeftForTerritory(ago(200), NOW)).toBe(0)
  })
  it('a bad date or a future end time is never "late"', () => {
    expect(runAgeHours('nope', NOW)).toBe(0)
    expect(isLateForTerritory('nope', NOW)).toBe(false)
    expect(isLateForTerritory(ago(-5), NOW)).toBe(false)
  })
  it('the message tells the player territory will not count, in plain words', () => {
    expect(LATE_TERRITORY_COPY.message).toMatch(
      /too late to claim territory \(over 7 days\)/
    )
    expect(LATE_TERRITORY_COPY.message).toMatch(/still earned XP and score/)
    expect(LATE_TERRITORY_COPY.message).not.toMatch(/LATE_NO_TERRITORY/)
  })
})

describe('single source of truth for the day limits', () => {
  it('the hours are derived from the 7-day constant', () => {
    expect(LATE_TERRITORY_HOURS).toBe(LATE_TERRITORY_DAYS * 24)
    expect(LATE_TERRITORY_DAYS).toBe(7)
  })
  it('no copy mentions 48 hours', () => {
    expect(JSON.stringify(LATE_TERRITORY_COPY)).not.toMatch(/48/)
    expect(LATE_TERRITORY_COPY.queuedWarning).toBe(
      'Upload within 7 days to still claim territory'
    )
  })
  it('"upload soon" starts at 13 days and names the 14-day limit', () => {
    expect(isUploadSoon(ago(12 * 24), NOW)).toBe(false)
    expect(isUploadSoon(ago(13 * 24), NOW)).toBe(true)
    expect(LATE_TERRITORY_COPY.uploadSoon).toBe(
      "Upload soon - runs older than 14 days can't be saved"
    )
  })
  it('formats the age of a queued run', () => {
    expect(formatRunAge(ago(0.25), NOW)).toBe('15 min')
    expect(formatRunAge(ago(5), NOW)).toBe('5 h')
    expect(formatRunAge(ago(72), NOW)).toBe('3 days')
  })
})
