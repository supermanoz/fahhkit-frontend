/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import CapturePaceChip, {
  LoopChips,
  loopAreaKm2Text,
  shownPaceRange,
} from './CapturePaceChip'
import useCapturePace, { clearCapturePaceCache } from '../hooks/useCapturePace'
import { getParcelCapturePace } from '../api/territory'
import { circleLoop, clampLoopKm, minLoopMeters } from '../utils/captureLoop'

vi.mock('../api/territory', () => ({ getParcelCapturePace: vi.fn() }))
beforeEach(() => {
  localStorage.clear()
  clearCapturePaceCache()
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const base = { scoreToBeat: 60, maxPossibleScore: 100 }
const win = (f, sl) => ({
  ...base,
  status: 'WINDOW',
  fastestPaceMinPerKm: f,
  slowestPaceMinPerKm: sl,
})
const text = (id) => screen.getByTestId(id).textContent

describe('CapturePaceChip: ANY_PACE', () => {
  it('title, headline and one row of two "max" chips; nothing else in the main view', () => {
    render(
      <CapturePaceChip
        km={10}
        pace={{ ...base, status: 'ANY_PACE', slowestPaceMinPerKm: 15 }}
      />
    )
    expect(text('cp-title')).toBe('To capture this territory')
    expect(text('cp-advice')).toBe('Run a loop of at least 10 km')
    expect(text('cp-stat-pace')).toBe('15:00 /km max')
    expect(text('cp-stat-time')).toBe('2:30:00 max')
    expect(screen.queryByTestId('cp-cap-pace')).toBeNull()
    expect(screen.queryByTestId('cp-bar')).toBeNull()
    const details = screen.getByTestId('cp-details')
    expect(details.hasAttribute('open')).toBe(false)
    expect(details.contains(screen.getByTestId('cp-area'))).toBe(true)
    expect(screen.queryByText(/Slowest/)).toBeNull()
  })
  it('slow end is clamped to 15:00 /km (or 15:00 when unknown)', () => {
    render(
      <CapturePaceChip
        km={3}
        pace={{ ...base, status: 'ANY_PACE', slowestPaceMinPerKm: 40 }}
      />
    )
    expect(text('cp-stat-pace')).toBe('15:00 /km max')
    expect(text('cp-stat-time')).toBe('45:00 max')
    cleanup()
    render(<CapturePaceChip km={3} pace={{ ...base, status: 'ANY_PACE' }} />)
    expect(text('cp-stat-pace')).toBe('15:00 /km max')
  })
  it('a smaller slowest pace gives its own max', () => {
    render(
      <CapturePaceChip
        km={5}
        pace={{ ...base, status: 'ANY_PACE', slowestPaceMinPerKm: 12 }}
      />
    )
    expect(text('cp-stat-pace')).toBe('12:00 /km max')
    expect(text('cp-stat-time')).toBe('1:00:00 max')
  })
})

describe('CapturePaceChip: WINDOW', () => {
  it('shows both ends of pace and time = pace x D', () => {
    render(<CapturePaceChip km={3} pace={win(5 + 10 / 60, 6 + 5 / 60)} />)
    expect(text('cp-advice')).toBe('Run a loop of at least 3 km')
    expect(text('cp-stat-pace')).toBe('5:10-6:05 /km')
    expect(text('cp-stat-time')).toBe('15:30-18:15')
    expect(text('cp-area')).toBe('Covers about 0.72 km² of the territory.')
  })
  it('clamps pace to 2:30-15:00 and time follows the clamped pace', () => {
    render(<CapturePaceChip km={5} pace={win(1 + 23 / 60, 6)} />)
    expect(text('cp-stat-pace')).toBe('2:30-6:00 /km')
    expect(text('cp-stat-time')).toBe('12:30-30:00')
    expect(text('cp-warn')).toBe('Faster than 2:30 loses points.')
    cleanup()
    render(<CapturePaceChip km={5} pace={win(5, 18.5)} />)
    expect(text('cp-stat-pace')).toBe('5:00-15:00 /km')
    expect(text('cp-stat-time')).toBe('25:00-1:15:00')
  })
  it('a window covering the whole clamped range reads as any pace', () => {
    render(<CapturePaceChip km={5} pace={win(1 + 23 / 60, 18.5)} />)
    expect(text('cp-stat-pace')).toBe('15:00 /km max')
    expect(shownPaceRange(2.5, 15)).toEqual({ any: true })
  })
})

describe('CapturePaceChip: your own loop', () => {
  it('says "With your loop" and uses its real area', () => {
    render(
      <CapturePaceChip
        mine
        km={4.2}
        areaSqMeters={1_500_000}
        pace={{ ...base, status: 'ANY_PACE', slowestPaceMinPerKm: 9 }}
      />
    )
    expect(text('cp-advice')).toBe('With your loop: any pace works')
    expect(text('cp-area')).toBe('Covers about 1.50 km² of the territory.')
    cleanup()
    render(<CapturePaceChip mine km={4} pace={win(5, 6)} />)
    expect(text('cp-advice')).toBe('With your loop: pace needed 5:00-6:00 /km')
  })
})

describe('CapturePaceChip: Details', () => {
  it('muted one-liners: sizes, area, best case, scores; no bullets or old copy', () => {
    const onSelect = vi.fn()
    render(
      <CapturePaceChip
        km={10}
        pace={{
          status: 'ANY_PACE',
          scoreToBeat: 73,
          maxPossibleScore: 115,
          slowestPaceMinPerKm: 15,
        }}
        sizes={{ chips: ['3', '5', '10'], chip: '10', onSelect }}
      />
    )
    const details = screen.getByTestId('cp-details')
    expect(details.querySelector('ul, li')).toBeNull()
    expect(text('cp-area')).toBe('Covers about 7.96 km² of the territory.')
    expect(text('cp-help')).toBe(
      'Best case with a perfectly closed loop. Real loops score a bit lower.'
    )
    expect(text('cp-scores')).toBe(
      'Score to beat 73 · most this loop can score 115'
    )
    expect(details.textContent).not.toContain('Try another size')
    expect(details.textContent).not.toContain('You take only')
    // segmented chips: "3 · 5 · 10 km" in one group
    const group = details.querySelector('.cp-chips')
    expect(group.textContent.replace(/\s/g, '')).toBe('3510km')
    expect(screen.getByTestId('cp-pick-10').getAttribute('aria-pressed')).toBe(
      'true'
    )
    fireEvent.click(screen.getByTestId('cp-pick-3'))
    expect(onSelect).toHaveBeenCalledWith('3')
  })
})

describe('CapturePaceChip: other statuses', () => {
  it('IMPOSSIBLE, with and without a working bigger size', () => {
    const pace = {
      status: 'IMPOSSIBLE',
      scoreToBeat: 120,
      maxPossibleScore: 90,
    }
    const { rerender } = render(<CapturePaceChip km={3} pace={pace} />)
    expect(text('cp-impossible')).toContain(
      'A 3 km loop can’t take this. Try a bigger one.'
    )
    expect(screen.queryByTestId('cp-stat-pace')).toBeNull()
    expect(screen.queryByTestId('cp-area')).toBeNull()
    expect(screen.queryByTestId('cp-bar')).toBeNull()
    rerender(<CapturePaceChip km={3} pace={pace} retryKm={10} />)
    expect(text('cp-impossible')).toContain('Try 10 km.')
  })
  it('too strong: message, no chips, no sizes', () => {
    render(<CapturePaceChip tooStrong pace={null} />)
    expect(text('cp-too-strong')).toContain(
      'Too strong to take with a loop of 10 km or less. Make a bigger loop.'
    )
    expect(screen.queryByTestId('cp-stat-pace')).toBeNull()
    expect(screen.queryByTestId('cp-details')).toBeNull()
  })
  it('OWN_PARCEL renders nothing', () => {
    const { container } = render(
      <CapturePaceChip km={5} pace={{ status: 'OWN_PARCEL' }} />
    )
    expect(container.innerHTML).toBe('')
  })
  it('SHIELDED', () => {
    render(
      <CapturePaceChip
        km={5}
        pace={{ status: 'SHIELDED', shieldedUntil: '2026-12-08T10:00:00Z' }}
        formatTime={() => 'tomorrow 10:00'}
      />
    )
    expect(screen.getByText('Shielded until tomorrow 10:00')).toBeTruthy()
  })
  it('INVALID_LOOP: shown for a real loop, hidden for what-if', () => {
    const pace = { status: 'INVALID_LOOP', invalidReason: 'AREA_TOO_SMALL' }
    const { container, rerender } = render(
      <CapturePaceChip mine km={1} pace={pace} />
    )
    expect(
      screen.getByText(
        'This loop wouldn’t count: it encloses too little ground'
      )
    ).toBeTruthy()
    rerender(<CapturePaceChip km={5} whatIf pace={pace} />)
    expect(container.innerHTML).toBe('')
  })
})

describe('circle metrics', () => {
  it('uses perimeter = distance = D, area = D²/4π, gap 0', () => {
    const l = circleLoop(5)
    expect(l.distanceMeters).toBe(5000)
    expect(l.perimeterMeters).toBe(5000)
    expect(l.closureGapMeters).toBe(0)
    expect(l.areaSqMeters).toBeCloseTo(25_000_000 / (4 * Math.PI), 6)
  })
  it('caps D within the loop rules', () => {
    expect(clampLoopKm(1000)).toBe(10)
    expect(clampLoopKm(0)).toBeCloseTo(minLoopMeters() / 1000, 6)
    expect(clampLoopKm(NaN)).toBe(5)
  })
  it('area text is D²/(4π) in km²', () => {
    expect(loopAreaKm2Text(10)).toBe('7.96')
    expect(loopAreaKm2Text(20)).toBe('31.8')
  })
})

describe('LoopChips', () => {
  it('lists chips and reports clicks', () => {
    const onSelect = vi.fn()
    render(
      <LoopChips
        chips={['mine', '3', '5', '10']}
        chip="5"
        onSelect={onSelect}
      />
    )
    expect(text('cp-pick-mine')).toBe('My loop')
    expect(screen.getByTestId('cp-pick-5').getAttribute('aria-pressed')).toBe(
      'true'
    )
    fireEvent.click(screen.getByTestId('cp-pick-10'))
    expect(onSelect).toHaveBeenCalledWith('10')
  })
})

const mine = {
  distanceMeters: 1000,
  areaSqMeters: 5000,
  perimeterMeters: 1000,
  closureGapMeters: 20,
}
function Probe({ id, l }) {
  const cp = useCapturePace(id, l)
  return (
    <div>
      <span data-testid="s">{cp.pace?.status ?? 'none'}</span>
      <span data-testid="c">{String(cp.chip)}</span>
      <span data-testid="load">{String(cp.loading)}</span>
      <span data-testid="strong">{String(cp.tooStrong)}</span>
      <span data-testid="f">{String(cp.failed)}</span>
      {cp.chips.map((c) => (
        <button key={c} data-testid={`b${c}`} onClick={() => cp.select(c)} />
      ))}
    </div>
  )
}
// Answers by loop size (km) -> status.
const answer = (byKm) => (_id, loop) =>
  Promise.resolve({
    capturePace: { status: byKm[Math.round(loop.distanceMeters / 1000)] },
  })
const settled = () =>
  waitFor(() => expect(screen.getByTestId('load').textContent).toBe('false'))

describe('useCapturePace', () => {
  it('asks for 3, 5 and 10 km circles in parallel on open', async () => {
    getParcelCapturePace.mockImplementation(
      answer({ 3: 'IMPOSSIBLE', 5: 'WINDOW', 10: 'ANY_PACE' })
    )
    render(<Probe id="p1" l={null} />)
    await settled()
    const sizes = getParcelCapturePace.mock.calls
      .map((c) => c[1].distanceMeters)
      .sort((a, b) => a - b)
    expect(sizes).toEqual([3000, 5000, 10000])
    expect(getParcelCapturePace.mock.calls.every((c) => c[0] === 'p1')).toBe(
      true
    )
    expect(getParcelCapturePace.mock.calls[0][1]).toEqual(
      expect.objectContaining({ closureGapMeters: 0 })
    )
    expect(screen.queryByTestId('bmine')).toBeNull()
  })
  it('picks the smallest size that works', async () => {
    getParcelCapturePace.mockImplementation(
      answer({ 3: 'IMPOSSIBLE', 5: 'WINDOW', 10: 'ANY_PACE' })
    )
    render(<Probe id="p1" l={null} />)
    await settled()
    expect(text('c')).toBe('5')
    expect(text('s')).toBe('WINDOW')
  })
  it('picks 3 km when it already works', async () => {
    getParcelCapturePace.mockImplementation(
      answer({ 3: 'ANY_PACE', 5: 'ANY_PACE', 10: 'ANY_PACE' })
    )
    render(<Probe id="p1" l={null} />)
    await settled()
    expect(text('c')).toBe('3')
  })
  it('no size works: tooStrong, no chosen loop', async () => {
    getParcelCapturePace.mockImplementation(
      answer({ 3: 'IMPOSSIBLE', 5: 'IMPOSSIBLE', 10: 'IMPOSSIBLE' })
    )
    render(<Probe id="p1" l={null} />)
    await settled()
    expect(text('strong')).toBe('true')
    expect(text('c')).toBe('null')
    expect(text('f')).toBe('false')
  })
  it('another size can be chosen from Details (select)', async () => {
    getParcelCapturePace.mockImplementation(
      answer({ 3: 'IMPOSSIBLE', 5: 'WINDOW', 10: 'ANY_PACE' })
    )
    render(<Probe id="p1" l={null} />)
    await settled()
    fireEvent.click(screen.getByTestId('b10'))
    expect(text('c')).toBe('10')
    expect(text('s')).toBe('ANY_PACE')
  })
  it('a real loop wins and its metrics are sent', async () => {
    getParcelCapturePace.mockImplementation(
      answer({ 1: 'WINDOW', 3: 'ANY_PACE', 5: 'ANY_PACE', 10: 'ANY_PACE' })
    )
    render(<Probe id="p1" l={mine} />)
    await settled()
    expect(text('c')).toBe('mine')
    expect(
      getParcelCapturePace.mock.calls.some(
        (c) => JSON.stringify(c[1]) === JSON.stringify(mine)
      )
    ).toBe(true)
  })
  it('caches per parcel: reopening makes no new requests', async () => {
    getParcelCapturePace.mockImplementation(
      answer({ 3: 'ANY_PACE', 5: 'ANY_PACE', 10: 'ANY_PACE' })
    )
    const { unmount } = render(<Probe id="p1" l={null} />)
    await settled()
    expect(getParcelCapturePace).toHaveBeenCalledTimes(3)
    unmount()
    render(<Probe id="p1" l={null} />)
    await settled()
    expect(getParcelCapturePace).toHaveBeenCalledTimes(3)
    cleanup()
    render(<Probe id="p2" l={null} />)
    await settled()
    expect(getParcelCapturePace).toHaveBeenCalledTimes(6)
  })
  it('fails silently', async () => {
    getParcelCapturePace.mockRejectedValue(new Error('500'))
    render(<Probe id="p2" l={null} />)
    await settled()
    expect(text('f')).toBe('true')
    expect(text('s')).toBe('none')
    expect(text('strong')).toBe('false')
  })
})
