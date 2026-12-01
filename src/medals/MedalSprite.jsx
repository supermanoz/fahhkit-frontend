/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from 'framer-motion'
import { useAppActive } from '../hooks/useAppActive'
import { useImageStatus } from '../hooks/useImageStatus'
import { IconTrophy } from '../components/GameIcons'
import { MEDAL_SPRITES } from './manifest'
import { getMedalArt } from './getMedalArt'
import { subscribeMedal } from './ticker'
import './medals.css'

// The one medal image for the whole app.
//   medal     a store item / owned item (art resolved by getMedalArt)
//   size      edge in px
//   animated  false = poster only (dense lists)
// Animates only while near the viewport, the app is foregrounded and the user
// has not asked for reduced motion (then the poster stays). The sheet is
// fetched lazily the first time the medal really animates.

let observer
const watchers = new WeakMap()
function watch(el, cb) {
  if (typeof IntersectionObserver === 'undefined') {
    cb(true)
    return () => {}
  }
  observer ||= new IntersectionObserver(
    (entries) =>
      entries.forEach((e) => watchers.get(e.target)?.(e.isIntersecting)),
    { rootMargin: '80px' }
  )
  watchers.set(el, cb)
  observer.observe(el)
  return () => {
    watchers.delete(el)
    observer.unobserve(el)
  }
}

export default function MedalSprite({
  medal,
  size = 56,
  animated = true,
  className = '',
}) {
  const art = getMedalArt(medal)
  const spec = art.key ? MEDAL_SPRITES.get(art.key) : null
  const ref = useRef(null)
  const [near, setNear] = useState(false)
  const appActive = useAppActive()
  const reduced = useReducedMotion()
  const [sheetUrl, setSheetUrl] = useState(null)

  useEffect(() => {
    const el = ref.current
    return el ? watch(el, setNear) : undefined
  }, [])

  const wantsMotion = Boolean(spec && animated && near && appActive && !reduced)

  useEffect(() => {
    if (!wantsMotion) return undefined
    let cancelled = false
    spec.loadSheet().then((u) => !cancelled && setSheetUrl(u))
    return () => {
      cancelled = true
    }
  }, [wantsMotion, spec])

  const status = useImageStatus(wantsMotion ? sheetUrl : null)
  const sheetRef = useRef(null)
  const playing = wantsMotion && status === 'loaded'

  useEffect(() => {
    const el = sheetRef.current
    if (!playing || !el) return undefined
    return (
      subscribeMedal(el, { frames: spec.frames, fps: spec.fps }) || undefined
    )
  }, [playing, spec])

  const box = { width: size, height: size }
  return (
    <span
      ref={ref}
      className={`medal-sprite ${className}`}
      style={box}
      role="img"
      aria-label={art.name}
    >
      {spec ? (
        <>
          {near && (
            <span
              className="medal-sprite-layer"
              style={{ backgroundImage: `url(${spec.poster})` }}
            />
          )}
          {playing && (
            <span
              ref={sheetRef}
              className="medal-sprite-layer medal-sprite-sheet"
              style={{ backgroundImage: `url(${sheetUrl})` }}
            />
          )}
        </>
      ) : (
        <span className="medal-sprite-icon">
          <IconTrophy aria-hidden="true" />
        </span>
      )}
    </span>
  )
}
