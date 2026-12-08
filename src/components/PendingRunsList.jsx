/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useState } from 'react'
import GameButton from './ui/GameButton'
import { GameModal, GameActions } from '../game/ui/GameModal'
import { formatDistance, formatDuration, formatRunDate } from '../utils/run'
import { RUN_STATUS } from '../utils/runOutbox'
import { isTerritoryMode } from '../utils/postRun'
import {
  LATE_TERRITORY_COPY,
  daysLeftToUpload,
  hoursLeftForTerritory,
  isLateForTerritory,
  isUploadSoon,
} from '../utils/runLate'
import './OfflineRuns.css'

const LABEL = {
  [RUN_STATUS.WAITING]: 'Waiting for internet',
  [RUN_STATUS.UPLOADING]: 'Uploading…',
  [RUN_STATUS.DONE]: 'Done',
  [RUN_STATUS.FAILED]: "Couldn't upload",
}

// A queued Conquer run still waiting past the territory deadline (or close to it): it
// will earn XP and score but not territory.
function lateNote(r, now) {
  if (r.status === RUN_STATUS.DONE || r.status === RUN_STATUS.FAILED)
    return null
  if (!isTerritoryMode(r.summary.mode)) return null
  if (isLateForTerritory(r.summary.endedAt, now))
    return 'Too late for territory - it will still earn XP and score.'
  const left = hoursLeftForTerritory(r.summary.endedAt, now)
  return left <= 48
    ? `${LATE_TERRITORY_COPY.queuedWarning} About ${Math.max(1, Math.ceil(left))} h left.`
    : null
}

// "Uploads must happen within N days" - shown for runs still waiting.
function expiryNote(r, now) {
  if (r.status !== RUN_STATUS.WAITING) return null
  const days = daysLeftToUpload(r.summary.endedAt, now)
  if (days == null) return null
  if (isUploadSoon(r.summary.endedAt, now))
    return LATE_TERRITORY_COPY.uploadSoon
  if (days === 0) return 'Expires today - connect now to keep it.'
  return days <= 3
    ? `Expires in ${days} day${days === 1 ? '' : 's'} - connect to upload it.`
    : null
}

// Runs recorded on this phone and their upload status (Me tab). One compact
// row per run: distance, time and a status chip. Nothing to press on a waiting
// run - it uploads by itself. A failed run is tappable: a popup says why it
// was not submitted and offers Retry (not for a too-old run) and Delete.
// Done runs stay a day, then disappear on their own.
export default function PendingRunsList({
  runs,
  onRetry,
  onDelete,
  onSync,
  now = Date.now(),
}) {
  const [openId, setOpenId] = useState(null)
  if (!runs || runs.length === 0) return null
  const waiting = runs.some((r) => r.status === RUN_STATUS.WAITING)
  const detail = runs.find(
    (r) => r.clientRunId === openId && r.status === RUN_STATUS.FAILED
  )
  const tooOld = detail?.error?.errorCode === 'RUN_TOO_OLD'

  return (
    <section className="game-me-section" data-testid="pending-runs">
      <p className="game-menu-section-title">Pending runs</p>
      {waiting && onSync && (
        <GameButton
          size="sm"
          variant="neutral"
          data-testid="pending-sync"
          onClick={onSync}
        >
          Sync now
        </GameButton>
      )}
      <ul className="pending-runs-list">
        {runs.map((r) => {
          const note = lateNote(r, now) || expiryNote(r, now)
          const failed = r.status === RUN_STATUS.FAILED
          const row = (
            <>
              <span className="pending-run-title">
                {formatDistance(r.summary.distance)} ·{' '}
                {formatDuration(r.summary.duration)}
              </span>
              <span className={`pending-run-chip is-${r.status}`}>
                {LABEL[r.status]}
                {failed ? ' ›' : ''}
              </span>
              {note && (
                <span
                  className="pending-run-error"
                  data-testid="pending-run-late"
                >
                  {note}
                </span>
              )}
            </>
          )
          return (
            <li key={r.clientRunId} data-status={r.status}>
              {failed ? (
                <button
                  type="button"
                  className="pending-run is-failed"
                  data-testid="pending-failed-row"
                  onClick={() => setOpenId(r.clientRunId)}
                >
                  {row}
                </button>
              ) : (
                <div className={`pending-run is-${r.status}`}>{row}</div>
              )}
            </li>
          )
        })}
      </ul>
      <GameModal
        open={Boolean(detail)}
        onClose={() => setOpenId(null)}
        tone="danger"
        title="Couldn't upload this run"
      >
        {detail && (
          <>
            <p
              className="game-end-run-summary"
              data-testid="pending-fail-stats"
            >
              {formatDistance(detail.summary.distance)} ·{' '}
              {formatDuration(detail.summary.duration)} ·{' '}
              {formatRunDate(detail.summary.startedAt)}
            </p>
            <p className="game-end-run-summary" data-testid="pending-fail-why">
              {detail.error?.message || "The server couldn't accept this run."}
            </p>
            <GameActions stacked>
              {!tooOld && (
                <GameButton
                  data-testid="pending-retry"
                  onClick={() => {
                    setOpenId(null)
                    onRetry(detail.clientRunId)
                  }}
                >
                  Retry
                </GameButton>
              )}
              <GameButton
                variant="danger"
                data-testid="pending-delete"
                onClick={() => {
                  setOpenId(null)
                  onDelete(detail.clientRunId)
                }}
              >
                {tooOld ? 'Discard' : 'Delete'}
              </GameButton>
            </GameActions>
          </>
        )}
      </GameModal>
    </section>
  )
}
