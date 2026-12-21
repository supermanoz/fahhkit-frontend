/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useEffect, useRef, useState } from 'react'
import { resolveFileUrl } from '../../api/client'
import { getHero, hasHero } from '../../utils/heroManifest'
import { SPRITE_FRAME_MS } from '../../utils/spriteTiming'
import {
  FALLBACK_EMOTE,
  FALLBACK_HERO,
  PHANTOM_HEAD,
  headFramePosition,
  prefersReducedMotion as reduced,
} from '../../utils/phantomHead'

// The round portrait of the in-run boss chip: the boss's picture, or - when it
// has none or will not load - the Phantom's emote 5 (the head tilt), cropped
// to the head. It reuses the hero sheet that already ships (no new asset, no
// canvas): one <div> whose background-position steps through the sheet's own
// frames with a Web Animation.

export function PhantomHead({ className = '', size = 46 }) {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    if (!el || !hasHero(FALLBACK_HERO)) return undefined
    const emote = getHero(FALLBACK_HERO).emotes?.[FALLBACK_EMOTE]
    const sheet = emote?.sheets?.[0]
    if (!sheet?.loadUrl) return undefined
    const cell = {
      w: emote.sheetFrameWidth || emote.frameWidth,
      h: emote.sheetFrameHeight || emote.frameHeight,
    }
    const s = size / PHANTOM_HEAD.w
    const n = emote.frameCount
    let cancelled = false
    let anim = null
    Promise.resolve(sheet.loadUrl())
      .then((url) => {
        if (cancelled) return
        el.style.backgroundImage = `url(${url})`
        el.style.backgroundSize = `${sheet.cols * cell.w * s}px ${sheet.rows * cell.h * s}px`
        el.style.backgroundPosition = headFramePosition(
          0,
          sheet.cols,
          cell,
          PHANTOM_HEAD,
          s
        )
        if (reduced() || typeof el.animate !== 'function') return
        anim = el.animate(
          Array.from({ length: n }, (_, i) => ({
            backgroundPosition: headFramePosition(
              i,
              sheet.cols,
              cell,
              PHANTOM_HEAD,
              s
            ),
            offset: i / n,
            easing: 'steps(1, end)',
          })),
          { duration: n * SPRITE_FRAME_MS, iterations: Infinity }
        )
      })
      .catch(() => {})
    return () => {
      cancelled = true
      anim?.cancel()
    }
  }, [size])
  return (
    <i
      ref={ref}
      className={className}
      data-testid="boss-phantom"
      aria-hidden="true"
      style={{ width: size, height: size }}
    />
  )
}

export default function BossPortrait({ boss, className = '', size = 46 }) {
  const src = boss?.portraitUrl ? resolveFileUrl(boss.portraitUrl) : null
  const [failedSrc, setFailedSrc] = useState(null)
  if (!src || failedSrc === src) {
    return <PhantomHead className={`${className} is-phantom`} size={size} />
  }
  return (
    <img
      className={className}
      src={src}
      alt=""
      decoding="async"
      draggable={false}
      onError={() => setFailedSrc(src)}
    />
  )
}
