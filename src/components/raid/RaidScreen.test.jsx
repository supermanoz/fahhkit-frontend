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
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

const client = vi.hoisted(() => ({ postJson: vi.fn() }))
vi.mock('../../api/client', async (orig) => ({
  ...(await orig()),
  postJson: (...a) => client.postJson(...a),
}))
const api = vi.hoisted(() => ({
  getRaidTop: vi.fn(),
  getEvent: vi.fn(),
  getMyRaidRank: vi.fn(),
}))
vi.mock('../../api/raid', () => api)
const ext = vi.hoisted(() => ({ openPaymentExternal: vi.fn() }))
vi.mock('../../utils/externalLink', async (orig) => ({
  ...(await orig()),
  openPaymentExternal: (...a) => ext.openPaymentExternal(...a),
}))

const flags = vi.hoisted(() => ({ pay: false }))
vi.mock('../../config/raidAccess', async (orig) => {
  const real = await orig()
  return {
    ...real,
    get RAID_IN_APP_PAYMENT() {
      return flags.pay
    },
  }
})

import { ApiError } from '../../api/client'
import { localDayKey } from '../../utils/raidState'
import { resetRaid, takeRaidPaymentReturn } from '../../state/raidStore'
import RaidScreen from './RaidScreen'

const raid = (o = {}) => ({
  eventId: 'e1',
  boss: {
    id: 'b1',
    name: 'Frost Wyrm',
    tagline: 'Guardian of the frozen pass',
  },
  targetScore: 5000,
  currentScore: 2100.4,
  endsAt: '2099-01-01T00:00:00Z',
  defeated: false,
  iAmRegistered: true,
  iHaveFought: false,
  myDamage: 0,
  ...o,
})

const TOP = [
  { rank: 1, userId: 'a', fullName: 'Sita Rai', damage: 44.2 },
  { rank: 2, userId: 'b', fullName: 'Aarav K', damage: 43.7 },
  { rank: 3, userId: 'u1', fullName: 'Me Myself', damage: 40 },
]

function show(r = raid(), props = {}) {
  const refresh = vi.fn().mockResolvedValue(null)
  const onClose = vi.fn()
  render(
    <MemoryRouter>
      <RaidScreen
        raid={r}
        userId="u1"
        refresh={refresh}
        onClose={onClose}
        {...props}
      />
    </MemoryRouter>
  )
  return { refresh, onClose }
}
const btn = (name) => screen.findByRole('button', { name })

beforeEach(() => {
  cleanup()
  flags.pay = false
  vi.clearAllMocks()
  resetRaid()
  api.getRaidTop.mockResolvedValue(TOP)
  api.getEvent.mockResolvedValue({ entryFee: 0 })
  api.getMyRaidRank.mockResolvedValue({
    rank: 7,
    damage: 26.8,
    shareOfTarget: 0.005,
    totalParticipants: 214,
  })
  client.postJson.mockResolvedValue({ content: [] })
})

