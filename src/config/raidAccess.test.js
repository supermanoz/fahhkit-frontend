import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { gateRaid, raidAccessGranted, raidPaymentUiAllowed } from './raidAccess'
import { routeForPush } from '../utils/pushRouting'

const raid = (o = {}) => ({ eventId: 'e1', iAmRegistered: true, ...o })

describe('raidAccessGranted (native)', () => {
  it('entered: shown', () => {
    expect(raidAccessGranted(raid({ entered: true }), true)).toBe(true)
    expect(raidAccessGranted(raid({ eligible: true }), true)).toBe(true)
  })
  it('not entered: hidden', () => {
    expect(raidAccessGranted(raid({ entered: false }), true)).toBe(false)
    expect(raidAccessGranted(raid({ eligible: false }), true)).toBe(false)
    expect(raidAccessGranted(raid({ entered: null }), true)).toBe(false)
  })
  it('field missing (backend not shipped): hidden, even if iAmRegistered', () => {
    expect(raidAccessGranted(raid(), true)).toBe(false)
    expect(gateRaid(raid(), true)).toBeNull()
  })
  it('only a real boolean true counts', () => {
    for (const v of ['true', 1, 'yes', {}]) {
      expect(raidAccessGranted(raid({ entered: v }), true)).toBe(false)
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
  beforeEach(() => vi.resetModules())
  afterEach(() => {
    vi.doUnmock('../utils/geo')
    vi.doUnmock('../api/raid')
  })
  async function storeFor(native, answer) {
    vi.doMock('../utils/geo', () => ({ isNative: native }))
    vi.doMock('../api/raid', () => ({
      getLatestRaid: vi.fn().mockResolvedValue(answer),
    }))
    return import('../state/raidStore')
  }
  it.each([
    ['entered', { entered: true }, true],
    ['not entered', { entered: false }, false],
    ['field missing', {}, false],
  ])('native, %s', async (_n, extra, shown) => {
    const s = await storeFor(true, raid(extra))
    await s.refreshRaid('u1')
    expect(s.getRaidSnapshot().raid !== null).toBe(shown)
    expect(s.getRaidSnapshot().loaded).toBe(true)
  })
  it('a live socket push cannot resurrect a hidden raid', async () => {
    const s = await storeFor(true, raid())
    await s.refreshRaid('u1')
    s.applyLiveRaid({ eventId: 'e1', currentScore: 99 })
    expect(s.getRaidSnapshot().raid).toBeNull()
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
  it('entered:false, null (Java Boolean) and absent are all hidden', () => {
    expect(gateRaid(REAL(false), true)).toBeNull()
    expect(gateRaid(REAL(null), true)).toBeNull()
    expect(gateRaid(REAL(undefined), true)).toBeNull()
  })
})
