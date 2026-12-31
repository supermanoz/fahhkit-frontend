/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useEffect, useRef, useState } from 'react'
import { resolveFileUrl } from '../../api/client'
import { getHero, hasHero } from '../../utils/heroManifest'
import { SPRITE_FRAME_MS } from '../../utils/spriteTiming'
import {
  BOSS_FALLBACK,
  headBackgroundSize,
  headFramePosition,
  prefersReducedMotion as reduced,
} from '../../utils/phantomHead'
import './BossPortrait.css'

// THE boss picture, used by every place that draws a boss: the server's
// portraitUrl (a full URL or a stored file key), or - when there is none or it
// will not load - the Phantom's head tilt (BOSS_FALLBACK), cropped to the head,
// animated, in a round ring. It reuses the hero sheet that already ships (no
// new asset, no canvas): one element whose background-position steps through
// the sheet's own frames with a Web Animation. Everything is in percentages, so
// CSS alone decides how big it is.

export function PhantomHead({ className = '', label = '' }) {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    const { hero, emote: key, sheet: sheetIndex, head } = BOSS_FALLBACK
    if (!el || !hasHero(hero)) return undefined
    const emote = getHero(hero).emotes?.[key]
    const sheet = emote?.sheets?.[sheetIndex]
    if (!sheet?.loadUrl) return undefined
    const cell = {
      w: emote.sheetFrameWidth || emote.frameWidth,
      h: emote.sheetFrameHeight || emote.frameHeight,
    }
    const at = (i) => headFramePosition(i, sheet, cell, head)
    const n = emote.frameCount
    let cancelled = false
    let anim = null
    Promise.resolve(sheet.loadUrl())
      .then((url) => {
        if (cancelled) return
        el.style.backgroundImage = `url(${url})`
        el.style.backgroundSize = headBackgroundSize(sheet, cell, head)
        el.style.backgroundPosition = at(0)
        if (reduced() || typeof el.animate !== 'function') return
        anim = el.animate(
          Array.from({ length: n }, (_, i) => ({
            backgroundPosition: at(i),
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
  }, [])
  return (
    <i
      ref={ref}
      className={`boss-phantom ${className}`}
      data-testid="boss-phantom"
      role={label ? 'img' : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : 'true'}
    />
  )
}

// A picked-but-not-uploaded file (blob:/data:) is already a full address;
// everything else is a full URL or a stored file key.
function portraitSrc(portraitUrl) {
  const path = portraitUrl?.trim()
  if (!path) return null
  return /^(blob|data):/i.test(path) ? path : resolveFileUrl(path)
}

export default function BossPortrait({ boss, className = '', alt = '' }) {
  const src = portraitSrc(boss?.portraitUrl)
  // Remembers WHICH url failed, so a new boss gets tried again.
  const [failedSrc, setFailedSrc] = useState(null)
  if (!src || failedSrc === src) {
    return <PhantomHead className={className} label={alt} />
  }
  return (
    <img
      className={className}
      src={src}
      alt={alt}
      decoding="async"
      draggable={false}
      onError={() => setFailedSrc(src)}
    />
  )
}
