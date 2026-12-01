/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { playerIdOf } from '../avatarBorders/getBorderFromPayload'
import MedalSprite from './MedalSprite'
import { useFirstMedal } from './medalStore'
import './medals.css'

// Small static poster next to a name in lists (never animated).
export default function MedalMini({ player, size = 16 }) {
  const medal = useFirstMedal(playerIdOf(player), player)
  if (!medal) return null
  return (
    <span className="lb-medal-mini">
      <MedalSprite medal={medal} size={size} animated={false} />
    </span>
  )
}
