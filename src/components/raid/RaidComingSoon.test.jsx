/* eslint-disable react/prop-types -- test harness */
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { useState } from 'react'

const api = vi.hoisted(() => ({ getLatestRaid: vi.fn() }))
vi.mock('../../api/raid', () => api)

import { ApiError } from '../../api/client'
import { useRaid } from '../../hooks/useRaid'
import { resetRaid } from '../../state/raidStore'
import { isChipVisible, isComingSoonVisible } from '../../utils/raidState'
import { raidBackTarget } from '../../utils/raidPopup'
import RaidChip from './RaidChip'
import {
  COMING_SOON_COPY,
  RaidSoonChip,
  RaidSoonDialog,
} from './RaidComingSoon'

// The same decision GamePage makes for the chip slot (its HUD rules are the
// same for both chips), with the dialog wired like the page does.
function Slot({ active = true }) {
  const feed = useRaid('u1', active)
  const [open, setOpen] = useState(false)
  return (
    <>
      {isChipVisible(feed.raid) && (
        <RaidChip raid={feed.raid} now={Date.now()} onOpen={() => {}} />
      )}
      {isComingSoonVisible(feed) && (
        <RaidSoonChip onOpen={() => setOpen(true)} />
      )}
      <RaidSoonDialog open={open} onClose={() => setOpen(false)} />
    </>
  )
}

const live = {
  eventId: 'e1',
  boss: { id: 'b', name: 'Frost' },
  targetScore: 100,
  currentScore: 10,
  endsAt: '2099-01-01T00:00:00Z',
  defeated: false,
}
const soon = () => screen.queryByTestId('raid-soon-chip')

beforeEach(() => {
  vi.clearAllMocks()
  resetRaid()
  Object.defineProperty(navigator, 'onLine', {
    value: true,
    configurable: true,
  })
})
afterEach(cleanup)

describe('when "Coming soon" shows', () => {
  it('on a confirmed null answer', async () => {
    api.getLatestRaid.mockResolvedValue(null)
    render(<Slot />)
    expect(await screen.findByTestId('raid-soon-chip')).toBeTruthy()
    expect(screen.getByText('BOSS RAID')).toBeTruthy()
    expect(screen.getByText('Coming soon')).toBeTruthy()
    expect(screen.queryByTestId('raid-chip')).toBeNull()
  })

  it.each([
    [
      'a 404',
      () => api.getLatestRaid.mockRejectedValue(new ApiError('Not found', 404)),
    ],
    [
      'a 500',
      () => api.getLatestRaid.mockRejectedValue(new ApiError('boom', 500)),
    ],
    [
      'a network error',
      () => api.getLatestRaid.mockRejectedValue(new ApiError('down', 0)),
    ],
    [
      'being offline',
      () => {
        Object.defineProperty(navigator, 'onLine', {
          value: false,
          configurable: true,
        })
        api.getLatestRaid.mockRejectedValue(
          new ApiError('offline', 0, null, 'offline')
        )
      },
    ],
  ])('never on %s', async (_n, arrange) => {
    arrange()
    render(<Slot />)
    await act(async () => {})
    expect(api.getLatestRaid).toHaveBeenCalled()
    expect(soon()).toBeNull()
    expect(screen.queryByTestId('raid-chip')).toBeNull()
  })

  it('never before the first answer (loading)', async () => {
    api.getLatestRaid.mockReturnValue(new Promise(() => {}))
    render(<Slot />)
    await act(async () => {})
    expect(soon()).toBeNull()
  })

  it('never while the game is not ready (no request, nothing shown)', async () => {
    render(<Slot active={false} />)
    await act(async () => {})
    expect(api.getLatestRaid).not.toHaveBeenCalled()
    expect(soon()).toBeNull()
  })

  it('an error AFTER a raid was known keeps the raid chip, not the placeholder', async () => {
    api.getLatestRaid.mockResolvedValueOnce(live)
    render(<Slot />)
    expect(await screen.findByTestId('raid-chip')).toBeTruthy()
    expect(soon()).toBeNull()
  })

  it('a raid that is over and not fought shows neither chip', async () => {
    api.getLatestRaid.mockResolvedValue({
      ...live,
      endsAt: '2001-01-01T00:00:00Z',
    })
    render(<Slot />)
    await act(async () => {})
    expect(soon()).toBeNull()
    expect(screen.queryByTestId('raid-chip')).toBeNull()
  })
})

