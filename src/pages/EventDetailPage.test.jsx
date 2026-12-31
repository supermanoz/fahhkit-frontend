// @vitest-environment jsdom
// The event page's registration behaviour, pinned down so the shared
// useEventRegistration hook (also used by the in-game boss raid screen) can
// never change what this page does.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const api = vi.hoisted(() => ({ getJson: vi.fn(), postJson: vi.fn() }))
vi.mock('../api/client', async (orig) => ({
  ...(await orig()),
  getJson: (...a) => api.getJson(...a),
  postJson: (...a) => api.postJson(...a),
}))
const pay = vi.hoisted(() => ({ navigateToPayment: vi.fn() }))
vi.mock('../utils/safeUrl', async (orig) => ({
  ...(await orig()),
  navigateToPayment: (...a) => pay.navigateToPayment(...a),
}))
const statuses = vi.hoisted(() => ({ map: new Map() }))
vi.mock('../hooks/useRegisteredEvents', () => ({
  useEventRegistrationStatuses: () => statuses.map,
}))
const who = vi.hoisted(() => ({ userType: 'ATHLETE' }))
vi.mock('../hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({
    user: { id: 'u1', userType: who.userType },
    isAuthed: true,
    loading: false,
  }),
}))
const shown = vi.hoisted(() => ({ raid: null }))
vi.mock('../hooks/useRaid', () => ({
  useRaidPeek: () => ({ raid: shown.raid }),
}))
vi.mock('../components/Navbar', () => ({ default: () => null }))
vi.mock('../components/Footer', () => ({ default: () => null }))

import { ApiError } from '../api/client'
import EventDetailPage from './EventDetailPage'

const EVENT = {
  id: 'e1',
  name: 'City Raid',
  type: 'RAID',
  status: 'UPCOMING',
  date: '2099-01-01T10:00:00',
  entryFee: 0,
  targetScore: 5000,
  currentScore: 1000,
}

function renderPage(event) {
  api.getJson.mockResolvedValue({ ...EVENT, ...event })
  return render(
    <MemoryRouter initialEntries={['/events/e1']}>
      <Routes>
        <Route path="/events/:id" element={<EventDetailPage />} />
      </Routes>
    </MemoryRouter>
  )
}

const agree = async () => userEvent.click(await screen.findByRole('checkbox'))

beforeEach(() => {
  cleanup()
  vi.clearAllMocks()
  statuses.map = new Map()
  who.userType = 'ATHLETE'
  shown.raid = null
})

