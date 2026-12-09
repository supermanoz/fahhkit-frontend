/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useEffect, useRef, useState } from 'react'
import { getHeroStageConfig } from '../utils/heroStageConfig'
import {
  PODIUM_FEET,
  PODIUM_HERO_HEIGHT,
  getHeroPodium,
} from '../config/heroPodium'
import './HeroPodium.css'

// The one hero-on-a-podium preview, shared by Shop > Heroes and the Me /
// player profile screens so they can't drift apart.
//
// `hero` is a hero object ({ name, id }) or a hero name; it picks the podium
// image through config/heroPodium.js. `children` is a function
// `(heroHeight) => node` rendering the hero (idle sprite, equipped emote...).
//
// The container is the podium image's own aspect ratio (CSS), so the hero is
// sized off the container's measured height (PODIUM_HERO_HEIGHT of it) and
// anchored by the FEET at PODIUM_FEET. The idle frame has a little transparent
// margin under the boots (feetMargin, see heroStageConfig.js), which is pushed
// back down so the boots - not the frame's bottom edge - sit on that point.
export default function HeroPodium({ hero, children, className = '' }) {
  const ref = useRef(null)
  const [boxHeight, setBoxHeight] = useState(0)

  useEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const ro = new ResizeObserver(([entry]) =>
      setBoxHeight(entry.contentRect.height)
    )
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const heroHeight = Math.round(boxHeight * PODIUM_HERO_HEIGHT)
  const name = typeof hero === 'string' ? hero : hero?.name
  const { feetMargin } = getHeroStageConfig(name)

  return (
    <div
      ref={ref}
      className={`hero-podium ${className}`}
      style={{
        backgroundImage: `url(${getHeroPodium(hero)})`,
        '--feet-x': `${PODIUM_FEET.x * 100}%`,
        '--feet-y': `${PODIUM_FEET.y * 100}%`,
        '--hero-h': `${heroHeight}px`,
        '--feet-drop': `${Math.round(feetMargin * heroHeight)}px`,
      }}
    >
      <span className="hero-podium-shadow" aria-hidden="true" />
      <div className="hero-podium-hero">
        {heroHeight > 0 && children(heroHeight)}
      </div>
    </div>
  )
}
