// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const hist = vi.hoisted(() => ({ findTerritoryHistory: vi.fn() }))
const terr = vi.hoisted(() => ({
  findMyParcels: vi.fn(),
  getTerritoryProfileByUserId: vi.fn(),
}))
vi.mock('../api/territoryHistory', () => hist)
vi.mock('../api/territory', () => terr)
vi.mock('../game/ui/useGameSound', () => ({
  useGameSound: () => ({ playTap() {} }),
}))

import TerritoryHistory from './TerritoryHistory'
import { ApiError } from '../api/client'

const row = (i, extra = {}) => ({
  id: `h${i}`,
  occurredAt: '2026-11-20T06:15:00',
  mode: 'TERRITORY_CAPTURE',
  distanceMeters: 5000,
  areaGainedSqMeters: 12000 + i,
  outline: [
    [85, 27],
    [85.01, 27],
    [85.01, 27.01],
  ],
  runId: `run${i}`,
  ...extra,
})
const page = (from, n, total) => ({
  content: Array.from({ length: n }, (_, i) => row(from + i)),
  totalPages: Math.ceil(total / 5),
})

let uid = 0
const fresh = () => `user-${++uid}` // the hook caches per user id
beforeEach(() => {
  Object.values(hist).forEach((f) => f.mockReset())
  Object.values(terr).forEach((f) => f.mockReset())
})
afterEach(cleanup)

const noExportUi = () => {
  expect(screen.queryByText(/run image/i)).toBeNull()
  expect(
    screen.queryByText(/save to photos|download|share|transparent route/i)
  ).toBeNull()
  expect(document.querySelector('img')).toBeNull()
}

