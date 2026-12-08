/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useLayoutEffect, useRef, useState } from 'react'

const GAP = 8

// The player's name with badges (runner label, streak) beside it.
//   centered - everything fits with room to spare on both sides: the name is
//              dead centre, badges sit just right of it.
//   inline   - name + badges fit on one line but not symmetrically: they are
//              centred together.
//   stacked  - they don't fit: the name ellipsizes on its own line and the
//              badges wrap, left-aligned, onto a line under it.
// Badges are flex:none / nowrap and are never truncated; the name gives way.
export default function PlayerNameRow({ name, children }) {
  const rowRef = useRef(null)
  const nameRef = useRef(null)
  const asideRef = useRef(null)
  const [mode, setMode] = useState('centered')

  useLayoutEffect(() => {
    const row = rowRef.current
    if (!row) return undefined
    const measure = () => {
      const rowW = row.clientWidth
      const nameW = nameRef.current?.scrollWidth || 0
      const asideW = asideRef.current?.scrollWidth || 0
      if (!rowW || !asideW) return setMode('centered')
      if (nameW + 2 * (asideW + GAP) <= rowW) return setMode('centered')
      if (nameW + asideW + GAP <= rowW) return setMode('inline')
      return setMode('stacked')
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(measure)
    ro.observe(row)
    return () => ro.disconnect()
  }, [name, children])

  return (
    <p
      ref={rowRef}
      className={`game-menu-player-name game-menu-player-name-row is-${mode}`}
      data-layout={mode}
    >
      <span className="game-menu-player-name-side" aria-hidden="true" />
      <span ref={nameRef} className="game-menu-player-name-text">
        {name}
      </span>
      <span
        ref={asideRef}
        className="game-menu-player-name-side game-menu-player-name-aside"
      >
        {children}
      </span>
    </p>
  )
}
