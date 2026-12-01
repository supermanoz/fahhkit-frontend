/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { GameModal, GameActions } from '../game/ui/GameModal'
import GameButton from './ui/GameButton'
import {
  calculatePaceMinPerKm,
  formatDistance,
  formatDuration,
  formatPace,
} from '../utils/run'
import { isTerritoryMode } from '../utils/postRun'
import { LATE_TERRITORY_COPY, MAX_SUBMISSION_AGE_DAYS } from '../utils/runLate'
import { describeOfflineQueued } from '../utils/runResultMessages'
import './OfflineRuns.css'

// Shown right after a run ends with no connection (or the upload could not
// reach the server): the run is safely on the phone and uploads by itself.
// XP / coins / territory are PENDING - no numbers are invented here.
export default function OfflineRunSavedModal({ run, onClose, queued = 1 }) {
  const s = run?.summary
  const msg = describeOfflineQueued({ queued })
  return (
    <GameModal
      open={Boolean(run)}
      onClose={onClose}
      tone="info"
      title={msg.title}
      overlayClassName="game-end-run-overlay"
    >
      {s && (
        <>
          <div
            className="offline-saved-stats"
            data-testid="offline-saved-stats"
          >
            <span>
              <b>{formatDistance(s.distance)}</b>
              <i>Distance</i>
            </span>
            <span>
              <b>{formatPace(calculatePaceMinPerKm(s.distance, s.duration))}</b>
              <i>Pace</i>
            </span>
            <span>
              <b>{formatDuration(s.duration)}</b>
              <i>Time</i>
            </span>
            {s.steps != null && (
              <span>
                <b>{s.steps.toLocaleString()}</b>
                <i>Steps</i>
              </span>
            )}
          </div>
          <p
            className="offline-saved-status"
            data-testid="offline-saved-status"
          >
            <span className="offline-saved-dot" aria-hidden="true" />
            {msg.why}
          </p>
          <p className="game-end-run-summary" data-testid="offline-saved-why">
            {msg.todo}
          </p>
          <p
            className="game-end-run-summary"
            data-testid="offline-saved-deadline"
          >
            Upload within {MAX_SUBMISSION_AGE_DAYS} days.
          </p>
          {/* These numbers are measured on the phone. Nothing earned (XP,
              coins, territory, quests) is shown until the server has scored
              the run - never a guess. */}
          <p
            className="offline-saved-pending"
            data-testid="offline-saved-pending"
          >
            Rewards update after upload.
          </p>
          {isTerritoryMode(s.mode) && (
            <p
              className="game-end-run-summary"
              data-testid="offline-saved-late-warning"
            >
              {LATE_TERRITORY_COPY.queuedWarning}
            </p>
          )}
        </>
      )}
      <GameActions>
        <GameButton onClick={onClose} data-testid="offline-saved-ok">
          Got it
        </GameButton>
      </GameActions>
    </GameModal>
  )
}
