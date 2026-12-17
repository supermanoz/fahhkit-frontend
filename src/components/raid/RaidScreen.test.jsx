// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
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

import { ApiError } from '../../api/client'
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
    await waitFor(() => expect(refresh).toHaveBeenCalledWith({ fresh: true }))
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

describe('Pay (raid with an entry fee)', () => {
  const unpaid = () => raid({ iAmRegistered: false })

  it('shows the fee from the event, registers, starts payment OUTSIDE the game', async () => {
    api.getEvent.mockResolvedValue({ entryFee: 250 })
    client.postJson
      .mockResolvedValueOnce({ content: [] }) // history: nothing pending
      .mockResolvedValueOnce({ registrationId: 'r9', paymentStatus: 'PENDING' })
      .mockResolvedValueOnce({ paymentUrl: 'https://pay.example/x' })
    const { refresh } = show(unpaid())
    const pay = await btn('Pay Rs. 250')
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

describe('Fight / Already fought / Defeated', () => {
  it('registered, not fought: Fight is shown; without a handler it is not tappable', async () => {
    show()
    expect((await btn('Fight · one run only')).disabled).toBe(true)
    expect(screen.getByText('You · not fought yet')).toBeTruthy()
    expect(screen.getByTestId('raid-my-damage').textContent).toBe('0.0')
    // Registered: no entry reads at all.
    expect(api.getEvent).not.toHaveBeenCalled()
  })

  it('with a handler, Fight hands over the raid', async () => {
    const onFight = vi.fn()
    show(raid(), { onFight })
    await userEvent.click(await btn('Fight · one run only'))
    expect(onFight).toHaveBeenCalledWith(
      expect.objectContaining({ eventId: 'e1' })
    )
  })

  it.each([
    ['running', /already running/i],
    ['pending', /submit it/i],
    ['queued', /saved on this phone/i],
  ])(
    'a fight already on the phone (%s): Fight is off and says why',
    async (reason, note) => {
      const onFight = vi.fn()
      show(raid(), { onFight, fightBlock: reason })
      const b = await btn('Fight · one run only')
      expect(b.disabled).toBe(true)
      fireEvent.click(b)
      expect(onFight).not.toHaveBeenCalled()
      expect(screen.getByTestId('raid-fight-block').textContent).toMatch(note)
    }
  )

  it('no block: no note, Fight is tappable', async () => {
    show(raid(), { onFight: vi.fn(), fightBlock: null })
    expect((await btn('Fight · one run only')).disabled).toBe(false)
    expect(screen.queryByTestId('raid-fight-block')).toBeNull()
  })

  it('while the tap is being checked the button is held', async () => {
    const onFight = vi.fn()
    show(raid(), { onFight, fightBusy: true })
    const b = await btn('Fight · one run only')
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
    await btn('Already fought')
    expect(screen.queryByTestId('raid-choose-rewards')).toBeNull()
  })

  it('offline: Fight is disabled', async () => {
    show(raid(), { onFight: vi.fn(), offline: true })
    expect((await btn('Fight · one run only')).disabled).toBe(true)
  })

  it('fought: "Already fought" with my damage and rank, no way to fight again', async () => {
    show(raid({ iHaveFought: true, myDamage: 26.8 }), { onFight: vi.fn() })
    expect((await btn('Already fought')).disabled).toBe(true)
    expect(
      screen.queryByRole('button', { name: /fight · one run/i })
    ).toBeNull()
    expect(await screen.findByText('You · #7 of 214')).toBeTruthy()
    expect(screen.getByTestId('raid-my-damage').textContent).toBe('26.8')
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
    expect(screen.getByText('You · not joined yet')).toBeTruthy()
    await screen.findByText('Sita')
  })
})
