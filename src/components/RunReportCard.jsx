/* eslint-disable react/prop-types -- no prop-types dependency in this project */
// THE post-run card: one layout for every popup that reports a run. Only the
// tone (colour + coin icon), the mode chip, the outcome panel and the buttons
// change. Stats are the same everywhere (RunStatsBlock) and a stat the run
// did not measure is hidden, never shown empty.
//
//   <RunReportCard tone title icon run outcome primary links />
//
// Pure presentation: copy and logic stay with the callers
// (RunResultCard, utils/postRun.js, utils/runResultMessages.js).
import { StatChip, StatRow } from '../game/ui/GameModal'
import { isSeasonActive } from '../theme/season'
import { SnowDrift } from '../theme/seasonArt'
import {
  IconBolt,
  IconClock,
  IconFlag,
  IconRunning,
  IconStopwatch,
  IconSwords,
} from './GameIcons'
import GameButton from './ui/GameButton'
import RunModeIcon, { runModeName } from './RunModeIcon'
import {
  formatDistance,
  formatDuration,
  formatPace,
  splitUnit,
} from '../utils/run'
import { formatArea } from '../utils/formatArea'
import {
  TONES,
  meterFill,
  modeChipLabel,
  toneKey,
  trailStats,
} from '../utils/runReport'
import './RunReportCard.css'

// ---- small inline icons (same 24px grid / stroke as GameIcons) ------------
function Svg({ children, ...p }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...p}
    >
      {children}
    </svg>
  )
}
const IconRetry = () => (
  <Svg>
    <path d="M20 12a8 8 0 1 1-2.6-5.9" />
    <path d="M20 4v5h-5" />
  </Svg>
)
const IconBan = () => (
  <Svg>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M6 6l12 12" />
  </Svg>
)
const IconSpinner = () => (
  <Svg>
    <path d="M12 3.5a8.5 8.5 0 1 0 8.5 8.5" />
  </Svg>
)
const IconBulb = () => (
  <Svg strokeWidth="2.2">
    <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z" />
  </Svg>
)
const IconSteps = () => (
  <Svg strokeWidth="0" fill="currentColor">
    <ellipse cx="8" cy="15" rx="2.6" ry="3.6" />
    <ellipse cx="16" cy="9" rx="2.6" ry="3.6" />
  </Svg>
)
const IconUp = () => (
  <Svg strokeWidth="0" fill="currentColor">
    <path d="M2 18 9 6l4 6 3-4 6 10z" />
  </Svg>
)
const IconDown = () => (
  <Svg strokeWidth="0" fill="currentColor">
    <path d="M4 5h16l-8 14z" />
  </Svg>
)
const TRAIL_ICON = {
  steps: <IconSteps />,
  gain: <IconUp />,
  loss: <IconDown />,
}

// Default coin icon for each tone (callers may pass their own).
const TONE_ICON = {
  warning: <IconRetry />,
  success: <IconFlag />,
  info: <IconStopwatch />,
  war: <IconSwords />,
  danger: <IconBan />,
  wait: <IconSpinner />,
}

const toneVars = (tone) => {
  const t = TONES[toneKey(tone)]
  return { '--rrc-main': t.main, '--rrc-dark': t.dark, '--rrc-tint': t.tint }
}

