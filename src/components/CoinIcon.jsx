/* eslint-disable react/prop-types -- no prop-types dependency in this project */

// THE Fahhcoin coin: the same face as the HUD balance pill and every shop
// price (.game-coin, GamePage.css). Use this instead of a one-off coin icon.
// `size` (px) scales it; default 16.
export default function CoinIcon({ size, className = '', style }) {
  return (
    <span
      className={`game-coin ${className}`.trim()}
      aria-hidden="true"
      style={size ? { width: size, height: size, ...style } : style}
    />
  )
}