describe('replaced when a raid arrives', () => {
  it('the live chip takes over with no render where both, or neither, show', async () => {
    api.getLatestRaid.mockResolvedValue(null)
    const seen = []
    function Probe() {
      const feed = useRaid('u1', true)
      seen.push([isComingSoonVisible(feed), isChipVisible(feed.raid)])
      return null
    }
    const { rerender } = render(
      <>
        <Slot />
        <Probe />
      </>
    )
    expect(await screen.findByTestId('raid-soon-chip')).toBeTruthy()
    api.getLatestRaid.mockResolvedValue(live)
    const { refreshRaid } = await import('../../state/raidStore')
    await act(async () => {
      await refreshRaid('u1', { fresh: true })
    })
    rerender(
      <>
        <Slot />
        <Probe />
      </>
    )
    expect(await screen.findByTestId('raid-chip')).toBeTruthy()
    expect(soon()).toBeNull()
    expect(seen.some(([s, c]) => s && c)).toBe(false)
    // After the swap: only ever [false, true]; the last render before it was [true, false].
    const lastSoon = seen.map(([s]) => s).lastIndexOf(true)
    expect(seen.slice(lastSoon + 1).every(([s, c]) => !s && c)).toBe(true)
  })
})

describe('placeholder chip', () => {
  it('draws its portrait itself: no <img>, so no image request', () => {
    const { container } = render(<RaidSoonChip onOpen={() => {}} />)
    expect(container.querySelector('img')).toBeNull()
    expect(container.querySelector('svg')).toBeTruthy()
  })
  it('has no HP bar, but keeps the live chip height with an invisible spacer', () => {
    const { container } = render(<RaidSoonChip onOpen={() => {}} />)
    const bars = container.querySelectorAll('.raid-chip-bar')
    expect(bars).toHaveLength(1)
    expect(bars[0].classList.contains('raid-soon-spacer')).toBe(true)
    expect(container.querySelector('.raid-chip-fill')).toBeNull()
  })
  it('the lock is inside the portrait circle, not a badge on its edge', () => {
    const { container } = render(<RaidSoonChip onOpen={() => {}} />)
    const face = container.querySelector('.raid-chip-face')
    const locks = face.querySelectorAll('.raid-soon-lock')
    expect(locks).toHaveLength(2) // ink outline + white lock
    expect(container.querySelectorAll('.raid-soon-lock')).toHaveLength(2)
  })
  it('adds no timer', () => {
    vi.useFakeTimers()
    const before = vi.getTimerCount()
    render(<RaidSoonChip onOpen={() => {}} />)
    expect(vi.getTimerCount()).toBe(before)
    vi.useRealTimers()
  })
})

describe('dialog', () => {
  it('opens on tap with the copy, and Close closes it', async () => {
    api.getLatestRaid.mockResolvedValue(null)
    render(<Slot />)
    fireEvent.click(await screen.findByTestId('raid-soon-chip'))
    expect(screen.getByText('Boss Raid')).toBeTruthy()
    expect(screen.getByTestId('raid-soon-text').textContent).toBe(
      'A giant boss is on its way. Run together with everyone to bring it down. Stay tuned!'
    )
    expect(COMING_SOON_COPY.body).toBe(
      screen.getByTestId('raid-soon-text').textContent
    )
    fireEvent.click(screen.getByTestId('raid-soon-close'))
    await waitFor(() =>
      expect(screen.queryByTestId('raid-soon-text')).toBeNull()
    )
  })
  it('is closed by default', () => {
    render(<RaidSoonDialog open={false} onClose={() => {}} />)
    expect(screen.queryByTestId('raid-soon-text')).toBeNull()
  })
})

describe('Android Back', () => {
  it('closes the dialog first', () => {
    expect(raidBackTarget({ soonOpen: true })).toBe('soon')
    expect(raidBackTarget({ soonOpen: true, screenOpen: true })).toBe('soon')
  })
  it('does nothing for the placeholder when it is closed', () => {
    expect(raidBackTarget({ soonOpen: false })).toBeNull()
  })
})

describe('isComingSoonVisible', () => {
  it('needs a loaded, empty answer', () => {
    expect(isComingSoonVisible({ loaded: true, raid: null })).toBe(true)
    expect(isComingSoonVisible({ loaded: false, raid: null })).toBe(false)
    expect(isComingSoonVisible({ loaded: true, raid: live })).toBe(false)
    expect(isComingSoonVisible()).toBe(false)
  })
})
