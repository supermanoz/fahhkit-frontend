/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { memo, useEffect, useRef, useState } from 'react'
import AnimatedSprite from './AnimatedSprite'
import { resolveEmoteAsset } from '../utils/emotes'
import { getHeroSprite } from '../utils/heroSprites'
import { isPosterReady, preloadPoster } from '../utils/posterCache'

// One leaderboard-podium hero: the player's equipped emote on a loop, or the
// hero's idle pose when they have none (or it's too heavy for a phone, below).
//
// Only the 3 podium heroes ever animate, and each one is cheap to leave off:
// - it shows the sprite's tiny frame-0 poster straight away (AnimatedSprite
//   with active=false decodes nothing), then starts playing after `startDelay`
//   so the three don't decode and begin in the same frame and don't dance in
//   lockstep;
// - it plays only while the podium is on screen AND the page is visible.
//   Scrolled away or backgrounded -> active=false, which stops the loop and
//   lets the decoded sheets be freed. prefers-reduced-motion is honoured by
//   AnimatedSprite itself (it just keeps the still frame).

// One decoded emote can be ~130 MB (see utils/spriteSheetCache.js); three of
// them at once would get a low-end WebView killed. Past this size the podium
// plays the (small) idle pose instead of the emote.
export const MAX_PODIUM_SPRITE_BYTES = 48 * 1024 * 1024

export function spriteBytes(asset) {
  const w = asset.sheetFrameWidth || asset.frameWidth
  const h = asset.sheetFrameHeight || asset.frameHeight
  return (asset.sheets || []).reduce((n, s) => n + s.frames * w * h * 4, 0)
}

// The animation this podium hero should play.
export function pickPodiumAsset(heroName, emoteName) {
  const idle = getHeroSprite(heroName).poses.idle
  const emote = emoteName ? resolveEmoteAsset(heroName, emoteName) : null
  if (emote && spriteBytes(emote) <= MAX_PODIUM_SPRITE_BYTES) return emote
  return idle || null
}

function usePageVisible() {
  const [visible, setVisible] = useState(
    typeof document === 'undefined' || document.visibilityState !== 'hidden'
  )
  useEffect(() => {
    const onChange = () => setVisible(document.visibilityState !== 'hidden')
    document.addEventListener('visibilitychange', onChange)
    return () => document.removeEventListener('visibilitychange', onChange)
  }, [])
  return visible
}

function useInView(ref) {
  // No IntersectionObserver (very old WebView): assume visible.
  const [inView, setInView] = useState(
    typeof IntersectionObserver === 'undefined'
  )
  useEffect(() => {
    const node = ref.current
    if (!node || typeof IntersectionObserver === 'undefined') return undefined
    const io = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      { threshold: 0.01 }
    )
    io.observe(node)
    return () => io.disconnect()
  }, [ref])
  return inView
}

// False until the poster is decoded, so the hero fades in whole.
function usePosterReady(loader) {
  const [, setDecoded] = useState(null)
  const ready = isPosterReady(loader)
  const [failed, setFailed] = useState(null)
  useEffect(() => {
    if (isPosterReady(loader)) return undefined
    let alive = true
    preloadPoster(loader).then(() => {
      if (!alive) return
      if (isPosterReady(loader)) setDecoded(() => loader)
      else setFailed(() => loader)
    })
    return () => {
      alive = false
    }
  }, [loader])
  return ready || failed === loader
}

function PodiumHero({ heroName, emoteName, height, startDelay = 0 }) {
  const boxRef = useRef(null)
  const pageVisible = usePageVisible()
  const inView = useInView(boxRef)
  const [started, setStarted] = useState(startDelay <= 0)
  useEffect(() => {
    if (startDelay <= 0) return undefined
    const t = setTimeout(() => setStarted(true), startDelay)
    return () => clearTimeout(t)
  }, [startDelay])

  const asset = pickPodiumAsset(heroName, emoteName)
  const posterReady = usePosterReady(asset?.posterLoadUrl)
  return (
    <span
      ref={boxRef}
      className={`lb-podium-hero${posterReady ? '' : ' is-loading'}`}
      style={{ height }}
      data-testid="lb-podium-hero"
    >
      {asset && (
        <AnimatedSprite
          {...asset}
          height={height}
          active={started && inView && pageVisible}
          // Free the decoded sheets right away when the hero is paused
          // off-screen, instead of holding them for the default grace.
          releaseGraceMs={0}
        />
      )}
    </span>
  )
}

export default memo(PodiumHero)