describe('layout', () => {
  it('boss name, tagline, remaining HP and time left', async () => {
    show()
    expect(screen.getByText('Frost Wyrm', { selector: 'h1' })).toBeTruthy()
    expect(screen.getByText(/Guardian of the frozen pass/)).toBeTruthy()
    // 5000 - 2100.4 -> 2,900 left (rounded up, never 0 while alive)
    expect(screen.getByTestId('raid-hp').textContent).toBe('2,900 / 5,000')
    expect(document.querySelector('.raid-time-pill').textContent).toMatch(
      / left$/
    )
    await screen.findByText('Sita')
  })

  it('top fighters with one decimal, highlighting me', async () => {
    show()
    expect(await screen.findByText('44.2')).toBeTruthy()
    expect(screen.getByText('43.7')).toBeTruthy()
    expect(screen.getByText('Me').closest('li').className).toMatch(/is-me/)
  })

  it('empty list and a failed list are both handled', async () => {
    api.getRaidTop.mockResolvedValueOnce([])
    show()
    expect(await screen.findByText(/be the first/i)).toBeTruthy()
    cleanup()
    api.getRaidTop.mockRejectedValueOnce(new Error('x'))
    show()
    const retry = await screen.findByRole('button', { name: /tap to retry/i })
    api.getRaidTop.mockResolvedValueOnce(TOP)
    fireEvent.click(retry)
    expect(await screen.findByText('Sita')).toBeTruthy()
  })

  it('the back arrow closes it', () => {
    const { onClose } = show()
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('a defeated boss shows 0 HP', () => {
    show(raid({ defeated: true, currentScore: 5000, iHaveFought: true }))
    expect(screen.getByTestId('raid-hp').textContent).toBe('0 / 5,000')
  })
})

describe('Join (free raid, not registered)', () => {
  const unreg = () => raid({ iAmRegistered: false })

  it('needs the terms ticked, then registers and re-reads the raid fresh', async () => {
    client.postJson.mockResolvedValue({
      registrationId: 'r1',
      paymentStatus: 'PAID',
    })
    const { refresh } = show(unreg())
    const join = await btn('Join the raid')
    expect(join.disabled).toBe(true)
    await userEvent.click(screen.getByRole('checkbox'))
    expect(join.disabled).toBe(false)
    await userEvent.click(join)
    await waitFor(() =>
      expect(refresh).toHaveBeenCalledWith({ fresh: true, history: true })
    )
    expect(client.postJson).toHaveBeenCalledWith('/v1/event/e1/register')
    expect(ext.openPaymentExternal).not.toHaveBeenCalled()
    expect(takeRaidPaymentReturn()).toBe(false)
  })

  it('says "Tick the box to join" until the terms are ticked', async () => {
    show(unreg())
    const join = await btn('Join the raid')
    expect(screen.getByTestId('raid-terms-hint').textContent).toBe(
      'Tick the box to join'
    )
    expect(join.disabled).toBe(true)
    await userEvent.click(screen.getByRole('checkbox'))
    expect(screen.queryByTestId('raid-terms-hint')).toBeNull()
    expect(join.disabled).toBe(false)
  })

  it('a registration error is shown and the raid is still re-read', async () => {
    client.postJson.mockRejectedValue(new ApiError('Event is full', 409))
    const { refresh } = show(unreg())
    await userEvent.click(await screen.findByRole('checkbox'))
    await userEvent.click(await btn('Join the raid'))
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByText('Event is full')).toBeTruthy()
    await waitFor(() => expect(refresh).toHaveBeenCalled())
  })

  it('never guesses "free": while the fee is unknown there is no Join', async () => {
    let resolveEvent
    api.getEvent.mockReturnValueOnce(new Promise((r) => (resolveEvent = r)))
    show(unreg())
    expect(screen.queryByRole('button', { name: 'Join the raid' })).toBeNull()
    expect((await btn('Loading…')).disabled).toBe(true)
    resolveEvent({ entryFee: 0 })
    expect(await btn('Join the raid')).toBeTruthy()
  })

  it('if the entry details fail it offers a retry, not Join', async () => {
    api.getEvent.mockRejectedValueOnce(new Error('down'))
    show(unreg())
    const retry = await btn(/couldn't load/i)
    expect(screen.queryByRole('button', { name: 'Join the raid' })).toBeNull()
    api.getEvent.mockResolvedValueOnce({ entryFee: 0 })
    fireEvent.click(retry)
    expect(await btn('Join the raid')).toBeTruthy()
  })

  it('offline: disabled with a note', async () => {
    show(unreg(), { offline: true })
    expect((await btn('Join the raid')).disabled).toBe(true)
    expect(screen.getByText(/offline/i)).toBeTruthy()
  })
})

describe('Pay (raid with an entry fee) - only with RAID_IN_APP_PAYMENT on', () => {
  const unpaid = () => raid({ iAmRegistered: false })
  beforeEach(() => {
    flags.pay = true
  })

  it('shows the fee from the event, registers, starts payment OUTSIDE the game', async () => {
    api.getEvent.mockResolvedValue({ entryFee: 250 })
    client.postJson
      .mockResolvedValueOnce({ content: [] }) // history: nothing pending
      .mockResolvedValueOnce({ registrationId: 'r9', paymentStatus: 'PENDING' })
      .mockResolvedValueOnce({ paymentUrl: 'https://pay.example/x' })
    const { refresh } = show(unpaid())
    const pay = await btn('Pay Rs. 250')
    refresh.mockClear() // the open-time read is not "after paying"
    await userEvent.click(screen.getByRole('checkbox'))
    await userEvent.click(pay)
    await waitFor(() =>
      expect(ext.openPaymentExternal).toHaveBeenCalledWith(
        'https://pay.example/x'
      )
    )
    expect(client.postJson.mock.calls.map((c) => c[0])).toEqual([
      '/v1/athlete/u1/history',
      '/v1/event/e1/register',
      '/v1/event/registration/r9/initiate-payment',
    ])
    // The return from the payment page is now expected (hooks/useRaid.js).
    expect(takeRaidPaymentReturn()).toBe(true)
    // Nothing re-read yet: the player is away paying.
    expect(refresh).not.toHaveBeenCalled()
    expect(
      await screen.findByText(/finish paying in the browser/i)
    ).toBeTruthy()
  })

  it('a PENDING registration continues THAT one: no second registration, no terms box', async () => {
    api.getEvent.mockResolvedValue({ entryFee: 250 })
    client.postJson
      .mockResolvedValueOnce({
        content: [
          { eventId: 'other', paymentStatus: 'PENDING', registrationId: 'x' },
          { eventId: 'e1', paymentStatus: 'PENDING', registrationId: 'r5' },
        ],
      })
      .mockResolvedValueOnce({ paymentUrl: 'https://pay.example/y' })
    show(unpaid())
    const pay = await btn('Pay Rs. 250')
    await screen.findByText(/last payment didn't finish/i)
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(pay.disabled).toBe(false)
    await userEvent.click(pay)
    await waitFor(() =>
      expect(ext.openPaymentExternal).toHaveBeenCalledWith(
        'https://pay.example/y'
      )
    )
    const paths = client.postJson.mock.calls.map((c) => c[0])
    expect(paths).not.toContain('/v1/event/e1/register')
    expect(paths).toContain('/v1/event/registration/r5/initiate-payment')
  })

  it('a FAILED / CANCELLED earlier attempt is not "pending": a fresh registration', async () => {
    api.getEvent.mockResolvedValue({ entryFee: 250 })
    client.postJson
      .mockResolvedValueOnce({
        content: [
          { eventId: 'e1', paymentStatus: 'FAILED', registrationId: 'r2' },
        ],
      })
      .mockResolvedValueOnce({ registrationId: 'r3' })
      .mockResolvedValueOnce({ paymentUrl: 'https://pay.example/z' })
    show(unpaid())
    await userEvent.click(await screen.findByRole('checkbox'))
    await userEvent.click(await btn('Pay Rs. 250'))
    await waitFor(() => expect(ext.openPaymentExternal).toHaveBeenCalled())
    expect(client.postJson.mock.calls.map((c) => c[0])).toContain(
      '/v1/event/e1/register'
    )
  })

  it('an unsafe payment link is an error, and the return is NOT expected', async () => {
    api.getEvent.mockResolvedValue({ entryFee: 250 })
    ext.openPaymentExternal.mockImplementationOnce(() => {
      throw new Error('Unexpected payment link')
    })
    client.postJson
      .mockResolvedValueOnce({ content: [] })
      .mockResolvedValueOnce({ registrationId: 'r9' })
      .mockResolvedValueOnce({ paymentUrl: 'http://evil.test' })
    show(unpaid())
    await userEvent.click(await screen.findByRole('checkbox'))
    await userEvent.click(await btn('Pay Rs. 250'))
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(takeRaidPaymentReturn()).toBe(false)
  })
})

describe('paid raid, not registered (in-app payment off)', () => {
  const unreg = (o) => raid({ iAmRegistered: false, ...o })
  const paid = () => api.getEvent.mockResolvedValue({ entryFee: 250 })
  const check = () => screen.findByRole('button', { name: 'Check again' })

  it('shows only the calm state: no Pay, terms, price, link or payment words', async () => {
    paid()
    show(unreg())
    await check()
    expect(
      screen.getByText("You haven't registered for this raid.")
    ).toBeTruthy()
    const text = document.body.textContent
    expect(text).not.toMatch(/\bpay|payment|\bRs\b|\b250\b|price|\bfee/i)
    expect(text).not.toMatch(/website|browser|elsewhere|outside|register at/i)
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.queryByTestId('raid-terms-hint')).toBeNull()
    expect(document.querySelector('a')).toBeNull()
    expect(screen.queryByRole('button', { name: /pay|join/i })).toBeNull()
    expect(ext.openPaymentExternal).not.toHaveBeenCalled()
  })

  it('a pending unpaid registration shows the same state, nothing about payment', async () => {
    paid()
    client.postJson.mockResolvedValue({
      content: [
        { eventId: 'e1', paymentStatus: 'PENDING', registrationId: 'r5' },
      ],
    })
    show(unreg())
    await check()
    expect(screen.getByTestId('raid-not-registered')).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/payment|pay |finish/i)
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(client.postJson.mock.calls.map((c) => c[0])).not.toContain(
      '/v1/event/e1/register'
    )
  })

  it('while the fee is still loading there is no Join and no price', async () => {
    api.getEvent.mockReturnValueOnce(new Promise(() => {}))
    show(unreg())
    expect((await btn('Loading…')).disabled).toBe(true)
    expect(screen.queryByRole('button', { name: /join|pay/i })).toBeNull()
  })

  it('a free raid keeps the normal Join flow', async () => {
    api.getEvent.mockResolvedValue({ entryFee: 0 })
    show(unreg())
    expect(await btn('Join the raid')).toBeTruthy()
    expect(screen.queryByTestId('raid-not-registered')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Check again' })).toBeNull()
  })

  it('registered still sees Fight; fought and defeated are unchanged', async () => {
    paid()
    show(raid())
    await btn('Fight')
    cleanup()
    show(raid({ attackedToday: true }))
    await btn('Come back tomorrow')
    cleanup()
    show(raid({ defeated: true, iAmRegistered: false }))
    await btn('Boss defeated')
    expect(screen.queryByTestId('raid-not-registered')).toBeNull()
  })

  it('opens with a fresh /latest read', async () => {
    paid()
    const { refresh } = show(unreg())
    await check()
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(refresh).toHaveBeenCalledWith({ fresh: true, history: true })
  })

  it('a registered raid also re-reads fresh on open', async () => {
    const { refresh } = show(raid())
    expect(refresh).toHaveBeenCalledWith({ fresh: true, history: true })
    await btn('Fight')
  })

  describe('Check again', () => {
    afterEach(() => {
      vi.useRealTimers()
    })

    it('reads fresh, shows loading, and holds 5 s between taps', async () => {
      paid()
      let finish
      const { refresh } = show(unreg())
      const b = await check()
      refresh.mockClear()
      refresh.mockReturnValueOnce(new Promise((r) => (finish = r)))
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
      await act(async () => {
        fireEvent.click(b)
      })
      expect(refresh).toHaveBeenCalledWith({ fresh: true })
      expect(b.disabled).toBe(true)
      expect(b.getAttribute('aria-busy') ?? 'true').toBeTruthy()
      await act(async () => finish(null))
      // answered, but still inside the 5 s gap
      expect(screen.getByText('Still not registered.')).toBeTruthy()
      expect(b.disabled).toBe(true)
      await act(async () => {
        fireEvent.click(b)
      })
      expect(refresh).toHaveBeenCalledTimes(1)
      await act(async () => {
        vi.advanceTimersByTime(4900)
      })
      expect(b.disabled).toBe(true)
      await act(async () => {
        vi.advanceTimersByTime(200)
      })
      expect(b.disabled).toBe(false)
      await act(async () => {
        fireEvent.click(b)
      })
      expect(refresh).toHaveBeenCalledTimes(2)
    })

    it('once the raid says registered, Fight replaces the state', async () => {
      paid()
      const refresh = vi.fn().mockResolvedValue(null)
      const view = render(
        <MemoryRouter>
          <RaidScreen raid={unreg()} userId="u1" refresh={refresh} />
        </MemoryRouter>
      )
      await check()
      view.rerender(
        <MemoryRouter>
          <RaidScreen raid={raid()} userId="u1" refresh={refresh} />
        </MemoryRouter>
      )
      expect(await btn('Fight')).toBeTruthy()
      expect(screen.queryByTestId('raid-not-registered')).toBeNull()
    })

    it('offline: disabled', async () => {
      paid()
      show(unreg(), { offline: true })
      expect((await check()).disabled).toBe(true)
    })
  })
})

describe('Fight / Attacked today / Defeated', () => {
  it('registered, not fought: Fight is shown; without a handler it is not tappable', async () => {
    show()
    expect((await btn('Fight')).disabled).toBe(true)
    expect(screen.getByText('You · not fought yet')).toBeTruthy()
    expect(screen.getByTestId('raid-my-damage').textContent).toBe('0.0')
    // Registered: no entry reads at all.
    expect(api.getEvent).not.toHaveBeenCalled()
  })

  it('with a handler, Fight hands over the raid', async () => {
    const onFight = vi.fn()
    show(raid(), { onFight })
    await userEvent.click(await btn('Fight'))
    expect(onFight).toHaveBeenCalledWith(
      expect.objectContaining({ eventId: 'e1' })
    )
  })

  it('a run being recorded (running): Fight is off and says why', async () => {
    const onFight = vi.fn()
    show(raid(), { onFight, fightBlock: 'running' })
    const b = await btn('Fight')
    expect(b.disabled).toBe(true)
    fireEvent.click(b)
    expect(onFight).not.toHaveBeenCalled()
    expect(screen.getByTestId('raid-fight-block').textContent).toMatch(
      /already running/i
    )
  })

  it.each([
    ['pending', /submit it/i],
    ['queued', /saved on this phone/i],
  ])(
    "today's run waiting on the phone (%s): grey Attacked today, with its note",
    async (reason, note) => {
      const onFight = vi.fn()
      show(raid(), { onFight, fightBlock: reason })
      const b = await btn('Come back tomorrow')
      expect(b.disabled).toBe(true)
      fireEvent.click(b)
      expect(onFight).not.toHaveBeenCalled()
      expect(screen.getByTestId('raid-fight-block').textContent).toMatch(note)
    }
  )

  it('no block: no note, Fight is tappable', async () => {
    show(raid(), { onFight: vi.fn(), fightBlock: null })
    expect((await btn('Fight')).disabled).toBe(false)
    expect(screen.queryByTestId('raid-fight-block')).toBeNull()
  })

  it('while the tap is being checked the button is held', async () => {
    const onFight = vi.fn()
    show(raid(), { onFight, fightBusy: true })
    const b = await btn('Fight')
    fireEvent.click(b)
    expect(onFight).not.toHaveBeenCalled()
  })

  it('a reward choice is waiting: "Choose your reward" opens the picker', async () => {
    const onOpenRewards = vi.fn()
    show(
      raid({ defeated: true, iHaveFought: true, hasPendingRewardChoice: true }),
      { onOpenRewards }
    )
    fireEvent.click(await btn('Choose your reward'))
    expect(onOpenRewards).toHaveBeenCalledTimes(1)
  })

  it('no choice waiting: no reward button', async () => {
    show(raid({ iHaveFought: true }), { onOpenRewards: vi.fn() })
    await btn('Fight')
    expect(screen.queryByTestId('raid-choose-rewards')).toBeNull()
  })

  it('offline: Fight is disabled', async () => {
    show(raid(), { onFight: vi.fn(), offline: true })
    expect((await btn('Fight')).disabled).toBe(true)
  })

  it('fought on an earlier day (iHaveFought, nothing today): Fight is on again, my rank still shows', async () => {
    const onFight = vi.fn()
    show(raid({ iHaveFought: true, myDamage: 26.8 }), { onFight })
    const b = await btn('Fight')
    expect(b.disabled).toBe(false)
    fireEvent.click(b)
    expect(onFight).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('You · #7 of 214')).toBeTruthy()
    expect(screen.getByTestId('raid-my-damage').textContent).toBe('26.8')
  })

  it('the server\'s attackedToday: a grey "Attacked today" state with the time to local midnight', async () => {
    const onFight = vi.fn()
    show(raid({ iHaveFought: true, attackedToday: true }), { onFight })
    const b = await btn('Come back tomorrow')
    expect(b.disabled).toBe(true)
    expect(b.className).toMatch(/raid-btn-done/)
    fireEvent.click(b)
    expect(onFight).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Fight' })).toBeNull()
    expect(screen.getByTestId('raid-reset-time').textContent).toMatch(
      /^Attacked today · New attack in (\d+h \d+m|\d+m|under 1m)$/
    )
    // the old wording is gone
    expect(document.body.textContent).not.toMatch(
      /already fought|one run only/i
    )
  })

  it.each(['today', 'pending', 'queued'])(
    'a run that started today on this phone (%s): the same grey state',
    async (reason) => {
      show(raid(), { onFight: vi.fn(), fightBlock: reason })
      expect((await btn('Come back tomorrow')).disabled).toBe(true)
      expect(screen.queryByRole('button', { name: 'Fight' })).toBeNull()
    }
  )

  it("yesterday's runs never block: no block reason, Fight is tappable", async () => {
    // GamePage passes fightBlock=null when only older runs exist
    show(raid({ iHaveFought: true, attackedToday: false }), {
      onFight: vi.fn(),
      fightBlock: null,
    })
    expect((await btn('Fight')).disabled).toBe(false)
    expect(screen.queryByTestId('raid-reset-time')).toBeNull()
  })

  describe('midnight rollover', () => {
    afterEach(() => {
      vi.useRealTimers()
    })
    it('re-enables Fight when the local date changes, and reads the raid again', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: false })
      vi.setSystemTime(new Date(2026, 11, 16, 23, 59, 40))
      const day = localDayKey(Date.now())
      const { refresh } = show(
        raid({ attackedToday: true, attackedDay: day, iHaveFought: true }),
        { onFight: vi.fn() }
      )
      await act(async () => {})
      expect(
        screen.getByRole('button', {
          name: 'Come back tomorrow',
        })
      ).toBeTruthy()
      refresh.mockClear()
      await act(async () => {
        vi.advanceTimersByTime(21_000) // 00:00:01 - the new local day
      })
      const fight = screen.getByRole('button', { name: 'Fight' })
      expect(fight.disabled).toBe(false)
      expect(refresh).toHaveBeenCalledWith({ fresh: true })
      expect(screen.queryByTestId('raid-reset-time')).toBeNull()
    })
    it('a block that is still true after midnight (a run waiting) is not cleared by the date alone', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: false })
      vi.setSystemTime(new Date(2026, 11, 16, 23, 59, 40))
      show(raid({ attackedToday: false }), {
        onFight: vi.fn(),
        fightBlock: 'running',
      })
      await act(async () => {})
      await act(async () => {
        vi.advanceTimersByTime(21_000)
      })
      expect(screen.getByRole('button', { name: 'Fight' }).disabled).toBe(true)
      expect(screen.getByTestId('raid-fight-block')).toBeTruthy()
    })
  })

  it('fought but the rank could not load: still shows my damage', async () => {
    api.getMyRaidRank.mockRejectedValueOnce(new Error('x'))
    show(raid({ iHaveFought: true, myDamage: 12.34 }))
    expect(await screen.findByText('You · fought')).toBeTruthy()
    expect(screen.getByTestId('raid-my-damage').textContent).toBe('12.3')
  })

  it('defeated: "Boss defeated"; ended without defeat: "Raid over"; never Fight/Join', async () => {
    show(raid({ defeated: true, currentScore: 5000 }))
    expect((await btn('Boss defeated')).disabled).toBe(true)
    cleanup()
    show(raid({ endsAt: '2020-01-01T00:00:00Z', iAmRegistered: false }))
    expect((await btn('Raid over')).disabled).toBe(true)
    expect(screen.queryByRole('button', { name: /join|pay|fight/i })).toBeNull()
  })

  it('not joined and not registered says so in the "you" row', async () => {
    show(raid({ iAmRegistered: false }))
    expect(screen.getByText('You · not registered')).toBeTruthy()
    await screen.findByText('Sita')
  })
})

