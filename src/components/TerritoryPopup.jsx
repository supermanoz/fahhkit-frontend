/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import AreaText from './AreaText'
import ScoreText from './ScoreText'
import { motion, useReducedMotion } from 'framer-motion'
import { normalizeProgress } from '../utils/normalizeProfile'
import { AvatarWithBorder } from '../avatarBorders'
import ShieldBadge from './ShieldBadge'
import { useShieldRemaining } from '../hooks/useShieldClock'
import { formatShieldRemaining } from '../utils/shield'
import CapturePaceChip, {
  CapturePaceError,
  CapturePaceSkeleton,
} from './CapturePaceChip'
import ErrorBoundary from './ErrorBoundary'
import useCapturePace from '../hooks/useCapturePace'
import GameButton from './ui/GameButton'
import {
  IconArea,
  IconCheck,
  IconClose,
  IconCrosshairs,
  IconRunning,
  IconShield,
  IconTrophy,
} from './GameIcons'
import './TerritoryPopup.css'

// "Whose ground is this?" card shown when a territory is tapped. Pure view:
// every decision (can the player run it, what is the distance, what happens on
// a press) is made by GamePage and passed in, so behaviour lives in one place.
//
// Layout: header (avatar ring in the territory colour, caption, owner name,
// close) -> stat tiles -> distance row -> actions. Light panel, dark body text
// in the UI font; the display font only for the name and the numbers.
const NEAR_START_METERS = 30 // "you are already at the start"

function Tile({ icon, label, value, testId }) {
  return (
    <div className="tp-tile" data-testid={testId}>
      <span className="tp-tile-icon" aria-hidden="true">
        {icon}
      </span>
      <span className="tp-tile-value">{value}</span>
      <span className="tp-tile-label">{label}</span>
    </div>
  )
}

