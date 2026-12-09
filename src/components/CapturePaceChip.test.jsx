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
import CapturePaceChip, {
  CapturePaceError,
  CapturePaceSkeleton,
} from './CapturePaceChip'
import useCapturePace, { clearCapturePaceCache } from '../hooks/useCapturePace'
import { getParcelCapturePace, getParcelPaceToBeat } from '../api/territory'
import {
  outlineAreaSqMeters,
  outlineLengthMeters,
} from '../utils/outlineLength'

vi.mock('../api/territory', () => ({
  getParcelPaceToBeat: vi.fn(),
  getParcelCapturePace: vi.fn(),
}))
beforeEach(() => clearCapturePaceCache())
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.clearAllMocks()
})

const text = (id) => screen.getByTestId(id).textContent
const win = (f, s) => ({
  status: 'WINDOW',
  fastestPaceMinPerKm: f,
  slowestPaceMinPerKm: s,
  shieldedUntil: null,
})
// ~0.001 deg square at the equator: ~445 m outline
const SQUARE = [
  { lat: 0, lng: 0 },
  { lat: 0, lng: 0.001 },
  { lat: 0.001, lng: 0.001 },
  { lat: 0.001, lng: 0 },
]

describe('CapturePaceChip', () => {
  it('WINDOW: headline, pace chip, labelled estimate', () => {
    render(
      <CapturePaceChip pace={win(5 + 10 / 60, 6 + 5 / 60)} outline={SQUARE} />
    )
    expect(text('cp-title')).toBe('To capture this territory')
    expect(text('cp-advice')).toBe('Run at 5:10 to 6:05 /km')
    expect(text('cp-stat-pace')).toBe('5:10-6:05 /km')
    // 0.445 km -> 0.4; 5:10 x 0.4453 km = 2:18, 6:05 x 0.4453 km = 2:42
    expect(text('cp-estimate')).toMatch(
      /^Estimate: about 0\.4 km, 0:02:\d\d-0:02:\d\d$/
    )
  })
  it('WINDOW without geometry skips the estimate', () => {
    render(<CapturePaceChip pace={win(5, 6)} />)
    expect(screen.queryByTestId('cp-estimate')).toBeNull()
    expect(text('cp-advice')).toBe('Run at 5:00 to 6:00 /km')
  })
  it('none of the removed copy appears', () => {
    render(<CapturePaceChip pace={win(5, 6)} outline={SQUARE} />)
    const t = document.body.textContent
    expect(t).not.toMatch(
      /Covers about|perfectly closed|Score to beat|most this loop/
    )
    expect(screen.queryByTestId('cp-pick-3')).toBeNull()
  })
  it.each([
    ['ANY_PACE', 'Any pace captures this territory'],
    ['OWN_PARCEL', 'This is your territory'],
  ])('%s', (status, copy) => {
    render(<CapturePaceChip pace={{ status }} />)
    expect(document.body.textContent).toContain(copy)
  })
  it('IMPOSSIBLE: same-size wording, no pace window, no "too strong"', () => {
    render(<CapturePaceChip pace={{ status: 'IMPOSSIBLE' }} outline={SQUARE} />)
    expect(text('cp-impossible')).toContain('Same-size loop can’t beat this')
    expect(text('cp-impossible-hint')).toBe(
      'Run a bigger loop that covers it, or wait until its score drops.'
    )
    expect(document.body.textContent).not.toMatch(/Too strong|\/km|Estimate/)
    expect(screen.getByTestId('cp-impossible').className).toContain('is-bad')
  })
  it('SHIELDED counts down live and calls onExpire at zero', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-10T10:00:00Z'))
    const onExpire = vi.fn()
    render(
      <CapturePaceChip
        pace={{ status: 'SHIELDED', shieldedUntil: '2026-12-10T11:00:05Z' }}
        onExpire={onExpire}
      />
    )
    expect(text('cp-shielded')).toMatch(
      /^To capture this territoryShielded until /
    )
    expect(text('cp-countdown')).toBe('1:00:05 left')
    act(() => vi.advanceTimersByTime(5000))
    expect(text('cp-countdown')).toBe('1:00:00 left')
    expect(onExpire).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(3_600_000))
    expect(onExpire).toHaveBeenCalledTimes(1)
  })
  it('unknown status renders nothing', () => {
    const { container } = render(<CapturePaceChip pace={{ status: 'NEW' }} />)
    expect(container.firstChild).toBeNull()
  })
  it('skeleton and error views', () => {
    const retry = vi.fn()
    render(
      <>
        <CapturePaceSkeleton />
        <CapturePaceError onRetry={retry} />
      </>
    )
    expect(screen.getByTestId('cp-loading')).toBeTruthy()
    expect(text('cp-error')).toContain('Pace info unavailable')
    fireEvent.click(screen.getByTestId('cp-retry'))
    expect(retry).toHaveBeenCalledTimes(1)
  })
})

