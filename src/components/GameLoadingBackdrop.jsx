import { useEffect, useState } from 'react'
import { isSeasonActive } from '../theme/season'
import loadingBgWebp from '../assets/ui/loading/loading_bg.webp'
import loadingBgFallback from '../assets/ui/loading/loading_bg-fallback.jpg'
import './GameLoadingBackdrop.css'

// Kicks off the fetch the moment this module is evaluated (GamePage is an
// eager, non-lazy import - see App.jsx - so that's effectively as early as
// any of the game's own JS runs) rather than waiting for the component to
// mount and its <img> to be parsed.
// Season on: the winter image is preloaded below instead (original untouched).
if (typeof document !== 'undefined' && !isSeasonActive()) {
  const link = document.createElement('link')
  link.rel = 'preload'
  link.as = 'image'
  link.href = loadingBgWebp
  document.head.appendChild(link)
}

// Full-bleed photo background for the loading/splash overlay (GamePage's
// .game-loading-overlay, both the "Preparing your run…" state and the
// signed-out gate's fallback). A sibling of the logo/footer within that
// flex container - not stacked with z-index - so it has to come first in
// DOM order to paint behind them (flex items paint in DOM order for
// z-index:auto, per the flexbox spec's "treat as position: relative"
// stacking rule).
// `ignoreSeason`: always the regular artwork, never the seasonal one (the
// maintenance screen uses it).
// eslint-disable-next-line react/prop-types -- no prop-types dependency in this project
export default function GameLoadingBackdrop({ ignoreSeason = false }) {
  const [loaded, setLoaded] = useState(false)
  // Winter image, only fetched while the season is on. If it fails to load we
  // keep showing the regular loading screen.
  const [seasonUrl, setSeasonUrl] = useState(null)
  useEffect(() => {
    if (ignoreSeason || !isSeasonActive()) return undefined
    let dead = false
    import('../assets/season/loading-winter.webp').then(({ default: url }) => {
      const img = new Image()
      img.onload = () => !dead && setSeasonUrl(url)
      img.src = url // preload; onerror = stay on the regular screen
    })
    return () => {
      dead = true
    }
  }, [ignoreSeason])

  return (
    <div className="game-loading-bg">
      {seasonUrl ? (
        <picture>
          <img
            src={seasonUrl}
            alt=""
            className="game-loading-bg-img is-loaded"
            decoding="async"
          />
        </picture>
      ) : (
        <picture>
          <source srcSet={loadingBgWebp} type="image/webp" />
          <img
            src={loadingBgFallback}
            alt=""
            className={`game-loading-bg-img${loaded ? ' is-loaded' : ''}`}
            // React 18 only knows the lowercase DOM attribute (camelCase logs a
            // console.error); drop this disable if the app moves to React 19.
            // eslint-disable-next-line react/no-unknown-property
            fetchpriority="high"
            decoding="async"
            onLoad={() => setLoaded(true)}
          />
        </picture>
      )}
      <div className="game-loading-bg-scrim" />
    </div>
  )
}
