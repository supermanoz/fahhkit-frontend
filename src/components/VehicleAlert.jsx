/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { visibleInterval } from '../utils/visibleInterval'
import { useEffect, useState } from 'react'
import { VehicleState } from '../utils/vehicleDetection'
import {
  OVER_SPEED_FLAGGED_COPY,
  OVER_SPEED_FLAGGED_TITLE,
  OVER_SPEED_WARNING_COPY,
  OVER_SPEED_WARNING_TITLE,
} from '../constants/runMessages'
import './VehicleAlert.css'

export const VEHICLE_WARNING_COPY = OVER_SPEED_WARNING_COPY
export const VEHICLE_FLAGGED_TITLE = OVER_SPEED_FLAGGED_TITLE
export const VEHICLE_FLAGGED_COPY = OVER_SPEED_FLAGGED_COPY

function useSecondsLeft(deadline) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (deadline == null) return undefined
    return visibleInterval(() => setNow(Date.now()), 500, 'vehicle-alert')
  }, [deadline])
  if (deadline == null) return null
  return Math.max(0, Math.ceil((deadline - now) / 1000))
}

// The vehicle warning banner (with a live countdown) while a run is being
// tracked, plus the "kept but flagged" card once over-speed is confirmed. Used by
// the game's run view and the standalone track-run panel.
export default function VehicleAlert({
  vehicleState,
  warningDeadline,
  flagged,
  onDismissFlagged,
}) {
  const secondsLeft = useSecondsLeft(warningDeadline)
  return (
    <>
      {vehicleState === VehicleState.VEHICLE && (
        <div
          className="vehicle-alert-banner"
          role="alert"
          aria-live="assertive"
          data-testid="vehicle-warning"
        >
          <span className="vehicle-alert-icon" aria-hidden="true">
            !
          </span>
          <div className="vehicle-alert-text">
            <strong>{OVER_SPEED_WARNING_TITLE}</strong>
            <span>{VEHICLE_WARNING_COPY}</span>
            {secondsLeft != null && (
              <span className="vehicle-alert-countdown">
                Discarding in {secondsLeft}s
              </span>
            )}
          </div>
        </div>
      )}
      {flagged && (
        <div className="vehicle-alert-backdrop">
          <div
            className="vehicle-alert-card"
            role="alertdialog"
            aria-live="assertive"
            aria-labelledby="vehicle-flagged-title"
            data-testid="vehicle-flagged"
          >
            <span className="vehicle-alert-icon" aria-hidden="true">
              !
            </span>
            <h3 id="vehicle-flagged-title">{VEHICLE_FLAGGED_TITLE}</h3>
            <p>{VEHICLE_FLAGGED_COPY}</p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={onDismissFlagged}
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  )
}