export default function TerritoryPopup({
  status = 'ready', // 'ready' | 'loading' | 'error'
  isMine,
  name,
  player, // the owner's row (userId): the avatar's border comes from it
  avatarSrc,
  color,
  level, // only passed when known (own territory)
  clubTag, // only passed when known
  areaSqMeters,
  ownerTotalSqMeters, // owner's total across parcels (only when > 1 parcel)
  ownerParcelCount,
  showAllOwnerParcels,
  onToggleOwnerParcels,
  runScore,
  startDistanceText, // "267 m", or null when unknown (no GPS)
  startDistanceMeters,
  hasLocation,
  canRun, // the territory has a loop to run at all
  runBlockedReason, // string -> Run button disabled with this reason
  hasVisibleParcels,
  warning, // size/distance warning text (Continue anyway / Cancel)
  onClose,
  onRun,
  onForceRun,
  onCancelWarning,
  onProfile,
  onRetry,
  historySlot = null, // <TerritoryHistory/> for this owner (GamePage builds it)
  shieldedUntilMs = null, // epoch ms the shield ends (null = not shielded)
  onApplyShield, // own territory only: opens the Apply Shield picker
  applyShieldBlockedReason = null, // string -> Apply Shield disabled, with this reason
  parcelId = null, // the tapped parcel (only when the territory is one parcel)
  outline = null, // the parcel's outer ring [{lat,lng}], for the loop-length estimate
}) {
  const reduced = useReducedMotion()
  // Counts down every minute (no requests) and goes to 0 at expiry, which
  // clears the badge and re-enables Run on someone else's territory.
  const shieldLeft = useShieldRemaining(shieldedUntilMs)
  const shielded = shieldLeft > 0
  const showCapture =
    status === 'ready' && !isMine && !warning && parcelId != null
  const cp = useCapturePace(showCapture ? parcelId : null, outline)
  // The score tile shows the run score; the card no longer carries a score.
  const shownScore = runScore
  const title = isMine ? 'Your Territory' : 'Territory owner'
  const near =
    startDistanceMeters != null && startDistanceMeters <= NEAR_START_METERS

  return (
    <motion.div
      className="game-highlight-toast game-territory-popup tp-card"
      role="dialog"
      aria-label={isMine ? 'Your territory' : `${name}'s territory`}
      data-testid="territory-popup"
      data-status={status}
      style={{ '--tp-accent': color || 'var(--game-gold, #ff7a29)' }}
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 36, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={reduced ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.97 }}
      transition={
        reduced
          ? { duration: 0.12 }
          : { type: 'spring', damping: 20, stiffness: 320 }
      }
    >
      <div className="game-highlight-toast-header tp-header">
        {status === 'loading' ? (
          <span className="tp-skel tp-skel-avatar" aria-hidden="true" />
        ) : (
          <AvatarWithBorder
            player={player}
            src={avatarSrc}
            name={name}
            ring={color || 'var(--game-gold)'}
            size={60}
            className="game-highlight-toast-avatar tp-avatar"
            holdUntilLoaded
          />
        )}
        {status === 'ready' && (
          <span
            className="tp-level"
            aria-label={`Level ${normalizeProgress({ level }).level}`}
          >
            {normalizeProgress({ level }).level}
          </span>
        )}
        <div className="game-highlight-toast-owner tp-owner">
          <p className="game-highlight-toast-owner-label tp-caption">{title}</p>
          {status === 'loading' ? (
            <span className="tp-skel tp-skel-name" aria-hidden="true" />
          ) : (
            <h3>{isMine ? 'You' : name}</h3>
          )}
          {clubTag && status === 'ready' && (
            <span className="tp-club">[{clubTag}]</span>
          )}
        </div>
        <GameButton
          variant="danger"
          size="sm"
          iconOnly
          sound
          aria-label="Close"
          className="game-highlight-toast-close tp-close"
          onClick={onClose}
        >
          <IconClose />
        </GameButton>
      </div>

      {status === 'error' ? (
        <div className="tp-state" role="alert">
          <p>Couldn’t load this territory.</p>
          <GameButton variant="neutral" sound onClick={onRetry}>
            Try again
          </GameButton>
        </div>
      ) : (
        <>
          <div className="tp-scroll" data-testid="tp-scroll">
            <div className="game-territory-stats tp-tiles">
              {status === 'loading' ? (
                <>
                  <span className="tp-skel tp-skel-tile" aria-hidden="true" />
                  <span className="tp-skel tp-skel-tile" aria-hidden="true" />
                </>
              ) : (
                <>
                  <Tile
                    testId="tp-area"
                    icon={<IconArea />}
                    label="Area held"
                    value={<AreaText value={areaSqMeters} />}
                  />
                  <Tile
                    testId="tp-score"
                    icon={<IconTrophy />}
                    label={isMine ? 'Run score' : 'Score to beat'}
                    value={<ScoreText value={isMine ? runScore : shownScore} />}
                  />
                </>
              )}
            </div>

            {status === 'ready' && ownerParcelCount > 1 && (
              <div className="tp-owner-total" data-testid="tp-owner-total">
                <span>
                  Owner total: <AreaText value={ownerTotalSqMeters} /> across{' '}
                  {ownerParcelCount} territories
                </span>
                <button
                  type="button"
                  className="tp-link"
                  data-testid="tp-show-all"
                  onClick={onToggleOwnerParcels}
                >
                  {showAllOwnerParcels
                    ? 'Highlight only this one'
                    : 'Highlight all of their territories'}
                </button>
              </div>
            )}

            {status === 'ready' && shielded && (
              <div className="tp-shield-row">
                <ShieldBadge remainingMs={shieldLeft} />
              </div>
            )}

            {showCapture && (
              <ErrorBoundary
                name="capture-pace"
                fallback={<CapturePaceError onRetry={cp.retry} />}
              >
                {cp.state === 'loading' && <CapturePaceSkeleton />}
                {cp.state === 'error' && (
                  <CapturePaceError onRetry={cp.retry} />
                )}
                {cp.state === 'ready' && (
                  <CapturePaceChip
                    pace={cp.pace}
                    outline={outline}
                    onExpire={cp.retry}
                  />
                )}
              </ErrorBoundary>
            )}

            {status === 'ready' && !hasVisibleParcels && (
              <p className="tp-hint">
                Nothing of theirs is in view right now — try exploring the map.
              </p>
            )}

            {status === 'ready' && warning && (
              <>
                <p className="tp-hint is-warn" role="alert">
                  {warning}
                </p>
                <div className="tp-actions is-row">
                  <GameButton variant="neutral" sound onClick={onCancelWarning}>
                    Cancel
                  </GameButton>
                  <GameButton sound onClick={onForceRun}>
                    Continue anyway
                  </GameButton>
                </div>
              </>
            )}

            {status === 'ready' && !warning && historySlot}

            {status === 'ready' && !warning && canRun && (
              <>
                {canRun && (
                  <p
                    className={`game-territory-distance tp-distance${near ? ' is-near' : ''}`}
                    data-testid="tp-distance"
                  >
                    <span className="tp-distance-icon" aria-hidden="true">
                      {near ? <IconCheck /> : <IconCrosshairs />}
                    </span>
                    <span className="tp-distance-text">
                      {!hasLocation || startDistanceText == null ? (
                        <>
                          <strong>Distance unknown</strong>
                          <span>Turn on location to find the start point.</span>
                        </>
                      ) : near ? (
                        <>
                          <strong>You’re at the start point</strong>
                          <span>Ready when you are.</span>
                        </>
                      ) : (
                        <>
                          <strong>{startDistanceText} away</strong>
                          <span>
                            Your guide will steer you to the start point first
                          </span>
                        </>
                      )}
                    </span>
                  </p>
                )}
              </>
            )}
          </div>

          {status === 'ready' && !warning && (
            <>
              <div className="tp-actions">
                {canRun && !isMine && shielded && (
                  <GameButton
                    size="lg"
                    fullWidth
                    icon={<IconShield />}
                    disabled
                    className="tp-run tp-run-shielded"
                    data-testid="tp-run-shielded"
                  >
                    Shielded: can’t be captured for{' '}
                    {formatShieldRemaining(shieldLeft)}
                  </GameButton>
                )}
                {canRun && !(shielded && !isMine) && (
                  <>
                    <GameButton
                      size="lg"
                      fullWidth
                      sound
                      icon={<IconRunning />}
                      disabled={Boolean(runBlockedReason)}
                      className="tp-run"
                      data-testid="tp-run"
                      onClick={onRun}
                    >
                      {isMine ? 'Defend This Territory' : 'Run This Territory'}
                    </GameButton>
                    {runBlockedReason && (
                      <p className="tp-reason" data-testid="tp-reason">
                        {runBlockedReason}
                      </p>
                    )}
                  </>
                )}
                {isMine && onApplyShield && (
                  <>
                    <GameButton
                      variant="gold"
                      fullWidth
                      sound
                      icon={<IconShield />}
                      disabled={Boolean(applyShieldBlockedReason)}
                      data-testid="tp-apply-shield"
                      onClick={onApplyShield}
                    >
                      Apply Shield
                    </GameButton>
                    {applyShieldBlockedReason && (
                      <p className="tp-reason">{applyShieldBlockedReason}</p>
                    )}
                  </>
                )}
                <GameButton
                  variant="neutral"
                  fullWidth
                  sound
                  data-testid="tp-profile"
                  onClick={onProfile}
                >
                  View Profile
                </GameButton>
              </div>
            </>
          )}
        </>
      )}
    </motion.div>
  )
}
