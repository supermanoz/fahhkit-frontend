import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  RAID_APP_ACCESS_GATE,
  gateRaid as gate3,
  raidAccessGranted as granted3,
  raidPaymentUiAllowed,
} from './raidAccess'
import { routeForPush } from '../utils/pushRouting'

const raid = (o = {}) => ({ eventId: 'e1', iAmRegistered: true, ...o })
// The tests below are about the gate being ON (store review builds); the
// constant's own value and the gate-off behaviour have their own describes.
const raidAccessGranted = (r, native, gate = true) => granted3(r, native, gate)
const gateRaid = (r, native, gate = true) => gate3(r, native, gate)

describe('RAID_APP_ACCESS_GATE', () => {
  it('is on in the committed (store) code', () => {
    expect(RAID_APP_ACCESS_GATE).toBe(true)
  })
})

describe('gate OFF: the app sees the raid exactly like the web', () => {
  it.each([true, false])('native=%s: every answer is used as is', (native) => {
    for (const extra of [
      {},
      { entered: false },
      { entered: null },
      { entered: true },
      { iAmRegistered: false },
    ]) {
      const r = raid(extra)
      expect(gate3(r, native, false)).toBe(r)
      expect(granted3(r, native, false)).toBe(true)
    }
  })
  it('still no raid when there is no raid', () => {
    expect(gate3(null, true, false)).toBeNull()
    expect(gate3(undefined, false, false)).toBeNull()
  })
  it('the default is the constant (off): native shows an answer with no field', () => {
    const r = raid()
    expect(gate3(r, true)).toBe(r)
  })
  it('payment UI stays off in the apps, on for the web (unchanged)', () => {
    expect(raidPaymentUiAllowed(true)).toBe(false)
    expect(raidPaymentUiAllowed(false)).toBe(true)
  })
})

describe('raidAccessGranted (native)', () => {
  it('entered: shown', () => {
    expect(raidAccessGranted(raid({ entered: true }), true)).toBe(true)
    expect(raidAccessGranted(raid({ eligible: true }), true)).toBe(true)
  })
  it('not entered: hidden', () => {
    expect(
      raidAccessGranted(raid({ entered: false, iAmRegistered: false }), true)
    ).toBe(false)
    expect(
      raidAccessGranted(raid({ eligible: false, iAmRegistered: false }), true)
    ).toBe(false)
    expect(
      raidAccessGranted(raid({ entered: null, iAmRegistered: false }), true)
    ).toBe(false)
  })
  it('field missing: hidden unless iAmRegistered is true', () => {
    expect(raidAccessGranted(raid({ iAmRegistered: false }), true)).toBe(false)
    expect(raidAccessGranted(raid({ iAmRegistered: null }), true)).toBe(false)
    expect(gateRaid(raid({ iAmRegistered: undefined }), true)).toBeNull()
  })
  it('iAmRegistered === true alone lets it through (gate on)', () => {
    const r = raid({ iAmRegistered: true })
    expect(raidAccessGranted(r, true)).toBe(true)
    expect(gateRaid(r, true)).toBe(r)
    expect(raidAccessGranted(raid({ iAmRegistered: 'true' }), true)).toBe(false)
  })
  it('only a real boolean true counts', () => {
    for (const v of ['true', 1, 'yes', {}]) {
      expect(
        raidAccessGranted(raid({ entered: v, iAmRegistered: false }), true)
      ).toBe(false)
    }
  })
  it('no raid at all: hidden', () => {
    expect(raidAccessGranted(null, true)).toBe(false)
    expect(gateRaid(undefined, true)).toBeNull()
  })
  it('never allows payment UI', () => {
    expect(raidPaymentUiAllowed(true)).toBe(false)
  })
})

describe('raidAccessGranted (web)', () => {
  it('is unchanged: every raid shows, payment UI on', () => {
    const r = raid()
    expect(gateRaid(r, false)).toBe(r)
    expect(raidAccessGranted(raid({ entered: false }), false)).toBe(true)
    expect(raidPaymentUiAllowed(false)).toBe(true)
  })
})

