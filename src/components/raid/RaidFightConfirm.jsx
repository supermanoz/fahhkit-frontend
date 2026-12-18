/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { GameActions, GameModal } from '../../game/ui/GameModal'
import GameButton from '../ui/GameButton'

// "One attack per day. Ready?": shown at the Fight tap, once the server has
// confirmed the fight is still open. Plain and short - once the run is
// recorded it is today's hit on this boss, and they should know before the
// countdown.
export default function RaidFightConfirm({ raid, onCancel, onConfirm, busy }) {
  const boss = raid?.boss?.name || 'the boss'
  return (
    <GameModal
      open={Boolean(raid)}
      onClose={busy ? undefined : onCancel}
      tone="warning"
      title="One attack per day. Ready?"
    >
      <p className="game-end-run-summary" data-testid="raid-confirm-text">
        You get <strong>one attack per day</strong> against {boss}. Once your
        run is recorded it counts for today, and you can attack again tomorrow.
      </p>
      <p className="game-end-run-summary">
        Pace and distance make the hit. Run at {'4:00–12:00'} per km for full
        pace damage.
      </p>
      <GameActions>
        <GameButton variant="neutral" onClick={onCancel} disabled={busy}>
          Not yet
        </GameButton>
        <GameButton variant="danger" onClick={onConfirm} loading={busy}>
          Start Fight
        </GameButton>
      </GameActions>
    </GameModal>
  )
}
