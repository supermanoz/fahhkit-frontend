// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

vi.mock('./raid/RaidResultBlock', () => ({ default: () => null }))

import RunRewardsModal from './RunRewardsModal'

afterEach(cleanup)

const run = { id: 'r1', distance: 5000, duration: 1800, points: [] }
const card = (scoreBreakdown) => (
  <RunRewardsModal
    mode="raid"
    raidEventId="e1"
    stats={run}
    run={run}
    scoreBreakdown={scoreBreakdown}
    onDismiss={() => {}}
  />
)
const skip = () => {
  const button = screen.queryByRole('button', { name: /skip/i })
  if (button) fireEvent.click(button)
}

describe('result card damage', () => {
  it('estimated until the server scores the run, then confirmed', async () => {
    const view = render(card(null))
    skip()
    expect((await screen.findByTestId('raid-damage-source')).textContent).toBe(
      'estimated'
    )
    expect(screen.getByText('+25.0')).toBeTruthy()
    view.rerender(card({ paceComponent: 16, baseEffortComponent: 10 }))
    expect(screen.getByTestId('raid-damage-source').textContent).toBe(
      'confirmed'
    )
    expect(screen.getByText('+26.0')).toBeTruthy()
  })
})