describe('EventDetailPage registration', () => {
  it('Register needs the terms box ticked', async () => {
    renderPage()
    const btn = await screen.findByRole('button', {
      name: /register for this event/i,
    })
    expect(btn.disabled).toBe(true)
    await agree()
    expect(btn.disabled).toBe(false)
  })

  it('free event: registers once, no payment, shows "You\'re registered!"', async () => {
    api.postJson.mockResolvedValue({
      registrationId: 'r1',
      paymentStatus: 'PAID',
    })
    renderPage({ entryFee: 0 })
    await agree()
    await userEvent.click(
      await screen.findByRole('button', { name: /register for this event/i })
    )
    expect(await screen.findByText(/you're registered/i)).toBeTruthy()
    expect(api.postJson).toHaveBeenCalledTimes(1)
    expect(api.postJson).toHaveBeenCalledWith('/v1/event/e1/register')
    expect(pay.navigateToPayment).not.toHaveBeenCalled()
  })

  it('paid event: register, then initiate-payment, then go to the payment page', async () => {
    api.postJson
      .mockResolvedValueOnce({ registrationId: 'r9', paymentStatus: 'PENDING' })
      .mockResolvedValueOnce({ paymentUrl: 'https://pay.example/x' })
    renderPage({ entryFee: 250 })
    await agree()
    await userEvent.click(
      await screen.findByRole('button', { name: /register for this event/i })
    )
    await waitFor(() =>
      expect(pay.navigateToPayment).toHaveBeenCalledWith(
        'https://pay.example/x'
      )
    )
    expect(api.postJson.mock.calls).toEqual([
      ['/v1/event/e1/register'],
      ['/v1/event/registration/r9/initiate-payment'],
    ])
    // Left for the payment page: no "registered" state is shown here.
    expect(screen.queryByText(/you're registered/i)).toBeNull()
  })

  it('a PENDING registration offers "Complete Payment" and cancel; no terms box', async () => {
    statuses.map = new Map([
      ['e1', { paymentStatus: 'PENDING', registrationId: 'r5' }],
    ])
    renderPage({ entryFee: 250 })
    const btn = await screen.findByRole('button', { name: /complete payment/i })
    expect(btn.disabled).toBe(false)
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(
      screen.getByRole('button', { name: /cancel registration/i })
    ).toBeTruthy()
  })

  for (const status of ['PENDING', 'FAILED', 'CANCELLED']) {
    for (const fee of [0, null, '']) {
      it(`free event (fee ${JSON.stringify(fee)}), ${status}: waits for approval, no payment UI, no calls`, async () => {
        statuses.map = new Map([
          ['e1', { paymentStatus: status, registrationId: 'r5' }],
        ])
        renderPage({ entryFee: fee })
        expect(
          await screen.findByText(
            'Your registration is waiting for approval. Ask the organiser.'
          )
        ).toBeTruthy()
        expect(screen.queryByText(/complete payment/i)).toBeNull()
        expect(screen.queryByText(/payment attempt didn/i)).toBeNull()
        expect(screen.queryByText(/payment didn/i)).toBeNull()
        expect(
          screen.queryByRole('button', { name: /register|payment/i })
        ).toBeNull()
        const cancel = screen.queryByRole('button', {
          name: /cancel registration/i,
        })
        if (status === 'PENDING') expect(cancel).toBeTruthy()
        expect(api.postJson).not.toHaveBeenCalled()
      })
    }
  }

  it('a free PENDING registration can still be cancelled', async () => {
    statuses.map = new Map([
      ['e1', { paymentStatus: 'PENDING', registrationId: 'r5' }],
    ])
    api.postJson.mockResolvedValue({
      registrationId: 'r5',
      paymentStatus: 'CANCELLED',
    })
    renderPage({ entryFee: 0 })
    await userEvent.click(
      await screen.findByRole('button', { name: /cancel registration/i })
    )
    await userEvent.click(
      screen.getByRole('button', { name: /confirm cancel/i })
    )
    await waitFor(() =>
      expect(api.postJson).toHaveBeenCalledWith(
        '/v1/event/registration/r5/cancel'
      )
    )
    expect(api.postJson).not.toHaveBeenCalledWith(
      expect.stringContaining('initiate-payment')
    )
  })

  it('a paid event with a PENDING registration is unchanged (Complete Payment)', async () => {
    statuses.map = new Map([
      ['e1', { paymentStatus: 'PENDING', registrationId: 'r5' }],
    ])
    renderPage({ entryFee: 250 })
    expect(
      await screen.findByRole('button', { name: /complete payment/i })
    ).toBeTruthy()
    expect(screen.queryByText(/waiting for approval/i)).toBeNull()
  })

  it('"Complete Payment" starts the payment on the pending registration', async () => {
    statuses.map = new Map([
      ['e1', { paymentStatus: 'PENDING', registrationId: 'r5' }],
    ])
    api.postJson.mockResolvedValueOnce({ paymentUrl: 'https://pay.example/y' })
    renderPage({ entryFee: 250 })
    await userEvent.click(
      await screen.findByRole('button', { name: /complete payment/i })
    )
    await waitFor(() =>
      expect(pay.navigateToPayment).toHaveBeenCalledWith(
        'https://pay.example/y'
      )
    )
    expect(api.postJson.mock.calls).toEqual([
      ['/v1/event/registration/r5/initiate-payment'],
    ])
  })

  it('"Complete Payment" shows the server error when the payment request fails', async () => {
    statuses.map = new Map([
      ['e1', { paymentStatus: 'PENDING', registrationId: 'r5' }],
    ])
    api.postJson.mockRejectedValueOnce(
      new ApiError('Payment gateway is unavailable', 502)
    )
    renderPage({ entryFee: 250 })
    await userEvent.click(
      await screen.findByRole('button', { name: /complete payment/i })
    )
    expect(
      await screen.findByText('Payment gateway is unavailable')
    ).toBeTruthy()
    expect(pay.navigateToPayment).not.toHaveBeenCalled()
    expect(
      screen.getByRole('button', { name: /complete payment/i }).disabled
    ).toBe(false)
  })

  it('even an "already registered" message from the payment request is shown', async () => {
    statuses.map = new Map([
      ['e1', { paymentStatus: 'PENDING', registrationId: 'r5' }],
    ])
    api.postJson.mockRejectedValueOnce(
      new ApiError('You are already registered for this event', 400)
    )
    renderPage({ entryFee: 250 })
    await userEvent.click(
      await screen.findByRole('button', { name: /complete payment/i })
    )
    expect(await screen.findByText(/already registered/i)).toBeTruthy()
  })

  it('shows the server message when registering fails', async () => {
    api.postJson.mockRejectedValue(new ApiError('Event is full', 409))
    renderPage()
    await agree()
    await userEvent.click(
      await screen.findByRole('button', { name: /register for this event/i })
    )
    expect(await screen.findByText('Event is full')).toBeTruthy()
  })

  it('an "already registered" answer is swallowed, not shown as an error', async () => {
    api.postJson.mockRejectedValue(
      new ApiError('You are already registered', 409)
    )
    renderPage()
    await agree()
    await userEvent.click(
      await screen.findByRole('button', { name: /register for this event/i })
    )
    await waitFor(() => expect(api.postJson).toHaveBeenCalled())
    expect(screen.queryByText(/already registered/i)).toBeNull()
  })

  it('a payment link that fails the safety check shows the generic message', async () => {
    api.postJson
      .mockResolvedValueOnce({ registrationId: 'r9' })
      .mockResolvedValueOnce({ paymentUrl: 'javascript:alert(1)' })
    pay.navigateToPayment.mockImplementationOnce(() => {
      throw new Error('Unexpected payment link')
    })
    renderPage({ entryFee: 250 })
    await agree()
    await userEvent.click(
      await screen.findByRole('button', { name: /register for this event/i })
    )
    expect(
      await screen.findByText(/could not complete registration/i)
    ).toBeTruthy()
  })

  it('cancelling a pending registration posts to its own cancel endpoint', async () => {
    statuses.map = new Map([
      ['e1', { paymentStatus: 'PENDING', registrationId: 'r5' }],
    ])
    api.postJson.mockResolvedValue({
      registrationId: 'r5',
      paymentStatus: 'CANCELLED',
    })
    renderPage({ entryFee: 250 })
    await userEvent.click(
      await screen.findByRole('button', { name: /cancel registration/i })
    )
    await userEvent.click(
      screen.getByRole('button', { name: /confirm cancel/i })
    )
    await waitFor(() =>
      expect(api.postJson).toHaveBeenCalledWith(
        '/v1/event/registration/r5/cancel'
      )
    )
  })

  it('a PAID registration shows "registered" and no register button', async () => {
    statuses.map = new Map([
      ['e1', { paymentStatus: 'PAID', registrationId: 'r1' }],
    ])
    renderPage()
    expect(await screen.findByText(/you're registered/i)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /register/i })).toBeNull()
  })

  it('the raid bar reads from the event while its raid is visible', async () => {
    shown.raid = { eventId: 'e1' }
    renderPage({ type: 'RAID', currentScore: 1234, targetScore: 5000 })
    expect(await screen.findByText(/1,234 \/ 5,000 dmg/)).toBeTruthy()
  })

  it('no raid bar when this raid is neither open nor just closed', async () => {
    renderPage({ type: 'RAID', currentScore: 1234, targetScore: 5000 })
    await screen.findByRole('checkbox')
    expect(screen.queryByText(/5,000 dmg/)).toBeNull()
  })

  it('staff on a RAID event see Register + terms AND View Applicants', async () => {
    who.userType = 'ADMIN'
    renderPage({ type: 'RAID' })
    const btn = await screen.findByRole('button', {
      name: /register for this event/i,
    })
    expect(btn.disabled).toBe(true)
    await agree()
    expect(btn.disabled).toBe(false)
    expect(screen.getByRole('link', { name: /view applicants/i })).toBeTruthy()
  })

  it('staff on a non-raid event still only see View Applicants', async () => {
    who.userType = 'MODERATOR'
    renderPage({ type: 'TOURNAMENT' })
    expect(
      await screen.findByRole('link', { name: /view applicants/i })
    ).toBeTruthy()
    expect(screen.queryByRole('button', { name: /register/i })).toBeNull()
    expect(screen.queryByRole('checkbox')).toBeNull()
  })

  it('non-staff never see View Applicants', async () => {
    renderPage({ type: 'RAID' })
    await screen.findByRole('checkbox')
    expect(screen.queryByRole('link', { name: /view applicants/i })).toBeNull()
  })
})

describe('staff: mark my registration as paid', () => {
  const label = /mark my registration as paid \(staff\)/i
  const pending = () =>
    (statuses.map = new Map([
      ['e1', { paymentStatus: 'PENDING', registrationId: 'r5' }],
    ]))

  for (const type of ['RAID', 'TOURNAMENT']) {
    it(`${type}: staff with an unpaid registration get the button; it approves and refreshes`, async () => {
      who.userType = 'ADMIN'
      pending()
      api.postJson.mockResolvedValueOnce({
        registrationId: 'r5',
        paymentStatus: 'PAID',
      })
      renderPage({ type, entryFee: 250 })
      await userEvent.click(await screen.findByRole('button', { name: label }))
      await waitFor(() =>
        expect(api.postJson).toHaveBeenCalledWith(
          '/v1/event/registration/update-payment-status',
          {
            registrationId: 'r5',
            paymentStatus: 'PAID',
            remarks: 'Staff self-approval for testing',
          }
        )
      )
      expect(await screen.findByText(/you.re registered!/i)).toBeTruthy()
      expect(screen.queryByRole('button', { name: label })).toBeNull()
      // the event is read again
      await waitFor(() => expect(api.getJson.mock.calls.length).toBe(2))
    })
  }

  it('shows the server error text and stays available', async () => {
    who.userType = 'MODERATOR'
    pending()
    api.postJson.mockRejectedValueOnce(new ApiError('Not allowed', 403))
    renderPage({ type: 'RAID' })
    await userEvent.click(await screen.findByRole('button', { name: label }))
    expect(await screen.findByText('Not allowed')).toBeTruthy()
    expect(screen.getByRole('button', { name: label }).disabled).toBe(false)
  })

  it('hidden for non-staff', async () => {
    who.userType = 'ATHLETE'
    pending()
    renderPage({ type: 'RAID', entryFee: 250 })
    await screen.findByRole('button', { name: /complete payment/i })
    expect(screen.queryByRole('button', { name: label })).toBeNull()
  })

  it('hidden for staff without a registration, and once PAID', async () => {
    who.userType = 'ADMIN'
    renderPage({ type: 'RAID' })
    await screen.findByRole('button', { name: /register for this event/i })
    expect(screen.queryByRole('button', { name: label })).toBeNull()
    cleanup()
    statuses.map = new Map([
      ['e1', { paymentStatus: 'PAID', registrationId: 'r5' }],
    ])
    renderPage({ type: 'RAID' })
    await screen.findByText(/you.re registered!/i)
    expect(screen.queryByRole('button', { name: label })).toBeNull()
  })
})
