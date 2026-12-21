/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { memo } from 'react'
import { GameActions, GameModal } from '../../game/ui/GameModal'
import GameButton from '../ui/GameButton'
import { IconLock } from '../GameIcons'
import { describeRaidCall, raidDebugOn, useRaidDebug } from './raidDebug' // TEMP debug
import './raid.css'

// "Boss Raid · Coming soon": shown in the raid chip's own slot while the
// server has CONFIRMED there is no raid (an empty /v1/raid/latest answer) -
// never on an error, offline or before the first answer. GamePage decides
// WHETHER it shows (utils/raidState.js raidComingSoonVisible + the same HUD
// rules as the live chip); this only draws it. The portrait is a locked
// silhouette drawn here (inline SVG + CSS): no image request, no timer.
export const COMING_SOON_COPY = Object.freeze({
  title: 'Boss Raid',
  body: 'A giant boss is on its way. Run together with everyone to bring it down. Stay tuned!',
})

function Silhouette() {
  return (
    <svg
      className="raid-chip-art raid-soon-art"
      viewBox="0 0 200 200"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M50 78 L44 26 L84 56 Q100 50 116 56 L156 26 L150 78 Q166 100 156 134 Q146 168 100 176 Q54 168 44 134 Q34 100 50 78 Z"
        fill="#5a5072"
      />
      <circle cx="78" cy="108" r="9" fill="#9a90b4" />
      <circle cx="122" cy="108" r="9" fill="#9a90b4" />
    </svg>
  )
}

function RaidComingSoonChip({ onOpen }) {
  return (
    <button
      type="button"
      className="raid-chip is-soon"
      onClick={onOpen}
      aria-label="Boss raid. Coming soon. Open"
      data-testid="raid-soon-chip"
    >
      <span className="raid-chip-face">
        <Silhouette />
        {/* The lock sits centered over the silhouette, fully inside the circle:
            an ink layer under a white one makes the thin outline. */}
        <IconLock className="raid-soon-lock raid-soon-lock-ink" />
        <IconLock className="raid-soon-lock raid-soon-lock-white" />
      </span>
      <span className="raid-chip-body">
        <span className="raid-chip-title">BOSS RAID</span>
        <span className="raid-chip-sub">Coming soon</span>
        {/* No HP bar (an empty one reads as a dead boss). An invisible spacer
            of the same size keeps the chip as tall as the live one, so
            nothing jumps when a raid goes live. */}
        <span className="raid-chip-bar raid-soon-spacer" aria-hidden="true" />
      </span>
    </button>
  )
}

function RaidComingSoonDialog({ open, onClose }) {
  const dbg = useRaidDebug()
  return (
    <GameModal open={open} onClose={onClose} title={COMING_SOON_COPY.title}>
      <p className="raid-soon-text" data-testid="raid-soon-text">
        {COMING_SOON_COPY.body}
      </p>
      {raidDebugOn() && (
        <p className="raid-soon-debug" data-testid="raid-soon-debug">
          {describeRaidCall(dbg)}
        </p>
      )}
      <GameActions>
        <GameButton
          variant="neutral"
          data-testid="raid-soon-close"
          onClick={onClose}
        >
          Close
        </GameButton>
      </GameActions>
    </GameModal>
  )
}

export const RaidSoonChip = memo(RaidComingSoonChip)
export const RaidSoonDialog = memo(RaidComingSoonDialog)
