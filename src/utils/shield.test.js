import { describe, expect, it } from 'vitest'
import {
  formatShieldRemaining,
  parseShieldedUntil,
  shieldRemainingMs,
  shieldTooSmallReason,
  buyShieldsSequentially,
} from './shield'

describe('shield helpers', () => {
  it('reads a zone-less value as Kathmandu wall clock (like season dates)', () => {
    expect(parseShieldedUntil('2026-11-30T12:00:00')).toBe(
      Date.parse('2026-11-30T12:00:00+05:45')
    )
    expect(parseShieldedUntil(null)).toBeNull()
    expect(parseShieldedUntil('2026-11-30T12:00:00Z')).toBe(
      Date.parse('2026-11-30T12:00:00Z')
    )
  })
  it('formats remaining time', () => {
    expect(formatShieldRemaining(0)).toBe('')
    expect(formatShieldRemaining(30_000)).toBe('1m')
    expect(formatShieldRemaining((5 * 60 + 12) * 60_000)).toBe('5h 12m')
    expect(formatShieldRemaining(24 * 3_600_000)).toBe('24h 0m')
    expect(formatShieldRemaining(50 * 3_600_000)).toBe('2d 2h')
    expect(shieldRemainingMs(1000, 2000)).toBe(0)
  })
  it('flags too-small shields', () => {
    expect(shieldTooSmallReason({ shieldMaxAreaSqMeters: 500 }, 400)).toBeNull()
    expect(shieldTooSmallReason({ shieldMaxAreaSqMeters: 500 }, 900)).toMatch(
      /Too small/
    )
  })
  it('buys one at a time and stops at the first error', async () => {
    let n = 0
    const r = await buyShieldsSequentially({ id: 'x' }, 3, async () => {
      if (++n === 2) throw new Error('no coins')
      return {}
    })
    expect(r.bought).toBe(1)
    expect(r.error.message).toBe('no coins')
    expect(n).toBe(2)
  })
})
