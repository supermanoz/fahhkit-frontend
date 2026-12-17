/* eslint-disable react/prop-types -- no prop-types dependency in this project */
// Winter art, inlined from the supplied SVGs (no image requests). All of it is
// decoration: aria-hidden and pointer-events none (see season-winter.css).

const LEAF = 'M0 0Q8 -16 26 -10Q22 4 6 4Q16 -2 0 0Z'
const LEAVES = [
  [42.84232335022705, 67.0, -80],
  [57.5760177606884, 49.44106675414745, 20],
  [88.53922027398261, 35.00268830119427, -40],
  [133.0, 42.842323350227055, 60],
]
const BERRIES = [
  [48.0, 59.4],
  [63.1, 45.3],
  [54.2, 52.5],
]

function Ring({ id, open }) {
  return (
    <svg
      className={`season-ring-img season-ring-${open ? 'open' : 'closed'}`}
      viewBox="0 0 200 200"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <radialGradient id={id} cx=".4" cy=".3" r=".9">
          <stop offset="0" stopColor="#ffb35c" />
          <stop offset="1" stopColor="#e0701a" />
        </radialGradient>
      </defs>
      <circle cx="100" cy="100" r="76" fill="#1a1620" />
      <circle cx="100" cy="100" r="72" fill="#2e9e57" />
      <circle cx="100" cy="100" r="60" fill="#1a1620" />
      <circle cx="100" cy="100" r="57" fill="#1f7a42" />
      <circle cx="100" cy="100" r="56" fill="#1a1620" />
      <circle cx="100" cy="100" r="50" fill={`url(#${id})`} />
      {LEAVES.map(([x, y, r]) => (
        <path
          key={x}
          d={LEAF}
          transform={`translate(${x} ${y}) rotate(${r}) scale(1.15)`}
          fill="#2e9e57"
          stroke="#1a1620"
          strokeWidth="3"
          strokeLinejoin="round"
        />
      ))}
      {BERRIES.map(([cx, cy]) => (
        <circle
          key={cx}
          cx={cx}
          cy={cy}
          r="7"
          fill="#e5383b"
          stroke="#1a1620"
          strokeWidth="3"
        />
      ))}
      <circle
        cx="100"
        cy="100"
        r="27"
        fill="#fff"
        stroke="#1a1620"
        strokeWidth="4"
      />
      {open ? (
        <>
          <path
            d="M89 89L111 111M111 89L89 111"
            stroke="#1a1620"
            strokeWidth="9"
            strokeLinecap="round"
          />
          <path
            d="M89 89L111 111M111 89L89 111"
            stroke="#e5383b"
            strokeWidth="5"
            strokeLinecap="round"
          />
        </>
      ) : (
        <circle cx="100" cy="100" r="13" fill="#f08a24" />
      )}
      <ellipse
        cx="80"
        cy="66"
        rx="15"
        ry="7.5"
        fill="#fff"
        fillOpacity=".6"
        transform="rotate(-28 80 66)"
      />
    </svg>
  )
}

// Holly ring over the big round menu button. Both states are stacked and
// cross-faded (opacity + rotate only, 150 ms - see season-winter.css).
export function HollyRing({ open }) {
  return (
    <span className={`season-ring${open ? ' is-open' : ''}`} aria-hidden="true">
      <Ring id="season-ring-g1" open={false} />
      <Ring id="season-ring-g2" open />
    </span>
  )
}

