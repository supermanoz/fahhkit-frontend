import { describe, expect, it } from 'vitest'
import { POPUP_ORDER, popupBlockedBy, popupToShow } from './popupQueue'
import { tourWaitReason } from './tour'

describe('popup queue order', () => {
  it('is rollout -> welcome -> tour -> seasonResult -> raid -> daily', () => {
    expect(POPUP_ORDER).toEqual([
      'rollout',
      'welcome',
      'tour',
      'seasonResult',
      'raid',
      'daily',
    ])
  })
  it('a popup is blocked only by EARLIER ones', () => {
    expect(popupBlockedBy('rollout', { welcome: true, daily: true })).toBe(
      false
    )
    expect(popupBlockedBy('welcome', { rollout: true })).toBe(true)
    expect(popupBlockedBy('welcome', { tour: true, daily: true })).toBe(false)
    expect(popupBlockedBy('daily', { welcome: true })).toBe(true)
    expect(popupBlockedBy('daily', { tour: true })).toBe(true)
    expect(popupBlockedBy('daily', {})).toBe(false)
  })
  it('only one shows at a time', () => {
    expect(popupToShow({ daily: true, welcome: true, tour: true })).toBe(
      'welcome'
    )
    expect(popupToShow({ daily: true, tour: true })).toBe('tour')
    expect(popupToShow({})).toBeNull()
  })
  it('the walkthrough waits for the welcome popup', () => {
    expect(tourWaitReason({ gameReady: true, welcome: true })).toBe('welcome')
    expect(tourWaitReason({ gameReady: true, welcome: false })).toBeNull()
  })
})

import {
  activeHudTier,
  ambientAllowed,
  hudViewOpen,
  ambientWaitLeft,
  AMBIENT_MAX_WAIT_MS,
  HUD_PRIORITY,
} from './popupQueue'

describe('HUD priority tiers', () => {
  it('broadcast outranks important, which outranks ambient', () => {
    expect(activeHudTier({ broadcast: true, important: true })).toBe(
      HUD_PRIORITY.BROADCAST
    )
    expect(activeHudTier({ important: true })).toBe(HUD_PRIORITY.IMPORTANT)
    expect(activeHudTier({})).toBeNull()
  })
  it('ambient banners only show when nothing higher holds the HUD', () => {
    expect(ambientAllowed({})).toBe(true)
    expect(ambientAllowed({ broadcast: true })).toBe(false)
    expect(ambientAllowed({ important: true })).toBe(false)
  })
  it('a news post waiting (not yet current) still holds the weather back', () => {
    // GamePage passes newsPopup.pending, true even while the post is queued.
    expect(ambientAllowed({ broadcast: true })).toBe(false)
  })
  it('an important notice holds the weather back', () => {
    expect(ambientAllowed({ broadcast: true, important: false })).toBe(false)
    expect(ambientAllowed({ important: true })).toBe(false)
  })
  it('a deferred weather banner is dropped after its 20s window', () => {
    const until = 1000 + AMBIENT_MAX_WAIT_MS
    expect(AMBIENT_MAX_WAIT_MS).toBe(20000)
    expect(ambientWaitLeft(until, 1000)).toBe(20000)
    expect(ambientWaitLeft(until, until - 1)).toBe(1)
    expect(ambientWaitLeft(until, until)).toBe(0)
    expect(ambientWaitLeft(until, until + 5000)).toBe(0)
  })

  it('the boss-raid popups come after rollout / welcome / tour and before daily', () => {
    expect(popupBlockedBy('raid', { rollout: true })).toBe(true)
    expect(popupBlockedBy('raid', { welcome: true })).toBe(true)
    expect(popupBlockedBy('raid', { tour: true })).toBe(true)
    expect(popupBlockedBy('raid', { daily: true })).toBe(false)
    expect(popupBlockedBy('raid', {})).toBe(false)
    expect(popupBlockedBy('daily', { raid: true })).toBe(true)
    expect(popupToShow({ daily: true, raid: true })).toBe('raid')
    expect(popupToShow({ raid: true, tour: true })).toBe('tour')
  })
})

describe('overlay / detail views hold ambient HUD (weather, raid chips)', () => {
  it('hudViewOpen is true when any flag is set, false when none', () => {
    expect(hudViewOpen()).toBe(false)
    expect(hudViewOpen({ a: null, b: false, c: undefined, d: 0 })).toBe(false)
    expect(hudViewOpen({ territoryFocus: { focus: {} } })).toBe(true)
    expect(hudViewOpen({ menuOpen: false, viewingProfile: { id: 1 } })).toBe(
      true
    )
  })
  it('an open view blocks ambient, and it returns when the view closes', () => {
    expect(ambientAllowed({ view: true })).toBe(false)
    expect(ambientAllowed({ view: hudViewOpen({ x: null }) })).toBe(true)
  })
  it('a view does not change which popup tier is active', () => {
    expect(activeHudTier({ view: true })).toBeNull()
    expect(activeHudTier({ view: true, important: true })).toBe(
      HUD_PRIORITY.IMPORTANT
    )
  })
})
