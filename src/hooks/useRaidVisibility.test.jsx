// @vitest-environment jsdom
// The one gate for the boss raid: what shows with no raid, an open one, in the
// 24 h after it closes, and later with a reward still unclaimed.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
} from '@testing-library/react'

const api = vi.hoisted(() => ({
  getCurrentRaid: vi.fn(),
  getLatestRaid: vi.fn(),
  getEvent: vi.fn(),
  getMyRaidChoices: vi.fn(),
  getMyRaidRank: vi.fn(),
  getRaidRewards: vi.fn(),
}))
vi.mock('../api/raid', () => api)
vi.mock('../config/features', () => ({ RAID_ENABLED: true }))

import { useRaidVisibility } from './useRaid'
import { useRaidPopup } from './useRaidPopup'
import RaidChip, { RaidClaimChip } from '../components/raid/RaidChip'
import { refreshRaid, resetRaid } from '../state/raidStore'
import { preflightFight } from '../utils/raidFight'
import { RAID_ACTION, raidAction } from '../utils/raidState'
import { raidPhase } from '../utils/raidVisibility'

const HOUR = 3600 * 1000
const at = (hours) => new Date(Date.now() + hours * HOUR).toISOString()

const open = (o = {}) => ({
  eventId: 'e1',
  boss: { name: 'Frost Wyrm' },
  targetScore: 5000,
  currentScore: 1000,
  startsAt: at(-2),
  endsAt: at(20),
  defeated: false,
  iAmRegistered: true,
  iHaveFought: true,
  myDamage: 25,
  hasPendingRewardChoice: false,
  ...o,
})
// As /latest sends a beaten raid: no defeatedAt, the event has it.
const beaten = (o = {}) => open({ defeated: true, currentScore: 5000, ...o })

function server({ current = null, latest = null, defeatedAt = null } = {}) {
  api.getCurrentRaid.mockResolvedValue(current)
  api.getLatestRaid.mockResolvedValue(latest)
  api.getEvent.mockResolvedValue({
    status: 'PUBLISHED',
    raidDefeatedAt: defeatedAt,
  })
}

