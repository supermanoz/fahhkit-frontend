// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import RunnerLabelPill from './RunnerLabelPill'
import { labelTone } from '../utils/runnerLabel'

afterEach(cleanup)

const L = (distance, label, level) => ({
  distance,
  achievement: 'x',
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

  it('single label: pill + sheet with hint and dashes for the rest', async () => {
    render(
      <RunnerLabelPill
        player={{
          runnerLabel: 'Club Runner',
          runnerLabels: [L('5K', 'Club Runner', 5)],
        }}
      />
    )
    const pill = screen.getByTestId('runner-label-pill')
    expect(pill).toHaveTextContent('Club Runner')
    expect(pill.className).toContain('runner-pill-blue')
    await userEvent.click(pill)
    expect(
      screen.getByText('Earned from verified runs in the last 90 days')
    ).toBeTruthy()
    expect(screen.getAllByText('Not earned yet')).toHaveLength(4)
  })

  it('multiple labels: all listed in distance order, headline tinted by ultra', async () => {
    render(
      <RunnerLabelPill
        player={{
          runnerLabel: 'Ultra Runner',
          runnerLabels: [
            L('ULTRA', 'Ultra Runner', 9),
            L('5K', 'Beginner', 1),
            L('MARATHON', 'Marathoner', 8),
          ],
        }}
      />
    )
    const pill = screen.getByTestId('runner-label-pill')
    expect(pill.className).toContain('runner-pill-ultra')
    await userEvent.click(pill)
    const rows = screen.getAllByRole('listitem').map((r) => r.textContent)
    expect(rows).toEqual([
      '5KBeginner',
      '10KNot earned yet',
      'HalfNot earned yet',
      'MarathonMarathoner',
      'UltraUltra Runner',
    ])
  })
})

describe('no label, data loaded', () => {
  it('own profile: "Earn a label" pill, sheet has the tip', async () => {
    render(<RunnerLabelPill player={{ runnerLabel: null }} isSelf loaded />)
    const pill = screen.getByTestId('runner-empty-pill')
    expect(pill).toHaveTextContent('Earn a label')
    expect(pill.className).toContain('runner-pill-muted')
    await userEvent.click(pill)
    expect(
      screen.getByText('Run a 5K under 40 min to earn Beginner')
    ).toBeTruthy()
  })

  it('other player: "No label yet" pill, same sheet without the tip', async () => {
    render(<RunnerLabelPill player={{ runnerLabel: null }} loaded />)
    const pill = screen.getByTestId('runner-empty-pill')
    expect(pill).toHaveTextContent('No label yet')
    await userEvent.click(pill)
    expect(
      screen.getByText('Earned from verified runs in the last 90 days')
    ).toBeTruthy()
    expect(screen.getByText(/Beginner\) up to Ultra Runner/)).toBeTruthy()
    expect(screen.queryByText(/Run a 5K under 40 min/)).toBeNull()
  })

  it('other player with a long label shows it in full, tinted by level', () => {
    render(
      <RunnerLabelPill
        player={{
          runnerLabel: 'Strong Amateur',
          runnerLabels: [L('10K', 'Strong Amateur', 5)],
        }}
        loaded
      />
    )
    const pill = screen.getByTestId('runner-label-pill')
    expect(pill).toHaveTextContent('Strong Amateur')
    expect(pill.className).toContain('runner-pill-blue')
  })

  it('renders nothing while the data is still loading', () => {
    const { container } = render(<RunnerLabelPill player={null} />)
    expect(container).toBeEmptyDOMElement()
  })
})

describe('backend distance keys', () => {
  it('maps FIVE_K / TEN_K / HALF_MARATHON onto the sheet rows', async () => {
    render(
      <RunnerLabelPill
        loaded
        player={{
          runnerLabel: 'Novice',
          runnerLabels: [
            L('FIVE_K', 'Novice', 2),
            L('TEN_K', 'Recreational', 3),
            L('HALF_MARATHON', 'Recreational', 4),
          ],
        }}
      />
    )
    await userEvent.click(screen.getByTestId('runner-label-pill'))
    const rows = screen.getAllByRole('listitem').map((r) => r.textContent)
    expect(rows[0]).toContain('Novice')
    expect(rows[1]).toContain('Recreational')
    expect(rows[2]).toContain('Recreational')
    expect(rows[3]).toContain('Not earned yet')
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

describe('label sheet', () => {
  const open = async (player, isSelf = false) => {
    render(<RunnerLabelPill player={player} isSelf={isSelf} loaded />)
    await userEvent.click(screen.getByRole('button'))
  }
  const three = {
    runnerLabel: 'Ultra Runner',
    runnerLabels: [
      L('5K', 'Beginner', 1),
      L('MARATHON', 'Marathoner', 8),
      L('ULTRA', 'Ultra Runner', 9),
    ],
  }

  it.each([
    ['own', true],
    ['other', false],
  ])('%s profile: 0, 1 and 3 labels', async (_n, self) => {
    await open({ runnerLabel: null }, self)
    expect(screen.getAllByText('Not earned yet')).toHaveLength(5)
    cleanup()
    await open(
      { runnerLabel: 'Beginner', runnerLabels: [L('5K', 'Beginner', 1)] },
      self
    )
    expect(screen.getAllByText('Not earned yet')).toHaveLength(4)
    cleanup()
    await open(three, self)
    expect(screen.getAllByText('Not earned yet')).toHaveLength(2)
  })

  it('is portalled to body, titled, and shows the hint', async () => {
    const { container } = render(<RunnerLabelPill player={three} loaded />)
    await userEvent.click(screen.getByTestId('runner-label-pill'))
    const dialog = screen.getByRole('dialog')
    expect(container.contains(dialog)).toBe(false)
    expect(screen.getByText('Runner labels')).toBeTruthy()
    expect(screen.getByText(/Your fastest verified/)).toBeTruthy()
  })

  it('closes via close button, backdrop and Escape', async () => {
    await open(three)
    await userEvent.click(screen.getByLabelText('Close'))
    expect(screen.queryByRole('dialog')).toBeNull()
    await userEvent.click(screen.getByTestId('runner-label-pill'))
    await userEvent.click(screen.getByTestId('runner-sheet-scrim'))
    expect(screen.queryByRole('dialog')).toBeNull()
    await userEvent.click(screen.getByTestId('runner-label-pill'))
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
