// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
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
vi.mock('../../utils/geo', async (orig) => ({
  ...(await orig()),
  isNative: true,
}))

import RaidScreen from './RaidScreen'

const raid = (o = {}) => ({
  eventId: 'e1',
  boss: { id: 'b1', name: 'Frost Wyrm' },
  targetScore: 5000,
  currentScore: 2100,
  endsAt: '2099-01-01T00:00:00Z',
  defeated: false,
  entered: true,
  iAmRegistered: false,
  iHaveFought: false,
  ...o,
})

beforeEach(() => {
  vi.clearAllMocks()
  api.getRaidTop.mockResolvedValue([])
  api.getEvent.mockResolvedValue({ id: 'e1', entryFee: 500 })
  client.postJson.mockResolvedValue({ content: [] })
})
afterEach(cleanup)

describe('RaidScreen in the Android / iOS apps', () => {
  it('shows no payment, entry fee, join, terms link or browser page', async () => {
    render(
      <MemoryRouter>
        <RaidScreen
          raid={raid()}
          userId="u1"
          refresh={vi.fn()}
          onClose={() => {}}
        />
      </MemoryRouter>
    )
    await waitFor(() => expect(api.getRaidTop).toHaveBeenCalled())
    const text = document.body.textContent
    expect(text).not.toMatch(
      /Pay Rs|Rs\.|\bRs\b|NPR|Khalti|price|entry fee|Join the raid|Finish paying|payment/i
    )
    expect(screen.queryByRole('button', { name: /pay|join/i })).toBeNull()
    expect(document.querySelector('a')).toBeNull()
    expect(screen.queryByRole('checkbox')).toBeNull()
    // never even asked for the fee or the payment history
    expect(api.getEvent).not.toHaveBeenCalled()
    expect(client.postJson).not.toHaveBeenCalled()
    expect(ext.openPaymentExternal).not.toHaveBeenCalled()
  })

  it('an entered, registered player still gets the Fight button', async () => {
    render(
      <MemoryRouter>
        <RaidScreen
          raid={raid({ iAmRegistered: true })}
          userId="u1"
          refresh={vi.fn()}
          onClose={() => {}}
          onFight={() => {}}
        />
      </MemoryRouter>
    )
    expect(
      await screen.findByRole('button', { name: /fight/i })
    ).toBeInTheDocument()
  })
})
