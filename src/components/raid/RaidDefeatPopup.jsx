/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { GameActions, GameModal } from '../../game/ui/GameModal'
import GameButton from '../ui/GameButton'
import BossPortrait from './BossPortrait'
import RaidRewardIcon from './RaidRewardIcon'
import { useRaidRank } from '../../hooks/useRaidRank'
import { useRaidAutoRewards } from '../../hooks/useRaidRewards'
import { automaticRewards } from '../../utils/raidRewards'
import { formatDamage, formatShareOfBoss } from '../../utils/raidState'
import './raid.css'

// "Boss defeated!": shown once per raid, only to someone who fought. My damage
// (the server's number), my rank and share (the leaderboard lags a little, so
// they are asked for a few times - same as the fight's result card), and the
// rewards everyone who fought gets by themselves. When a reward choice is
// waiting, the main button leads into it.
export default function RaidDefeatPopup({ raid, onClose }) {
  const { status, me } = useRaidRank(raid.eventId, {
    expectedDamage: Number(raid.myDamage) || null,
  })
  const all = useRaidAutoRewards(raid.eventId)
  // Only damage dealt is paid: a run that scored nothing earns no reward.
  const auto =
    Number(raid.myDamage) > 0 ? automaticRewards(all, raid.myDamage) : []
  const share = formatShareOfBoss(me?.shareOfTarget)
  const choose = raid.hasPendingRewardChoice === true

  return (
    <GameModal open onClose={onClose} tone="success" title="Boss defeated!">
      <div className="raid-defeat" data-testid="raid-defeat">
        <BossPortrait
          boss={raid.boss}
          className="raid-defeat-art"
          alt={raid.boss?.name || 'Boss'}
        />
        <p className="raid-defeat-name">
          {raid.boss?.name || 'The boss'} fell!
        </p>

        <div className="raid-defeat-stats">
          <div className="raid-defeat-stat">
            <span className="raid-defeat-label">Your damage</span>
            <span
              className="raid-defeat-value"
              data-testid="raid-defeat-damage"
            >
              {formatDamage(raid.myDamage ?? 0)}
            </span>
          </div>
          <div className="raid-defeat-stat">
            <span className="raid-defeat-label">Your rank</span>
            <span className="raid-defeat-value" data-testid="raid-defeat-rank">
              {status === 'ready' ? `#${me.rank}` : '…'}
            </span>
            {status === 'ready' && me.totalParticipants > 0 && (
              <span className="raid-defeat-sub">of {me.totalParticipants}</span>
            )}
          </div>
        </div>
        {status === 'ready' && share && (
          <p className="raid-result-note" data-testid="raid-defeat-share">
            You dealt {share} of the boss
          </p>
        )}
        {status === 'unavailable' && (
          <p className="raid-result-note">
            Your rank will show on the raid screen soon.
          </p>
        )}

        {auto.length > 0 && (
          <div
            className="raid-defeat-rewards"
            data-testid="raid-defeat-rewards"
          >
            <p className="raid-defeat-label">Your rewards</p>
            <ul>
              {auto.map((r) => (
                <li
                  key={r.id}
                  className={r.locked ? 'is-locked' : ''}
                  data-testid="raid-defeat-reward"
                >
                  <RaidRewardIcon kind={r.icon} />
                  <span>{r.name}</span>
                  {r.locked && (
                    <span
                      className="raid-option-lock"
                      data-testid="raid-defeat-reward-lock"
                    >
                      {r.neededText}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        {choose && (
          <p className="raid-result-note">You have a reward to choose!</p>
        )}
      </div>
      <GameActions>
        <GameButton
          variant={choose ? 'gold' : 'primary'}
          fullWidth
          data-testid="raid-defeat-continue"
          onClick={onClose}
        >
          {choose ? 'Choose rewards' : 'Continue'}
        </GameButton>
      </GameActions>
    </GameModal>
  )
}
