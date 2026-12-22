/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useEffect, useState } from 'react'
import { GameActions, GameModal } from '../game/ui/GameModal'
import GameButton from './ui/GameButton'
import {
  REPORT_DETAILS_MAX,
  REPORT_REASONS,
  blockUserOnServer,
  reportContent,
} from '../api/ugc'
import { GAME_CONTACT_EMAIL } from '../constants/gameLegal'
import { blockLocally, markBlockSynced } from '../utils/blockedUsers'
import './ReportBlock.css'

// Report a player / photo / chat message (App Store guideline 1.2).
//   target = { type: REPORT_TARGETS.*, id, userId, name, preview? }
// If the report cannot be sent (offline, or the server endpoint is not live
// yet) the player is offered an email to the support address instead, so a
// report is never silently lost.
export function ReportDialog({ target, onClose, onDone }) {
  const open = Boolean(target)
  const [reason, setReason] = useState('')
  const [details, setDetails] = useState('')
  const [state, setState] = useState('form') // form | sending | sent | failed
  useEffect(() => {
    if (open) {
      setReason('')
      setDetails('')
      setState('form')
    }
  }, [open, target?.id])

  async function submit() {
    if (!reason || !target) return
    setState('sending')
    try {
      await reportContent({
        targetType: target.type,
        targetId: target.id,
        reportedUserId: target.userId,
        reason,
        details,
      })
      setState('sent')
      onDone?.()
    } catch {
      setState('failed')
    }
  }

  function emailInstead() {
    const label =
      REPORT_REASONS.find((r) => r.id === reason)?.label || 'a problem'
    const body = [
      `Report: ${label}`,
      `Type: ${target.type}`,
      target.type === 'CLUB'
        ? `Club: ${target.name || ''} (id ${target.id})`
        : `Player: ${target.name || ''} (id ${target.userId ?? target.id})`,
      target.type === 'CHAT_MESSAGE' ? `Message id: ${target.id}` : '',
      details ? `Details: ${details}` : '',
    ]
      .filter(Boolean)
      .join('\n')
    const q = new URLSearchParams({
      subject: `Run Conquest report - ${label}`,
      body,
    })
    // URLSearchParams encodes spaces as "+", which mail apps show literally.
    window.location.href = `mailto:${GAME_CONTACT_EMAIL}?${q
      .toString()
      .replace(/\+/g, '%20')}`
  }

  const busy = state === 'sending'
  return (
    <GameModal
      open={open}
      onClose={() => !busy && onClose()}
      tone="warning"
      title="Report"
    >
      {state === 'sent' ? (
        <>
          <p className="club-confirm-text" data-testid="report-sent">
            {target?.type === 'CLUB'
              ? 'Thanks. We will review your report and act on it.'
              : 'Thanks. We will review your report and act on it. You can also block this player so you do not see them.'}
          </p>
          <GameActions>
            <GameButton variant="primary" onClick={onClose}>
              Done
            </GameButton>
          </GameActions>
        </>
      ) : (
        <>
          <p className="club-confirm-text">
            {target?.type === 'CHAT_MESSAGE'
              ? `Report this message from ${target?.name || 'this player'}.`
              : target?.type === 'CLUB'
                ? `Report the club ${target?.name || ''} (its name or emblem).`
                : `Report ${target?.name || 'this player'}.`}{' '}
            What is wrong?
          </p>
          {target?.preview && <p className="report-quote">{target.preview}</p>}
          <div className="report-reasons" role="radiogroup" aria-label="Reason">
            {REPORT_REASONS.map((r) => (
              <label key={r.id} className="report-reason">
                <input
                  type="radio"
                  name="report-reason"
                  value={r.id}
                  checked={reason === r.id}
                  onChange={() => setReason(r.id)}
                />
                <span>{r.label}</span>
              </label>
            ))}
          </div>
          <textarea
            className="report-details"
            rows={3}
            maxLength={REPORT_DETAILS_MAX}
            placeholder="More details (optional)"
            aria-label="More details"
            value={details}
            onChange={(e) => setDetails(e.target.value)}
          />
          {state === 'failed' && (
            <p
              className="game-controls-hint game-controls-hint-error"
              role="alert"
            >
              We could not send the report. Check your connection and try again,
              or email it to us.
            </p>
          )}
          <GameActions>
            <GameButton variant="neutral" disabled={busy} onClick={onClose}>
              Cancel
            </GameButton>
            {state === 'failed' && (
              <GameButton variant="neutral" onClick={emailInstead}>
                Email us
              </GameButton>
            )}
            <GameButton
              variant="danger"
              loading={busy}
              disabled={!reason}
              onClick={submit}
            >
              Send report
            </GameButton>
          </GameActions>
        </>
      )}
    </GameModal>
  )
}

// Block confirm. The block is applied on this phone straight away; telling the
// server is best effort (a failure never undoes the block).
export function BlockDialog({ target, onClose, onBlocked }) {
  const [busy, setBusy] = useState(false)
  async function confirm() {
    if (!target) return
    setBusy(true)
    blockLocally(target.userId, target.name)
    try {
      await blockUserOnServer(target.userId)
      markBlockSynced(target.userId)
    } catch {
      // kept locally as pending; syncBlockedUsers() re-sends it later
    }
    setBusy(false)
    onBlocked?.(target)
    onClose()
  }
  return (
    <GameModal
      open={Boolean(target)}
      onClose={() => !busy && onClose()}
      tone="danger"
      title="Block player?"
    >
      <p className="club-confirm-text">
        You will no longer see {target?.name || 'this player'}&apos;s chat
        messages. You can unblock them any time in Settings → Privacy.
      </p>
      <GameActions>
        <GameButton variant="neutral" disabled={busy} onClick={onClose}>
          Cancel
        </GameButton>
        <GameButton variant="danger" loading={busy} onClick={confirm}>
          Block
        </GameButton>
      </GameActions>
    </GameModal>
  )
}
