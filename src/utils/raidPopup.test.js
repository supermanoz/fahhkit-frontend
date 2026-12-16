// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import {
  hasSeenDefeat,
  markDefeatSeen,
  nextRaidPopup,
  raidBackTarget,
  shouldShowDefeat,
  shouldShowPicker,
} from './raidPopup'

beforeEach(() => localStorage.clear())
const raid = (o = {}) => ({
  eventId: 'e1',
  defeated: true,
  iHaveFought: true,
  hasPendingRewardChoice: false,
  ...o,
})

describe('defeat popup gating', () => {
  it('only when the boss is defeated AND I fought', () => {
    expect(shouldShowDefeat(raid())).toBe(true)
    expect(shouldShowDefeat(raid({ iHaveFought: false }))).toBe(false)
    expect(shouldShowDefeat(raid({ defeated: false }))).toBe(false)
    expect(
      shouldShowDefeat(raid({ defeated: false, iHaveFought: false }))
    ).toBe(false)
    expect(shouldShowDefeat(null)).toBe(false)
    expect(shouldShowDefeat(undefined)).toBe(false)
  })
  it('missing / truthy-but-not-true flags do not count', () => {
    expect(shouldShowDefeat({ eventId: 'e1' })).toBe(false)
    expect(shouldShowDefeat(raid({ defeated: 1 }))).toBe(false)
    expect(shouldShowDefeat(raid({ iHaveFought: 'yes' }))).toBe(false)
  })
  it('never once it was seen', () => {
    expect(shouldShowDefeat(raid(), { seen: true })).toBe(false)
  })
})

describe('once per raid and player (localStorage)', () => {
  it('remembers per user AND per event', () => {
    expect(hasSeenDefeat('u1', 'e1')).toBe(false)
    markDefeatSeen('u1', 'e1')
    expect(hasSeenDefeat('u1', 'e1')).toBe(true)
    expect(hasSeenDefeat('u2', 'e1')).toBe(false)
    expect(hasSeenDefeat('u1', 'e2')).toBe(false)
  })
  it('without a user or an event there is nobody to show it to', () => {
    expect(hasSeenDefeat(null, 'e1')).toBe(true)
    expect(hasSeenDefeat('u1', null)).toBe(true)
    expect(() => markDefeatSeen(null, 'e1')).not.toThrow()
    expect(localStorage.length).toBe(0)
  })
  it('broken storage never throws', () => {
    const real = Storage.prototype.getItem
    Storage.prototype.getItem = () => {
      throw new Error('blocked')
    }
    expect(() => hasSeenDefeat('u1', 'e1')).not.toThrow()
    Storage.prototype.getItem = real
    const set = Storage.prototype.setItem
    Storage.prototype.setItem = () => {
      throw new Error('full')
    }
    expect(() => markDefeatSeen('u1', 'e1')).not.toThrow()
    Storage.prototype.setItem = set
  })
})

describe('reward picker gating', () => {
  it('while a choice is waiting, until dismissed this session', () => {
    expect(shouldShowPicker(raid({ hasPendingRewardChoice: true }))).toBe(true)
    expect(
      shouldShowPicker(raid({ hasPendingRewardChoice: true }), {
        dismissed: true,
      })
    ).toBe(false)
    expect(shouldShowPicker(raid())).toBe(false)
    expect(shouldShowPicker(null)).toBe(false)
  })
  it('does not depend on having fought or the boss being defeated (server decides)', () => {
    expect(
      shouldShowPicker({
        hasPendingRewardChoice: true,
        defeated: false,
        iHaveFought: false,
      })
    ).toBe(true)
  })
})

describe('nextRaidPopup', () => {
  it('defeat first, then the picker, then nothing', () => {
    const r = raid({ hasPendingRewardChoice: true })
    expect(nextRaidPopup(r)).toBe('defeat')
    expect(nextRaidPopup(r, { defeatSeen: true })).toBe('picker')
    expect(
      nextRaidPopup(r, { defeatSeen: true, pickerDismissed: true })
    ).toBeNull()
  })
  it('a defeated raid the player did not fight: nothing (no picker either without a choice)', () => {
    expect(nextRaidPopup(raid({ iHaveFought: false }))).toBeNull()
  })
})

describe('Android Back layers (raid)', () => {
  it('nothing open: Back is not ours', () => {
    expect(raidBackTarget()).toBeNull()
    expect(raidBackTarget({ screenOpen: false })).toBeNull()
  })
  it('the raid screen alone: closes the screen', () => {
    expect(raidBackTarget({ screenOpen: true })).toBe('screen')
  })
  it('the defeat popup and the reward picker are layers of their own', () => {
    expect(raidBackTarget({ popup: 'defeat' })).toBe('defeat')
    expect(raidBackTarget({ popup: 'picker' })).toBe('picker')
  })
  it('topmost first: confirm, then picker / defeat, then the screen', () => {
    expect(raidBackTarget({ screenOpen: true, popup: 'picker' })).toBe('picker')
    expect(raidBackTarget({ screenOpen: true, popup: 'defeat' })).toBe('defeat')
    expect(
      raidBackTarget({ screenOpen: true, confirmOpen: true, popup: 'picker' })
    ).toBe('confirm')
    expect(raidBackTarget({ screenOpen: true, confirmOpen: true })).toBe(
      'confirm'
    )
  })
})