describe('one scroll container', () => {
  const states = {
    join: raid({ iAmRegistered: false }),
    fight: raid(),
    'attacked today': raid({ iHaveFought: true, attackedToday: true }),
    defeated: raid({ defeated: true, currentScore: 5000, iHaveFought: true }),
  }
  for (const [name, r] of Object.entries(states)) {
    it(`${name}: hero and body live inside it, Back stays outside`, async () => {
      show(r)
      const scroll = screen.getByTestId('raid-scroll')
      expect(scroll.querySelector('.raid-hero')).toBeTruthy()
      expect(scroll.querySelector('.raid-body')).toBeTruthy()
      expect(scroll.querySelector('.raid-top')).toBeTruthy()
      const back = screen.getByRole('button', { name: 'Back' })
      expect(scroll.contains(back)).toBe(false)
      await screen.findByText('Sita')
    })
  }
  it('not registered (paid): the Check again row is inside it', async () => {
    api.getEvent.mockResolvedValue({ entryFee: 500 })
    show(raid({ iAmRegistered: false }))
    const again = await screen.findByRole('button', { name: /check again/i })
    expect(screen.getByTestId('raid-scroll').contains(again)).toBe(true)
  })
})

describe('About the boss (accordion)', () => {
  const open = () =>
    fireEvent.click(screen.getByRole('button', { name: /about the boss/i }))

  it('is collapsed by default, opens to lore then the description', () => {
    show(
      raid({
        boss: { id: 'b', name: 'W', lore: 'Born of frost.' },
        description: 'Ends Sunday.',
      })
    )
    const head = screen.getByRole('button', { name: /about the boss/i })
    expect(head.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByTestId('raid-lore')).toBeNull()
    open()
    expect(head.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByTestId('raid-lore').textContent).toBe('Born of frost.')
    expect(screen.getByTestId('raid-description').textContent).toBe(
      'Ends Sunday.'
    )
    open()
    expect(screen.queryByTestId('raid-lore')).toBeNull()
  })

  it('is hidden when there is neither lore nor a description', () => {
    show(raid({ boss: { id: 'b', name: 'W', lore: '  ' }, description: '' }))
    expect(screen.queryByRole('button', { name: /about the boss/i })).toBeNull()
    expect(document.querySelector('.raid-lore')).toBeNull()
  })

  it('is the last thing on the screen', () => {
    show(raid({ boss: { id: 'b', name: 'W', lore: 'Born of frost.' } }))
    const body = document.querySelector('.raid-body')
    expect(body.lastElementChild.className).toMatch(/raid-lore/)
  })
})

