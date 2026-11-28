/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useEffect, useMemo, useState } from 'react'
import AnimatedSprite from '../AnimatedSprite'
import { getMascotAnimation, timelineFrameAt } from '../../utils/mascotManifest'
import './GuruMonk.css'

// The Guru Monk mascot as a reusable component. Named animations (see
// src/assets/mascots/gurumonk/manifest.json):
//   idle  - standing, subtle loop
//   idle2 - standing, second idle variation
//   fly   - stands, settles seated, hovers with a glow; `phase="leave"`
//           plays the closing frames (lands + stands up)
// Loading: the sheet is fetched + decoded only while this is mounted and
// released the moment it unmounts (AnimatedSprite + spriteSheetCache, grace
// 0), nothing is preloaded. prefers-reduced-motion shows a static frame.
// `height` is the on-screen height in px; width follows the frame ratio.
export default function GuruMonk({
  animation = 'idle',
  height = 200,
  phase = 'enter', // fly only: 'enter' (intro + hover loop) | 'leave' (outro)
  glow = false, // soft ground glow, a static gradient (no per-frame filter)
  className = '',
}) {
  const anim = getMascotAnimation('gurumonk', animation)
  // Restart the sprite's clock when the phase flips (enter -> leave).
  const [phaseKey, setPhaseKey] = useState(phase)
  useEffect(() => setPhaseKey(phase), [phase])
  const frameAt = useMemo(
    () => (anim ? timelineFrameAt(anim.timeline, phaseKey) : undefined),
    [anim, phaseKey]
  )
  if (!anim) return null
  return (
    <span
      className={`guru-monk guru-monk-${animation}${glow ? ' has-glow' : ''} ${className}`}
      data-testid="guru-monk"
      data-animation={animation}
    >
      <AnimatedSprite
        key={phaseKey}
        frameCount={anim.frameCount}
        frameWidth={anim.frameWidth}
        frameHeight={anim.frameHeight}
        sheets={anim.sheets}
        height={height}
        active
        releaseGraceMs={0}
        frameAt={frameAt}
      />
    </span>
  )
}
