/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import GameButton from './ui/GameButton'
import { IconLock, IconTrash, IconUsers } from './GameIcons'
import { RoutePills } from './RoutePopup'
import { isRouteShared } from '../utils/savedRoutes'

// One row of Me > My Routes: name, distance + visibility pills, and Share /
// Delete side by side (equal columns, so nothing overflows on small phones).
export default function RouteListRow({
  route,
  clubName,
  opening,
  shareBusy,
  deleteBusy,
  onOpen,
  onToggleShare,
  onDelete,
}) {
  const shared = isRouteShared(route)
  return (
    <li className="rp-row" data-testid="route-row">
      <button
        type="button"
        className="rp-row-view"
        onClick={onOpen}
        disabled={opening}
      >
        <span className="rp-row-name">{route.name}</span>
      </button>
      <RoutePills route={route} fallbackClubName={clubName} />
      <div className="rp-row-actions">
        <GameButton
          variant="neutral"
          size="compact"
          sound
          icon={shared ? <IconLock /> : <IconUsers />}
          loading={shareBusy}
          disabled={deleteBusy}
          onClick={onToggleShare}
        >
          {shared ? 'Unshare' : 'Share'}
        </GameButton>
        <GameButton
          variant="danger"
          size="compact"
          sound
          icon={<IconTrash />}
          disabled={shareBusy || deleteBusy}
          onClick={onDelete}
        >
          Delete
        </GameButton>
      </div>
    </li>
  )
}