// What GamePage mounts from the gate.
function Hud() {
  const { raid, claim } = useRaidVisibility('u1')
  const popup = useRaidPopup({ userId: 'u1', raid, claim })
  return (
    <>
      {raid && <RaidChip raid={raid} now={Date.now()} onOpen={() => {}} />}
      {claim && claim.eventId !== raid?.eventId && (
        <RaidClaimChip onOpen={popup.openPicker} />
      )}
      <output data-testid="popup">
        {popup.kind ? `${popup.kind}:${popup.raid.eventId}` : ''}
      </output>
    </>
  )
}
const settle = () => act(async () => {})
const hud = async () => {
  const view = render(<Hud />)
  await settle()
  return view
}
const popup = () => screen.getByTestId('popup').textContent
const gate = async () => {
  const hook = renderHook(() => useRaidVisibility('u1'))
  await settle()
  return hook.result
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  resetRaid()
  api.getMyRaidChoices.mockResolvedValue([])
  server()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('no raid', () => {
  it('renders nothing of it', async () => {
    await hud()
    expect(screen.queryByRole('button')).toBeNull()
    expect(popup()).toBe('')
  })
})

describe('open raid', () => {
  it('shows, and a run may be logged to it', async () => {
    server({ current: open(), latest: open() })
    await hud()
    expect(screen.getByTestId('raid-chip')).toBeTruthy()
    const result = await gate()
    expect(result.current.phase).toBe('open')
    expect(result.current.openRaid.eventId).toBe('e1')
  })

  it('appears on the next read once it opens', async () => {
    await hud()
    server({ current: open(), latest: open() })
    await act(() => refreshRaid('u1'))
    expect(screen.getByTestId('raid-chip')).toBeTruthy()
  })

  it('not started yet: shown, but no run and no Fight', async () => {
    const soon = open({ startsAt: at(2) })
    server({ current: soon, latest: soon })
    const result = await gate()
    expect(result.current.raid).not.toBeNull()
    expect(result.current.openRaid).toBeNull()
    expect(raidAction(soon)).toBe(RAID_ACTION.UPCOMING)
    const res = await preflightFight({
      offline: false,
      refresh: result.current.refresh,
      userId: 'u1',
    })
    expect(res).toEqual({ ok: false, reason: 'not-started' })
  })

  it('wins over an older beaten raid that /latest prefers', async () => {
    server({ current: open({ eventId: 'e2' }), latest: beaten() })
    const result = await gate()
    expect(result.current.openRaid.eventId).toBe('e2')
  })
})

describe('closed under 24 h: results only', () => {
  it('defeated: chip and results popup, nothing to run', async () => {
    server({ latest: beaten(), defeatedAt: at(-1) })
    await hud()
    expect(screen.getByTestId('raid-chip')).toBeTruthy()
    expect(popup()).toBe('defeat:e1')
    const result = await gate()
    expect(result.current.phase).toBe('grace')
    expect(result.current.openRaid).toBeNull()
    expect(raidAction(result.current.raid)).toBe(RAID_ACTION.DEFEATED)
  })

  it('timed out: /latest drops it, the held raid carries the 24 h', async () => {
    server({ current: open(), latest: open() })
    await act(() => refreshRaid('u1'))
    server()
    api.getEvent.mockResolvedValue({
      status: 'COMPLETED',
      raidEndsAt: at(-1),
    })
    const result = await gate()
    expect(result.current.phase).toBe('grace')
    expect(result.current.openRaid).toBeNull()
  })

  it('called off: gone at once', async () => {
    server({ current: open(), latest: open() })
    await act(() => refreshRaid('u1'))
    server()
    api.getEvent.mockResolvedValue({ status: 'CANCELLED' })
    const result = await gate()
    expect(result.current.raid).toBeNull()
  })

  it('a defeat whose time cannot be read shows nothing', async () => {
    server({ latest: beaten() })
    api.getEvent.mockRejectedValue(new Error('down'))
    await hud()
    expect(screen.queryByRole('button')).toBeNull()
  })
})

describe('over 24 h', () => {
  it('everything is hidden', async () => {
    server({ latest: beaten(), defeatedAt: at(-25) })
    await hud()
    expect(screen.queryByRole('button')).toBeNull()
    expect(popup()).toBe('')
  })

  it('goes from shown to hidden as time passes', () => {
    const raid = beaten({ defeatedAt: at(-23) })
    expect(raidPhase(raid)).toBe('grace')
    expect(raidPhase(raid, Date.now() + 2 * HOUR)).toBeNull()
  })

  it('an unclaimed reward stays reachable, without popping up', async () => {
    const owed = beaten({ hasPendingRewardChoice: true })
    server({ latest: owed, defeatedAt: at(-30) })
    await hud()
    expect(screen.queryByTestId('raid-chip')).toBeNull()
    expect(popup()).toBe('')
    fireEvent.click(screen.getByTestId('raid-claim-chip'))
    expect(popup()).toBe('picker:e1')
  })

  it('the claim outlives /latest and goes once claimed', async () => {
    const owed = beaten({ hasPendingRewardChoice: true })
    server({ latest: owed, defeatedAt: at(-30) })
    await hud()
    server()
    api.getMyRaidChoices.mockResolvedValue([{ groupId: 'g1' }])
    await act(() => refreshRaid('u1'))
    expect(screen.getByTestId('raid-claim-chip')).toBeTruthy()
    api.getMyRaidChoices.mockResolvedValue([])
    await act(() => refreshRaid('u1'))
    expect(screen.queryByRole('button')).toBeNull()
  })
})

describe('fetch errors keep the last known state', () => {
  const down = () => {
    api.getCurrentRaid.mockRejectedValue(new Error('down'))
    api.getLatestRaid.mockRejectedValue(new Error('down'))
  }

  it('the open raid stays up', async () => {
    server({ current: open(), latest: open() })
    await hud()
    down()
    await act(() => refreshRaid('u1'))
    expect(screen.getByTestId('raid-chip')).toBeTruthy()
  })

  it('also after an app restart, from the cache', async () => {
    server({ current: open(), latest: open() })
    await act(() => refreshRaid('u1'))
    resetRaid()
    down()
    await hud()
    expect(screen.getByTestId('raid-chip')).toBeTruthy()
  })

  it('/latest alone never opens a raid', async () => {
    api.getCurrentRaid.mockRejectedValue(new Error('down'))
    api.getLatestRaid.mockResolvedValue(open())
    await hud()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('nothing held and nothing readable: nothing shown', async () => {
    down()
    await hud()
    expect(screen.queryByRole('button')).toBeNull()
  })
})

describe('defeat popup', () => {
  it('stays up through later reads, and never returns once closed', async () => {
    server({ latest: beaten(), defeatedAt: at(-1) })
    const { result } = renderHook(() =>
      useRaidPopup({ userId: 'u1', raid: beaten({ defeatedAt: at(-1) }) })
    )
    await settle()
    act(() => result.current.openPicker())
    expect(result.current.kind).toBe('defeat')
    act(() => result.current.closeDefeat())
    expect(result.current.kind).toBeNull()
  })
})
