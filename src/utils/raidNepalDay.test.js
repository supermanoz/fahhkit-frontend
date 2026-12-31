// @vitest-environment jsdom
// One attack per NEPAL day of the run's start, wherever the phone is.
import { beforeEach, describe, expect, it } from 'vitest'
import { msUntilNepalMidnight, nepalDayKey, startedToday } from './raidState'
import {
  attackMarkerBlocks,
  noteRaidAttack,
  readAttackMarker,
} from './raidAttackMarker'
import { fightBlockReason } from './raidFight'

const at = (iso) => Date.parse(iso)
// Nepal midnight is 18:15 UTC.
const BEFORE = at('2026-12-29T18:14:00Z')
const AFTER = at('2026-12-29T18:16:00Z')

beforeEach(() => localStorage.clear())

describe('Nepal date', () => {
  it('the day turns at 18:15 UTC', () => {
    expect(nepalDayKey(BEFORE)).toBe('2026-12-29')
    expect(nepalDayKey(AFTER)).toBe('2026-12-30')
    expect(msUntilNepalMidnight(BEFORE)).toBe(60 * 1000)
  })

  it('a run is judged by when it started, server times included', () => {
    expect(startedToday(BEFORE, AFTER)).toBe(false)
    expect(startedToday('2026-12-30T00:05:00', AFTER)).toBe(true)
    expect(startedToday('2026-12-29T23:55:00', AFTER)).toBe(false)
  })

  it('the phone marker blocks only that Nepal day', () => {
    noteRaidAttack('u1', 'e1', BEFORE)
    const marker = readAttackMarker('u1', 'e1')
    expect(attackMarkerBlocks(marker, BEFORE)).toBe(true)
    expect(attackMarkerBlocks(marker, AFTER)).toBe(false)
    expect(fightBlockReason({ eventId: 'e1', marker, now: AFTER })).toBeNull()
  })
})
