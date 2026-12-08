/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { formatDuration, formatPace } from '../utils/run'
import { circleAreaSqMeters } from '../utils/captureLoop'
import './CapturePaceChip.css'

const bare = (p) => formatPace(p).replace(' /km', '')

// Realistic running paces (min/km). The backend window can be absurd
// ("1:23-18:30"), so the shown range is clamped to this.
export const MIN_SHOWN_PACE = 2.5
export const MAX_SHOWN_PACE = 15

// -> { any: true } | { lo, hi } (clamped, min/km). A window with no overlap
// with the realistic range is shown as the backend sent it.
export function shownPaceRange(fast, slow) {
  if (!Number.isFinite(fast) || !Number.isFinite(slow)) return { any: true }
  const lo = Math.max(fast, MIN_SHOWN_PACE)
  const hi = Math.min(slow, MAX_SHOWN_PACE)
  if (lo > hi) return { lo: fast, hi: slow, unrealistic: true }
  if (fast <= MIN_SHOWN_PACE && slow >= MAX_SHOWN_PACE) return { any: true }
  return { lo, hi }
}

const INVALID_WORDS = {
  LOOP_NOT_CLOSED: 'the loop doesn’t end where it started',
  AREA_TOO_SMALL: 'it encloses too little ground',
  NOT_ENOUGH_POINTS: 'it has too few GPS points',
  INVALID_GEOMETRY_AFTER_REPAIR: 'the shape crosses itself too much',
  CHEAT_DETECTED: 'the run looks too fast to be real',
}

// "AREA_TOO_SMALL" -> plain words; free text from the server is kept as is.
function plainReason(reason) {
  if (!reason) return 'it isn’t a valid loop'
  if (INVALID_WORDS[reason]) return INVALID_WORDS[reason]
  return /^[A-Z0-9_]+$/.test(reason)
    ? reason.toLowerCase().replace(/_/g, ' ')
    : reason
}

const kmText = (km) =>
  Number.isInteger(km) ? String(km) : (Math.round(km * 10) / 10).toString()

// The part of the map a loop of `km` km covers at best (a circle), in km².
const km2Text = (a) => (a >= 10 ? a.toFixed(1) : a.toFixed(2))
export function loopAreaKm2Text(km) {
  return km2Text(circleAreaSqMeters(km * 1000) / 1e6)
}

// time = pace x D, for a pace in min/km and a loop of `km` km.
const timeAt = (paceMinPerKm, km) => formatDuration(paceMinPerKm * km * 60)

const Title = () => (
  <p className="cp-title" data-testid="cp-title">
    To capture this territory
  </p>
)

// One compact row, two chips: pace and finish time.
function PaceStats({ pace: paceText, time }) {
  return (
    <div className="cp-stats">
      <span className="cp-stat" data-testid="cp-stat-pace">
        {paceText}
      </span>
      <span className="cp-stat" data-testid="cp-stat-time">
        {time}
      </span>
    </div>
  )
}

// Everything beyond the answer lives here (collapsed by default): the size
// selector, area, caveats and scores. One muted line each, no bullets.
function Details({
  pace,
  km,
  areaSqMeters = null,
  warnFast = null,
  sizes = null,
  explain = true,
}) {
  const { scoreToBeat: beat, maxPossibleScore: best } = pace
  const scores = [beat, best].every(Number.isFinite)
  if (!scores && !explain && !sizes) return null
  const area = Number.isFinite(areaSqMeters)
    ? km2Text(areaSqMeters / 1e6)
    : loopAreaKm2Text(km)
  return (
    <details className="cp-details" data-testid="cp-details">
      <summary>Details</summary>
      {sizes && <LoopChips {...sizes} />}
      {explain && (
        <p className="cp-line" data-testid="cp-area">
          Covers about {area} km² of the territory.
        </p>
      )}
      {explain && (
        <p className="cp-line" data-testid="cp-help">
          Best case with a perfectly closed loop. Real loops score a bit lower.
        </p>
      )}
      {warnFast && (
        <p className="cp-line" data-testid="cp-warn">
          Faster than {warnFast} loses points.
        </p>
      )}
      {scores && (
        <p className="cp-line" data-testid="cp-scores">
          Score to beat {Math.round(beat)} · most this loop can score{' '}
          {Math.round(best)}
        </p>
      )}
    </details>
  )
}

