/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { IconClose } from './GameIcons'
import GameButton from './ui/GameButton'
import { claimRedeemCode } from '../api/redeem'
import { afterCoinChange } from '../state/coins'
import { cleanRedeemCode } from '../utils/redeemCode'
import { formatCoins } from '../utils/format'
import { playSfx } from '../utils/gameSound'
import './RedeemCodeModal.css'

const CELEBRATE_MS = 1500

// The small "Redeem code" popup opened from the Fahhcoin sheet. On success the
// HUD balance is set at once from the answer's balanceAfter, a "+N Fahhcoin"
// celebration plays, then the popup closes. On failure it stays open with the
// backend's message under the input and the typed code untouched.
export default function RedeemCodeModal({ open, onClose }) {
  const reduced = useReducedMotion()
  const [code, setCode] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [won, setWon] = useState(null) // coins granted -> celebration
  const closeTimer = useRef(null)
  const alive = useRef(true)

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      clearTimeout(closeTimer.current)
    }
  }, [])

  useEffect(() => {
    if (open) {
      setCode('')
      setError('')
      setSending(false)
      setWon(null)
    }
  }, [open])

  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => e.key === 'Escape' && !sending && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, sending, onClose])

  const empty = code.length === 0

  async function paste() {
    try {
      const text = await navigator.clipboard.readText()
      setCode(cleanRedeemCode(text))
      setError('')
    } catch {
      // clipboard blocked: the player can still long-press to paste
    }
  }

  async function submit(e) {
    e?.preventDefault()
    if (empty || sending || won != null) return
    setSending(true)
    setError('')
    try {
      const res = await claimRedeemCode(code)
      if (!alive.current) return
      const coins = Number(res?.coins) || 0
      afterCoinChange({ newBalance: res?.balanceAfter }, 'redeem-code')
      playSfx('chime')
      setWon(coins)
      closeTimer.current = setTimeout(
        () => alive.current && onClose(),
        reduced ? 900 : CELEBRATE_MS
      )
    } catch (err) {
      if (!alive.current) return
      setError(err?.message || 'Something went wrong. Please try again.')
    } finally {
      if (alive.current) setSending(false)
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="game-confirm-overlay redeem-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => !sending && won == null && onClose()}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Redeem code"
            className="game-confirm-card redeem-card"
            data-testid="redeem-modal"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            onClick={(e) => e.stopPropagation()}
          >
            {won == null ? (
              <form onSubmit={submit} noValidate>
                <button
                  type="button"
                  className="game-close-btn game-run-viewer-close"
                  aria-label="Close"
                  onClick={onClose}
                  disabled={sending}
                >
                  <IconClose />
                </button>
                <p className="game-menu-avatars-title redeem-title">
                  Redeem code
                </p>
                <div className="redeem-field">
                  <input
                    className="redeem-input"
                    data-testid="redeem-input"
                    type="text"
                    value={code}
                    placeholder="Enter code"
                    aria-label="Redeem code"
                    aria-invalid={error ? 'true' : 'false'}
                    autoComplete="off"
                    autoCapitalize="characters"
                    autoCorrect="off"
                    spellCheck={false}
                    maxLength={40}
                    disabled={sending}
                    onChange={(e) => setCode(cleanRedeemCode(e.target.value))}
                  />
                  <GameButton
                    variant="neutral"
                    size="sm"
                    type="button"
                    data-testid="redeem-paste"
                    disabled={sending}
                    onClick={paste}
                  >
                    Paste
                  </GameButton>
                </div>
                {error && (
                  <p
                    className="redeem-error"
                    role="alert"
                    data-testid="redeem-error"
                  >
                    {error}
                  </p>
                )}
                <GameButton
                  size="lg"
                  fullWidth
                  type="submit"
                  className="redeem-submit"
                  data-testid="redeem-submit"
                  disabled={empty}
                  loading={sending}
                >
                  Redeem
                </GameButton>
              </form>
            ) : (
              <div className="redeem-win" data-testid="redeem-win">
                <motion.div
                  className="redeem-win-amount"
                  initial={reduced ? false : { scale: 0.4, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: 'spring', damping: 8, stiffness: 300 }}
                >
                  <span className="redeem-win-plus">+{formatCoins(won)}</span>
                  <span className="game-coin redeem-win-coin" aria-hidden />
                  <span className="redeem-win-unit">Fahhcoin</span>
                </motion.div>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
