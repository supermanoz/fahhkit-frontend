/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { motion, useReducedMotion } from 'framer-motion'
import GameButton from './ui/GameButton'
import {
  IconClose,
  IconLock,
  IconMap,
  IconRunning,
  IconTrash,
  IconUsers,
} from './GameIcons'
import {
  isRouteShared,
  routeDistanceLabel,
  routeVisibilityLabel,
} from '../utils/savedRoutes'
import { getRoleDisplayName } from '../utils/playerName'
import './ShieldSheet.css' // the shared .ss-badge pill
import './RoutePopup.css'

// Pills shared by the popup and the Me list: distance + visibility.
export function RoutePills({ route, fallbackClubName }) {
  const shared = isRouteShared(route)
  return (
    <div className="rp-pills">
      <span className="ss-badge" data-testid="rp-distance">
        <IconMap />
        {routeDistanceLabel(route)}
      </span>
      <span
        className={`ss-badge rp-pill-vis${shared ? ' is-club' : ''}`}
        data-testid="rp-visibility"
      >
        {shared ? <IconUsers /> : <IconLock />}
        <span className="rp-pill-text">
          {routeVisibilityLabel(route, fallbackClubName)}
        </span>
      </span>
    </div>
  )
}

// Popup shown when a drawn route is tapped on the map / opened from a list.
// Pure view: GamePage owns every action and passes the state in.
export default function RoutePopup({
  route,
  isMine,
  canRun, // idle tracker, no pending run, 2+ points
  clubName, // the player's own club (fallback pill text)
  shareBusy,
  deleteBusy,
  error,
  onClose,
  onRun,
  onToggleShare,
  onDelete,
}) {
  const reduced = useReducedMotion()
  const shared = isRouteShared(route)
  return (
    <motion.div
      className="game-highlight-toast rp-card"
      role="dialog"
      aria-label={`Route ${route.name}`}
      data-testid="route-popup"
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 36, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={reduced ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.97 }}
      transition={
        reduced
          ? { duration: 0.12 }
          : { type: 'spring', damping: 20, stiffness: 320 }
      }
    >
      <div className="rp-header">
        <div className="rp-title">
          <p className="rp-caption">{isMine ? 'Your route' : 'Club route'}</p>
          <h3>{route.name}</h3>
          {!isMine && getRoleDisplayName(route, 'owner') && (
            <span className="rp-owner">
              by {getRoleDisplayName(route, 'owner')}
            </span>
          )}
        </div>
        <GameButton
          variant="danger"
          size="sm"
          iconOnly
          sound
          aria-label="Close"
          className="rp-close"
          onClick={onClose}
        >
          <IconClose />
        </GameButton>
      </div>

      <RoutePills route={route} fallbackClubName={clubName} />

      <div className="rp-actions">
        {canRun && (
          <GameButton
            size="lg"
            fullWidth
            sound
            icon={<IconRunning />}
            data-testid="rp-run"
            onClick={onRun}
          >
            Run This Route
          </GameButton>
        )}
        {isMine && (
          <>
            <GameButton
              variant="neutral"
              fullWidth
              sound
              icon={shared ? <IconLock /> : <IconUsers />}
              loading={shareBusy}
              disabled={deleteBusy}
              data-testid="rp-share"
              onClick={onToggleShare}
            >
              {shared ? 'Unshare' : 'Share with Club'}
            </GameButton>
            <GameButton
              variant="danger"
              fullWidth
              sound
              icon={<IconTrash />}
              disabled={shareBusy || deleteBusy}
              data-testid="rp-delete"
              onClick={onDelete}
            >
              Delete route
            </GameButton>
          </>
        )}
      </div>
      {error && (
        <p className="rp-error" role="alert">
          {error}
        </p>
      )}
    </motion.div>
  )
}
