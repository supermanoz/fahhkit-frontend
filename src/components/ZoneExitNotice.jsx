/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import {
  ZONE_BACK_COPY,
  ZONE_EXIT_COPY,
  ZONE_EXIT_DISMISS,
  ZONE_EXIT_TITLE,
} from '../constants/runMessages'
import './ZoneExitNotice.css'

// 320 m / 1.2 km - round numbers, this is a heading, not a measurement.
function formatZoneDistance(meters) {
  if (meters < 1000) return `${Math.max(10, Math.round(meters / 10) * 10)} m`
  return `${(meters / 1000).toFixed(1)} km`
}

// Non-blocking in-run banner (see hooks/useZoneExitWarning.js): says the
// player left the territory zone, with an arrow toward the nearest zone point
// and how far it is. Dismissable; it never covers the run controls (it only
// takes its own strip) and never touches the run itself.
// `bearingDeg` is the direction to walk, clockwise from north; `facingDeg` is
// where the runner is heading (0 when unknown = arrow relative to north), so
// the arrow reads like a navigation arrow whatever way the map is turned.
export default function ZoneExitNotice({
  visible,
  backInside,
  distanceMeters,
  bearingDeg,
  facingDeg = 0,
  onDismiss,
}) {
  if (backInside && !visible) {
    return (
      <div
        className="zone-exit zone-exit--back"
        role="status"
        data-testid="zone-back"
      >
        <strong>{ZONE_BACK_COPY}</strong>
      </div>
    )
  }
  if (!visible) return null
  const rotation = Number.isFinite(bearingDeg)
    ? bearingDeg - (Number.isFinite(facingDeg) ? facingDeg : 0)
    : 0
  return (
    <div className="zone-exit" role="status" data-testid="zone-exit">
      <span
        className="zone-exit-arrow"
        aria-hidden="true"
        data-testid="zone-exit-arrow"
        style={{ transform: `rotate(${rotation}deg)` }}
      >
        ➤
      </span>
      <span className="zone-exit-text">
        <strong>{ZONE_EXIT_TITLE}</strong>
        <span>
          {ZONE_EXIT_COPY}
          {Number.isFinite(distanceMeters) && (
            <b className="zone-exit-distance">
              {' '}
              {formatZoneDistance(distanceMeters)} away
            </b>
          )}
        </span>
      </span>
      <button
        type="button"
        className="zone-exit-dismiss"
        aria-label={ZONE_EXIT_DISMISS}
        onClick={onDismiss}
      >
        ✕
      </button>
    </div>
  )
}
