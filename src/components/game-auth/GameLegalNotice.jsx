import { useState } from 'react'
import GameLegalModal from '../game-legal/GameLegalModal'

// "By continuing you agree to the Terms and Privacy Policy" line for the
// welcome and sign-in screens. The links open the document in the in-app
// overlay (never leaving the game).
export default function GameLegalNotice() {
  const [doc, setDoc] = useState(null) // 'terms' | 'privacy' | null
  const open = (which) => (e) => {
    e.preventDefault()
    setDoc(which)
  }
  return (
    <>
      <p className="game-auth-hint game-auth-legal-notice">
        By continuing you agree to the{' '}
        <button
          type="button"
          className="game-auth-terms-link"
          onClick={open('terms')}
        >
          Terms
        </button>{' '}
        and{' '}
        <button
          type="button"
          className="game-auth-terms-link"
          onClick={open('privacy')}
        >
          Privacy Policy
        </button>
        .
      </p>
      {doc && <GameLegalModal doc={doc} onClose={() => setDoc(null)} />}
    </>
  )
}
