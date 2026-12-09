/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useLayoutEffect, useRef, useState } from 'react'
import { getStageAnchors, stageForFrame } from '../utils/stageAnchors'
import './HeroStage.css'

// The hero-coloured platform background shown behind every hero sprite/
// emote - the shared wrapper every screen that plays a hero animation
// (HeroDetailModal's HeroEmoteStage, EmoteShowcase's pedestal, the Me tab's
// hero display, AthleteTerritoryProfilePanel's profile popup, HeroGallery's
// roster carousel) renders its sprite inside, so they all get the same
// stage (src/assets/ui/stage/stage-*.webp, anchored by utils/stageAnchors.js).
//
// `children` is either a plain node (rendered as-is - only HeroDetailModal
// does this, see its own call site for why) or a function
// `(heroHeight) => node`: this component measures its OWN rendered box via
// ResizeObserver and hands back 0.65 * the box width (capped to fit the box
// height), so a hero is sized off the box it stands in, not its sprite.
//
// Only the art layer clips (the extra clouds crop at the box edge); the hero
// is never clipped, and a hero that's briefly mid-measurement (before the very first
// ResizeObserver callback) must not get clipped while it settles.
export default function HeroStage({
  hero,
  children,
  className = '',
  fullBleed = false,
}) {
  const anchors = getStageAnchors(hero)
  const stageRef = useRef(null)
  const [box, setBox] = useState({ w: 0, h: 0 })

  useLayoutEffect(() => {
    const el = stageRef.current
    if (!el) return undefined
    setBox({ w: el.clientWidth, h: el.clientHeight })
    if (typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(([entry]) =>
      setBox({ w: entry.contentRect.width, h: entry.contentRect.height })
    )
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // One placement for every use (shop card, modal, profile, PvP...): only
  // the frame size differs. See utils/stageAnchors.js.
  const layout = box.w && box.h ? stageForFrame(anchors, box.w, box.h) : null
  const heroHeight = layout ? Math.round(layout.heroH) : 0

  return (
    <div ref={stageRef} className={`hero-stage ${className}`}>
      <div className="hero-stage-clip" aria-hidden="true">
        {layout && (
          <>
            <img
              decoding="async"
              className="hero-stage-bg"
              src={anchors.src}
              alt=""
              style={{
                width: layout.width,
                height: layout.height,
                left: layout.left,
                top: layout.top,
              }}
            />
            <span
              className="hero-stage-shadow"
              style={{
                width: layout.shadowW,
                height: layout.shadowW * 0.28,
                left: layout.feet.x,
                top: layout.feet.y,
                '--stage-shadow': anchors.color,
              }}
            />
          </>
        )}
      </div>
      <div
        className={`hero-stage-figure ${fullBleed ? 'is-full' : ''}`}
        style={
          layout && !fullBleed ? { bottom: box.h - layout.feet.y } : undefined
        }
      >
        {typeof children === 'function' ? children(heroHeight) : children}
      </div>
    </div>
  )
}
