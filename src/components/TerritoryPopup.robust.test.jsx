import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'

vi.mock('../api/territory', () => ({ getParcelCapturePace: vi.fn() }))

import TerritoryPopup from './TerritoryPopup'
import { getParcelCapturePace } from '../api/territory'
import { clearCapturePaceCache } from '../hooks/useCapturePace'

const NULLS = {
  fastestPaceMinPerKm: null,
  slowestPaceMinPerKm: null,
  scoreToBeat: null,
  maxPossibleScore: null,
  shieldedUntil: null,
  invalidReason: null,
}
const STATUSES = [
  'ANY_PACE',
  'WINDOW',
  'IMPOSSIBLE',
  'SHIELDED',
  'INVALID_LOOP',
  'OWN_PARCEL',
  'SOMETHING_NEW',
  undefined,
]

function renderPopup(props = {}) {
  return render(
    <TerritoryPopup
      status="ready"
      isMine={false}
      name="Ann"
      areaSqMeters={5000}
      runScore={40}
      parcelId="p1"
      canRun
      hasVisibleParcels
      onClose={() => {}}
      {...props}
    />
  )
}

beforeEach(() => {
  clearCapturePaceCache()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

describe('TerritoryPopup never throws on capture-pace data', () => {
  it.each(STATUSES)('status %s with every field null', async (status) => {
    getParcelCapturePace.mockResolvedValue({
      capturePace: { status, ...NULLS },
    })
    renderPopup()
    await waitFor(() => expect(getParcelCapturePace).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 400))
    expect(screen.getByTestId('territory-popup')).toBeTruthy()
  })

  it.each([
    ['rejected fetch', () => Promise.reject(new Error('net'))],
    ['null response', () => Promise.resolve(null)],
    ['empty object', () => Promise.resolve({})],
    ['null capturePace', () => Promise.resolve({ capturePace: null })],
    [
      'status only',
      () => Promise.resolve({ capturePace: { status: 'WINDOW' } }),
    ],
  ])('%s hides the card without crashing', async (_n, impl) => {
    getParcelCapturePace.mockImplementation(impl)
    renderPopup({ loopMetrics: null })
    await waitFor(() => expect(getParcelCapturePace).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 400))
    expect(screen.getByTestId('territory-popup')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('works with a null parcelId and with partial loop metrics', async () => {
    getParcelCapturePace.mockResolvedValue({
      capturePace: { status: 'ANY_PACE' },
    })
    renderPopup({ parcelId: null })
    cleanup()
    renderPopup({ loopMetrics: { distanceMeters: 4000 } })
    await new Promise((r) => setTimeout(r, 400))
    expect(screen.getByTestId('territory-popup')).toBeTruthy()
  })
})
