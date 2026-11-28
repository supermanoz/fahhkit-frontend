/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useCallback, useEffect, useRef } from 'react'
import AnimatedSprite from '../AnimatedSprite'
import { getMascotAnimation, timelinePos } from '../../utils/mascotManifest'
import './GuruMonk.css'

// The Guru Monk mascot as a reusable component. Named animations (see
// src/assets/mascots/gurumonk/manifest.json; paced by the manifest's `fps`,
// every display refresh cross-fades between neighbouring frames so the few
// frames move smoothly):
//   idle  - standing, subtle loop
//   idle2 - standing, second idle variation
//   fly   - intro once (stands, settles seated, glow starts), then the hover
//           loops while mounted; `phase="leave"` plays the closing frames
// Loading: the sheet is fetched + decoded (createImageBitmap, awaited before
// the first frame) only while this is mounted and released the moment it
// unmounts (AnimatedSprite + spriteSheetCache, grace 0); nothing is
// preloaded. prefers-reduced-motion shows the static first frame.
// `height` is the on-screen height in px; width follows the frame ratio.
export default function GuruMonk({
  animation = 'idle',
  height = 200,
  phase = 'enter', // fly only: 'enter' (intro + hover loop) | 'leave' (outro)
  glow = false, // soft ground glow, a static gradient (no per-frame filter)
  className = '',
}) {
  const anim = getMascotAnimation('gurumonk', animation)
  // When the phase flips to 'leave' the outro clock starts, WITHOUT
  // remounting the sprite (a remount would drop the decoded sheet and flash
  // the static frame mid-exit).
  const leaveAtRef = useRef(null)
  useEffect(() => {
    leaveAtRef.current = phase === 'leave' ? performance.now() : null
  }, [phase])
  const frameAt = useCallback(
    (elapsed, now) =>
      timelinePos(
        anim.timeline,
        anim.fps,
        elapsed,
        leaveAtRef.current == null
          ? null
          : Math.max(0, now - leaveAtRef.current)
      ),
    [anim]
  )
  if (!anim) return null
  return (
    <span
      className={`guru-monk guru-monk-${animation}${glow ? ' has-glow' : ''} ${className}`}
      data-testid="guru-monk"
      data-animation={animation}
    >
      <AnimatedSprite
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
