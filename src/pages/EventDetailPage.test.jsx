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

  it('"Complete Payment" runs the same register + payment calls as before', async () => {
    statuses.map = new Map([
      ['e1', { paymentStatus: 'PENDING', registrationId: 'r5' }],
    ])
    api.postJson
      .mockResolvedValueOnce({ registrationId: 'r5', paymentStatus: 'PENDING' })
      .mockResolvedValueOnce({ paymentUrl: 'https://pay.example/y' })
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
      ['/v1/event/e1/register'],
      ['/v1/event/registration/r5/initiate-payment'],
    ])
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

  it('the raid bar still reads from the event', async () => {
    renderPage({ currentScore: 1234, targetScore: 5000 })
    expect(await screen.findByText(/1,234 \/ 5,000 dmg/)).toBeTruthy()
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
