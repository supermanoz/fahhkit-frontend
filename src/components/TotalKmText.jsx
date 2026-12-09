/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { formatKm } from '../utils/formatDistance'

// "128.4 km logged" line shown under the territory area on profiles.
export default function TotalKmText({
  value,
  className = '',
  bare = false, // no trailing "logged"
}) {
  return (
    <span
      className={`game-menu-km-logged ${className}`.trim()}
      data-testid="total-km"
    >
      {formatKm(value)}
      {bare ? '' : ' logged'}
    </span>
  )
}
