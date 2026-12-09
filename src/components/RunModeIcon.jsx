/* eslint-disable react/prop-types -- no prop-types dependency in this project */
// The ONE place that maps a run's backend `mode` (TERRITORY_CAPTURE, CLUB_WAR,
// PVP, BOSS_FIGHT, TRAINING) to its icon + name. Run history rows, the run
// detail header and the post-run result card all render <RunModeIcon>.
// An unknown / missing mode renders nothing (never throws).
import {
  IconCrossedFlags,
  IconFlag,
  IconSkull,
  IconStopwatch,
  IconSwords,
} from './GameIcons'

const RUN_MODES = {
  TERRITORY_CAPTURE: { Icon: IconFlag, name: 'Territory Capture' },
  CLUB_WAR: { Icon: IconCrossedFlags, name: 'Club War' },
  PVP: { Icon: IconSwords, name: 'PvP' },
  BOSS_FIGHT: { Icon: IconSkull, name: 'Boss Fight' },
  TRAINING: { Icon: IconStopwatch, name: 'Training' },
}

const lookup = (mode) =>
  typeof mode === 'string' ? RUN_MODES[mode.trim().toUpperCase()] : undefined

export const runModeName = (mode) => lookup(mode)?.name ?? null

export default function RunModeIcon({
  mode,
  size = 22,
  className = '',
  style,
}) {
  const entry = lookup(mode)
  if (!entry) return null
  const { Icon, name } = entry
  return (
    <span
      className={`run-mode-icon ${className}`.trim()}
      role="img"
      aria-label={name}
      title={name}
      data-testid="run-mode-icon"
      style={{
        display: 'inline-flex',
        flex: 'none',
        fontSize: size,
        marginRight: 6,
        verticalAlign: 'middle',
        ...style,
      }}
    >
      <Icon />
    </span>
  )
}
