/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useEffect, useState } from 'react'
import { formatPace } from '../utils/run'
import { outlineLengthMeters } from '../utils/outlineLength'
import { formatShieldExpiry } from '../utils/shield'
import './CapturePaceChip.css'

const bare = (p) => formatPace(p).replace(' /km', '')

// h:mm:ss, always with the hour ("0:25:50").
function formatHms(totalSeconds) {
  const s = Math.max(0, Math.round(totalSeconds || 0))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const pad = (n) => String(n).padStart(2, '0')
  return `${h}:${pad(m)}:${pad(s % 60)}`
}

const kmText = (km) => (Math.round(km * 10) / 10).toFixed(1)

const Title = () => (
  <p className="cp-title" data-testid="cp-title">
    To capture this territory
  </p>
)

// Counts down to `untilMs` once a second; calls onExpire once at zero.
function ShieldCountdown({ untilMs, onExpire }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    setNow(Date.now())
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [untilMs])
  const left = untilMs - now
  useEffect(() => {
    if (left <= 0) onExpire?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fire on the 0 crossing only
  }, [left <= 0])
  if (left <= 0) return null
  return (
    <span className="cp-line" data-testid="cp-countdown">
      {formatHms(left / 1000)} left
    </span>
  )
}

export function CapturePaceSkeleton() {
  return (
    <div
      className="cp-chip"
      data-testid="cp-loading"
      aria-busy="true"
      aria-label="Loading pace info"
    >
      <span className="tp-skel cp-skel-line" />
      <span className="tp-skel cp-skel-head" />
      <span className="tp-skel cp-skel-line" />
    </div>
  )
}

export function CapturePaceError({ onRetry }) {
  return (
    <div className="cp-chip is-quiet" data-testid="cp-error">
      <p className="cp-line">Pace info unavailable</p>
      <button
        type="button"
        className="cp-retry"
        data-testid="cp-retry"
        onClick={onRetry}
      >
        Retry
      </button>
    </div>
  )
}

// IMPOSSIBLE: the same-size loop can't win. `bigger` is the hook's search for
// a bigger loop (undefined = not looked up / failed: plain message).
function Impossible({ bigger }) {
  if (bigger?.kind === 'window' || bigger?.kind === 'any') {
    const pct = Math.round((bigger.factor - 1) * 100)
    const any = bigger.kind === 'any'
    return (
      <div className="cp-chip is-good" data-testid="cp-bigger">
        <Title />
        <strong className="cp-headline" data-testid="cp-advice">
          Run a bigger loop: about {kmText(bigger.km)} km
        </strong>
        <p className="cp-line" data-testid="cp-bigger-pace">
          {any
            ? 'at any pace'
            : `at ${bare(bigger.fastest)} to ${bare(bigger.slowest)} /km`}
        </p>
        {!any && (
          <div className="cp-stats">
            <span className="cp-stat" data-testid="cp-stat-time">
              {formatHms(bigger.fastest * bigger.km * 60)}-
              {formatHms(bigger.slowest * bigger.km * 60)}
            </span>
          </div>
        )}
        <p className="cp-line" data-testid="cp-bigger-note">
          A loop about {pct}% bigger than this territory, covering it.
        </p>
      </div>
    )
  }
  if (bigger?.kind === 'none') {
    return (
      <div className="cp-chip is-bad" data-testid="cp-hard">
        <Title />
        <strong className="cp-headline">Very hard to capture.</strong>
        <p className="cp-line">Even a much bigger loop can’t beat it yet.</p>
      </div>
    )
  }
  return (
    <div className="cp-chip is-bad" data-testid="cp-impossible">
      <Title />
      <strong className="cp-headline">Same-size loop can’t beat this</strong>
      <p className="cp-line" data-testid="cp-impossible-hint">
        Run a bigger loop that covers it, or wait until its score drops.
      </p>
    </div>
  )
}

// `pace` = the pace-to-beat answer. `outline` = the parcel's outer ring
// ([{lat,lng}]) when the client has it: it gives an estimated loop length.
// `onExpire` is called when a shield countdown reaches zero (refetch).
export default function CapturePaceChip({ pace, outline = null, onExpire }) {
  if (!pace) return null
  switch (pace.status) {
    case 'WINDOW': {
      const fast = pace.fastestPaceMinPerKm
      const slow = pace.slowestPaceMinPerKm
      const meters = outlineLengthMeters(outline)
      const km = meters ? meters / 1000 : null
      return (
        <div className="cp-chip is-good" data-testid="cp-good">
          <Title />
          <strong className="cp-headline" data-testid="cp-advice">
            Run at {bare(fast)} to {bare(slow)} /km
          </strong>
          <div className="cp-stats">
            <span className="cp-stat" data-testid="cp-stat-pace">
              {bare(fast)}-{formatPace(slow)}
            </span>
          </div>
          {km != null && (
            <p className="cp-line" data-testid="cp-estimate">
              Estimate: about {kmText(km)} km, {formatHms(fast * km * 60)}-
              {formatHms(slow * km * 60)}
            </p>
          )}
        </div>
      )
    }
    case 'ANY_PACE':
      return (
        <div className="cp-chip is-good" data-testid="cp-any">
          <Title />
          <strong className="cp-headline">
            Any pace captures this territory
          </strong>
        </div>
      )
    case 'IMPOSSIBLE':
      return <Impossible bigger={pace.bigger} />
    case 'OWN_PARCEL':
      return (
        <div className="cp-chip is-good" data-testid="cp-own">
          <strong className="cp-headline">This is your territory</strong>
        </div>
      )
    case 'SHIELDED': {
      const ms = pace.shieldedUntil ? Date.parse(pace.shieldedUntil) : NaN
      const ok = Number.isFinite(ms)
      return (
        <div className="cp-chip is-shield" data-testid="cp-shielded">
          <Title />
          <strong className="cp-headline">
            Shielded{ok ? ` until ${formatShieldExpiry(ms)}` : ''}
          </strong>
          {ok && <ShieldCountdown untilMs={ms} onExpire={onExpire} />}
        </div>
      )
    }
    default:
      return null
  }
}