describe('Territory history', () => {
  it("another player's rows: derived from their parcels (no events call), outline SVG, no run image / save / share", async () => {
    const parcel = (n) => ({
      id: `p${n}`,
      areaSqMeters: 3000 + n,
      geometry: [
        [
          [85, 27],
          [85.01, 27],
          [85.01, 27.01],
        ],
      ],
    })
    terr.getTerritoryProfileByUserId.mockResolvedValue({
      parcels: [parcel(1), parcel(2), parcel(3)],
    })
    render(
      <TerritoryHistory userId={fresh()} isOwn={false} onOpenRun={vi.fn()} />
    )
    await waitFor(() => expect(screen.getAllByTestId('th-row')).toHaveLength(2))
    expect(hist.findTerritoryHistory).not.toHaveBeenCalled()
    noExportUi()
    const svg = screen.getAllByTestId('th-outline')[0]
    expect(svg.getAttribute('draggable')).toBe('false')
    expect(svg.style.userSelect).toBe('none')
    // their parcels were read by user id
    expect(terr.getTerritoryProfileByUserId.mock.calls[0][0]).toMatch(/^user-/)
  })

  it('own rows with a run id offer the run image', async () => {
    hist.findTerritoryHistory.mockResolvedValue(page(0, 2, 2))
    const open = vi.fn()
    render(<TerritoryHistory userId={fresh()} isOwn onOpenRun={open} />)
    const btns = await screen.findAllByTestId('th-run-image')
    expect(btns).toHaveLength(2)
    await userEvent.click(btns[0])
    expect(open).toHaveBeenCalledWith('run0')
    expect(hist.findTerritoryHistory.mock.calls[0][0]).toBeUndefined() // own = caller
  })

  it('2 entries by default; "View all (N)" opens the sheet with every row; hidden at <= 2', async () => {
    hist.findTerritoryHistory.mockResolvedValue(page(0, 5, 5))
    render(<TerritoryHistory userId={fresh()} isOwn />)
    await waitFor(() => expect(screen.getAllByTestId('th-row')).toHaveLength(2))
    await userEvent.click(screen.getByText('View all (5)'))
    const sheet = screen.getByTestId('territory-history-sheet')
    expect(within(sheet).getAllByTestId('th-row')).toHaveLength(5)
    // ONE scroll container: no nested scroll box, no fade overlays
    expect(sheet.querySelectorAll('.th-scroll, .th-fade')).toHaveLength(0)
    await userEvent.click(screen.getByTestId('ths-back'))
    expect(screen.queryByTestId('territory-history-sheet')).toBeNull()
    cleanup()
    hist.findTerritoryHistory.mockResolvedValue(page(0, 2, 2))
    render(<TerritoryHistory userId={fresh()} isOwn />)
    await waitFor(() => expect(screen.getAllByTestId('th-row')).toHaveLength(2))
    expect(screen.queryByTestId('th-view-all')).toBeNull()
  })

  it('popup preview: 1 entry (previewCount=1) + the same View all button', async () => {
    hist.findTerritoryHistory.mockResolvedValue(page(0, 3, 3))
    render(<TerritoryHistory userId={fresh()} isOwn previewCount={1} />)
    await waitFor(() => expect(screen.getAllByTestId('th-row')).toHaveLength(1))
    await userEvent.click(screen.getByText('View all (3)'))
    expect(
      within(screen.getByTestId('territory-history-sheet')).getAllByTestId(
        'th-row'
      )
    ).toHaveLength(3)
  })

  it('the sheet pages the server near the end, with a skeleton row', async () => {
    let resolve2
    hist.findTerritoryHistory
      .mockResolvedValueOnce(page(0, 5, 7))
      .mockReturnValueOnce(new Promise((r) => (resolve2 = r)))
    render(<TerritoryHistory userId={fresh()} isOwn />)
    await waitFor(() => expect(screen.getAllByTestId('th-row')).toHaveLength(2))
    await userEvent.click(screen.getByText('View all (5+)'))
    fireEvent.scroll(screen.getByTestId('ths-list')) // jsdom: always at the end
    await waitFor(() =>
      expect(screen.getAllByTestId('th-more-skeleton').length).toBeGreaterThan(
        0
      )
    )
    resolve2(page(5, 2, 7))
    const sheet = screen.getByTestId('territory-history-sheet')
    await waitFor(() =>
      expect(within(sheet).getAllByTestId('th-row')).toHaveLength(7)
    )
  })

  it('tap a row in the sheet -> closes it and calls onShowOnMap(row)', async () => {
    hist.findTerritoryHistory.mockResolvedValue(page(0, 4, 4))
    const onShow = vi.fn()
    render(<TerritoryHistory userId={fresh()} isOwn onShowOnMap={onShow} />)
    await userEvent.click(await screen.findByText('View all (4)'))
    const sheet = screen.getByTestId('territory-history-sheet')
    await userEvent.click(within(sheet).getAllByTestId('th-show-on-map')[3])
    expect(onShow).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId('territory-history-sheet')).toBeNull()
  })

  it('labels: Current territory / Captured <date> / Previous territory', async () => {
    hist.findTerritoryHistory.mockResolvedValue({
      content: [
        row(1, { occurredAt: null }),
        row(2, { currentlyHeld: true }),
        row(3, { currentlyHeld: false }),
      ],
      totalPages: 1,
    })
    render(<TerritoryHistory userId={fresh()} isOwn previewCount={3} />)
    await screen.findByText('Current territory')
    expect(screen.getByText(/^Captured /)).toBeTruthy()
    expect(screen.getByText(/^Previous territory · /)).toBeTruthy()
  })

  it('tap a row -> onShowOnMap(row) with its outline; no outline = no affordance', async () => {
    hist.findTerritoryHistory.mockResolvedValue({
      content: [row(1), row(2, { outline: [] })],
      totalPages: 1,
    })
    const onShow = vi.fn()
    render(<TerritoryHistory userId={fresh()} isOwn onShowOnMap={onShow} />)
    const btns = await screen.findAllByTestId('th-show-on-map')
    expect(btns).toHaveLength(1) // the row without geometry has none
    await userEvent.click(btns[0])
    expect(onShow).toHaveBeenCalledTimes(1)
    expect(onShow.mock.calls[0][0].outline).toHaveLength(3)
  })

  it('shows skeleton rows while loading, then the empty state', async () => {
    let resolve
    hist.findTerritoryHistory.mockReturnValue(new Promise((r) => (resolve = r)))
    render(<TerritoryHistory userId={fresh()} isOwn />)
    expect(screen.getByTestId('th-skeleton')).toBeTruthy()
    resolve({ content: [], totalPages: 0 })
    expect(await screen.findByText('No territory runs yet')).toBeTruthy()
  })

  it('error shows a message and Retry reloads', async () => {
    // endpoint fails with 500 AND the fallback source fails too
    terr.getTerritoryProfileByUserId
      .mockRejectedValueOnce(new ApiError('boom', 500))
      .mockResolvedValueOnce({
        parcels: [
          {
            id: 'p',
            areaSqMeters: 1,
            geometry: [
              [
                [1, 2],
                [2, 2],
                [2, 3],
              ],
            ],
          },
        ],
      })
    hist.findTerritoryHistory.mockRejectedValue(new ApiError('boom', 500))
    render(<TerritoryHistory userId={fresh()} />)
    expect(
      await screen.findByText('Something went wrong. Try again.')
    ).toBeTruthy()
    await userEvent.click(screen.getByText('Retry'))
    await waitFor(() => expect(screen.getAllByTestId('th-row')).toHaveLength(1))
  })

  it('offline says it needs internet', async () => {
    hist.findTerritoryHistory.mockRejectedValue(new ApiError('offline', 0))
    render(<TerritoryHistory userId={fresh()} isOwn />)
    expect(
      await screen.findByText('Check your connection and try again.')
    ).toBeTruthy()
  })

  it('backend answers 500 for the unknown path: still falls back', async () => {
    hist.findTerritoryHistory.mockRejectedValue(new ApiError('x', 500))
    terr.getTerritoryProfileByUserId.mockResolvedValue({ parcels: [] })
    render(<TerritoryHistory userId={fresh()} />)
    expect(await screen.findByText('No territory runs yet')).toBeTruthy()
  })

  it('backend endpoint not built yet (404): falls back to their current territories', async () => {
    hist.findTerritoryHistory.mockRejectedValue(new ApiError('nope', 404))
    terr.getTerritoryProfileByUserId.mockResolvedValue({
      parcels: [
        {
          id: 'p1',
          areaSqMeters: 4000,
          geometry: [
            [
              [85, 27],
              [85.01, 27],
              [85.01, 27.01],
            ],
          ],
        },
      ],
    })
    render(<TerritoryHistory userId={fresh()} />)
    await waitFor(() => expect(screen.getAllByTestId('th-row')).toHaveLength(1))
    expect(screen.getByText('Current territory')).toBeTruthy()
    noExportUi()
  })
})
