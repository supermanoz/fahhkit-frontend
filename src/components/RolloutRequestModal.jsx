/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useEffect } from 'react'
import { Modal } from '../game/ui/Panel'
import GameButton from '../game/ui/GameButton'
import './RolloutRequestModal.css'

const AUTO_CLOSE_MS = 1800

// The "Game not rolled out" popup, shown once per app open after the game has
// opened when the player's city isn't live (see useRolloutStatus.js):
//   - not requested yet  -> "Game not rolled out" + [Request rollout] [Close]
//   - already requested  -> "Game not rolled out yet" + "we've received your
//                           request" + [Close] (no request button)
//   - just sent          -> "Request sent", then closes itself.
// Only Territory Capture is locked; the rest of the game stays usable, so this
// is a heads-up, never a wall.
export default function RolloutRequestModal({
  cityName,
  alreadyRequested = false,
  submitting = false,
  submitError = null,
  justRequested = false,
  onRequest,
  onDismiss,
}) {
  const place = cityName ? cityName : 'your area'

  useEffect(() => {
    if (!justRequested) return
    const timeout = setTimeout(onDismiss, AUTO_CLOSE_MS)
    return () => clearTimeout(timeout)
  }, [justRequested, onDismiss])

  if (justRequested) {
    return (
      <Modal title="Request sent" onClose={onDismiss}>
        <div
          className="rollout-modal-success"
          onClick={onDismiss}
          role="presentation"
        >
          <p className="rollout-modal-success-text">
            Thanks! We&rsquo;ll let {place} know the game is coming.
          </p>
        </div>
      </Modal>
    )
  }

  return (
    <Modal
      title={
        alreadyRequested ? 'Game not rolled out yet' : 'Game not rolled out'
      }
      onClose={onDismiss}
    >
      <p className="rollout-modal-body">
        The game isn&rsquo;t available in <strong>{place}</strong> yet.
        {alreadyRequested && ' We’ve received your request.'}
      </p>
      {submitError && (
        <p className="rollout-modal-error" role="alert">
          {submitError}
        </p>
      )}
      <div className="rollout-modal-actions">
        {!alreadyRequested && (
          <GameButton
            variant="primary"
            loading={submitting}
            onClick={onRequest}
            className="g-full-width"
          >
            Request rollout
          </GameButton>
        )}
        <GameButton
          variant="secondary"
          onClick={onDismiss}
          className="g-full-width"
        >
          Close
        </GameButton>
      </div>
    </Modal>
  )
}
