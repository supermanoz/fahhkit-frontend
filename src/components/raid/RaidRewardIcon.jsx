/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import CoinIcon from '../CoinIcon'
import heroIcon from '../../assets/ui/hero_icon.png'

// One small round icon per reward type: XP, Fahhcoin, shop item, hero.
export default function RaidRewardIcon({ kind }) {
  return (
    <span className={`raid-reward-icon is-${kind}`} aria-hidden="true">
      {kind === 'coin' && <CoinIcon size={26} />}
      {kind === 'xp' && <b>XP</b>}
      {kind === 'hero' && <img src={heroIcon} alt="" draggable={false} />}
      {kind === 'item' && (
        <svg viewBox="0 0 24 24" focusable="false">
          <path
            d="M3 9h18v4H3zM5 13h14v8H5zM12 9v12M12 9C9 9 7 7.5 8 6s4 .5 4 3c0-2.5 3-4.5 4-3s-1 3-4 3z"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </svg>
      )}
    </span>
  )
}
