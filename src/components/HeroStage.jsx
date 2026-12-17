/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useEffect, useRef, useState } from 'react'
import { getHeroStageConfig } from '../utils/heroStageConfig'
import {
  PODIUM_FEET,
  PODIUM_HERO_HEIGHT,
  getHeroPodium,
} from '../config/heroPodium'
import './HeroStage.css'

// The podium background shown behind every hero sprite/emote - the shared
// wrapper for HeroDetailModal, EmoteShowcase and the PvP figures. The image
// comes from config/heroPodium.js's getHeroPodium (the same hero -> podium
// mapping HeroPodium.jsx uses for the Shop list and the Me / profile screens).
//
// The podium art is an inner box (.hero-stage-art) of the podium's own aspect
// ratio filling the stage's height; the hero is sized PODIUM_HERO_HEIGHT of
// that box's measured height and its FEET are anchored at PODIUM_FEET, with
// the idle frame's transparent margin under the boots (feetMargin) pushed back
// down - exactly as HeroPodium.jsx does.
//
// `children` is a plain node (fullBleed: HeroDetailModal's slider fills the
// area above the feet itself) or a function `(heroHeight) => node`.
export default function HeroStage({
  hero,
  children,
  className = '',
  fullBleed = false,
}) {
  const name = typeof hero === 'string' ? hero : hero?.name
  const { feetMargin } = getHeroStageConfig(name)
  const artRef = useRef(null)
  const [artHeight, setArtHeight] = useState(0)
  const [scale, setScale] = useState(PODIUM_HERO_HEIGHT)

  useEffect(() => {
    const el = artRef.current
    if (!el) return undefined
    const ro = new ResizeObserver(([entry]) => {
      setArtHeight(entry.contentRect.height)
      // --hero-scale lets a call site that hides the podium (the PvP arena,
      // which stands heroes on its own artwork) size the hero differently.
      const v = parseFloat(
        getComputedStyle(el).getPropertyValue('--hero-scale')
      )
      setScale(v > 0 ? v : PODIUM_HERO_HEIGHT)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const heroHeight = Math.round(artHeight * scale)

  return (
    <div
      className={`hero-stage ${className}`}
      style={{
        '--feet-x': `${PODIUM_FEET.x * 100}%`,
        '--feet-y': `${PODIUM_FEET.y * 100}%`,
        '--hero-h': `${heroHeight}px`,
        '--feet-drop': `${Math.round(feetMargin * heroHeight)}px`,
      }}
    >
      <div ref={artRef} className="hero-stage-art">
        <img
          decoding="async"
          className="hero-stage-bg"
          src={getHeroPodium(hero)}
          alt=""
          aria-hidden="true"
          loading="lazy"
          width={1199}
          height={1312}
        />
        <div className={`hero-stage-figure ${fullBleed ? 'is-full' : ''}`}>
          {typeof children === 'function'
            ? heroHeight > 0 && children(heroHeight)
            : children}
        </div>
      </div>
    </div>
  )
}