// Gift box for the daily reward (replaces the chest art).
export function GiftBox({ className = '' }) {
  return (
    <svg
      className={className}
      viewBox="0 0 112 112"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="season-gift-bx" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ff7b7b" />
          <stop offset="1" stopColor="#c81d32" />
        </linearGradient>
        <linearGradient id="season-gift-rb" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff0a0" />
          <stop offset="1" stopColor="#f2a900" />
        </linearGradient>
        <clipPath id="season-gift-cp">
          <rect x="18" y="52" width="76" height="52" rx="7" />
          <rect x="12" y="38" width="88" height="20" rx="6" />
        </clipPath>
      </defs>
      <rect
        x="18"
        y="52"
        width="76"
        height="52"
        rx="7"
        fill="url(#season-gift-bx)"
        stroke="#2a2438"
        strokeWidth="4"
      />
      <rect
        x="12"
        y="38"
        width="88"
        height="20"
        rx="6"
        fill="#ff6070"
        stroke="#2a2438"
        strokeWidth="4"
      />
      <rect
        x="47"
        y="38"
        width="18"
        height="66"
        fill="url(#season-gift-rb)"
        stroke="#2a2438"
        strokeWidth="3.5"
      />
      <path
        d="M56 38C42 14 16 20 28 34c8 8 20 4 28 4zM56 38C70 14 96 20 84 34c-8 8-20 4-28 4z"
        fill="url(#season-gift-rb)"
        stroke="#2a2438"
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <circle
        cx="56"
        cy="38"
        r="8"
        fill="#f7b500"
        stroke="#2a2438"
        strokeWidth="3.5"
      />
      <g clipPath="url(#season-gift-cp)">
        <path
          d="M24 36l16 0-26 76h-16z"
          fill="#fff"
          opacity=".42"
          transform="translate(30 0)"
        />
        <path
          d="M24 36l7 0-26 76h-7z"
          fill="#fff"
          opacity=".35"
          transform="translate(52 0)"
        />
      </g>
      <path
        d="M20 66v26"
        stroke="#fff"
        strokeWidth="5"
        strokeLinecap="round"
        opacity=".5"
      />
    </svg>
  )
}

const DRIFT_TOP =
  'M0 16C0 10 6 8 12 8C16 2 26 2 32 6C40 0 54 1 60 6C68 1 82 1 90 6C98 0 112 1 118 6C126 1 140 1 148 6C156 2 168 3 174 7C182 5 192 8 194 11C198 12 200 14 200 16'

// Static snow drift for the top edge of a popup's title ribbon: white wavy top,
// three small drips, light blue-grey edge. Positioned by .season-snow.
export function SnowDrift({ className = 'season-snow', edge = '#cfdcec' }) {
  return (
    <svg
      className={className}
      viewBox="0 0 200 22"
      aria-hidden="true"
      focusable="false"
      preserveAspectRatio="none"
    >
      {[
        'M38 14v5a3 3 0 0 0 6 0v-5z',
        'M94 14v6a3 3 0 0 0 6 0v-6z',
        'M150 14v4a3 3 0 0 0 6 0v-4z',
      ].map((d) => (
        <path key={d} d={d} fill="#fff" stroke={edge} strokeWidth="2" />
      ))}
      <path d={`${DRIFT_TOP}L200 16L0 16Z`} fill="#fff" />
      <path
        d={DRIFT_TOP}
        fill="none"
        stroke={edge}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

// Small holly sprig (two dark green leaves, three red berries) for the top-left
// corner of the menu header. Static decoration.
export function HollySprig() {
  const leaf = 'M0 0Q7 -13 22 -8Q19 4 5 4Q13 -2 0 0Z'
  return (
    <svg
      className="season-holly"
      viewBox="0 0 40 32"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d={leaf}
        transform="translate(17 20) rotate(-155) scale(1.05)"
        fill="#1f6b3a"
        stroke="#1a1620"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path
        d={leaf}
        transform="translate(17 20) rotate(-20) scale(1.05)"
        fill="#2a8a4a"
        stroke="#1a1620"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      {[
        [13, 22],
        [20, 25],
        [17, 18],
      ].map(([cx, cy]) => (
        <circle
          key={cx}
          cx={cx}
          cy={cy}
          r="4.2"
          fill="#e5383b"
          stroke="#1a1620"
          strokeWidth="2"
        />
      ))}
    </svg>
  )
}

// Snow drift + holly sprig on the menu's top dropdown header (see
// .season-winter .game-menu-picker-current in season-winter.css).
export function MenuHeaderArt() {
  return (
    <>
      <SnowDrift className="season-snow season-snow-header" edge="#96b0d0" />
      <HollySprig />
    </>
  )
}
