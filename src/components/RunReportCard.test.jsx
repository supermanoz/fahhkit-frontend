import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import RunReportCard, { LoopMeter, RunStatsBlock } from './RunReportCard'

afterEach(cleanup)

const run = { distance: 4600, duration: 2876, avgPace: 10.43 }
const full = {
  ...run,
  steps: 6585,
  elevationGainMeters: 40,
  elevationLossMeters: 42,
}

describe('RunStatsBlock', () => {
  it('hides the whole trail strip when nothing was measured', () => {
    render(<RunStatsBlock run={run} />)
    expect(screen.queryByTestId('run-trail')).toBeNull()
    expect(screen.getByText('Distance')).toBeTruthy()
  })
  it('shows only the measured trail cells', () => {
    render(<RunStatsBlock run={{ ...run, steps: 1200 }} />)
    expect(screen.getByTestId('run-stat-steps')).toBeTruthy()
    expect(screen.queryByTestId('run-stat-gain')).toBeNull()
    expect(screen.queryByTestId('run-stat-loss')).toBeNull()
  })
  it('shows all six stats', () => {
    render(<RunStatsBlock run={full} />)
    for (const t of ['steps', 'gain', 'loss'])
      expect(screen.getByTestId(`run-stat-${t}`)).toBeTruthy()
  })
  it('keeps long values whole', () => {
    render(
      <RunStatsBlock
        run={{ distance: 142550, duration: 45296, avgPace: 5.3 }}
      />
    )
    expect(screen.getByText('142.55')).toBeTruthy()
    expect(screen.getByText('12:34:56')).toBeTruthy()
  })
  it('compact mode has no tiles and still hides unmeasured cells', () => {
    render(<RunStatsBlock run={run} compact />)
    expect(screen.getByTestId('run-stats-compact')).toBeTruthy()
    expect(screen.queryByText('Steps')).toBeNull()
  })
})

describe('LoopMeter', () => {
  it('fills got / needed', () => {
    render(<LoopMeter gotSqMeters={200} neededSqMeters={2000} hint="Hint" />)
    expect(
      screen.getByRole('progressbar').querySelector('.rrc-meter-fill').dataset
        .fill
    ).toBe('0.100')
    expect(screen.getByText('Hint')).toBeTruthy()
  })
  it('renders nothing when the numbers are unusable', () => {
    const { container } = render(
      <LoopMeter gotSqMeters={null} neededSqMeters={2000} />
    )
    expect(container.firstChild).toBeNull()
  })
})

describe('RunReportCard', () => {
  it('renders title, mode chip, outcome and a disabled primary', () => {
    render(
      <RunReportCard
        tone="wait"
        title="Checking…"
        run={run}
        outcome={<p>Checking your territory…</p>}
        primary={{ label: 'Please wait', disabled: true }}
        links={[{ label: 'Contact support' }]}
      />
    )
    expect(screen.getByText('Checking…')).toBeTruthy()
    expect(screen.getByText('Territory Capture')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Please wait' }).disabled).toBe(
      true
    )
    expect(screen.getByRole('button', { name: 'Contact support' })).toBeTruthy()
  })
})