// ---- stats ---------------------------------------------------------------
// Distance / Pace / Time as tiles, then the trail strip. `compact` is the
// quiet one-row version for list rows (history).
export function RunStatsBlock({ run, compact = false, className = '' }) {
  if (!run) return null
  const distance = splitUnit(formatDistance(run.distance))
  const pace = splitUnit(formatPace(run.avgPace))
  const trail = trailStats(run)

  if (compact) {
    const cells = [
      {
        key: 'distance',
        label: 'Distance',
        value: formatDistance(run.distance),
        icon: runModeName(run.mode) ? <RunModeIcon mode={run.mode} /> : null,
      },
      {
        key: 'duration',
        label: 'Duration',
        value: formatDuration(run.duration),
      },
      { key: 'pace', label: 'Pace', value: formatPace(run.avgPace) },
      ...trail,
    ]
    return (
      <dl
        className={`rrc-compact ${className}`}
        data-testid="run-stats-compact"
      >
        {cells.map((c) => (
          <div key={c.key}>
            <dt>{c.label}</dt>
            <dd>
              {c.icon}
              {c.value}
            </dd>
          </div>
        ))}
      </dl>
    )
  }

  const disc = (tone, icon) => (
    <span className={`rrc-disc is-${tone}`}>{icon}</span>
  )
  return (
    <div className={`rrc-stats ${className}`}>
      <StatRow className="rrc-tiles">
        <StatChip
          className="rrc-tile"
          icon={disc('purple', <IconRunning />)}
          value={distance.value}
          unit={distance.unit}
          label="Distance"
        />
        <StatChip
          className="rrc-tile"
          icon={disc('orange', <IconBolt />)}
          value={pace.value}
          unit={pace.unit}
          label="Pace"
        />
        <StatChip
          className="rrc-tile"
          icon={disc('blue', <IconClock />)}
          value={formatDuration(run.duration)}
          label="Time"
        />
      </StatRow>
      {trail.length > 0 && (
        <div className="rrc-trail" data-testid="run-trail">
          {trail.map((c) => (
            <div
              key={c.key}
              className="rrc-trail-cell"
              data-testid={`run-stat-${c.key}`}
            >
              <span className={`rrc-trail-icon is-${c.key}`}>
                {TRAIL_ICON[c.key]}
              </span>
              <span className="rrc-trail-value">{c.value}</span>
              <span className="rrc-trail-label">{c.label}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ---- outcome panels (content for the `outcome` slot) ----------------------
const splitArea = (m2) => {
  const m = /^(.+?)\s+(km²)$/.exec(formatArea(m2))
  return m ? { value: m[1], unit: m[2] } : { value: formatArea(m2), unit: null }
}

function Big({ value, unit }) {
  return (
    <span className="rrc-big">
      {value}
      {unit && <small>{unit}</small>}
    </span>
  )
}

// "Your loop X" vs "Needed Y", a fill bar and one hint line. `gotSqMeters` /
// `neededSqMeters` are real numbers; null -> the caller shows its sentence.
export function LoopMeter({ gotSqMeters, neededSqMeters, hint }) {
  const fill = meterFill(gotSqMeters, neededSqMeters)
  if (fill == null) return null
  const got = splitArea(gotSqMeters)
  const need = splitArea(neededSqMeters)
  return (
    <div className="rrc-meter" data-testid="loop-meter">
      <div className="rrc-meter-row">
        <div>
          <span className="rrc-eyebrow">Your loop</span>
          <Big {...got} />
        </div>
        <div className="is-needed">
          <span className="rrc-eyebrow">Needed</span>
          <Big {...need} />
        </div>
      </div>
      <div
        className="rrc-meter-track"
        role="progressbar"
        aria-label="Loop size compared to the size needed"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(fill * 100)}
      >
        <span
          className="rrc-meter-fill"
          data-fill={fill.toFixed(3)}
          style={{ transform: `scaleX(${fill})` }}
        />
        <span className="rrc-meter-flag">
          <IconFlag />
        </span>
      </div>
      {hint && (
        <p className="rrc-hint">
          <span className="rrc-hint-icon">
            <IconBulb />
          </span>
          {hint}
        </p>
      )}
    </div>
  )
}

// "Territory gained / +0.84 km² / across 2 updates"
export function BigStatPanel({ eyebrow, value, unit, children }) {
  return (
    <div className="rrc-bigstat">
      <span className="rrc-eyebrow">{eyebrow}</span>
      <span className="rrc-bigstat-value">
        {value}
        {unit && <small>{unit}</small>}
      </span>
      {children}
    </div>
  )
}

export function WaitSkeleton({ label }) {
  return (
    <div
      className="rrc-skeleton"
      role="progressbar"
      aria-label={label}
      aria-busy="true"
    >
      <span />
      <span />
    </div>
  )
}

// ---- the card ------------------------------------------------------------
// primary: { label, onClick, disabled?, variant?, testId? }  (one big button)
// links:   [{ label, onClick, testId? }]                      (quiet text links)
export default function RunReportCard({
  tone = 'info',
  title,
  icon,
  run = null,
  mode = undefined,
  outcome = null,
  primary = null,
  links = [],
  className = '',
  children,
  ...rest
}) {
  const key = toneKey(tone)
  const chip = mode === null ? null : (mode ?? modeChipLabel(run))
  return (
    <div
      className={`run-report-card ${className}`}
      data-tone={key}
      style={toneVars(key)}
      {...rest}
    >
      <div className="rrc-ribbon">
        {isSeasonActive() && <SnowDrift />}
        <span className="rrc-coin" aria-hidden="true">
          {icon ?? TONE_ICON[key]}
        </span>
        <h2 className="rrc-title">{title}</h2>
      </div>
      <div className="rrc-body">
        {chip && <span className="rrc-chip">{chip}</span>}
        <RunStatsBlock run={run} />
        {outcome && <div className="rrc-outcome">{outcome}</div>}
        {children}
        {(primary || links.length > 0) && (
          <div className="rrc-actions">
            {primary && (
              <GameButton
                variant={primary.variant || 'primary'}
                size="lg"
                fullWidth
                className="rrc-primary run-result-ok"
                data-testid={primary.testId}
                disabled={primary.disabled}
                onClick={primary.onClick}
              >
                {primary.label}
              </GameButton>
            )}
            {links.length > 0 && (
              <div className="rrc-links">
                {links.map((l) => (
                  <button
                    key={l.label}
                    type="button"
                    className="rrc-link"
                    data-testid={l.testId}
                    disabled={l.disabled}
                    onClick={l.onClick}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
