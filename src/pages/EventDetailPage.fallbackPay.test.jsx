// @vitest-environment jsdom
// The manual-payment fallback card: paid events, web only, unpaid players only.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const api = vi.hoisted(() => ({ getJson: vi.fn(), postJson: vi.fn() }))
vi.mock('../api/client', async (orig) => ({
  ...(await orig()),
  getJson: (...a) => api.getJson(...a),
  postJson: (...a) => api.postJson(...a),
}))
const platform = vi.hoisted(() => ({ native: false }))
vi.mock('../utils/geo', async (orig) => ({
  ...(await orig()),
  get isNative() {
    return platform.native
  },
}))
const statuses = vi.hoisted(() => ({ map: new Map() }))
vi.mock('../hooks/useRegisteredEvents', () => ({
  useEventRegistrationStatuses: () => statuses.map,
}))
vi.mock('../hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({
    user: { id: 'u1', userType: 'ATHLETE' },
    isAuthed: true,
    loading: false,
  }),
}))
vi.mock('../hooks/useRaid', () => ({ useRaidPeek: () => ({ raid: null }) }))
vi.mock('../components/Navbar', () => ({ default: () => null }))
vi.mock('../components/Footer', () => ({ default: () => null }))

import EventDetailPage from './EventDetailPage'

async function renderPage(entryFee) {
  api.getJson.mockResolvedValue({
    id: 'e1',
    name: 'City Run',
    type: 'RUN',
    status: 'UPCOMING',
    date: '2099-01-01T10:00:00',
    entryFee,
  })
  render(
    <MemoryRouter initialEntries={['/events/e1']}>
      <Routes>
        <Route path="/events/:id" element={<EventDetailPage />} />
      </Routes>
    </MemoryRouter>
  )
  await screen.findByRole('heading', { name: 'City Run' })
}

const card = () => screen.queryByTestId('fallback-pay')

beforeEach(() => {
  cleanup()
  vi.clearAllMocks()
  statuses.map = new Map()
  platform.native = false
})

describe('EventDetailPage fallback payment card', () => {
  it('shows on a paid event on web, and the QR opens larger', async () => {
    await renderPage(500)
    expect(card()).not.toBeNull()
    expect(screen.getByRole('link', { name: 'Open our Instagram' }).href).toBe(
      'https://www.instagram.com/runconquest.game/'
    )
    await userEvent.click(
      screen.getByRole('button', { name: /enlarge the payment qr/i })
    )
    expect(screen.getByRole('dialog')).not.toBeNull()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('is hidden on a free event', async () => {
    await renderPage(0)
    expect(card()).toBeNull()
  })

  it('is hidden in the native apps', async () => {
    platform.native = true
    await renderPage(500)
    expect(card()).toBeNull()
  })

  it('is hidden for a player who has paid', async () => {
    statuses.map = new Map([['e1', { paymentStatus: 'PAID' }]])
    await renderPage(500)
    expect(card()).toBeNull()
  })

  it('is hidden while the registration status is unknown', async () => {
    statuses.map = Object.assign(new Map(), { loading: true })
    await renderPage(500)
    expect(card()).toBeNull()
  })
})
