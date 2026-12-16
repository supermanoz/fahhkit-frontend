/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useEffect, useRef, useState } from 'react'
import { IconCheck, IconTicket, IconWarning } from './GameIcons'
import GameButton from './ui/GameButton'
import { claimRedeemCode } from '../api/redeem'
import { afterCoinChange } from '../state/coins'
import { cleanRedeemCode } from '../utils/redeemCode'
import { formatCoins } from '../utils/format'
import { playSfx } from '../utils/gameSound'
import './RedeemFooter.css'

const SUCCESS_MS = 4000
const FALLBACK_ERROR = "That code didn't work. Check it and try again."

// The slim "Have a code?" row under the Buy Fahhcoin pack list. Tapping
// Redeem expands it in place (input + Apply); the result shows in a
// light, dark-text box under the input. Success sets the balance at once
// (HUD + popup read the same store) and clears the input.
export default function RedeemFooter({ startOpen = false }) {
  const [open, setOpen] = useState(startOpen)
  const [code, setCode] = useState('')
  const [sending, setSending] = useState(false)
  const [result, setResult] = useState(null) // { ok, text }
  const rootRef = useRef(null)
  const inputRef = useRef(null)
  const alive = useRef(true)
  const hideTimer = useRef(null)

  useEffect(() => {
    if (startOpen) requestAnimationFrame(() => inputRef.current?.focus())
  }, [startOpen])

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      clearTimeout(hideTimer.current)
    }
  }, [])

  function reveal() {
    // Wait for the keyboard to finish opening, then keep the footer in view.
    const run = () =>
      rootRef.current?.scrollIntoView?.({ block: 'end', behavior: 'smooth' })
    run()
    setTimeout(run, 350)
  }

  function expand() {
    setOpen(true)
    // focus on the next frame, once the input exists
    requestAnimationFrame(() => {
      inputRef.current?.focus()
      reveal()
    })
  }

  function edit(raw) {
    setCode(cleanRedeemCode(raw))
    // errors stay until the user edits the input
    setResult((r) => (r && !r.ok ? null : r))
  }

  async function apply(e) {
    e?.preventDefault()
    const value = cleanRedeemCode(code).trim()
    if (!value || sending) return
    setSending(true)
    setResult(null)
    clearTimeout(hideTimer.current)
    try {
      const res = await claimRedeemCode(value)
      if (!alive.current) return
      const coins = Number(res?.coins) || 0
      afterCoinChange({ newBalance: res?.balanceAfter }, 'redeem-code')
      playSfx('chime')
      setCode('')
      setResult({
        ok: true,
        text: `Code applied: +${formatCoins(coins)} Fahhcoin`,
      })
      hideTimer.current = setTimeout(() => {
        if (alive.current) setResult((r) => (r?.ok ? null : r))
      }, SUCCESS_MS)
    } catch (err) {
      if (!alive.current) return
      setResult({ ok: false, text: err?.message || FALLBACK_ERROR })
    } finally {
      if (alive.current) setSending(false)
      reveal()
    }
  }

  return (
    <div ref={rootRef} className="redeem-footer" data-testid="redeem-footer">
      <div className="redeem-footer-row">
        <IconTicket className="redeem-footer-icon" aria-hidden />
        <span className="redeem-footer-label">Have a code?</span>
        {!open && (
          <GameButton
            variant="neutral"
            size="sm"
            className="redeem-footer-open"
            data-testid="redeem-open"
            onClick={expand}
          >
            Redeem
          </GameButton>
        )}
      </div>
      {open && (
        <form className="redeem-form" onSubmit={apply} noValidate>
          <div className="redeem-field">
            <input
              ref={inputRef}
              className="redeem-input"
              data-testid="redeem-input"
              type="text"
              value={code}
              placeholder="Enter code"
              aria-label="Redeem code"
              aria-invalid={result && !result.ok ? 'true' : 'false'}
              enterKeyHint="go"
              autoComplete="off"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              maxLength={40}
              disabled={sending}
              onFocus={reveal}
              onChange={(e) => edit(e.target.value)}
            />
            <GameButton
              variant="primary"
              size="sm"
              type="submit"
              className="redeem-apply"
              data-testid="redeem-submit"
              disabled={!code || sending}
              loading={sending}
            >
              Apply
            </GameButton>
          </div>
          {result && (
            <p
              className={`redeem-result ${result.ok ? 'is-ok' : 'is-error'}`}
              role={result.ok ? 'status' : 'alert'}
              data-testid={result.ok ? 'redeem-success' : 'redeem-error'}
            >
              {result.ok ? (
                <IconCheck aria-hidden />
              ) : (
                <IconWarning aria-hidden />
              )}
              <span>{result.text}</span>
            </p>
          )}
        </form>
      )}
    </div>
  )
}
