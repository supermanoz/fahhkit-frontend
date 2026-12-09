import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import RunSplits from './RunSplits'

const splits = [
  { index: 1, meters: 1000, seconds: 330, paceMinPerKm: 5.5, partial: false },
  { index: 2, meters: 1000, seconds: 300, paceMinPerKm: 5, partial: false },
  { index: 3, meters: 432, seconds: 120, paceMinPerKm: 4.63, partial: true },
]

describe('RunSplits', () => {
  it('renders nothing without splits', () => {
    const { container } = render(<RunSplits run={{ splits: [] }} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('shows km, pace and time, highlights the fastest full km, labels the partial one', () => {
    render(<RunSplits run={{ splits }} />)
    expect(screen.getAllByRole('row')).toHaveLength(4)
    expect(screen.getByTestId('run-split-best')).toHaveTextContent('2')
    expect(screen.getByTestId('run-split-best')).toHaveTextContent('5:00')
    expect(screen.getByText('0.43 km')).toBeInTheDocument()
    expect(screen.getByTestId('run-splits-best')).toHaveTextContent('5:00')
    expect(screen.queryByTestId('run-splits-partial')).toBeNull()
  })

  it('labels splits of a restored run as partial', () => {
    render(<RunSplits run={{ splits, splitsPartial: true }} />)
    expect(screen.getByTestId('run-splits-partial')).toBeInTheDocument()
  })
})
