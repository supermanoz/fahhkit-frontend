/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useState } from 'react'
import GameButton from './ui/GameButton'
import { GameModal, GameActions } from '../game/ui/GameModal'
import { formatDistance, formatDuration, formatRunDate } from '../utils/run'
import { RUN_STATUS } from '../utils/runOutbox'
import { isTerritoryMode } from '../utils/postRun'
import { isRaidRecord, isRejectedRaidRecord } from '../utils/raidFight'
import RaidRejectedDiscardConfirm from './raid/RaidRejectedDiscardConfirm'
import {
  LATE_TERRITORY_COPY,
  daysLeftToUpload,
  hoursLeftForTerritory,
  isLateForTerritory,
  isUploadSoon,
} from '../utils/runLate'
import {
  needsSync,
  uploadReasonLine,
  uploadStatusLabel,
} from '../utils/runUploadStatus'
import { useIsOnline } from '../utils/connectivity'
import { copyRunData, sendRunDataToSupport } from '../utils/runDataExport'
import './OfflineRuns.css'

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
// run - it uploads by itself, and "Sync now" appears once the automatic tries
// have failed. A failed run is tappable: a popup says why it was not submitted
// and offers Retry  and Delete, which
// always asks first.
// Done runs stay a day, then disappear on their own.
export default function PendingRunsList({
  runs,
  onRetry,
  onDelete,
  onSync,
  now = Date.now(),
}) {
  const [openId, setOpenId] = useState(null)
  const [exportNote, setExportNote] = useState(null)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const online = useIsOnline()
  if (!runs || runs.length === 0) return null
  const canSync = runs.some(needsSync)
  const detail = runs.find(
    (r) => r.clientRunId === openId && r.status === RUN_STATUS.FAILED
  )
  const tooOld = detail?.error?.errorCode === 'RUN_TOO_OLD'

  return (
    <section className="game-me-section" data-testid="pending-runs">
      <p className="game-menu-section-title">Pending runs</p>
      {canSync && onSync && (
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
          const reason = uploadReasonLine(r)
          const failed = r.status === RUN_STATUS.FAILED
          const row = (
            <>
              <span className="pending-run-title">
                {formatDistance(r.summary.distance)} ·{' '}
                {formatDuration(r.summary.duration)}
              </span>
              <span className={`pending-run-chip is-${r.status}`}>
                {uploadStatusLabel(r, { online })}
                {failed ? ' ›' : ''}
              </span>
              {reason && (
                <span
                  className="pending-run-reason"
                  data-testid="pending-run-reason"
                >
                  {reason}
                </span>
              )}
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
                  onClick={() => {
                    setExportNote(null)
                    setOpenId(r.clientRunId)
                  }}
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
            {uploadReasonLine(detail) && (
              <p
                className="game-end-run-summary pending-run-reason"
                data-testid="pending-fail-reason"
              >
                {uploadReasonLine(detail)}
              </p>
            )}
            {exportNote && (
              <p
                className="game-end-run-summary"
                data-testid="pending-export-note"
              >
                {exportNote}
              </p>
            )}
            <GameActions stacked>
              {detail && (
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
                variant="neutral"
                data-testid="pending-copy-data"
                onClick={async () => {
                  const ok = await copyRunData(detail)
                  setExportNote(
                    ok ? 'Run data copied.' : "Couldn't copy the run data."
                  )
                }}
              >
                Copy run data
              </GameButton>
              <GameButton
                variant="neutral"
                data-testid="pending-send-support"
                onClick={async () => {
                  const res = await sendRunDataToSupport(detail)
                  setExportNote(
                    res === 'failed'
                      ? "Couldn't prepare the run data."
                      : res === 'downloaded'
                        ? 'Run data saved - email the file to support.'
                        : null
                  )
                }}
              >
                Send to support
              </GameButton>
              {/* A boss-raid run is that day's attack: Retry only. Only one
                  that did not (and cannot) use the fight can be deleted. */}
              {isRaidRecord(detail) && !isRejectedRaidRecord(detail) ? (
                <p
                  className="game-end-run-summary"
                  data-testid="pending-raid-note"
                >
                  This is your boss attack for the day, so it stays on this
                  phone until it is sent.
                </p>
              ) : (
                <GameButton
                  variant="danger"
                  data-testid={
                    isRaidRecord(detail)
                      ? 'pending-raid-discard'
                      : 'pending-delete'
                  }
                  onClick={() => setConfirmDiscard(true)}
                >
                  {tooOld || isRaidRecord(detail) ? 'Discard' : 'Delete'}
                </GameButton>
              )}
            </GameActions>
          </>
        )}
      </GameModal>
      <GameModal
        open={confirmDiscard && Boolean(detail) && !isRaidRecord(detail)}
        onClose={() => setConfirmDiscard(false)}
        tone="danger"
        title="Delete this run?"
      >
        <p className="game-end-run-summary">
          It was never uploaded. Deleting it from this phone cannot be undone.
        </p>
        <GameActions stacked>
          <GameButton
            variant="neutral"
            onClick={() => setConfirmDiscard(false)}
          >
            Keep it
          </GameButton>
          <GameButton
            variant="danger"
            data-testid="pending-delete-confirm"
            onClick={() => {
              const id = detail.clientRunId
              setConfirmDiscard(false)
              setOpenId(null)
              onDelete(id)
            }}
          >
            Delete run
          </GameButton>
        </GameActions>
      </GameModal>
      <RaidRejectedDiscardConfirm
        open={confirmDiscard && isRejectedRaidRecord(detail)}
        onCancel={() => setConfirmDiscard(false)}
        onConfirm={() => {
          const id = detail.clientRunId
          setConfirmDiscard(false)
          setOpenId(null)
          onDelete(id)
        }}
      />
    </section>
  )
}
