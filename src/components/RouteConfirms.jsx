/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { motion } from 'framer-motion'
import GameButton from './ui/GameButton'
import './RoutePopup.css'

function Overlay({ onBackdrop, children, testId }) {
  return (
    <motion.div
      className="game-confirm-overlay"
      data-testid={testId}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onBackdrop}
    >
      <motion.div
        className="game-confirm-card"
        role="dialog"
        aria-modal="true"
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.9 }}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </motion.div>
    </motion.div>
  )
}

// "Delete {name}? This can't be undone." Cancel / Delete (red). While the
// request runs both buttons are locked; a failure shows a friendly message and
// the Delete button becomes Retry.
export function DeleteRouteConfirm({ name, busy, error, onCancel, onConfirm }) {
  return (
    <Overlay
      onBackdrop={busy ? undefined : onCancel}
      testId="route-delete-confirm"
    >
      <p className="rp-confirm-text">
        <strong>Delete {name}?</strong>
      </p>
      <p className="rp-confirm-text">This can&apos;t be undone.</p>
      {error && (
        <p className="rp-confirm-text rp-confirm-error" role="alert">
          {error}
        </p>
      )}
      <div className="game-confirm-actions">
        <GameButton variant="neutral" disabled={busy} onClick={onCancel}>
          Cancel
        </GameButton>
        <GameButton
          variant="danger"
          loading={busy}
          data-testid="route-delete-confirm-btn"
          onClick={onConfirm}
        >
          {error ? 'Retry' : 'Delete'}
        </GameButton>
      </div>
    </Overlay>
  )
}

export function JoinClubToShare({ onCancel, onOpenClubs }) {
  return (
    <Overlay onBackdrop={onCancel} testId="route-join-club">
      <p className="rp-confirm-text">
        <strong>Join a club to share routes</strong>
      </p>
      <p className="rp-confirm-text">
        Shared routes are visible to the members of your club.
      </p>
      <div className="game-confirm-actions">
        <GameButton variant="neutral" onClick={onCancel}>
          Not now
        </GameButton>
        <GameButton onClick={onOpenClubs}>Go to Clubs</GameButton>
      </div>
    </Overlay>
  )
}
