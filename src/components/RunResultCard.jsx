/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useState } from 'react'
import { GamePanel, StatChip, StatRow, TitleRibbon } from '../game/ui/GameModal'
import { IconBolt, IconClock, IconRunning } from './GameIcons'
import {
  formatDistance,
  formatDuration,
  formatPace,
  splitUnit,
} from '../utils/run'
import AreaText from './AreaText'
import { runExtraStats } from '../utils/runMetrics'
import { postRunModeOf, submittedCopy } from '../utils/postRun'
import {
  RUN_ACTION,
  describeFailed,
  describeProcessing,
  supportMailto,
} from '../utils/runResultMessages'
import './RunResultCard.css'
import GameButton from './ui/GameButton'
import RunModeIcon, { runModeName } from './RunModeIcon'

// Distance / pace / time of the finished run - the shared StatChip row.
export function CompletedRunStats({ run }) {
  if (!run) return null
  const distance = splitUnit(formatDistance(run.distance))
  const pace = splitUnit(formatPace(run.avgPace))
  return (
    <StatRow className="run-result-stats">
      <StatChip
        icon={
          runModeName(run.mode) ? (
            <RunModeIcon mode={run.mode} />
          ) : (
            <IconRunning />
          )
        }
        value={distance.value}
        unit={distance.unit}
        label="Distance"
      />
      <StatChip
        icon={<IconBolt />}
        value={pace.value}
        unit={pace.unit}
        label="Pace"
      />
      <StatChip
        icon={<IconClock />}
        value={formatDuration(run.duration)}
        label="Time"
      />
      {/* Steps / elevation: only the ones the server measured. */}
      {runExtraStats(run).map((row) => (
        <StatChip
          key={row.key}
          icon={<IconRunning />}
          value={row.value}
          label={row.label}
        />
      ))}
    </StatRow>
  )
}

// The post-run result popup, for every mode. `runResult.phase`:
//   submitted   Training / PvP / Club War - one terminal state, own wording
//   processing  "Scoring your run..." with a progress bar (no buttons)
//   slow        still scoring after ~45 s: run is saved, we will notify (OK)
//   outcome     a finished result from utils/runResultMessages.js:
//               runResult.model = { title, why, todo, details, actions }
//   done        Conquer territory result (area gained)
//   failed      scoring failed for good
// Every message is title + one sentence why + one sentence what to do +
// buttons. Copy comes from utils/runResultMessages.js and utils/postRun.js.
export default function RunResultCard({
  runResult,
  run,
  warPoints = null,
  summary,
  onClose,
  onRetry,
  onDiscard,
  rollout,
  canRetryScoring = false,
}) {
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const mode = postRunModeOf(run)
  const { phase } = runResult
  let tone = 'info'
  let title = 'Run submitted!'
  let body = null
  let m = null // message model: title / why / todo / details / actions

  if (phase === 'submitted') {
    const copy = submittedCopy(mode, { warPoints })
    title = copy.title
    tone = mode === 'training' ? 'success' : 'info'
    body = copy.note && <p className="run-result-note">{copy.note}</p>
  } else if (phase === 'processing' || phase === 'slow') {
    m = describeProcessing({ slow: phase === 'slow' })
  } else if (phase === 'done') {
    tone = 'success'
    title = summary?.title || 'Territory updated!'
    body = (
      <p className="run-result-note">
        {(summary?.areas?.length ? summary.areas : [0]).map((a, i) => (
          <span key={i}>
            {i > 0 && ' · '}
            <AreaText value={a} />
          </span>
        ))}{' '}
        affected across {runResult.events.length} update
        {runResult.events.length === 1 ? '' : 's'}
      </p>
    )
  } else if (phase === 'failed') {
    m = describeFailed({ canRetry: canRetryScoring })
  } else if (phase === 'outcome') {
    m = runResult.model
  }

  if (m) {
    tone = m.tone
    title = m.title
    body = (
      <>
        <p className="run-result-note" data-testid="run-result-why">
          {m.why}
        </p>
        {m.todo && (
          <p className="run-result-note" data-testid="run-result-todo">
            {m.todo}
          </p>
        )}
        {phase === 'processing' && (
          <div
            className="run-result-progress"
            role="progressbar"
            aria-label="Scoring your run"
          >
            <span />
          </div>
        )}
        {m.isRolloutRejection && rollout && (
          <>
            {rollout.result?.alreadyRolledOut && (
              <p className="run-result-note is-soft">
                Looks like it&apos;s already live here - try your next run!
              </p>
            )}
            {rollout.result && !rollout.result.alreadyRolledOut && (
              <p className="run-result-note is-soft">
                Requested - thanks for letting us know!
              </p>
            )}
            {rollout.error && (
              <p className="run-result-note is-error">{rollout.error}</p>
            )}
            {!rollout.result && (
              <GameButton
                variant="neutral"
                disabled={rollout.busy}
                onClick={rollout.onRequest}
              >
                {rollout.busy ? 'Sending…' : 'Request Rollout'}
              </GameButton>
            )}
          </>
        )}
      </>
    )
  }

  const actions = m
    ? m.actions
    : phase === 'submitted' || phase === 'done'
      ? [RUN_ACTION.OK]
      : []
  const okLabel = phase === 'submitted' || phase === 'done' ? 'Nice' : 'OK'

  return (
    <GamePanel
      tone={tone}
      className="run-result-card"
      role="dialog"
      aria-live="polite"
      aria-label={title}
    >
      <TitleRibbon tone={tone}>{title}</TitleRibbon>
      <div className="gm-panel-inner has-ribbon run-result-inner">
        <CompletedRunStats run={run} />
        {body}
        <div className="run-result-actions">
          {/* Main choices side by side, OK underneath. */}
          {(actions.includes(RUN_ACTION.RETRY) ||
            actions.includes(RUN_ACTION.DISCARD) ||
            actions.includes(RUN_ACTION.SUPPORT)) && (
            <div className="run-result-row">
              {actions.includes(RUN_ACTION.RETRY) && (
                <GameButton
                  className="run-result-ok"
                  data-testid="run-result-retry"
                  onClick={onRetry}
                >
                  Try again
                </GameButton>
              )}
              {actions.includes(RUN_ACTION.SUPPORT) && (
                <GameButton
                  className="run-result-ok"
                  data-testid="run-result-support"
                  onClick={() => {
                    window.location.href = supportMailto(
                      'Run could not be scored'
                    )
                  }}
                >
                  Contact support
                </GameButton>
              )}
              {actions.includes(RUN_ACTION.DISCARD) && (
                <GameButton
                  variant="danger"
                  className="run-result-ok"
                  data-testid="run-result-discard"
                  onClick={() =>
                    confirmDiscard ? onDiscard?.() : setConfirmDiscard(true)
                  }
                >
                  {confirmDiscard ? 'Discard?' : 'Discard'}
                </GameButton>
              )}
            </div>
          )}
          {actions.includes(RUN_ACTION.OK) && (
            <GameButton
              variant="neutral"
              className="run-result-ok"
              data-testid="run-result-ok"
              onClick={onClose}
            >
              {okLabel}
            </GameButton>
          )}
        </div>
      </div>
    </GamePanel>
  )
}
