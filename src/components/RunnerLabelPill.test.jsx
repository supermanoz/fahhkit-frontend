// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import RunnerLabelPill from './RunnerLabelPill'
import { labelTone } from '../utils/runnerLabel'

afterEach(cleanup)

const L = (distance, label, level, achievement = 'x') => ({
  distance,
  achievement,
  label,
  level,
})

describe('RunnerLabelPill', () => {
  it.each([null, undefined, '', '  '])('renders nothing for %j', (v) => {
    const { container } = render(
      <RunnerLabelPill player={{ runnerLabel: v, runnerLabels: [] }} />
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('renders nothing with no player', () => {
    const { container } = render(<RunnerLabelPill player={null} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('shows the backend bracket, not the label name', () => {
    render(
      <RunnerLabelPill
        player={{
          runnerLabel: 'Club Runner',
          runnerLabels: [L('5K', 'Club Runner', 5, 'Sub 25 5K')],
        }}
      />
    )
    const pill = screen.getByTestId('runner-label-pill')
    expect(pill).toHaveTextContent('Sub 25 5K')
    expect(pill).not.toHaveTextContent('Club Runner')
    expect(pill.className).toContain('runner-pill-blue')
  })

  it('is display only: tapping it opens nothing', async () => {
    render(
      <RunnerLabelPill
        player={{
          runnerLabel: 'Novice',
          runnerLabels: [L('5K', 'Novice', 2, 'Sub 35 5K')],
        }}
      />
    )
    const pill = screen.getByTestId('runner-label-pill')
    await userEvent.click(pill)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('headline shared by several distances: strongest level, longer distance on a tie', () => {
    render(
      <RunnerLabelPill
        player={{
          runnerLabel: 'Recreational',
          runnerLabels: [
            L('5K', 'Recreational', 3, 'Sub 30 5K'),
            L('Half Marathon', 'Recreational', 4, 'Sub 2:00 Half Marathon'),
          ],
        }}
      />
    )
    expect(screen.getByTestId('runner-label-pill')).toHaveTextContent(
      'Sub 2:00 Half Marathon'
    )
  })

  it('legacy enum distances still resolve', () => {
    render(
      <RunnerLabelPill
        player={{
          runnerLabel: 'Novice',
          runnerLabels: [L('FIVE_K', 'Novice', 2, 'Sub 35 5K')],
        }}
      />
    )
    expect(screen.getByTestId('runner-label-pill')).toHaveTextContent(
      'Sub 35 5K'
    )
  })

  it('ultra keeps its label and the ultra tint', () => {
    render(
      <RunnerLabelPill
        player={{
          runnerLabel: 'Ultra Runner',
          runnerLabels: [
            L('Ultra', 'Ultra Runner', 5, 'Ultra'),
            L('5K', 'Beginner', 1, 'Sub 40 5K'),
          ],
        }}
      />
    )
    const pill = screen.getByTestId('runner-label-pill')
    expect(pill).toHaveTextContent('Ultra Runner')
    expect(pill.className).toContain('runner-pill-ultra')
  })

  it('falls back to the label when no entry matches the headline', () => {
    render(
      <RunnerLabelPill
        player={{ runnerLabel: 'Club Runner', runnerLabels: [] }}
      />
    )
    expect(screen.getByTestId('runner-label-pill')).toHaveTextContent(
      'Club Runner'
    )
  })
})

describe('no label, data loaded', () => {
  it('own profile: "Earn a label" pill', () => {
    render(<RunnerLabelPill player={{ runnerLabel: null }} isSelf loaded />)
    const pill = screen.getByTestId('runner-empty-pill')
    expect(pill).toHaveTextContent('Earn a label')
    expect(pill.className).toContain('runner-pill-muted')
  })

  it('other player: "No label yet" pill', () => {
    render(<RunnerLabelPill player={{ runnerLabel: null }} loaded />)
    expect(screen.getByTestId('runner-empty-pill')).toHaveTextContent(
      'No label yet'
    )
  })

  it('renders nothing while the data is still loading', () => {
    const { container } = render(<RunnerLabelPill player={null} />)
    expect(container).toBeEmptyDOMElement()
  })
})

describe('labelTone', () => {
  it.each([
    [1, 'green'],
    [3, 'green'],
    [4, 'blue'],
    [6, 'blue'],
    [7, 'gold'],
    [9, 'gold'],
  ])('level %i -> %s', (lvl, tone) => {
    expect(labelTone('Runner', lvl)).toBe(tone)
  })
})
