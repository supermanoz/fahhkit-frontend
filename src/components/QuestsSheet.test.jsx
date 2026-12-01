// @vitest-environment jsdom
/* eslint-disable react/prop-types -- test harness */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import {
  waitFor,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { useState } from 'react'
import DailyRewardModal from './DailyRewardModal'
import QuestsPanel from './QuestsPanel'
import { normalizeBoard, questBadge } from '../utils/quests'
import { ToastProvider, useToast } from '../game/ui/Toast'

const rewards = Array.from({ length: 7 }, (_, i) => ({
  day: i + 1,
  coins: 5 * (i + 1),
  xp: 0,
  item: null,
}))
const dailyState = {
  phase: 'waiting',
  status: {
    claimable: false,
    nextClaimAt: new Date(Date.now() + 3600e3).toISOString(),
    streak: 3,
    todayIndex: 4,
    rewards,
  },
  result: null,
  error: null,
  skew: 0,
  anim: 'none',
}

const q = (over) => ({
  id: 'a',
  title: 'Three-K Day',
  description: 'Run 3 km in total today.',
  type: 'DISTANCE',
  tier: 'MEDIUM',
  target: 3000,
  progress: 1200,
  rewardFahhcoin: 25,
  completed: false,
  completedAt: null,
  heroId: null,
  ...over,
})
const board = (quests) =>
  normalizeBoard({
    questDate: '2026-11-28',
    resetsAt: new Date(Date.now() + 5 * 3600e3).toISOString(),
    quests,
  })

function Harness({ quests, heroes = [], offline = false, locked = false }) {
  const [tab, setTab] = useState('daily')
  return (
    <DailyRewardModal
      open
      onClose={() => {}}
      state={dailyState}
      balance={10}
      onClaim={() => {}}
      onRetry={() => {}}
      tab={tab}
      onTabChange={setTab}
      questsBadge={questBadge(quests.board)}
      questsTab={
        <QuestsPanel
          quests={quests}
          heroes={heroes}
          offline={offline}
          territoryLocked={locked}
          onRetry={() => {}}
        />
      }
    />
  )
}
const ready = (list) => ({
  board: board(list),
  status: 'ready',
  fromCache: false,
})

beforeEach(() => {
  window.matchMedia =
    window.matchMedia ||
    (() => ({
      matches: false,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
    }))
})
afterEach(cleanup)

describe('rewards sheet tabs', () => {
  it('opens on Daily Reward, with the quest badge on the Quests tab', () => {
    render(
      <Harness
        quests={ready([q({ completed: true }), q({ id: 'b' }), q({ id: 'c' })])}
      />
    )
    expect(
      screen
        .getByRole('tab', { name: /Daily Reward/ })
        .getAttribute('aria-selected')
    ).toBe('true')
    expect(screen.getByTestId('daily-streak')).toBeTruthy() // original content
    expect(screen.queryByTestId('quests-panel')).toBeNull()
    expect(
      within(screen.getByRole('tab', { name: /Quests/ })).getByText('1/3')
    ).toBeTruthy()
  })

  it('Quests tab: countdown, tiered cards, km/min progress, dimmed completed', () => {
    render(
      <Harness
        quests={ready([
          q(),
          q({
            id: 'b',
            type: 'DURATION',
            tier: 'HARD',
            target: 1800,
            progress: 450,
            rewardFahhcoin: 60,
            title: 'Half-Hour Hustle',
          }),
          q({
            id: 'c',
            type: 'RUN_COUNT',
            tier: 'EASY',
            target: 1,
            progress: 1,
            completed: true,
            title: 'Get Moving',
          }),
        ])}
      />
    )
    fireEvent.click(screen.getByRole('tab', { name: /Quests/ }))
    expect(screen.getByTestId('quests-reset').textContent).toMatch(
      /New quests in 4h 5\dm/
    )
    const cards = screen.getAllByTestId('quest-card')
    expect(cards.map((c) => c.dataset.tier)).toEqual(['EASY', 'MEDIUM', 'HARD'])
    const progress = screen
      .getAllByTestId('quest-progress')
      .map((n) => n.textContent)
    expect(progress).toEqual(['1 / 1', '1.2 / 3 km', '7 / 30 min'])
    expect(cards[0].dataset.completed).toBe('true')
    expect(
      within(cards[0]).getByRole('img', { name: 'Completed' })
    ).toBeTruthy()
    expect(within(cards[2]).getByLabelText('60 Fahhcoin')).toBeTruthy()
    // the Daily Reward content is gone, not just hidden behind
    expect(screen.queryByTestId('daily-streak')).toBeNull()
    // and back
    fireEvent.click(screen.getByRole('tab', { name: /Daily Reward/ }))
    expect(screen.getByTestId('daily-streak')).toBeTruthy()
  })

  it('hero quest shows the hero name', () => {
    render(
      <Harness
        quests={ready([
          q({ type: 'HERO_RUN', heroId: 'h1', target: 1, progress: 0 }),
        ])}
        heroes={[{ id: 'h1', name: 'Blaze' }]}
      />
    )
    fireEvent.click(screen.getByRole('tab', { name: /Quests/ }))
    fireEvent.click(screen.getByRole('button', { name: /Three-K Day/ }))
    expect(
      within(screen.getByTestId('quest-hero')).getByText('Blaze')
    ).toBeTruthy()
  })

  it('loading shows skeletons; error shows retry; empty says so', () => {
    const { rerender } = render(
      <Harness quests={{ board: null, status: 'loading' }} />
    )
    fireEvent.click(screen.getByRole('tab', { name: /Quests/ }))
    expect(screen.getByTestId('quests-skeleton')).toBeTruthy()
    rerender(
      <Harness quests={{ board: null, status: 'error', error: 'Boom' }} />
    )
    expect(screen.getByTestId('quests-error').textContent).toMatch(/Boom/)
    rerender(<Harness quests={ready([])} />)
    expect(screen.getByTestId('quests-empty')).toBeTruthy()
  })

  it('offline / stale copy is labelled; loop quests note the territory lock', () => {
    render(
      <Harness
        offline
        locked
        quests={{
          ...ready([q({ type: 'LOOP_CLOSED', target: 1, progress: 0 })]),
          updatedAt: Date.now() - 5 * 60000,
        }}
      />
    )
    fireEvent.click(screen.getByRole('tab', { name: /Quests/ }))
    expect(screen.getByTestId('quests-stale').textContent).toMatch(
      /offline.*5 min ago/i
    )
    expect(screen.getByText(/territory capture/i)).toBeTruthy()
  })

  it('arrow keys move between tabs', () => {
    render(<Harness quests={ready([q()])} />)
    fireEvent.keyDown(screen.getByRole('tab', { name: /Daily Reward/ }), {
      key: 'ArrowRight',
    })
    expect(screen.getByTestId('quests-panel')).toBeTruthy()
  })
})

describe('quest cards', () => {
  const open = (list) => {
    render(<Harness quests={ready(list)} />)
    fireEvent.click(screen.getByRole('tab', { name: /Quests/ }))
  }
  it('tap expands in place, one at a time, with the explanation', async () => {
    open([
      q(),
      q({
        id: 'b',
        title: 'Brisk Pace',
        type: 'PACE',
        tier: 'HARD',
        target: 1,
        progress: 0,
        description: 'Run at 6:30 min/km or faster for at least 1 km.',
      }),
    ])
    expect(screen.queryByTestId('quest-details')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Three-K Day/ }))
    const d = screen.getByTestId('quest-details')
    expect(d.textContent).toMatch(/Run 3 km in total today/)
    expect(d.textContent).toMatch(/3 km/)
    expect(d.textContent).toMatch(/Counts for Conquer and Training runs\./)
    expect(d.textContent).toMatch(/Coins arrive after your run is scored\./)
    expect(screen.queryByTestId('quest-pace')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Brisk Pace/ }))
    await waitFor(() =>
      expect(screen.getAllByTestId('quest-details')).toHaveLength(1)
    )
    expect(screen.getByTestId('quest-pace').textContent).toBe(
      '6:30 min/km or faster'
    )
    fireEvent.click(screen.getByRole('button', { name: /Brisk Pace/ }))
    await waitFor(() =>
      expect(screen.queryByTestId('quest-details')).toBeNull()
    )
  })
  it('started bars never look empty; completed shows "Done +N" and a full bar', async () => {
    open([
      q({ progress: 1 }),
      q({ id: 'b', completed: true, rewardFahhcoin: 15 }),
    ])
    await waitFor(() => {
      const fills = document.querySelectorAll('.qp-fill')
      expect(fills).toHaveLength(2)
      expect(parseFloat(fills[0].style.width)).toBeGreaterThanOrEqual(8)
      expect(fills[1].style.width).toBe('100%')
    })
    expect(screen.getByLabelText(/15 Fahhcoin, done/).textContent).toMatch(
      /Done \+15/
    )
  })
  it('summary: done count, coins earned today, notches with checks', () => {
    open([
      q({ completed: true, rewardFahhcoin: 10 }),
      q({ id: 'b', rewardFahhcoin: 25 }),
      q({ id: 'c', rewardFahhcoin: 15 }),
    ])
    expect(screen.getByTestId('quests-done').textContent).toBe('1 / 3 done')
    expect(screen.getByTestId('quests-coins').textContent).toMatch(
      /\+10 \/ 50 coins earned today/
    )
    expect(document.querySelectorAll('.qp-notch')).toHaveLength(3)
    expect(document.querySelectorAll('.qp-notch svg')).toHaveLength(1)
  })
  it('reset pill turns urgent under an hour', () => {
    render(
      <Harness
        quests={{
          ...ready([q()]),
          board: normalizeBoard({
            questDate: '2026-11-28',
            resetsAt: new Date(Date.now() + 30 * 60e3).toISOString(),
            quests: [q()],
          }),
        }}
      />
    )
    fireEvent.click(screen.getByRole('tab', { name: /Quests/ }))
    const pill = screen.getByTestId('quests-reset')
    expect(pill.textContent).toMatch(/29m|30m/)
    expect(pill.className).toMatch(/is-urgent/)
  })
  it('75%+ shows "Almost there!"; completed does not', () => {
    open([
      q({ progress: 2400, type: 'DISTANCE', target: 3000 }),
      q({
        id: 'b',
        progress: 3000,
        type: 'DISTANCE',
        target: 3000,
        completed: true,
      }),
    ])
    expect(screen.getAllByText('Almost there!')).toHaveLength(1)
  })
  it('goal line is plain words', () => {
    open([q({ type: 'DISTANCE', target: 3000 })])
    expect(screen.getByText('Run 3 km')).toBeTruthy()
  })
  it('Start run is offered on open quests only and calls back', () => {
    const onStartRun = vi.fn()
    render(
      <DailyRewardModal
        open
        onClose={() => {}}
        state={dailyState}
        balance={1}
        tab="quests"
        onTabChange={() => {}}
        questsTab={
          <QuestsPanel
            quests={ready([
              q(),
              q({ id: 'b', title: 'Done one', completed: true }),
            ])}
            onStartRun={onStartRun}
          />
        }
      />
    )
    fireEvent.click(screen.getByRole('button', { name: /Three-K Day/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Start run' }))
    expect(onStartRun).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: /Done one/ }))
    return waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Start run' })).toBeNull()
    )
  })
  it('a new completion is celebrated once and remembered', () => {
    localStorage.clear()
    const board = ready([q({ completed: true })])
    const { unmount } = render(
      <QuestsPanel quests={board} userId="u1" onStartRun={() => {}} />
    )
    expect(document.querySelector('.qp-check.is-new')).toBeTruthy()
    unmount()
    render(<QuestsPanel quests={board} userId="u1" onStartRun={() => {}} />)
    expect(document.querySelector('.qp-check.is-new')).toBeNull()
    expect(document.querySelector('.qp-check')).toBeTruthy()
  })
})

describe('toast onPress', () => {
  it('a tappable toast runs its handler and closes', () => {
    const onPress = vi.fn()
    function Fire() {
      const t = useToast()
      return (
        <button onClick={() => t.push('Quest complete! +10', { onPress })}>
          go
        </button>
      )
    }
    render(
      <ToastProvider>
        <Fire />
      </ToastProvider>
    )
    fireEvent.click(screen.getByText('go'))
    fireEvent.click(screen.getByText('Quest complete! +10'))
    expect(onPress).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Quest complete! +10')).toBeNull()
  })
})
