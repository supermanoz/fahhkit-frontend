/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useState } from 'react'

// The loading screen's progress bar. It used to be driven by a 100 ms
// setInterval in GamePage that re-rendered the whole game page ten times a
// second; now the fill runs as a CSS animation (0 -> 100% over `durationMs`,
// started `startedAt`) and `cap` - how far the real load steps (location,
// sky, map) have got - just clamps it via max-width. Re-renders only this
// tiny component, and only when `cap` changes.
export default function GameLoadingBar({ startedAt, durationMs, cap }) {
  // Fixed at mount: a negative delay joins the animation where it would be
  // had it started at `startedAt` (the bar can remount mid-load).
  const [elapsedMs] = useState(() => Math.max(0, Date.now() - startedAt))
  return (
    <div className="game-loading-bar">
      <div
        className="game-loading-bar-fill"
        style={{
          animationDuration: `${durationMs}ms`,
          animationDelay: `-${elapsedMs}ms`,
          maxWidth: `${cap}%`,
        }}
      />
    </div>
  )
}
