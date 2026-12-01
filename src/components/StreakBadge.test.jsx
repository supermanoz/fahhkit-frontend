import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import StreakBadge from './StreakBadge'
import { streakOf } from '../utils/streak'
import { loadCachedProfile, saveCachedProfile } from '../utils/profileCache'

afterEach(cleanup)

describe('StreakBadge', () => {
  it.each([0, null, undefined, -3, NaN, '', 'abc'])(
    'renders nothing for %s',
    (count) => {
      const { container } = render(<StreakBadge count={count} />)
      expect(container).toBeEmptyDOMElement()
    }
  )

  it.each([
    [1, '1'],
    [5, '5'],
    [12, '12'],
    ['7', '7'],
  ])('shows flame + number for %s', (count, text) => {
    render(<StreakBadge count={count} />)
    const badge = screen.getByTestId('streak-badge')
    expect(badge).toHaveTextContent(text)
    expect(badge).toHaveAccessibleName(`${text} day streak`)
    expect(badge.querySelector('.streak-flame')).not.toBeNull()
  })

  it('streakOf floors and clamps', () => {
    expect(streakOf(3.9)).toBe(3)
    expect(streakOf(0.5)).toBe(0)
  })
})

describe('cached profile streak', () => {
  it("keeps today's streak, drops one from an earlier day", () => {
    const day = 24 * 3600 * 1000
    const now = new Date(2026, 11, 1, 12).getTime()
    saveCachedProfile(9, { level: 2, streakCount: 5 }, now)
    expect(loadCachedProfile(9, now + 1000).profile.streakCount).toBe(5)
    const next = loadCachedProfile(9, now + day)
    expect(next.profile.streakCount).toBeUndefined()
    expect(next.profile.level).toBe(2)
  })
})
