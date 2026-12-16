/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { GameActions, GameModal } from '../../game/ui/GameModal'
import GameButton from '../ui/GameButton'
import { REJECTED_DISCARD_COPY } from '../../utils/raidFight'

// The way out for a boss-fight run the server refused for good (see
// utils/raidFight.js). Plain words: nothing was spent.
export default function RaidRejectedDiscardConfirm({
  open,
  onCancel,
  onConfirm,
}) {
  return (
    <GameModal
      open={open}
      onClose={onCancel}
      tone="warning"
      title={REJECTED_DISCARD_COPY.title}
    >
      <p
        className="game-end-run-summary"
        data-testid="raid-rejected-discard-text"
      >
        {REJECTED_DISCARD_COPY.body}
      </p>
      <GameActions>
        <GameButton variant="neutral" onClick={onCancel}>
          Keep it
        </GameButton>
        <GameButton
          variant="danger"
          data-testid="raid-rejected-discard-confirm"
          onClick={onConfirm}
        >
          Discard run
        </GameButton>
      </GameActions>
    </GameModal>
  )
}
