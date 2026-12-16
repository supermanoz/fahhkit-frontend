import { describe, expect, it } from 'vitest'
import { RUN_MODE, getRunMode, getRunModeLabel } from './runModeLabel'

describe('getRunMode', () => {
  it('a raid run reads "Boss Fight" in the run header and notification', () => {
    expect(getRunMode({ isRaid: true })).toBe(RUN_MODE.BOSS)
    expect(getRunModeLabel(RUN_MODE.BOSS)).toBe('Boss Fight')
    expect(getRunModeLabel(RUN_MODE.BOSS, 'paused')).toBe('Boss Fight · Paused')
  })
  it('keeps the existing order and the plain default', () => {
    expect(getRunMode()).toBe(RUN_MODE.CONQUER)
    expect(getRunMode({ isTraining: true })).toBe(RUN_MODE.TRAINING)
    expect(getRunMode({ clubWarId: 'w' })).toBe(RUN_MODE.CLUB_WAR)
    expect(getRunMode({ challengeId: 'c' })).toBe(RUN_MODE.PVP)
    expect(getRunMode({ isRaid: false })).toBe(RUN_MODE.CONQUER)
  })
})
