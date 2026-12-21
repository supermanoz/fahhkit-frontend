/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { Modal } from '../game/ui/Panel'
import GameButton from './ui/GameButton'

// Motion access is required to run: there is no "skip". Shown on run start
// while access is missing; "Allow access" asks again, closing cancels the run.
export default function MotionAccessPrompt({
  status,
  busy,
  native,
  onAllow,
  onOpenSettings,
  onCancel,
}) {
  return (
    <Modal title="Motion access needed" onClose={onCancel}>
      <p className="training-start-copy">
        Run Conquest needs motion and orientation access to turn the map the way
        you face and to check your run. You cannot start a run without it.
      </p>
      {status === 'unknown' && (
        <p className="training-start-copy" role="alert">
          We couldn&apos;t confirm motion access. Tap Allow access to try again.
        </p>
      )}
      {status === 'denied' && (
        <p className="training-start-copy" role="alert">
          Access was declined.{' '}
          {native
            ? 'Open Settings, allow Motion & Fitness, then come back and tap Allow access.'
            : "Tap Allow access again. If no prompt appears, allow Motion & Orientation for this site in your browser's settings, then reload."}
        </p>
      )}
      <div className="training-start-actions">
        <GameButton
          variant="primary"
          fullWidth
          disabled={busy}
          onClick={onAllow}
        >
          Allow access
        </GameButton>
        {status === 'denied' && native && (
          <GameButton variant="neutral" fullWidth onClick={onOpenSettings}>
            Open Settings
          </GameButton>
        )}
        <GameButton variant="neutral" fullWidth onClick={onCancel}>
          Cancel
        </GameButton>
      </div>
    </Modal>
  )
}
