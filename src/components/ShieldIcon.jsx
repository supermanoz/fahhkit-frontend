/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import ShieldArt from './ShieldArt'
import './ShieldIcon.css'
import { getShieldArt } from '../config/shieldArt'
import { shieldDisplayName, shieldTierIndex } from '../utils/shield'

// The shield picture used everywhere a shield appears. Picks the artwork from
// the central registry (config/shieldArt.js) by the item's name / id, else
// falls back to the old SVG shield for that tier.
//   size: px height of the picture (width follows); `fill`: store-card mode,
//   the image fills its (fixed-aspect) tile, see .sh-window in ShieldHub.css.
export default function ShieldIcon({ item, tier, size = 40, fill = false }) {
  const art = getShieldArt(item, item ? shieldDisplayName(item) : '')
  if (!art) {
    return <ShieldArt tier={tier ?? shieldTierIndex(item)} size={size} />
  }
  const aspect = art.w / art.h
  return (
    <img
      className={`shield-icon${fill ? ' is-fill' : ''}`}
      src={art.src}
      width={fill ? undefined : Math.round(size * aspect)}
      height={fill ? undefined : size}
      alt=""
      aria-hidden="true"
      loading="lazy"
      decoding="async"
      draggable="false"
    />
  )
}
