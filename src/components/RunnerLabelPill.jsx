/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { IconClock, IconLock, IconRunning } from './GameIcons'
import {
  BRACKET_RANGE,
  DISTANCE_NAMES,
  achievementText,
  headlineLevel,
  labelTone,
  readRunnerLabel,
  readRunnerLabels,
} from '../utils/runnerLabel'
import './RunnerLabelPill.css'

// Small chunky pill beside a player's name. Null label -> renders nothing
// (no placeholder), so the name row never shifts. Tap opens the label sheet.
export default function RunnerLabelPill({
  player,
  isSelf = false,
  // True once the player's data has arrived. Until then nothing renders, so a
  // "No label yet" pill never flashes for someone who does have one.
  loaded = false,
}) {
  const [open, setOpen] = useState(false)
  const headline = readRunnerLabel(player)
  const labels = readRunnerLabels(player)
  if (!headline && !loaded) return null
  const tone = headline
    ? labelTone(headline, headlineLevel(headline, labels))
    : 'muted'
  const text = headline || (isSelf ? 'Earn a label' : 'No label yet')
  return (
    <>
      <button
        type="button"
        className={`runner-pill runner-pill-${tone}`}
        data-testid={headline ? 'runner-label-pill' : 'runner-empty-pill'}
        aria-label={`${text} - how runner labels work`}
        onClick={() => setOpen(true)}
      >
        <IconRunning className="runner-pill-icon" />
        <span className="runner-pill-text">{text}</span>
      </button>
      {open && (
        <RunnerLabelSheet
          labels={labels}
          headline={headline}
          isSelf={isSelf}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  )
}

export function RunnerLabelSheet({ labels, headline, isSelf, onClose }) {
  const byDistance = new Map(labels.map((l) => [l.distance, l]))
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])
  // Portalled to <body> so the profile card's overflow/transform can't clip it.
  return createPortal(
    <div
      className="runner-sheet-scrim"
      role="presentation"
      data-testid="runner-sheet-scrim"
      onClick={onClose}
    >
      <div
        className="runner-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="runner-sheet-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="runner-sheet-head">
          <h2 id="runner-sheet-title" className="runner-sheet-title">
            Runner labels
          </h2>
          <button
            type="button"
            className="runner-sheet-close"
            aria-label="Close"
            onClick={onClose}
            autoFocus
          >
            ✕
          </button>
        </header>
        <div className="runner-sheet-scroll">
          <ul className="runner-sheet-list">
            {Object.entries(DISTANCE_NAMES).map(([key, name]) => {
              const hit = byDistance.get(key)
              const tone = hit ? labelTone(hit.label, hit.level) : 'muted'
              return (
                <li
                  key={key}
                  className={`runner-sheet-row${hit ? '' : ' is-empty'}`}
                >
                  <span className={`runner-sheet-dist runner-pill-${tone}`}>
                    {name}
                  </span>
                  <span className="runner-sheet-label">
                    {hit
                      ? achievementText(hit.achievement) || hit.label
                      : 'Not earned yet'}
                  </span>
                  {!hit && <IconLock className="runner-sheet-lock" />}
                </li>
              )
            })}
          </ul>
          <p className="runner-sheet-hint">
            <IconClock className="runner-sheet-hint-icon" />
            <span>Earned from verified runs in the last 90 days</span>
          </p>
          <p className="runner-sheet-how">
            Your fastest verified run at each distance earns a label. Faster
            times earn higher labels, from {BRACKET_RANGE}.
          </p>
          {isSelf && !headline && (
            <p className="runner-sheet-hint runner-sheet-hint-goal">
              <IconRunning className="runner-sheet-hint-icon" />
              <span>Run a 5K under 40 min to earn Beginner</span>
            </p>
          )}
        </div>
      </div>
    </div>,
    document.body
  )
}
