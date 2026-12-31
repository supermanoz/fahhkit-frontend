// @vitest-environment jsdom
// The 250-player raid on the frontend. See docs/raid-audit.md.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const api = vi.hoisted(() => ({
  getRaidTop: vi.fn(),
  getEvent: vi.fn(),
  getMyRaidRank: vi.fn(),
  getRaidRewards: vi.fn(),
  getLatestRaid: vi.fn(),
}))
vi.mock('../../api/raid', async () => {
  const { raidApiExtras } = await import('../raidApiMock')
  return { ...raidApiExtras(api.getLatestRaid), ...api }
})

import { ApiError } from '../../api/client'
import RaidDefeatPopup from '../../components/raid/RaidDefeatPopup'
import RaidScreen from '../../components/raid/RaidScreen'
import {
  DEFEAT_REFETCH_MS,
  applyLiveRaid,
  refreshRaid,
  resetRaid,
} from '../../state/raidStore'
import { buildPickerGroups, claimWindow } from '../../utils/raidRewards'
import {
  estimateDamage,
  normalizeTopFighters,
  raidDamageOf,
  serverMs,
} from '../../utils/raidState'
import { buildApi } from './apiMocks'
import { damageOf, judgeRuns } from './model'

const sim = buildApi()
const TARGET = sim.scenario.targetScore
const me = sim.top[40]

const raid = (o = {}) => ({
  eventId: 'e1',
  boss: { name: 'Frost Wyrm' },
  targetScore: TARGET,
  currentScore: 0,
  endsAt: '2099-01-01T00:00:00',
  defeated: false,
  iAmRegistered: true,
  iHaveFought: false,
  attackedToday: false,
  myDamage: 0,
  hasPendingRewardChoice: false,
  ...o,
})
const show = (r) =>
  render(
    <MemoryRouter>
      <RaidScreen
        raid={r}
        userId={me.userId}
        refresh={vi.fn().mockResolvedValue(null)}
        onClose={() => {}}
        onFight={() => {}}
      />
    </MemoryRouter>
  )
const dock = () => screen.getByTestId('raid-dock').dataset.state
const hpBar = () =>
  screen.getByRole('progressbar').getAttribute('aria-valuenow')

