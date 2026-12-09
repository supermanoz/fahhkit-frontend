// The map's night look is a CSS filter chain over the whole canvas (see
// PHASE_FILTERS.night in mapAmbience.js). Everything we draw on the map is
// filtered too, so "white clouds" would come out near-black at night. This
// models that chain (sRGB, same matrices as the CSS filter spec) so the night
// palette can be defined as the colour we WANT to see and turned into the
// colour to paint. The chain is affine per pixel, so blending commutes with it
// (tint opacity included) as long as nothing clamps.

const clamp = (x) => Math.min(255, Math.max(0, x))

function hueMatrix(deg) {
  const a = (deg * Math.PI) / 180
  const c = Math.cos(a)
  const s = Math.sin(a)
  return [
    [
      0.213 + c * 0.787 - s * 0.213,
      0.715 - c * 0.715 - s * 0.715,
      0.072 - c * 0.072 + s * 0.928,
    ],
    [
      0.213 - c * 0.213 + s * 0.143,
      0.715 + c * 0.285 + s * 0.14,
      0.072 - c * 0.072 - s * 0.283,
    ],
    [
      0.213 - c * 0.213 - s * 0.787,
      0.715 - c * 0.715 + s * 0.715,
      0.072 + c * 0.928 + s * 0.072,
    ],
  ]
}
function satMatrix(s) {
  return [
    [0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s],
    [0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s],
    [0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s],
  ]
}
const mul = (m, v) => m.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2])
function inv3(m) {
  const [[a, b, c], [d, e, f], [g, h, i]] = m
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g)
  return [
    [(e * i - f * h) / det, (c * h - b * i) / det, (b * f - c * e) / det],
    [(f * g - d * i) / det, (a * i - c * g) / det, (c * d - a * f) / det],
    [(d * h - e * g) / det, (b * g - a * h) / det, (a * e - b * d) / det],
  ]
}

// The night phase's chain with the common "partly cloudy" sky (no sky filter).
export const NIGHT_CHAIN = [
  { f: 'invert' },
  { f: 'hue', deg: 180 },
  { f: 'brightness', v: 1.08 },
  { f: 'contrast', v: 1.02 },
  { f: 'saturate', v: 1.3 },
]

const step = (s, c) => {
  switch (s.f) {
    case 'invert':
      return c.map((x) => 255 - x)
    case 'hue':
      return mul(hueMatrix(s.deg), c)
    case 'brightness':
      return c.map((x) => x * s.v)
    case 'contrast':
      return c.map((x) => (x - 127.5) * s.v + 127.5)
    case 'saturate':
      return mul(satMatrix(s.v), c)
    default:
      return c
  }
}
const unstep = (s, c) => {
  switch (s.f) {
    case 'invert':
      return c.map((x) => 255 - x)
    case 'hue':
      return mul(hueMatrix(-s.deg), c)
    case 'brightness':
      return c.map((x) => x / s.v)
    case 'contrast':
      return c.map((x) => (x - 127.5) / s.v + 127.5)
    case 'saturate':
      return mul(inv3(satMatrix(s.v)), c)
    default:
      return c
  }
}

export const applyChain = (rgb, chain = NIGHT_CHAIN) =>
  chain.reduce((c, s) => step(s, c), rgb).map((x) => clamp(Math.round(x)))

// The colour to paint so that, after the chain, it reads as `target`.
export const preImage = (target, chain = NIGHT_CHAIN) =>
  [...chain]
    .reverse()
    .reduce((c, s) => unstep(s, c), target)
    .map((x) => clamp(Math.round(x)))
