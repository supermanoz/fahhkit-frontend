/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { GameActions, GameModal } from '../../game/ui/GameModal'
import GameButton from '../ui/GameButton'
import AreaText from '../AreaText'
import CoinAmount from '../CoinAmount'
import MedalSprite from '../../medals/MedalSprite'
import { formatRank } from '../../utils/leaderboardPaging'
import { describeRewards } from '../../utils/seasonResult'
import './season.css'

// One-time "Season N ended" popup (hooks/useSeasonResultPopup.js): my rank,
// area, club rank, rewards (Fahhcoin, medal), a trophy badge when granted.
// "See winners" closes it and opens the winners ranking.
export default function SeasonResultPopup({ result, onClose, onSeeWinners }) {
  const rewards = describeRewards(result.rewards)
  const hasRank = result.myRank != null
  return (
    <GameModal
      open
      onClose={onClose}
      tone="success"
      title={`Season ${result.seasonNumber} ended`}
    >
      <div className="sw-result" data-testid="season-result">
        <div className="sw-result-stats">
          <div className="sw-result-stat">
            <span className="sw-result-label">Your rank</span>
            <span className="sw-result-value" data-testid="sw-my-rank">
              {hasRank ? `#${formatRank(result.myRank)}` : '—'}
            </span>
          </div>
          <div className="sw-result-stat">
            <span className="sw-result-label">Area</span>
            <span className="sw-result-value" data-testid="sw-my-area">
              {result.myAreaSqMeters != null ? (
                <AreaText value={result.myAreaSqMeters} />
              ) : (
                '—'
              )}
            </span>
          </div>
          {result.myClubRank != null && (
            <div className="sw-result-stat">
              <span className="sw-result-label">Club rank</span>
              <span className="sw-result-value" data-testid="sw-my-club-rank">
                #{formatRank(result.myClubRank)}
              </span>
            </div>
          )}
        </div>

        {(rewards.length > 0 || result.trophyGranted) && (
          <ul className="sw-rewards" aria-label="Rewards">
            {rewards.map((r, i) => (
              <li
                key={i}
                className="sw-reward"
                data-testid={`sw-reward-${r.kind}`}
              >
                {r.kind === 'coin' ? (
                  <>
                    <CoinAmount plain value={r.amount} />
                    <span>Fahhcoin</span>
                  </>
                ) : r.kind === 'medal' ? (
                  <>
                    <MedalSprite medal={{ name: r.name }} size={44} />
                    <span>{r.name}</span>
                  </>
                ) : (
                  <span>{r.amount ? `${r.amount} × ${r.name}` : r.name}</span>
                )}
              </li>
            ))}
            {result.trophyGranted && (
              <li className="sw-reward" data-testid="sw-trophy">
                <MedalSprite
                  medal={{
                    name: `Season ${result.seasonNumber} Trophy`,
                    seasonAwardRank: 0,
                  }}
                  size={44}
                />
                <span>Season trophy</span>
              </li>
            )}
          </ul>
        )}

        <GameActions>
          <GameButton variant="gold" fullWidth onClick={onSeeWinners}>
            See winners
          </GameButton>
        </GameActions>
      </div>
    </GameModal>
  )
}
