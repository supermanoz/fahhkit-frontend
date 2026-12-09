import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'

vi.mock('../api/territory', () => ({
  getParcelPaceToBeat: vi.fn(),
  getParcelCapturePace: vi.fn(),
}))

import TerritoryPopup from './TerritoryPopup'
import { getParcelPaceToBeat } from '../api/territory'
import { clearCapturePaceCache } from '../hooks/useCapturePace'

const NULLS = {
  fastestPaceMinPerKm: null,
  slowestPaceMinPerKm: null,
  shieldedUntil: null,
}
const STATUSES = [
  'ANY_PACE',
  'WINDOW',
  'IMPOSSIBLE',
  'SHIELDED',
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
    getParcelPaceToBeat.mockResolvedValue({ status, ...NULLS })
    renderPopup()
    await waitFor(() => expect(getParcelPaceToBeat).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 400))
    expect(screen.getByTestId('territory-popup')).toBeTruthy()
  })

  it.each([
    ['rejected fetch', () => Promise.reject(new Error('net'))],
    ['null response', () => Promise.resolve(null)],
    ['empty object', () => Promise.resolve({})],
    ['status only', () => Promise.resolve({ status: 'WINDOW' })],
  ])('%s shows a quiet message without crashing', async (_n, impl) => {
    getParcelPaceToBeat.mockImplementation(impl)
    renderPopup()
    await waitFor(() => expect(screen.getByTestId('cp-error')).toBeTruthy())
    expect(screen.getByTestId('territory-popup')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('works with a null parcelId (no request, no card)', async () => {
    renderPopup({ parcelId: null })
    await new Promise((r) => setTimeout(r, 50))
    expect(getParcelPaceToBeat).not.toHaveBeenCalled()
    expect(screen.queryByTestId('cp-loading')).toBeNull()
    expect(screen.getByTestId('territory-popup')).toBeTruthy()
  })
})