function Probe({ id }) {
  const cp = useCapturePace(id)
  return (
    <div>
      <span data-testid="state">{cp.state}</span>
      <span data-testid="status">{cp.pace?.status ?? ''}</span>
      <button onClick={cp.retry}>retry</button>
    </div>
  )
}

describe('CapturePaceChip: IMPOSSIBLE with a bigger loop', () => {
  const imp = (bigger) => ({ status: 'IMPOSSIBLE', bigger })
  it('window: km, pace, time range, percent, no raw status', () => {
    render(
      <CapturePaceChip
        pace={imp({
          kind: 'window',
          factor: 1.5,
          km: 2,
          fastest: 5,
          slowest: 6,
        })}
      />
    )
    expect(text('cp-advice')).toBe('Run a bigger loop: about 2.0 km')
    expect(text('cp-bigger-pace')).toBe('at 5:00 to 6:00 /km')
    expect(text('cp-stat-time')).toBe('0:10:00-0:12:00')
    expect(text('cp-bigger-note')).toBe(
      'A loop about 50% bigger than this territory, covering it.'
    )
    expect(document.body.textContent).not.toMatch(/IMPOSSIBLE|INVALID|WINDOW/)
  })
  it('any pace', () => {
    render(
      <CapturePaceChip pace={imp({ kind: 'any', factor: 1.25, km: 1.2 })} />
    )
    expect(text('cp-bigger-pace')).toBe('at any pace')
    expect(text('cp-bigger-note')).toContain('25% bigger')
  })
  it('none: very hard; undefined: plain message', () => {
    const { rerender } = render(
      <CapturePaceChip pace={imp({ kind: 'none' })} />
    )
    expect(text('cp-hard')).toContain('Very hard to capture.')
    expect(text('cp-hard')).toContain(
      'Even a much bigger loop can’t beat it yet.'
    )
    rerender(<CapturePaceChip pace={imp(undefined)} />)
    expect(text('cp-impossible')).toContain('Same-size loop can’t beat this')
  })
})

describe('useCapturePace: bigger-loop search', () => {
  const area = outlineAreaSqMeters(SQUARE)
  const per = outlineLengthMeters(SQUARE)
  const cap = (status, f, s) => ({
    capturePace: { status, fastestPaceMinPerKm: f, slowestPaceMinPerKm: s },
  })
  function P({ id = 'p1' }) {
    const cp = useCapturePace(id, SQUARE)
    return (
      <div>
        <span data-testid="state">{cp.state}</span>
        <span data-testid="bigger">
          {JSON.stringify(cp.pace?.bigger ?? null)}
        </span>
      </div>
    )
  }
  beforeEach(() => {
    getParcelPaceToBeat.mockResolvedValue({ status: 'IMPOSSIBLE' })
  })

  it('sends the documented loop inputs, one call at a time, stops at the first win', async () => {
    getParcelCapturePace
      .mockResolvedValueOnce(cap('INVALID_LOOP'))
      .mockResolvedValueOnce(cap('WINDOW', 5, 6))
    render(<P />)
    expect(text('state')).toBe('loading')
    await waitFor(() => expect(text('state')).toBe('ready'))
    expect(getParcelCapturePace).toHaveBeenCalledTimes(2) // never the x2 call
    const [id, loop] = getParcelCapturePace.mock.calls[0]
    expect(id).toBe('p1')
    expect(loop.areaSqMeters).toBeCloseTo(area * 1.25, 3)
    expect(loop.perimeterMeters).toBeCloseTo(per * Math.sqrt(1.25), 3)
    expect(loop.distanceMeters).toBe(loop.perimeterMeters)
    expect(loop.closureGapMeters).toBe(0)
    const b = JSON.parse(text('bigger'))
    expect(b).toMatchObject({
      kind: 'window',
      factor: 1.5,
      fastest: 5,
      slowest: 6,
    })
    expect(b.km).toBeCloseTo((per * Math.sqrt(1.5)) / 1000, 6)
  })
  it('all three fail to win -> none, max 3 calls, cached for 60 s', async () => {
    getParcelCapturePace.mockResolvedValue(cap('IMPOSSIBLE'))
    const { rerender } = render(<P />)
    await waitFor(() => expect(text('bigger')).toBe('{"kind":"none"}'))
    expect(getParcelCapturePace).toHaveBeenCalledTimes(3)
    rerender(<P id={null} />)
    rerender(<P />)
    await waitFor(() => expect(text('state')).toBe('ready'))
    expect(getParcelCapturePace).toHaveBeenCalledTimes(3)
    expect(getParcelPaceToBeat).toHaveBeenCalledTimes(1)
  })
  it('a failed call falls back to the plain message and is not cached', async () => {
    getParcelCapturePace.mockRejectedValue(new Error('net'))
    render(<P />)
    await waitFor(() => expect(text('state')).toBe('ready'))
    expect(text('bigger')).toBe('null')
    expect(getParcelCapturePace).toHaveBeenCalledTimes(1)
  })
  it('an unusable answer falls back too', async () => {
    getParcelCapturePace.mockResolvedValue({
      capturePace: { status: 'WINDOW' },
    })
    render(<P />)
    await waitFor(() => expect(text('state')).toBe('ready'))
    expect(text('bigger')).toBe('null')
  })
  it('is cancelled on close', async () => {
    let signal
    getParcelCapturePace.mockImplementation((_i, _l, o) => {
      signal = o.signal
      return new Promise(() => {})
    })
    const { unmount } = render(<P />)
    await waitFor(() => expect(signal).toBeTruthy())
    unmount()
    expect(signal.aborted).toBe(true)
  })
  it('no geometry: no extra calls', async () => {
    function Q() {
      const cp = useCapturePace('p1', null)
      return <span data-testid="state">{cp.state}</span>
    }
    render(<Q />)
    await waitFor(() => expect(text('state')).toBe('ready'))
    expect(getParcelCapturePace).not.toHaveBeenCalled()
  })
})

