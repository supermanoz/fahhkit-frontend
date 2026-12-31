/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { GameActions, GameModal } from '../../game/ui/GameModal'
import GameButton from '../ui/GameButton'
import { hasAttackTomorrow } from '../../utils/raidState'

// "One attack per day. Ready?": shown at the Fight tap, once the server has
// confirmed the fight is still open. Plain and short - once the run is
// recorded it is today's hit on this boss, and they should know before the
// countdown.
export default function RaidFightConfirm({
  raid,
  onCancel,
  onConfirm,
  busy,
  now = Date.now(),
}) {
  const boss = raid?.boss?.name || 'the boss'
  // The raid ends before tomorrow's attack would open: this is the last one.
  const last = Boolean(raid) && !hasAttackTomorrow(raid, now)
  return (
    <GameModal
      open={Boolean(raid)}
      onClose={busy ? undefined : onCancel}
      tone="warning"
      title="One attack per day. Ready?"
    >
      <p className="game-end-run-summary" data-testid="raid-confirm-text">
        You get <strong>one attack per day</strong> against {boss}.{' '}
        {last ? (
          <>
            Once your run is recorded it counts for today.{' '}
            <strong>
              The raid ends before tomorrow, so this is your last attack.
            </strong>
          </>
        ) : (
          'Once your run is recorded it counts for today, and you can attack again tomorrow.'
        )}
      </p>
      <p className="game-end-run-summary">
        Faster pace and more distance hit harder. Slower than {'12:00'} per km
        adds no pace damage.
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
