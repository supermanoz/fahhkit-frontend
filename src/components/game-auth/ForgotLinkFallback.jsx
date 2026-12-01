/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useState } from 'react'
import GameButton from '../../game/ui/GameButton'
import { copyText } from '../../utils/externalLink'

// Shown when the website's forgot-password page could not be opened: the link
// itself plus what to do instead. Nothing is sent through the game.
export default function ForgotLinkFallback({ url, onClose }) {
  const [copied, setCopied] = useState(false)
  async function copy() {
    setCopied(await copyText(url))
  }
  return (
    <div className="game-auth-fallback-backdrop" onClick={onClose}>
      <div
        className="game-auth-fallback"
        role="dialog"
        aria-modal="true"
        aria-labelledby="game-auth-fallback-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="game-auth-fallback-title" className="game-auth-title">
          Couldn&apos;t open the link
        </h2>
        <p className="game-auth-subtitle">
          Open this page in your browser, reset your password there, then come
          back here and sign in.
        </p>
        <p className="game-auth-fallback-url">{url}</p>
        <div className="game-auth-actions">
          <GameButton
            variant="success"
            size="lg"
            className="g-full-width"
            onClick={copy}
          >
            {copied ? 'Copied' : 'Copy link'}
          </GameButton>
          <GameButton
            variant="secondary"
            size="lg"
            className="g-full-width"
            onClick={onClose}
          >
            Close
          </GameButton>
        </div>
      </div>
    </div>
  )
}
