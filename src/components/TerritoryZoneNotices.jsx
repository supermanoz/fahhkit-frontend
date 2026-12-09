/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { Modal } from '../game/ui/Panel'
import GameButton from './ui/GameButton'
import {
  ZONE_CHIP_LABEL,
  ZONE_LEGEND_COPY,
  ZONE_LEGEND_DISMISS,
  ZONE_REQUESTED_LABEL,
  ZONE_REQUEST_COUNT,
  ZONE_REQUEST_LABEL,
  ZONE_REQUEST_SENT,
  ZONE_SHEET_COPY,
  ZONE_SHEET_TITLE,
  ZONE_START_CANCEL,
  ZONE_START_CONFIRM,
  ZONE_START_COPY,
  ZONE_START_TITLE,
} from '../constants/runMessages'
import './TerritoryZoneNotices.css'

// Small map chip shown while the player's own location is outside the zone.
export function ZoneOutsideChip({ onOpen }) {
  return (
    <button
      type="button"
      className="zone-chip"
      data-testid="zone-chip"
      onClick={onOpen}
    >
      <span className="zone-chip-dot" aria-hidden="true" />
      {ZONE_CHIP_LABEL}
    </button>
  )
}

// One-time key to the clouds: "Clouds = territory not rolled out here".
export function ZoneLegendChip({ onDismiss }) {
  return (
    <div className="zone-legend" role="note" data-testid="zone-legend">
      <span className="zone-legend-swatch" aria-hidden="true" />
      <span>{ZONE_LEGEND_COPY}</span>
      <button type="button" className="zone-legend-dismiss" onClick={onDismiss}>
        {ZONE_LEGEND_DISMISS}
      </button>
    </div>
  )
}

// What the chip opens: a short explanation + the city request (POST
// /v1/rollout-request) or, once asked, "Already requested" with the count
// (both come from useRolloutStatus, which reads GET
// /v1/rollout-request/status for the player's position).
export function ZoneOutsideSheet({
  alreadyRequested = false,
  justRequested = false,
  cityLive = false,
  requestCount = null,
  submitting = false,
  submitError = null,
  onRequest,
  onClose,
}) {
  const showRequested = alreadyRequested || justRequested
  return (
    <Modal title={ZONE_SHEET_TITLE} onClose={onClose} className="zone-sheet">
      <p className="zone-sheet-copy">{ZONE_SHEET_COPY}</p>
      {justRequested && (
        <p className="zone-sheet-note" role="status">
          {ZONE_REQUEST_SENT}
        </p>
      )}
      {showRequested && Number.isFinite(requestCount) && requestCount > 0 && (
        <p className="zone-sheet-note" data-testid="zone-request-count">
          {ZONE_REQUEST_COUNT(requestCount)}
        </p>
      )}
      {cityLive && !showRequested && (
        <p
          className="zone-sheet-note"
          role="status"
          data-testid="zone-city-live"
        >
          Your city is already switched on - territory is only claimable inside
          the highlighted zone. Head there to capture land.
        </p>
      )}
      {submitError && (
        <p className="zone-sheet-error" role="alert">
          {submitError}
        </p>
      )}
      <div className="zone-sheet-actions">
        {cityLive && !showRequested ? null : showRequested ? (
          <GameButton variant="neutral" fullWidth disabled>
            {ZONE_REQUESTED_LABEL}
          </GameButton>
        ) : (
          <GameButton
            variant="primary"
            fullWidth
            loading={submitting}
            onClick={onRequest}
          >
            {ZONE_REQUEST_LABEL}
          </GameButton>
        )}
        <GameButton variant="neutral" fullWidth onClick={onClose}>
          Close
        </GameButton>
      </div>
    </Modal>
  )
}

// Before a territory run that starts outside the zone.
export function ZoneStartConfirm({ onStart, onCancel }) {
  return (
    <Modal title={ZONE_START_TITLE} onClose={onCancel} className="zone-sheet">
      <p className="zone-sheet-copy">{ZONE_START_COPY}</p>
      <div className="zone-sheet-actions">
        <GameButton variant="primary" fullWidth onClick={onStart}>
          {ZONE_START_CONFIRM}
        </GameButton>
        <GameButton variant="neutral" fullWidth onClick={onCancel}>
          {ZONE_START_CANCEL}
        </GameButton>
      </div>
    </Modal>
  )
}