// Main view: title, one headline, one row of two chips. `mine` = the player's
// real loop (areaSqMeters is then its real area). `tooStrong` = no size up to
// 10 km works. `sizes` feeds the selector inside Details. OWN_PARCEL and
// unknown statuses render nothing.
export default function CapturePaceChip({
  pace,
  km,
  retryKm = null,
  whatIf = false,
  mine = false,
  areaSqMeters = null,
  tooStrong = false,
  sizes = null,
  formatTime,
}) {
  if (tooStrong) {
    return (
      <div className="cp-chip is-bad" data-testid="cp-too-strong">
        <Title />
        <strong className="cp-headline">
          Too strong to take with a loop of 10 km or less. Make a bigger loop.
        </strong>
      </div>
    )
  }
  if (!pace) return null
  const d = kmText(km)
  switch (pace.status) {
    case 'ANY_PACE':
    case 'WINDOW': {
      const r =
        pace.status === 'ANY_PACE'
          ? { any: true }
          : shownPaceRange(pace.fastestPaceMinPerKm, pace.slowestPaceMinPerKm)
      // Slowest pace a person would still run, clamped to 15:00 /km.
      const slow = Number.isFinite(pace.slowestPaceMinPerKm)
        ? Math.min(pace.slowestPaceMinPerKm, MAX_SHOWN_PACE)
        : MAX_SHOWN_PACE
      const rangeText = r.any ? null : `${bare(r.lo)}-${formatPace(r.hi)}`
      let headline
      if (mine) {
        headline = r.any
          ? 'With your loop: any pace works'
          : `With your loop: pace needed ${rangeText}`
      } else {
        headline = `Run a loop of at least ${d} km`
      }
      return (
        <div className="cp-chip is-good" data-testid="cp-good">
          <Title />
          <strong className="cp-headline" data-testid="cp-advice">
            {headline}
          </strong>
          {r.any ? (
            <PaceStats
              pace={`${formatPace(slow)} max`}
              time={`${timeAt(slow, km)} max`}
            />
          ) : (
            <PaceStats
              pace={rangeText}
              time={`${timeAt(r.lo, km)}-${timeAt(r.hi, km)}`}
            />
          )}
          <Details
            pace={pace}
            km={km}
            areaSqMeters={mine ? areaSqMeters : null}
            warnFast={r.any ? null : bare(r.lo)}
            sizes={sizes}
          />
        </div>
      )
    }
    case 'IMPOSSIBLE':
      return (
        <div className="cp-chip is-bad" data-testid="cp-impossible">
          <Title />
          <strong className="cp-headline">
            {mine ? 'Your loop' : `A ${d} km loop`} can’t take this.{' '}
            {retryKm ? `Try ${kmText(retryKm)} km.` : 'Try a bigger one.'}
          </strong>
          <Details pace={pace} km={km} sizes={sizes} explain={false} />
        </div>
      )
    case 'SHIELDED': {
      const t = pace.shieldedUntil ? new Date(pace.shieldedUntil) : null
      const label =
        t && !Number.isNaN(t.getTime())
          ? (formatTime ?? ((x) => x.toLocaleString()))(t)
          : null
      return (
        <div className="cp-chip is-shield" data-testid="cp-shielded">
          <Title />
          <strong className="cp-headline">
            Shielded{label ? ` until ${label}` : ''}
          </strong>
        </div>
      )
    }
    case 'INVALID_LOOP':
      if (whatIf) return null
      return (
        <div className="cp-chip is-bad" data-testid="cp-invalid">
          <Title />
          <strong className="cp-headline">
            This loop wouldn’t count: {plainReason(pace.invalidReason)}
          </strong>
        </div>
      )
    default:
      return null
  }
}

// Segmented size chips in one row: "3 · 5 · 10 km" (and "My loop").
export function LoopChips({ chips, chip, onSelect }) {
  const sizes = chips.filter((c) => c !== 'mine')
  const btn = (c, label) => (
    <button
      key={c}
      type="button"
      className={`cp-pick${c === chip ? ' is-on' : ''}`}
      aria-pressed={c === chip}
      aria-label={c === 'mine' ? 'My loop' : `${c} km`}
      data-testid={`cp-pick-${c}`}
      onClick={() => onSelect(c)}
    >
      {label}
    </button>
  )
  return (
    <div className="cp-chips" role="group" aria-label="Loop size">
      {chips.includes('mine') && btn('mine', 'My loop')}
      <span className="cp-seg">
        {sizes.map((c) => btn(c, c))}
        <span className="cp-unit">km</span>
      </span>
    </div>
  )
}