describe('push deep links', () => {
  it('a raid push has no route, so a tap stays on the main screen', () => {
    expect(routeForPush({ type: 'RAID', eventId: 'e1' })).toBeNull()
    expect(routeForPush({ type: 'RAID_DEFEATED' })).toBeNull()
  })
})

describe('native store gate', () => {
  beforeEach(() => {
    vi.resetModules()
    globalThis.localStorage?.clear()
  })
  afterEach(() => {
    vi.doUnmock('../utils/geo')
    vi.doUnmock('../api/raid')
    vi.doUnmock('../config/raidAccess')
  })
  async function storeFor(native, answer, gate = true) {
    vi.doMock('../utils/geo', () => ({ isNative: native }))
    // the store's gate, with the platform and the constant pinned
    vi.doMock('../config/raidAccess', async (orig) => {
      const real = await orig()
      return { ...real, gateRaid: (r) => real.gateRaid(r, native, gate) }
    })
    vi.doMock('../api/raid', () => ({
      getCurrentRaid: vi.fn().mockResolvedValue(answer),
      getLatestRaid: vi.fn().mockResolvedValue(answer),
    }))
    return import('../state/raidStore')
  }
  it.each([
    ['entered', { entered: true }, true],
    ['not entered', { entered: false, iAmRegistered: false }, false],
    ['field missing, registered', {}, true],
    ['field missing, not registered', { iAmRegistered: false }, false],
  ])('native, gate on, %s', async (_n, extra, shown) => {
    const s = await storeFor(true, raid(extra))
    await s.refreshRaid('u1')
    expect(s.getRaidSnapshot().raid !== null).toBe(shown)
    expect(s.getRaidSnapshot().loaded).toBe(true)
  })
  it('a live socket push cannot resurrect a hidden raid', async () => {
    const s = await storeFor(true, raid({ iAmRegistered: false }))
    await s.refreshRaid('u1')
    s.applyLiveRaid({ eventId: 'e1', currentScore: 99 })
    expect(s.getRaidSnapshot().raid).toBeNull()
  })
  it('native, gate off: the raid shows whatever the field says', async () => {
    const s = await storeFor(
      true,
      raid({ entered: false, iAmRegistered: false }),
      false
    )
    await s.refreshRaid('u1')
    expect(s.getRaidSnapshot().raid).not.toBeNull()
    s.applyLiveRaid({ eventId: 'e1', currentScore: 99 })
    expect(s.getRaidSnapshot().raid.currentScore).toBe(99)
  })
  it('web shows the raid whatever the field says', async () => {
    const s = await storeFor(false, raid())
    await s.refreshRaid('u1')
    expect(s.getRaidSnapshot().raid).not.toBeNull()
  })
})

// RaidCurrentResponse as the backend serialises it (GET /v1/raid/latest, after
// the client unwraps { status, data }) plus the new top-level `entered`.
const REAL = (entered) => ({
  eventId: 'ev-1',
  name: 'Frost Wyrm raid',
  boss: { id: 'b1', name: 'Frost Wyrm', tagline: 't', portraitUrl: '/p.png' },
  targetScore: 5000.0,
  currentScore: 1200.5,
  endsAt: '2026-12-31T18:00:00',
  defeated: false,
  iAmRegistered: true,
  iHaveFought: false,
  ...(entered === undefined ? {} : { entered }),
})

describe('against the real /v1/raid/latest shape (native)', () => {
  it('entered:true passes the whole response through untouched', () => {
    const r = REAL(true)
    expect(gateRaid(r, true)).toBe(r)
  })
  it('entered:false, null (Java Boolean) and absent: hidden unless iAmRegistered', () => {
    const notIn = (e) => ({ ...REAL(e), iAmRegistered: false })
    expect(gateRaid(notIn(false), true)).toBeNull()
    expect(gateRaid(notIn(null), true)).toBeNull()
    expect(gateRaid(notIn(undefined), true)).toBeNull()
    // the real shape with iAmRegistered:true is let through by the new rule
    expect(gateRaid(REAL(undefined), true)).not.toBeNull()
  })
})
