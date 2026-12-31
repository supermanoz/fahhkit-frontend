/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useImperativeHandle, useState } from 'react'
import { createPortal } from 'react-dom'
import { useHeroBubble } from '../hooks/useHeroBubble'
import './HeroBubble.css'

function Pill({ text, shownAt }) {
  // The marker is rebuilt when the hero's pose changes: carry on mid-animation
  // instead of fading in a second time.
  const [delay] = useState(() => shownAt - Date.now())
  return (
    <span className="hero-bubble" style={{ animationDelay: `${delay}ms` }}>
      {text}
    </span>
  )
}

// Owns the idle timer, so a bubble re-renders only this, not the map or page.
// `slot` is the element inside the hero's map marker to draw into; `tapRef`
// gets the function a tap on the hero calls.
export default function HeroBubble({ slot, tapRef, idle, name, level }) {
  const { bubble, say } = useHeroBubble({ idle, name, level })
  useImperativeHandle(tapRef, () => say, [say])
  if (!slot || !bubble) return null
  return createPortal(<Pill key={bubble.shownAt} {...bubble} />, slot)
}
