/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useEffect, useRef, useState } from 'react'
import { FaExclamation, FaTimes } from 'react-icons/fa'
import { getUser } from '../api/client'
import { createRun } from '../api/runs'
import { useRunTracker } from '../hooks/useRunTracker'
import { useRunSync } from '../hooks/useRunSync'
import { VehicleState } from '../utils/vehicleDetection'
import {
  isAccessibilityModeEnabled,
  isAntiCheatDebugEnabled,
  setAccessibilityModeEnabled,
} from '../utils/antiCheatSettings'
import VehicleDebugOverlay from './VehicleDebugOverlay'
import { exportRawTraceFile } from '../utils/exportGpx'
import VehicleAlert from './VehicleAlert'
import { WEAK_GPS_COPY, WEAK_GPS_TITLE } from '../constants/runMessages'
import { describeGpsShortfall } from '../utils/runIssues'
import {
  calculatePaceMinPerKm,
  formatDistance,
  formatDuration,
  formatPace,
} from '../utils/run'
import { localShortfall } from '../utils/finishedRun'
import './TrackRunPanel.css'

// The live-tracking widget itself (stats + start/stop), reused by both the
// dedicated /runs/track page and the full-screen live-event prompt. eventId
// is required by the backend to link the run to a paid endurance
// registration (see RunCreateRequest) - the caller is responsible for
// resolving it (the live prompt already knows it; the standalone page has
// the athlete pick from their paid endurance registrations).
export default function TrackRunPanel({ eventId, onSaved }) {
  const {
    status,
    elapsedSeconds,
    distance,
    start,
    stop,
    backgroundGapSeconds,
    dismissBackgroundGap,
    pendingRun,
    retryPendingRun,
    clearPendingRun,
    finished,
    clearFinished,
    vehicleState,
    vehicleReason,
    vehicleWarningDeadline,
    vehicleFlagged,
    dismissVehicleFlagged,
    suspectDismissed,
    dismissSuspect,
    getDebugInfo,
    getRawTraceExport,
    livePace,
  } = useRunTracker()
  const [saveError, setSaveError] = useState(null)
  const [confirmingStop, setConfirmingStop] = useState(false)
  const [accessibilityMode, setAccessibilityMode] = useState(
    isAccessibilityModeEnabled
  )
  const [debugEnabled] = useState(isAntiCheatDebugEnabled)

  // Whole-run average: moving time / distance from the run's one metrics curve
  // (the finished run carries it); wall clock only as a fallback.
  const pace =
    pendingRun?.avgPaceMinPerKm ??
    calculatePaceMinPerKm(distance, elapsedSeconds)
  const tracking = status === 'tracking'

  // While tracking: the current (windowed) pace, refreshed with the distance
  // every 5 s. Otherwise the whole-run average.
  const displayPace = tracking ? livePace : pace

  // The finished run is already in the upload queue; this only reports back.
  const waitingIdRef = useRef(null)
  useRunSync({
    userId: getUser()?.id ?? null,
    send: (payload) => createRun(payload),
    onSynced: (record, created) => {
      if (record.clientRunId !== waitingIdRef.current) return
      waitingIdRef.current = null
      setSaveError(null)
      onSaved(created)
    },
  })

  useEffect(() => {
    if (!finished) return
    const { record } = finished
    clearFinished()
    waitingIdRef.current = record.clientRunId
    setSaveError({
      title: 'Run saved on this phone',
      message: "Uploading it now. If that fails it's retried automatically.",
    })
  }, [finished, clearFinished])

  function handleConfirmStop() {
    setConfirmingStop(false)
    const result = stop()
    setSaveError(null)
    if (result.points.length === 0) {
      const issue = describeGpsShortfall(result)
      setSaveError({
        title: issue?.title ?? WEAK_GPS_TITLE,
        message: issue?.message ?? WEAK_GPS_COPY,
      })
    }
  }

  const liveTooShort = Boolean(
    localShortfall({ distance, duration: elapsedSeconds })
  )
  const pendingTooShort = Boolean(pendingRun && localShortfall(pendingRun))

  return (
    <div className="track-run-panel">
      {status === 'permission-denied' && (
        <div className="banner error">
          Location access was denied. Enable location permissions for this site
          in your browser settings and try again.
        </div>
      )}
      {status === 'unsupported' && (
        <div className="banner error">
          Your browser doesn&apos;t support GPS tracking.
        </div>
      )}
      {status === 'error' && (
        <div className="banner error">
          Could not get your location. Please try again.
        </div>
      )}
      {saveError && (
        <div className="track-run-error">
          <span className="track-run-error-badge">
            <FaExclamation />
          </span>
          <div>
            <p className="track-run-error-title">{saveError.title}</p>
            <p className="track-run-error-message">{saveError.message}</p>
          </div>
        </div>
      )}

      {tracking &&
        vehicleState === VehicleState.SUSPECT &&
        !suspectDismissed && (
          <div className="banner error track-run-gap-banner">
            <span>
              Moving fast — are you in a vehicle?{' '}
              {vehicleReason === 'no-gait'
                ? "You're covering ground fast with no running stride detected."
                : vehicleReason === 'pattern'
                  ? 'That pace has been suspiciously steady for a human stride.'
                  : "That's a faster sustained pace than running allows."}
            </span>
            <button type="button" onClick={dismissSuspect} aria-label="Dismiss">
              <FaTimes />
            </button>
          </div>
        )}

      <VehicleAlert
        vehicleState={tracking ? vehicleState : VehicleState.RUNNING}
        warningDeadline={vehicleWarningDeadline}
        flagged={vehicleFlagged}
        onDismissFlagged={dismissVehicleFlagged}
      />

      {backgroundGapSeconds != null && (
        <div className="banner error track-run-gap-banner">
          <span>
            Your screen was off for about {formatDuration(backgroundGapSeconds)}{' '}
            — GPS tracking may have paused, so the route or distance could be
            missing that section.
          </span>
          <button
            type="button"
            onClick={dismissBackgroundGap}
            aria-label="Dismiss"
          >
            <FaTimes />
          </button>
        </div>
      )}

      {pendingRun && !pendingTooShort ? (
        <p className="track-run-hint">
          This run finished but couldn&apos;t be queued for upload yet —
          it&apos;s kept on this device.
        </p>
      ) : (
        <p className="track-run-hint">
          Keep your screen on during the run — locking it may pause GPS
          tracking.
        </p>
      )}

      <dl className="track-run-stats glass-card">
        <div>
          <dt>Time</dt>
          <dd>{formatDuration(elapsedSeconds)}</dd>
        </div>
        <div>
          <dt>Distance</dt>
          <dd>{formatDistance(distance)}</dd>
        </div>
        <div>
          <dt>Pace</dt>
          <dd>{formatPace(displayPace)}</dd>
        </div>
      </dl>

      <div className="track-run-actions">
        {tracking ? (
          confirmingStop ? (
            <>
              <p className="track-run-confirm-text">
                {liveTooShort
                  ? 'Too short, discard?'
                  : 'Stop this run? Your time and route will be saved.'}
              </p>
              <div className="track-run-confirm-actions">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setConfirmingStop(false)}
                >
                  Keep Running
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={
                    liveTooShort
                      ? () => {
                          setConfirmingStop(false)
                          stop({ discard: true })
                          clearPendingRun()
                        }
                      : handleConfirmStop
                  }
                >
                  {liveTooShort ? 'Discard' : 'Yes, Stop'}
                </button>
              </div>
            </>
          ) : (
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={() => setConfirmingStop(true)}
            >
              Stop Run
            </button>
          )
        ) : pendingTooShort ? (
          <>
            <p className="track-run-confirm-text">Too short, discard?</p>
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={clearPendingRun}
            >
              Discard
            </button>
          </>
        ) : pendingRun ? (
          <button
            type="button"
            className="btn btn-primary btn-block"
            onClick={retryPendingRun}
          >
            Save Run
          </button>
        ) : (
          <>
            <label className="track-run-accessibility-toggle">
              <input
                type="checkbox"
                checked={accessibilityMode}
                onChange={(e) => {
                  setAccessibilityModeEnabled(e.target.checked)
                  setAccessibilityMode(e.target.checked)
                }}
              />
              I use a wheelchair or hand-cycle (raises speed limits, skips
              stride detection)
            </label>
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={() => start(eventId)}
              disabled={!eventId}
            >
              Start Run
            </button>
          </>
        )}
      </div>

      {debugEnabled && !tracking && getRawTraceExport() && (
        <button
          type="button"
          className="btn btn-outline btn-block"
          onClick={() => {
            const t = getRawTraceExport()
            if (t) exportRawTraceFile(t.json, t.filename).catch(() => {})
          }}
        >
          Share raw trace
        </button>
      )}

      {debugEnabled && tracking && (
        <VehicleDebugOverlay
          getDebugInfo={getDebugInfo}
          vehicleState={vehicleState}
        />
      )}
    </div>
  )
}
