/* eslint-disable react/prop-types -- no prop-types dependency in this project */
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

const listeners = vi.hoisted(() => [])
vi.mock('@capacitor/app', () => ({
  App: {
    addListener: (_e, cb) => {
      listeners.push(cb)
      return Promise.resolve({ remove: vi.fn() })
    },
    minimizeApp: vi.fn(() => Promise.resolve()),
    exitApp: vi.fn(),
  },
}))
vi.mock('../utils/geo', () => ({ isNative: true }))
vi.mock('../api/territory', () => ({ getParcelCapturePace: vi.fn() }))

import TerritoryPopup from './TerritoryPopup'
import { useAndroidBackButton } from '../hooks/useAndroidBackButton'
import { getParcelCapturePace } from '../api/territory'
import { clearCapturePaceCache } from '../hooks/useCapturePace'

// GamePage's wiring in miniature: the popup is open while `entry` is set, only
// its X (or Android Back) clears it, and refreshes just re-render it.
function Host({ initial, onEntry }) {
  const [entry, setEntry] = useState(initial)
  useAndroidBackButton({
    layers: [{ isOpen: () => Boolean(entry), close: () => setEntry(null) }],
    blocked: false,
  })
  onEntry?.(setEntry)
  return entry ? (
    <TerritoryPopup
      status="ready"
      isMine={false}
      name={entry.name}
      areaSqMeters={entry.area}
      runScore={entry.score}
      parcelId={entry.id}
      canRun
      hasVisibleParcels
      onClose={() => setEntry(null)}
    />
  ) : (
    <span data-testid="closed" />
  )
}

const e1 = { id: 'p1', name: 'Ann', area: 5000, score: 40 }
beforeEach(() => {
  listeners.length = 0
  localStorage.clear()
  clearCapturePaceCache()
  getParcelCapturePace.mockResolvedValue({
    capturePace: { status: 'ANY_PACE', scoreToBeat: 40, maxPossibleScore: 90 },
  })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.clearAllMocks()
})

describe('TerritoryPopup stays open until X / Back', () => {
  it('survives a data refresh, a map pan/tap/Escape and a long timeout', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    let setEntry
    const { rerender } = render(
      <Host initial={e1} onEntry={(f) => (setEntry = f)} />
    )
    const card = screen.getByTestId('territory-popup')
    // 15s / 60s refresh: same parcel, new data
    act(() => setEntry({ ...e1, score: 55 }))
    rerender(<Host initial={e1} onEntry={(f) => (setEntry = f)} />)
    // map pan / tap / zoom and Escape land outside the card
    fireEvent.mouseDown(document.body)
    fireEvent.pointerMove(document.body)
    fireEvent.wheel(document.body)
    fireEvent.click(document.body)
    fireEvent.keyDown(window, { key: 'Escape' })
    await act(() => vi.advanceTimersByTimeAsync(120_000))
    expect(screen.getByTestId('territory-popup')).toBe(card) // never remounted
    expect(screen.queryByTestId('closed')).toBeNull()
  })

  it('keeps the chosen size when the answers arrive and data refreshes', async () => {
    let setEntry
    render(<Host initial={e1} onEntry={(f) => (setEntry = f)} />)
    await waitFor(() => expect(screen.getByTestId('cp-pick-10')).toBeTruthy())
    // 3, 5 and 10 km asked in parallel; the smallest working one is shown
    expect(getParcelCapturePace).toHaveBeenCalledTimes(3)
    expect(screen.getByTestId('cp-pick-3').getAttribute('aria-pressed')).toBe(
      'true'
    )
    fireEvent.click(screen.getByTestId('cp-pick-10'))
    act(() => setEntry({ ...e1, score: 70 }))
    expect(screen.getByTestId('cp-pick-10').getAttribute('aria-pressed')).toBe(
      'true'
    )
    expect(getParcelCapturePace).toHaveBeenCalledTimes(3) // cached per parcel
    expect(screen.getByTestId('territory-popup')).toBeTruthy()
  })

  it('tapping another parcel switches in place (no unmount)', async () => {
    let setEntry
    render(<Host initial={e1} onEntry={(f) => (setEntry = f)} />)
    const card = screen.getByTestId('territory-popup')
    act(() => setEntry({ id: 'p2', name: 'Bob', area: 100, score: 9 }))
    expect(screen.getByTestId('territory-popup')).toBe(card)
    expect(screen.getByText('Bob')).toBeTruthy()
    await waitFor(() =>
      expect(getParcelCapturePace.mock.calls.map((c) => c[0])).toContain('p2')
    )
  })

  it('closes on the X button', () => {
    render(<Host initial={e1} />)
    fireEvent.click(screen.getByLabelText('Close'))
    expect(screen.getByTestId('closed')).toBeTruthy()
  })

  it('closes on Android Back', () => {
    render(<Host initial={e1} />)
    act(() => listeners[listeners.length - 1]())
    expect(screen.getByTestId('closed')).toBeTruthy()
  })
})
