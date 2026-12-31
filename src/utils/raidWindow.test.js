import { describe, expect, it } from 'vitest'
import { isRaidOver } from './raidWindow'

describe('isRaidOver', () => {
  const now = Date.parse('2026-05-01T12:00:00+05:45')
  const raid = (raidEndsAt) => ({ type: 'RAID', raidEndsAt })
  it('reads raidEndsAt as Nepal time', () => {
    expect(isRaidOver(raid('2026-05-01T11:59:00'), now)).toBe(true)
    expect(isRaidOver(raid('2026-05-01T12:01:00'), now)).toBe(false)
  })
  it('leaves other events and unknown end times alone', () => {
    expect(isRaidOver(raid(null), now)).toBe(false)
    expect(
      isRaidOver({ type: 'RACE', raidEndsAt: '2020-01-01T00:00:00' }, now)
    ).toBe(false)
  })
})