beforeEach(() => {
  vi.clearAllMocks()
  resetRaid()
  api.getRaidTop.mockResolvedValue(sim.top.slice(0, 10))
  api.getEvent.mockResolvedValue({ entryFee: 100 })
  api.getMyRaidRank.mockResolvedValue({
    rank: me.rank,
    damage: me.damage,
    shareOfTarget: me.shareOfTarget,
    totalParticipants: sim.top.length,
  })
  api.getRaidRewards.mockResolvedValue(sim.rewards)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('the model itself', () => {
  it('is deterministic and covers the scenario', () => {
    expect(buildApi().board).toEqual(sim.board)
    expect(
      sim.scenario.players.filter((p) => p.payment === 'PAID')
    ).toHaveLength(260)
    expect(sim.scenario.players).toHaveLength(270)
    expect(sim.score).toBeGreaterThan(TARGET)
    const codes = judgeRuns(sim.scenario, sim.scenario.runs)
      .map((v) => v.code)
      .filter(Boolean)
    expect(codes.filter((c) => c === 'RAID_ALREADY_FOUGHT_TODAY')).toHaveLength(
      10
    )
    expect(
      codes.filter((c) => c === 'PAID_REGISTRATION_REQUIRED')
    ).toHaveLength(10)
  })
})

describe('damage shown by the app = damage the server scores', () => {
  const heroes = {
    Blaze: { heroPaceMult: 1.05 },
    Bolt: { heroBaseEffortMult: 1.15 },
  }
  it('live estimate, every run without a climb', () => {
    for (const r of sim.scenario.runs.filter((x) => !x.altitudes)) {
      const hero = sim.scenario.players.find((p) => p.id === r.player).hero
      const app = estimateDamage({
        distanceMeters: r.distanceM,
        movingSeconds: r.durationS,
        ...heroes[hero],
      })
      expect(app.total).toBeCloseTo(damageOf({ ...r, hero }).total, 8)
    }
  })
  it('result card, climbs included', () => {
    const climbs = sim.scenario.runs.filter((r) => r.altitudes)
    expect(climbs.length).toBeGreaterThan(10)
    for (const r of climbs) {
      const d = damageOf(r)
      expect(d.elevationDamage).toBeGreaterThan(0)
      expect(
        raidDamageOf({
          paceComponent: d.paceDamage,
          baseEffortComponent: d.effortDamage,
          elevationComponent: d.elevationDamage,
        })
      ).toBeCloseTo(d.total, 8)
    }
  })
})

describe('HP bar', () => {
  it.each([
    [0, '100'],
    [0.5, '50'],
    [0.99, '1'],
    [0.999, '1'], // any HP left never reads 0%
    [1, '0'],
    [1.5, '0'],
  ])('%s of the target dealt', (dealt, pct) => {
    show(raid({ currentScore: TARGET * dealt }))
    expect(hpBar()).toBe(pct)
  })

  it('a defeated boss is empty even if the score later drops', () => {
    // A deleted run lowers currentScore after the defeat.
    show(raid({ currentScore: TARGET * 0.9, defeated: true }))
    expect(hpBar()).toBe('0')
    expect(screen.getByTestId('raid-hp').textContent).toMatch(/^0 \//)
  })
})

describe('leaderboard with every participant', () => {
  it('keeps the server ranks, damage, ties, photos and marks my row', () => {
    const rows = normalizeTopFighters(sim.top, me.userId)
    expect(rows).toHaveLength(sim.board.length)
    expect(rows.map((r) => r.rank)).toEqual(sim.board.map((r) => r.rank))
    expect(rows.filter((r) => r.isMe)).toHaveLength(1)
    expect(rows.every((r) => r.photo)).toBe(true)
    const tied = rows.filter((r, i) => i && r.damage === rows[i - 1].damage)
    expect(tied.length).toBeGreaterThan(0)
  })

  it('renders all rows when the list is opened', async () => {
    api.getRaidTop.mockResolvedValue(sim.top)
    show(raid({ iHaveFought: true, myDamage: me.damage }))
    fireEvent.click(await screen.findByRole('button', { name: 'See all' }))
    expect(document.querySelectorAll('.raid-fighter')).toHaveLength(
      sim.board.length
    )
    expect(document.querySelectorAll('.raid-fighter.is-me')).toHaveLength(1)
    expect(screen.getByTestId('raid-my-damage').textContent).toBe(
      me.damage.toFixed(1)
    )
  })

  it('an unregistered player is told why, with no retry loop', async () => {
    api.getRaidTop.mockRejectedValue(
      new ApiError('no', 403, 'RAID_ENTRY_REQUIRED')
    )
    show(raid({ iAmRegistered: false }))
    expect(
      await screen.findByText('Only registered fighters can see this list.')
    ).toBeTruthy()
    expect(screen.queryByText(/Tap to retry/)).toBeNull()
  })
})

describe('player states', () => {
  it.each([
    ['entered, not fought', {}, 'fight'],
    ['fought today', { iHaveFought: true, attackedToday: true }, 'attacked'],
    ['defeated', { defeated: true }, 'defeated'],
    ['ended', { endsAt: '2000-01-01T00:00:00' }, 'defeated'],
    ['not entered (web)', { iAmRegistered: false }, 'not-registered'],
  ])('%s', async (_, patch, state) => {
    show(raid(patch))
    await act(async () => {})
    await waitFor(() => expect(dock()).toBe(state))
  })

  it('a waiting reward choice has its own button', async () => {
    render(
      <MemoryRouter>
        <RaidScreen
          raid={raid({ defeated: true, hasPendingRewardChoice: true })}
          userId={me.userId}
          onClose={() => {}}
          onOpenRewards={() => {}}
        />
      </MemoryRouter>
    )
    expect(await screen.findByTestId('raid-choose-rewards')).toBeTruthy()
  })
})

describe('rewards', () => {
  it('the picker shows options not yet earned, locked with the damage needed', () => {
    const [group] = buildPickerGroups(sim.myChoices(5), sim.rewards, 5)
    expect(group.options.map((o) => [o.id, o.locked])).toEqual([
      ['optCoins', false],
      ['optXp', true],
      ['optFrame', true],
    ])
    expect(group.options[1].neededText).toBe('20.0 dmg needed')
  })

  it('a player who dealt no damage is shown no rewards', async () => {
    render(
      <RaidDefeatPopup
        raid={raid({ defeated: true, iHaveFought: true })}
        onClose={() => {}}
      />
    )
    await act(async () => {})
    expect(screen.queryByTestId('raid-defeat-rewards')).toBeNull()
  })

  it('a fighter sees the rewards their damage unlocks', async () => {
    render(
      <RaidDefeatPopup
        raid={raid({ defeated: true, iHaveFought: true, myDamage: 30 })}
        onClose={() => {}}
      />
    )
    expect(await screen.findAllByTestId('raid-defeat-reward')).toHaveLength(5)
    expect(screen.getAllByTestId('raid-defeat-reward-lock')).toHaveLength(1)
  })
})

describe('server times', () => {
  it('a time without an offset is Nepal time, wherever the phone is', () => {
    expect(serverMs('2026-12-29T10:00:00')).toBe(
      Date.parse('2026-12-29T04:15:00Z')
    )
    expect(serverMs('2026-12-29T10:00:00Z')).toBe(
      Date.parse('2026-12-29T10:00:00Z')
    )
    const win = claimWindow(
      { claimDeadline: '2026-12-29T10:00:00.725585' },
      Date.parse('2026-12-29T04:00:00Z')
    )
    expect(win.state).toBe('open')
    expect(Math.round(win.msLeft / 60000)).toBe(15)
  })
})

describe('socket', () => {
  it('a defeat push re-reads my damage and reward choice once', async () => {
    vi.useFakeTimers()
    api.getLatestRaid.mockResolvedValue(raid())
    await refreshRaid('u1')
    applyLiveRaid({ eventId: 'e1', currentScore: 10, defeated: false })
    applyLiveRaid({ eventId: 'e1', currentScore: TARGET, defeated: true })
    applyLiveRaid({ eventId: 'e1', currentScore: TARGET + 5, defeated: true })
    api.getLatestRaid.mockClear()
    await vi.advanceTimersByTimeAsync(DEFEAT_REFETCH_MS)
    expect(api.getLatestRaid).toHaveBeenCalledTimes(1)
    expect(api.getLatestRaid).toHaveBeenCalledWith({ fresh: true })
  })
})
