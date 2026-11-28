/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { IconShield } from './GameIcons'
import { formatShieldRemaining } from '../utils/shield'
import { useShieldRemaining } from '../hooks/useShieldClock'
import './ShieldSheet.css'

// "Shielded · 5h 12m". Renders nothing when there is no time left, so an
// expired shield clears itself.
export default function ShieldBadge({ remainingMs, className = '' }) {
  const text = formatShieldRemaining(remainingMs)
  if (!text) return null
  return (
    <span
      className={`ss-badge ${className}`.trim()}
      data-testid="shield-badge"
      role="status"
    >
      <IconShield />
      Shielded · {text}
    </span>
  )
}

// Same badge, counting down by itself (every minute, no requests) from an end
// time in epoch ms; gone once it expires.
export function LiveShieldBadge({ untilMs, className }) {
  const left = useShieldRemaining(untilMs)
  return <ShieldBadge remainingMs={left} className={className} />
}
