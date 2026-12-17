/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { memo } from 'react'
import {
  formatTimeLeft,
  hpRemainingFraction,
  isRaidLive,
  raidMsLeft,
} from '../../utils/raidState'
import { IconCheck, IconCrown } from '../GameIcons'
import BossArt from './BossArt'
import './raid.css'

// The main-screen entry to the boss raid: the boss's face, "BOSS RAID", the
// time left and its HP bar. A raid that is over (only ever shown to a player
// who fought) reads "Fought ✓", with a gold crown once the boss is defeated.
// GamePage decides WHETHER it shows (utils/raidState.js isChipVisible + the
// HUD priority rules); this only draws it.
function RaidChip({ raid, now, onOpen }) {
  const live = isRaidLive(raid, now)
  const left = hpRemainingFraction(raid.currentScore, raid.targetScore)
  const state = live ? (raid.iHaveFought ? 'fought' : 'live') : 'over'
  const fought = Boolean(raid.iHaveFought)
  // After the fight the chip says "Fought ✓" (live or over); a gold crown
  // marks a defeated boss. Before it: the time left.
  let sub
  if (fought) sub = 'Fought'
  else if (live) sub = `Ends in ${formatTimeLeft(raidMsLeft(raid, now))}`
  else sub = raid.defeated ? 'Boss defeated' : 'Raid over'
  return (
    <button
      type="button"
      className={`raid-chip is-${state}${raid.defeated ? ' is-defeated' : ''}`}
      onClick={onOpen}
      aria-label={`Boss raid, ${raid.boss?.name || 'boss'}. ${sub}. Open`}
      data-testid="raid-chip"
    >
      <span className="raid-chip-face">
        <BossArt boss={raid.boss} className="raid-chip-art" />
        {raid.defeated && fought && (
          <IconCrown className="raid-chip-crown" aria-hidden="true" />
        )}
      </span>
      <span className="raid-chip-body">
        <span className="raid-chip-title">BOSS RAID</span>
        <span className="raid-chip-sub">
          {sub}
          {fought && (
            <IconCheck className="raid-chip-check" aria-hidden="true" />
          )}
        </span>
        <span className="raid-chip-bar" aria-hidden="true">
          <span
            className="raid-chip-fill"
            style={{ transform: `scaleX(${left})` }}
          />
        </span>
      </span>
    </button>
  )
}

export default memo(RaidChip)
