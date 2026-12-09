/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useCallback, useEffect, useRef, useState } from 'react'
import { GameModal, GameActions } from '../game/ui/GameModal'
import GameButton from './ui/GameButton'
import { tierTile } from './ShieldArt'
import ShieldIcon from './ShieldIcon'
import { formatAreaCompact } from '../utils/formatArea'
import { applyShield, getShieldInventory } from '../api/shield'
import {
  applyShieldErrorMessage,
  formatShieldExpiry,
  formatShieldRemaining,
  shieldDisplayName,
  parseShieldedUntil,
  shieldDurationLabel,
  shieldRemainingMs,
  shieldSizeLabel,
  shieldTierIndex,
  shieldTooSmallReason,
} from '../utils/shield'
import './ShieldSheet.css'

// Apply Shield: pick one of the shields you own, confirm, apply to ONE parcel.
// Phases: pick -> confirm -> done. A rejected apply costs nothing (server), so
// every failure keeps the player on the picker with a friendly message.
export default function ApplyShieldPicker({
  parcelId,
  areaSqMeters,
  alreadyShielded,
  shieldedUntilMs = null, // current end (epoch ms), to show the time left
  preselectId = null, // a shield picked in My Shields: go straight to confirm
  offline,
  onClose,
  onShop, // "go to Shield"
  onApplied, // ({ shieldedUntil, remainingQuantity }) after success
}) {
  const [rows, setRows] = useState(null)
  const [loadError, setLoadError] = useState(false)
  const [chosen, setChosen] = useState(null) // storeItem awaiting confirm
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [done, setDone] = useState(null) // { name, untilMs }
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  const load = useCallback(() => {
    setLoadError(false)
    getShieldInventory()
      .then((r) => {
        if (!alive.current) return
        const list = (r || []).filter((x) => x.quantity > 0)
        setRows(list)
        const pre = list.find((x) => x.storeItem.id === preselectId)?.storeItem
        if (pre && !shieldTooSmallReason(pre, areaSqMeters)) setChosen(pre)
      })
      .catch(() => alive.current && setLoadError(true))
  }, [preselectId, areaSqMeters])
  useEffect(load, [load])
  const left = formatShieldRemaining(shieldRemainingMs(shieldedUntilMs))

  async function confirm() {
    setBusy(true)
    setError(null)
    try {
      const resp = await applyShield(parcelId, chosen.id)
      if (!alive.current) return
      setDone({
        name: chosen.name,
        untilMs: parseShieldedUntil(resp?.shieldedUntil),
      })
      setChosen(null)
      onApplied?.(resp)
    } catch (err) {
      if (!alive.current) return
      setError(applyShieldErrorMessage(err))
      setChosen(null)
      load() // inventory may have changed (e.g. SHIELD_NOT_IN_INVENTORY)
    } finally {
      if (alive.current) setBusy(false)
    }
  }

  let body
  if (done) {
    body = (
      <>
        <p className="ss-note is-ok" role="status" data-testid="shield-applied">
          Shield on!{' '}
          {done.untilMs
            ? `Protected until ${formatShieldExpiry(done.untilMs)}.`
            : 'Your territory is protected.'}
        </p>
        <GameButton fullWidth sound onClick={onClose}>
          Done
        </GameButton>
      </>
    )
  } else if (chosen) {
    body = (
      <>
        <div className="ss-confirm-art">
          <ShieldIcon item={chosen} size={72} />
        </div>
        <p data-testid="shield-confirm">Use 1 {shieldDisplayName(chosen)}?</p>
        {alreadyShielded && (
          <p className="ss-note">
            Already shielded{left ? ` (${left} left)` : ''}: this adds{' '}
            {shieldDurationLabel(chosen)} to the existing time.
          </p>
        )}
        {error && <p className="ss-note is-error">{error}</p>}
        <GameActions>
          <GameButton
            variant="neutral"
            sound
            disabled={busy}
            onClick={() => setChosen(null)}
          >
            Cancel
          </GameButton>
          <GameButton
            sound
            loading={busy}
            disabled={offline}
            data-testid="shield-confirm-yes"
            onClick={confirm}
          >
            Use it
          </GameButton>
        </GameActions>
        {offline && <p className="ss-note is-error">Needs internet.</p>}
      </>
    )
  } else if (loadError) {
    body = (
      <div className="ss-state" role="alert">
        <p>
          {offline
            ? 'Needs internet. Connect to Wi-Fi or mobile data.'
            : 'Couldn’t load your shields.'}
        </p>
        <GameButton variant="neutral" sound onClick={load}>
          Try again
        </GameButton>
      </div>
    )
  } else if (!rows) {
    body = <p className="ss-state">Loading…</p>
  } else if (rows.length === 0) {
    body = (
      <div className="ss-state" data-testid="shield-none">
        <p>You don’t have any shields yet.</p>
        <GameButton variant="gold" sound onClick={onShop}>
          Go to Shield
        </GameButton>
      </div>
    )
  } else {
    body = (
      <>
        <p className="ss-intro">
          This territory is {formatAreaCompact(areaSqMeters)}.
          {alreadyShielded
            ? ` It is already shielded${left ? ` (${left} left)` : ''}: applying another adds 24h.`
            : ''}
        </p>
        {error && (
          <p
            className="ss-note is-error"
            role="alert"
            data-testid="shield-error"
          >
            {error}
          </p>
        )}
        <ul className="ss-list">
          {rows.map(({ storeItem, quantity }) => {
            const reason = shieldTooSmallReason(storeItem, areaSqMeters)
            return (
              <li key={storeItem.id}>
                <button
                  type="button"
                  className="ss-card is-row ss-pick"
                  aria-disabled={Boolean(reason) || undefined}
                  data-testid="shield-pick"
                  data-disabled={reason ? 'true' : 'false'}
                  onClick={() => {
                    if (reason) return
                    setError(null)
                    setChosen(storeItem)
                  }}
                >
                  <span
                    className="ss-card-icon"
                    aria-hidden="true"
                    style={{ background: tierTile(shieldTierIndex(storeItem)) }}
                  >
                    <ShieldIcon item={storeItem} size={34} />
                  </span>
                  <span className="ss-card-text">
                    <strong className="ss-card-name">
                      {shieldDisplayName(storeItem)}
                    </strong>
                    <span className="ss-card-meta">
                      {shieldSizeLabel(storeItem)} ·{' '}
                      {shieldDurationLabel(storeItem)}
                    </span>
                    {reason && <span className="ss-reason">{reason}</span>}
                  </span>
                  <span className="ss-owned">×{quantity}</span>
                </button>
              </li>
            )
          })}
        </ul>
      </>
    )
  }

  return (
    <GameModal
      open
      onClose={busy ? undefined : onClose}
      tone="info"
      title="Apply Shield"
      className="ss-modal"
    >
      {body}
      {!done && !chosen && (
        <GameButton variant="neutral" fullWidth sound onClick={onClose}>
          Close
        </GameButton>
      )}
    </GameModal>
  )
}
