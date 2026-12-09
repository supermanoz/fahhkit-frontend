/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { IconRunning } from './GameIcons'
import {
  headlineLevel,
  labelTone,
  readRunnerLabel,
  readRunnerLabels,
} from '../utils/runnerLabel'
import './RunnerLabelPill.css' // --rp-* tone colours
import './RunnerLabelBadge.css'

// The player's runner label as a small chunky pill for the profile avatar's
// corner (where the level circle used to be). Display only. No label ->
// renders nothing.
export default function RunnerLabelBadge({ player }) {
  const headline = readRunnerLabel(player)
  if (!headline) return null
  const labels = readRunnerLabels(player)
  const tone = labelTone(headline, headlineLevel(headline, labels))
  // Same text the name-row pill used: the backend's bracket ("Sub 35 5K"),
  // else the headline label (Ultra has no bracket).
  const entry = labels
    .filter((l) => l.label === headline)
    .reduce((best, l) => (!best || l.level >= best.level ? l : best), null)
  const bracket = entry && entry.distance !== 'ULTRA' ? entry.achievement : null
  return (
    <span
      className={`runner-badge runner-pill-${tone}`}
      data-testid="runner-label-badge"
    >
      <IconRunning className="runner-badge-icon" />
      <span className="runner-badge-text">{bracket || headline}</span>
    </span>
  )
}
