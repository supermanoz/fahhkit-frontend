/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { IconRunning } from './GameIcons'
import {
  headlineLevel,
  labelTone,
  readRunnerLabel,
  readRunnerLabels,
} from '../utils/runnerLabel'
import './RunnerLabelPill.css'

// Small chunky pill beside a player's name, showing the backend's bracket
// ("Sub 35 5K"). Display only: no tap action, no popup. Null label -> renders
// nothing (no placeholder), so the name row never shifts.
export default function RunnerLabelPill({
  player,
  isSelf = false,
  // True once the player's data has arrived. Until then nothing renders, so a
  // "No label yet" pill never flashes for someone who does have one.
  loaded = false,
}) {
  const headline = readRunnerLabel(player)
  const labels = readRunnerLabels(player)
  if (!headline && !loaded) return null
  const tone = headline
    ? labelTone(headline, headlineLevel(headline, labels))
    : 'muted'
  // Show the backend's bracket ("Sub 35 5K") instead of the label name. The
  // headline is only a label string, so pick its entry: strongest level, and
  // the longer distance on a tie (labels are sorted 5K -> Ultra).
  const headlineEntry = headline
    ? labels
        .filter((l) => l.label === headline)
        .reduce((best, l) => (!best || l.level >= best.level ? l : best), null)
    : null
  const bracket =
    headlineEntry && headlineEntry.distance !== 'ULTRA'
      ? headlineEntry.achievement
      : null
  const text = bracket || headline || (isSelf ? 'Earn a label' : 'No label yet')
  return (
    <span
      className={`runner-pill runner-pill-${tone}`}
      data-testid={headline ? 'runner-label-pill' : 'runner-empty-pill'}
    >
      <IconRunning className="runner-pill-icon" />
      <span className="runner-pill-text">{text}</span>
    </span>
  )
}