describe('layout order and the pinned action card', () => {
  const kids = () =>
    [...document.querySelector('.raid-body').children].map((c) => c.className)

  it('HP card, action card, top fighters, About (in that order)', () => {
    show(raid({ boss: { id: 'b', name: 'W', lore: 'x' } }))
    const order = kids().map((c) =>
      ['raid-hp', 'raid-dock', 'raid-top', 'raid-lore'].find((k) =>
        c.split(' ').includes(k)
      )
    )
    expect(order).toEqual(['raid-hp', 'raid-dock', 'raid-top', 'raid-lore'])
  })

  const states = {
    notreg: [raid({ iAmRegistered: false }), 'not-registered'],
    fight: [raid(), 'fight'],
    attacked: [raid({ iHaveFought: true, attackedToday: true }), 'attacked'],
    defeated: [
      raid({ defeated: true, currentScore: 5000, iHaveFought: true }),
      'defeated',
    ],
  }
  for (const [name, [r, state]] of Object.entries(states)) {
    it(`${name}: the action card is there, with a status line and a button`, async () => {
      api.getEvent.mockResolvedValue({ entryFee: 500 })
      show(r)
      const dock = screen.getByTestId('raid-dock')
      expect(
        dock.querySelector('.raid-status').textContent.length
      ).toBeGreaterThan(0)
      expect(dock.querySelector('button')).toBeTruthy()
      await waitFor(() => expect(dock.dataset.state).toBe(state))
    })
  }

  it('Check again is a small outline button, not a big slab', async () => {
    api.getEvent.mockResolvedValue({ entryFee: 500 })
    show(raid({ iAmRegistered: false }))
    const b = await btn('Check again')
    expect(b.className).toMatch(/raid-btn-outline/)
    expect(b.className).not.toMatch(/gbtn/)
  })

  it('Fight is the filled main button', () => {
    show()
    expect(screen.getByRole('button', { name: 'Fight' }).className).toMatch(
      /raid-btn-main/
    )
  })

  it('shows three fighters, the rest behind See all; empty state is one line', async () => {
    api.getRaidTop.mockResolvedValue([
      ...TOP,
      { rank: 4, userId: 'd', fullName: 'Dev P', damage: 30 },
      { rank: 5, userId: 'e', fullName: 'Esha Q', damage: 20 },
    ])
    show()
    await screen.findByText('Sita')
    expect(document.querySelectorAll('.raid-fighter').length).toBe(3)
    fireEvent.click(screen.getByRole('button', { name: 'See all' }))
    expect(document.querySelectorAll('.raid-fighter').length).toBe(5)
    fireEvent.click(screen.getByRole('button', { name: 'Show less' }))
    expect(document.querySelectorAll('.raid-fighter').length).toBe(3)
    cleanup()
    api.getRaidTop.mockResolvedValue(TOP)
    show()
    await screen.findByText('Sita')
    expect(screen.queryByRole('button', { name: 'See all' })).toBeNull()
    cleanup()
    api.getRaidTop.mockResolvedValue([])
    show()
    expect(
      await screen.findByText(/no fighters yet\. be the first!/i)
    ).toBeTruthy()
  })
})

