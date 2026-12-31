import { useEffect } from 'react'
import { createPortal } from 'react-dom'

// The page itself and the leaderboard's one scrolling element.
const SCROLLERS = 'body, .lb-panel'

const stop = (e) => e.stopPropagation()

// Popups that must cover the whole game: rendered into document.body, so no
// panel's stacking context or transform can trap them. .game-root and
// .game-top-layer carry the theme variables and type that .game-page provides
// inside the game. Scrolling behind is locked while mounted. React events
// still bubble through a portal, so they are stopped here - a tap in a popup
// must not reach the carousel underneath.
export default function TopLayerPortal({ children }) {
  useEffect(() => {
    const locked = [...document.querySelectorAll(SCROLLERS)].map((el) => {
      const previous = el.style.overflow
      el.style.overflow = 'hidden'
      return [el, previous]
    })
    return () => {
      for (const [el, previous] of locked) el.style.overflow = previous
    }
  }, [])

  return createPortal(
    <div
      className="game-root game-top-layer"
      onClick={stop}
      onPointerDown={stop}
      onPointerUp={stop}
      onTouchStart={stop}
      onTouchMove={stop}
      onTouchEnd={stop}
    >
      {children}
    </div>,
    document.body
  )
}
