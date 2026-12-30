/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { memo } from 'react'
import {
  formatTimeLeft,
  hasAttackTomorrow,
  hpRemainingFraction,
  isAttackedToday,
  isRaidLive,
  raidMsLeft,
} from '../../utils/raidState'
import { IconCheck, IconCrown } from '../GameIcons'
import BossPortrait from './BossPortrait'
import './raid.css'

// The main-screen entry to the boss raid: the boss's face, "BOSS RAID", the
// time left and its HP bar. After today's attack it reads "Attacked today ✓";
// a raid that is over (only ever shown to a player who fought) reads
// "Fought ✓", with a gold crown once the boss is defeated.
// GamePage decides WHETHER it shows (utils/raidState.js isChipVisible + the
// HUD priority rules); this only draws it.
function RaidChip({ raid, now, onOpen, attackedToday = false }) {
  const live = isRaidLive(raid, now)
  const left = raid.defeated
    ? 0
    : hpRemainingFraction(raid.currentScore, raid.targetScore)
  // One attack per local day: "Attacked today" (the caller knows about runs on
  // the phone; the server's attackedToday is read here).
  const attacked = live && (attackedToday || isAttackedToday(raid, now))
  const state = live ? (attacked ? 'fought' : 'live') : 'over'
  const fought = Boolean(raid.iHaveFought)
  // A gold crown marks a defeated boss the player fought. Over, it reads
  // "Fought ✓"; live, "Attacked today ✓" or the time left.
  let sub
  // "Attack used" when the raid ends before the next attack could open.
  if (attacked)
    sub = hasAttackTomorrow(raid, now) ? 'Attacked today' : 'Attack used'
  else if (!live && fought) sub = 'Fought'
  else if (live && raid.iAmRegistered === false) sub = 'Not registered'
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
        <BossPortrait boss={raid.boss} className="raid-chip-art" />
        {raid.defeated && fought && (
          <IconCrown className="raid-chip-crown" aria-hidden="true" />
        )}
      </span>
      <span className="raid-chip-body">
        <span className="raid-chip-title">BOSS RAID</span>
        <span className="raid-chip-sub">
          {sub}
          {(attacked || (!live && fought)) && (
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