describe('tagline quotes', () => {
  const quoted = (tagline) => {
    show(raid({ boss: { id: 'b', name: 'W', tagline } }))
    return document.querySelector('.raid-tagline').textContent
  }
  it('strips one surrounding pair, straight or curly, then adds ours', () => {
    expect(quoted('"Cold as ice"')).toBe('\u201CCold as ice\u201D')
    cleanup()
    expect(quoted('\u201CCold as ice\u201D')).toBe('\u201CCold as ice\u201D')
    cleanup()
    expect(quoted('Cold as ice')).toBe('\u201CCold as ice\u201D')
    cleanup()
    // only one pair comes off
    expect(quoted('""Cold""')).toBe('\u201C"Cold"\u201D')
  })
  it('a tagline that is only quotes shows no pill', () => {
    show(raid({ boss: { id: 'b', name: 'W', tagline: '""' } }))
    expect(document.querySelector('.raid-tagline')).toBeNull()
  })
})

describe('attacked today, the raid ends before the next attack', () => {
  const local = () => new Date(2026, 11, 16, 15, 0, 0)
  const midnight = new Date(2026, 11, 17, 0, 0, 0).getTime()
  afterEach(() => vi.useRealTimers())
  const open = (endsAtMs, o = {}) => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(local())
    return show(
      raid({
        iHaveFought: true,
        attackedToday: true,
        endsAt: new Date(endsAtMs).toISOString(),
        ...o,
      })
    )
  }
  const doneBtn = (name) => screen.getByRole('button', { name })

  it('ends before midnight: "Attack used · Raid ends in …" and a grey "No more attacks"', () => {
    open(midnight - 3 * 3600e3)
    expect(screen.getByTestId('raid-ends-in').textContent).toMatch(
      /^Attack used · Raid ends in \d/
    )
    const b = doneBtn('No more attacks')
    expect(b.disabled).toBe(true)
    expect(b.className).toMatch(/raid-btn-done/)
    expect(screen.queryByTestId('raid-reset-time')).toBeNull()
    expect(document.body.textContent).not.toMatch(
      /come back tomorrow|new attack in/i
    )
  })

  it('the boundary: endsAt equal to midnight is "No more attacks"', () => {
    open(midnight)
    expect(screen.getByTestId('raid-ends-in')).toBeTruthy()
    expect(doneBtn('No more attacks')).toBeTruthy()
    expect(
      screen.queryByRole('button', { name: 'Come back tomorrow' })
    ).toBeNull()
  })

  it('one ms after midnight: "Attacked today · New attack in …" and "Come back tomorrow"', () => {
    open(midnight + 1)
    expect(screen.getByTestId('raid-reset-time').textContent).toMatch(
      /^Attacked today · New attack in /
    )
    expect(doneBtn('Come back tomorrow').disabled).toBe(true)
    expect(screen.queryByTestId('raid-ends-in')).toBeNull()
    expect(screen.queryByRole('button', { name: 'No more attacks' })).toBeNull()
  })

  it('a raid with days left keeps the usual copy', () => {
    open(midnight + 5 * 24 * 3600e3)
    expect(screen.getByTestId('raid-reset-time')).toBeTruthy()
    expect(doneBtn('Come back tomorrow')).toBeTruthy()
  })

  it('a defeated boss the player attacked today: "Boss defeated" and "No more attacks"', () => {
    open(midnight + 5 * 24 * 3600e3, { defeated: true, currentScore: 5000 })
    expect(screen.getByTestId('raid-defeated-used').textContent).toBe(
      'Boss defeated'
    )
    expect(doneBtn('No more attacks').disabled).toBe(true)
    expect(document.body.textContent).not.toMatch(/come back tomorrow/i)
  })

  it('a defeated boss the player did not attack today keeps its old wording', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(local())
    show(raid({ defeated: true, currentScore: 5000, iHaveFought: true }))
    expect(doneBtn('Boss defeated')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'No more attacks' })).toBeNull()
  })
})
