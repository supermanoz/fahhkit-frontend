/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useState } from 'react'
import AreaText from './AreaText'
import { postRunModeOf, submittedCopy } from '../utils/postRun'
import {
  RUN_ACTION,
  describeFailed,
  describeProcessing,
  supportMailto,
} from '../utils/runResultMessages'
import './RunResultCard.css'
import RunReportCard, {
  BigStatPanel,
  LoopMeter,
  RunStatsBlock,
  WaitSkeleton,
} from './RunReportCard'
import { formatArea } from '../utils/formatArea'
import { meterFill } from '../utils/runReport'

// Distance / pace / time (+ the trail strip) of the finished run. Kept as the
// one name the rewards sequence imports; the look lives in RunReportCard.
export function CompletedRunStats({ run }) {
  return <RunStatsBlock run={run} />
}

const WAR_TONE_MODES = new Set(['club_war'])
const BIG_HINT = 'Circle a full block and close it.'

// The post-run result popup, for every mode. `runResult.phase`:
//   submitted   Training / PvP / Club War - one terminal state, own wording
//   processing  "Scoring your run..." with a skeleton, button disabled
//   slow        still scoring after ~45 s: run is saved, we will notify (OK)
//   outcome     a finished result from utils/runResultMessages.js:
//               runResult.model = { title, why, todo, details, actions }
//   done        Conquer territory result (area gained)
//   failed      scoring failed for good
// Every message is title + one sentence why + one sentence what to do +
// buttons. Copy comes from utils/runResultMessages.js and utils/postRun.js;
// this component only decides how it is laid out (RunReportCard).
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
  let outcome = null
  let m = null // message model: title / why / todo / details / actions

  const note = (text, extra = '', testId) => (
    <p className={`run-result-note ${extra}`} data-testid={testId}>
      {text}
    </p>
  )

  if (phase === 'submitted') {
    const copy = submittedCopy(mode, { warPoints })
    title = copy.title
    tone =
      mode === 'training' ? 'info' : WAR_TONE_MODES.has(mode) ? 'war' : 'info'
    if (mode === 'club_war' && warPoints != null) {
      outcome = (
        <BigStatPanel
          eyebrow="War points added"
          value={`+${new Intl.NumberFormat('en-US').format(Math.round(warPoints))}`}
        />
      )
    } else if (copy.note) {
      outcome = note(copy.note)
    }
  } else if (phase === 'processing' || phase === 'slow') {
    m = describeProcessing({ slow: phase === 'slow' })
  } else if (phase === 'done') {
    tone = 'success'
    title = summary?.title || 'Territory updated!'
    const areas = summary?.areas?.length ? summary.areas : [0]
    const n = runResult.events.length
    const updates = `${n} update${n === 1 ? '' : 's'}`
    // Several areas keep the sentence; one area gets the big "+X km²" panel.
    outcome = (
      <p className="run-result-note">
        {areas.map((a, i) => (
          <span key={i}>
            {i > 0 && ' · '}
            <AreaText value={a} />
          </span>
        ))}{' '}
        affected across {updates}
      </p>
    )
    if (areas.length === 1) {
      const text = formatArea(areas[0])
      const split = /^(.+?)\s+(km²)$/.exec(text)
      outcome = (
        <BigStatPanel
          eyebrow="Territory gained"
          value={split ? split[1] : text}
          unit={split ? split[2] : null}
        >
          <span className="run-result-note">across {updates}</span>
        </BigStatPanel>
      )
    }
  } else if (phase === 'failed') {
    m = describeFailed({ canRetry: canRetryScoring })
  } else if (phase === 'outcome') {
    m = runResult.model
  }

  const waiting = phase === 'processing' || phase === 'slow'
  if (m) {
    tone = waiting || phase === 'failed' ? 'wait' : m.tone
    if (phase === 'failed') tone = 'danger'
    if (m.kind === 'CHEAT_DETECTED') tone = 'danger'
    title = m.title
    const fill = m.meter
      ? meterFill(m.meter.gotSqMeters, m.meter.neededSqMeters)
      : null
    outcome = (
      <>
        {fill != null ? (
          <LoopMeter
            {...m.meter}
            hint={m.todo ? `${m.todo} ${BIG_HINT}` : BIG_HINT}
          />
        ) : (
          <>
            {note(m.why, '', 'run-result-why')}
            {m.todo && note(m.todo, '', 'run-result-todo')}
          </>
        )}
        {phase === 'processing' && <WaitSkeleton label="Scoring your run" />}
        {m.isRolloutRejection && rollout && (
          <>
            {rollout.result?.alreadyRolledOut &&
              note(
                "Looks like it's already live here - try your next run!",
                'is-soft'
              )}
            {rollout.result &&
              !rollout.result.alreadyRolledOut &&
              note('Requested - thanks for letting us know!', 'is-soft')}
            {rollout.error && note(rollout.error, 'is-error')}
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

  // Buttons: the first of Try again / OK is THE big button, the rest are
  // quiet text links (Request Rollout, Contact support, Discard).
  const buttons = []
  if (actions.includes(RUN_ACTION.RETRY))
    buttons.push({
      label: 'Try again',
      testId: 'run-result-retry',
      onClick: onRetry,
    })
  if (actions.includes(RUN_ACTION.OK))
    buttons.push({ label: okLabel, testId: 'run-result-ok', onClick: onClose })
  if (m?.isRolloutRejection && rollout && !rollout.result)
    buttons.push({
      label: rollout.busy ? 'Sending…' : 'Request Rollout',
      onClick: rollout.onRequest,
      disabled: rollout.busy,
    })
  if (actions.includes(RUN_ACTION.SUPPORT))
    buttons.push({
      label: 'Contact support',
      testId: 'run-result-support',
      onClick: () => {
        window.location.href = supportMailto('Run could not be scored')
      },
    })
  if (actions.includes(RUN_ACTION.DISCARD))
    buttons.push({
      label: confirmDiscard ? 'Discard?' : 'Discard',
      testId: 'run-result-discard',
      onClick: () => (confirmDiscard ? onDiscard?.() : setConfirmDiscard(true)),
    })

  let primary = buttons[0] ?? null
  let links = buttons.slice(1)
  // A rejection reads calmer with a neutral OK; the green button is for good news.
  if (primary && tone === 'danger' && primary.testId === 'run-result-ok')
    primary = { ...primary, variant: 'neutral' }
  if (phase === 'processing')
    primary = { label: 'Please wait', disabled: true, variant: 'neutral' }

  return (
    <RunReportCard
      tone={tone}
      title={title}
      run={run}
      outcome={outcome}
      primary={primary}
      links={links}
      className="run-result-card"
      role="dialog"
      aria-live="polite"
      aria-label={title}
    />
  )
}
