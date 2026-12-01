/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import './StreakBadge.css'
import { streakOf } from '../utils/streak'

// The Daily Reward's animated flame - shared so the streak looks the same
// everywhere. Decorative; the number next to it carries the meaning.
export function StreakFlame({ className = '' }) {
  return (
    <span className={`streak-flame ${className}`.trim()} aria-hidden="true">
      <i className="streak-flame-a" />
      <i className="streak-flame-b" />
    </span>
  )
}

// Fire + day count. Renders NOTHING below 1 so callers never need a guard.
export default function StreakBadge({ count, size = 'md', className = '' }) {
  const n = streakOf(count)
  if (!n) return null
  return (
    <span
      className={`streak-badge${size === 'sm' ? ' streak-badge-sm' : ''} ${className}`.trim()}
      data-testid="streak-badge"
      role="img"
      aria-label={`${n} day streak`}
    >
      <StreakFlame />
      <span className="streak-badge-num">{n}</span>
    </span>
  )
}
