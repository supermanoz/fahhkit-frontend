// @vitest-environment jsdom
// "Approve all pending": staff-only bulk approval built on the existing
// update-payment-status call.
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
const who = vi.hoisted(() => ({ userType: 'ADMIN' }))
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
import EventRegistrantsPage from './EventRegistrantsPage'

const row = (n, status = 'PENDING') => ({
  registrationId: `r${n}`,
  userId: `u${n}`,
  fullName: `Runner ${n}`,
  paymentStatus: status,
  registeredDate: '2099-01-01T10:00:00',
})

let pending
let updates
let paid

function setup({ pendingRows = [row(1), row(2), row(3)], failOn = [] } = {}) {
  pending = [...pendingRows]
  updates = []
  paid = 1
  api.getJson.mockResolvedValue({ id: 'e1', name: 'Raid', entryFee: 0 })
  api.postJson.mockImplementation(async (url, body) => {
    if (url === '/v1/athlete/find') return { content: [] }
    if (url === '/v1/event/registration/update-payment-status') {
      if (failOn.includes(body.registrationId)) {
        throw new ApiError('Boom', 500)
      }
      updates.push(body)
      paid += 1
      pending = pending.filter((r) => r.registrationId !== body.registrationId)
      return { ...body }
    }
    if (url === '/v1/event/e1/registrations') {
      const exact = body.search?.find((s) => s.field === 'paymentStatus')
      if (exact?.value === 'PENDING') {
        return {
          content: pending,
          totalElements: pending.length,
          totalPages: 1,
        }
      }
      if (exact?.value === 'PAID') {
        return { content: [], totalElements: paid, totalPages: 1 }
      }
      if (exact) return { content: [], totalElements: 0, totalPages: 1 }
      return { content: pending, totalElements: pending.length, totalPages: 1 }
    }
    return {}
  })
  return render(
    <MemoryRouter initialEntries={['/events/e1/registrations']}>
      <Routes>
        <Route
          path="/events/:id/registrations"
          element={<EventRegistrantsPage />}
        />
        <Route path="/events/:id" element={<p>event page</p>} />
      </Routes>
    </MemoryRouter>
  )
}

const approve = () =>
  screen.findByRole('button', { name: /approve all pending/i })

beforeEach(() => {
  cleanup()
  vi.clearAllMocks()
  who.userType = 'ADMIN'
  vi.spyOn(window, 'confirm').mockReturnValue(true)
})

describe('Approve all pending', () => {
  it('confirms with the count, then approves each PENDING row as PAID, one at a time', async () => {
    setup()
    await userEvent.click(await approve())
    expect(window.confirm).toHaveBeenCalledWith(
      expect.stringContaining('Approve 3 pending registrations')
    )
    await waitFor(() => expect(updates.length).toBe(3))
    expect(updates).toEqual([
      {
        registrationId: 'r1',
        paymentStatus: 'PAID',
        remarks: 'Approved by staff',
      },
      {
        registrationId: 'r2',
        paymentStatus: 'PAID',
        remarks: 'Approved by staff',
      },
      {
        registrationId: 'r3',
        paymentStatus: 'PAID',
        remarks: 'Approved by staff',
      },
    ])
    expect((await screen.findByTestId('bulk-result')).textContent).toBe(
      'Approved 3 of 3.'
    )
  })

  it('declining the confirm changes nothing', async () => {
    window.confirm.mockReturnValue(false)
    setup()
    await userEvent.click(await approve())
    expect(window.confirm).toHaveBeenCalled()
    expect(updates).toEqual([])
    expect(screen.queryByTestId('bulk-result')).toBeNull()
  })

  it('runs one at a time, shows progress, and disables the button meanwhile', async () => {
    setup()
    const gates = []
    const base = api.postJson.getMockImplementation()
    api.postJson.mockImplementation((url, body) =>
      url === '/v1/event/registration/update-payment-status'
        ? new Promise((resolve) => gates.push(() => resolve(base(url, body))))
        : base(url, body)
    )
    await userEvent.click(await approve())
    await waitFor(() => expect(gates.length).toBe(1))
    const btn = screen.getByRole('button', { name: /approving/i })
    expect(btn.disabled).toBe(true)
    expect(screen.getByTestId('bulk-progress').textContent).toMatch(
      /Approving 1 of 3: Runner 1/
    )
    // only the first call is in flight
    expect(gates.length).toBe(1)
    gates.shift()()
    await waitFor(() => expect(gates.length).toBe(1))
    expect(screen.getByTestId('bulk-progress').textContent).toMatch(
      /Approving 2 of 3/
    )
    gates.shift()()
    await waitFor(() => expect(gates.length).toBe(1))
    gates.shift()()
    expect((await screen.findByTestId('bulk-result')).textContent).toMatch(
      /Approved 3 of 3/
    )
  })

  it('a failing row is listed and the rest still go through', async () => {
    setup({ failOn: ['r2'] })
    await userEvent.click(await approve())
    const errs = await screen.findByTestId('bulk-errors')
    expect(errs.textContent).toContain('Runner 2: Boom')
    expect(updates.map((u) => u.registrationId)).toEqual(['r1', 'r3'])
    expect(screen.getByTestId('bulk-result').textContent).toMatch(
      /Approved 2 of 3, 1 failed/
    )
  })

  it('refreshes the counts and the table at the end', async () => {
    setup()
    await userEvent.click(await approve())
    await screen.findByTestId('bulk-result')
    const tableCalls = () =>
      api.postJson.mock.calls.filter(
        ([u, b]) => u === '/v1/event/e1/registrations' && b.noOfRecords === 30
      ).length
    await waitFor(() => expect(tableCalls()).toBeGreaterThan(1))
    // the summary shows the new counts: nothing pending, four paid
    await waitFor(() => {
      expect(
        screen.getByText('Pending Payment', { selector: 'dt' }).nextSibling
          .textContent
      ).toBe('0')
    })
    expect(
      screen.getByText('Paid', { selector: 'dt' }).nextSibling.textContent
    ).toBe('4')
  })

  it('hidden when nothing is pending', async () => {
    setup({ pendingRows: [] })
    await screen.findByText(/Total Registrants/i)
    expect(
      screen.queryByRole('button', { name: /approve all pending/i })
    ).toBeNull()
  })

  it('staff only: anyone else is sent back to the event page', async () => {
    who.userType = 'ATHLETE'
    setup()
    expect(await screen.findByText('event page')).toBeTruthy()
    expect(
      screen.queryByRole('button', { name: /approve all pending/i })
    ).toBeNull()
  })
})
