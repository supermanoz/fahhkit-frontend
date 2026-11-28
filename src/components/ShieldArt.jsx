/* eslint-disable react/prop-types -- no prop-types dependency in this project */
// One chunky cartoon shield per tier (small -> large): blue, purple, gold.
// Bigger tiers get an inner rim, a bigger crest and a sparkle, so they read as
// more premium. Pure SVG with the game's ink outline.
const TIERS = [
  { light: '#a9dcff', base: '#4aa3f0', dark: '#1f6fbf', tile: '#dcefff' },
  { light: '#d9b8ff', base: '#a066ee', dark: '#6a35b8', tile: '#ecdcff' },
  { light: '#ffe58a', base: '#f4b81c', dark: '#c4790c', tile: '#fff0bd' },
]
const INK = '#3d2b1a'
const BODY = 'M32 5L52 12V29C52 43 43.5 53.5 32 58C20.5 53.5 12 43 12 29V12Z'

export function tierIndex(index) {
  return Math.min(Math.max(index, 0), TIERS.length - 1)
}
export const tierTile = (index) => TIERS[tierIndex(index)].tile

export default function ShieldArt({ tier = 0, size = 56 }) {
  const i = tierIndex(tier)
  const t = TIERS[i]
  const id = `ss-grad-${i}`
  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
      className={`ss-art ss-art-${i}`}
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={t.light} />
          <stop offset="0.55" stopColor={t.base} />
          <stop offset="1" stopColor={t.dark} />
        </linearGradient>
      </defs>
      <path
        d={BODY}
        fill={`url(#${id})`}
        stroke={INK}
        strokeWidth="3.5"
        strokeLinejoin="round"
      />
      {i >= 1 && (
        <path
          d="M32 10L47 15.5V28.5C47 39.5 40.5 48 32 52C23.5 48 17 39.5 17 28.5V15.5Z"
          fill="none"
          stroke="#fff"
          strokeOpacity="0.7"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      )}
      {i === 0 && (
        <path
          d="M23 29L29 35L41 22"
          fill="none"
          stroke="#fff"
          strokeWidth="5.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {i === 1 && (
        <path
          d="M32 19L36 27.5L45 28.5L38.5 34.5L40.3 43.5L32 39.5L23.7 43.5L25.5 34.5L19 28.5L28 27.5Z"
          fill="#fff"
          stroke={INK}
          strokeWidth="2"
          strokeLinejoin="round"
        />
      )}
      {i >= 2 && (
        <>
          <path
            d="M20 38L18 23L26 29L32 19L38 29L46 23L44 38Z"
            fill="#fff6c9"
            stroke={INK}
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <path
            d="M52 5L53.5 8.5L57 10L53.5 11.5L52 15L50.5 11.5L47 10L50.5 8.5Z"
            fill="#fff"
            stroke={INK}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </>
      )}
      <path
        d="M17 16L25 13.5"
        stroke="#fff"
        strokeOpacity="0.8"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  )
}