describe('useCapturePace', () => {
  it('fetches once per parcel and caches for 60 s', async () => {
    vi.spyOn(Date, 'now')
    getParcelPaceToBeat.mockResolvedValue({ status: 'ANY_PACE' })
    const { rerender } = render(<Probe id="p1" />)
    await waitFor(() => expect(text('state')).toBe('ready'))
    expect(getParcelPaceToBeat).toHaveBeenCalledTimes(1)
    expect(getParcelPaceToBeat.mock.calls[0][0]).toBe('p1')
    rerender(<Probe id={null} />)
    rerender(<Probe id="p1" />)
    await waitFor(() => expect(text('state')).toBe('ready'))
    expect(getParcelPaceToBeat).toHaveBeenCalledTimes(1) // cache hit
    const now = Date.now()
    Date.now.mockReturnValue(now + 61_000)
    rerender(<Probe id={null} />)
    rerender(<Probe id="p1" />)
    await waitFor(() => expect(getParcelPaceToBeat).toHaveBeenCalledTimes(2))
    Date.now.mockRestore()
  })
  it('aborts the request when the popup closes', async () => {
    let signal
    getParcelPaceToBeat.mockImplementation((_id, o) => {
      signal = o.signal
      return new Promise(() => {})
    })
    const { unmount } = render(<Probe id="p1" />)
    expect(text('state')).toBe('loading')
    unmount()
    expect(signal.aborted).toBe(true)
  })
  it('errors (bad status, bad window, rejection) are not cached and retry works', async () => {
    getParcelPaceToBeat.mockRejectedValueOnce(new Error('net'))
    render(<Probe id="p1" />)
    await waitFor(() => expect(text('state')).toBe('error'))
    getParcelPaceToBeat.mockResolvedValueOnce({ status: 'IMPOSSIBLE' })
    fireEvent.click(screen.getByText('retry'))
    await waitFor(() => expect(text('status')).toBe('IMPOSSIBLE'))
    expect(getParcelPaceToBeat).toHaveBeenCalledTimes(2)
  })
  it.each([
    [null],
    [{}],
    [{ status: 'SOMETHING_NEW' }],
    [{ status: 'WINDOW' }],
    [{ status: 'WINDOW', fastestPaceMinPerKm: 6, slowestPaceMinPerKm: 5 }],
  ])('invalid answer %# is the error state', async (r) => {
    getParcelPaceToBeat.mockResolvedValue(r)
    render(<Probe id="p1" />)
    await waitFor(() => expect(text('state')).toBe('error'))
  })
  it('never shows the previous parcel’s answer for the next one', async () => {
    getParcelPaceToBeat.mockResolvedValueOnce({ status: 'ANY_PACE' })
    getParcelPaceToBeat.mockImplementationOnce(() => new Promise(() => {}))
    const { rerender } = render(<Probe id="p1" />)
    await waitFor(() => expect(text('state')).toBe('ready'))
    rerender(<Probe id="p2" />)
    expect(text('state')).toBe('loading')
    expect(text('status')).toBe('')
  })
})
