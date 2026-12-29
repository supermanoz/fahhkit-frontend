// Colour decisions for territories on the map - pure, so it is unit-tested.

const ACHROMATIC_BELOW = 0.1
const SILVER_LIGHTNESS = 0.85 // #D9D9D9

// Neon: the owner's hue, pushed bright and saturated (glow + line), with a
// near-white core so a thin line still reads as lit. Owner colours are earthy
// and dark; the fill keeps the plain owner colour. Black, grey and white have
// no hue (forcing saturation would turn them red), so they stay neutral.
function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex).trim())
  if (!m) return [255, 255, 255]
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1]
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))
}
function toHex(rgb) {
  return `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`
}
function rgbToHsl([r, g, b]) {
  r /= 255
  g /= 255
  b /= 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  if (!d) return [0, 0, l]
  const s = d / (1 - Math.abs(2 * l - 1))
  const h =
    max === r
      ? ((g - b) / d) % 6
      : max === g
        ? (b - r) / d + 2
        : (r - g) / d + 4
  return [(h * 60 + 360) % 360, s, l]
}
function hslToRgb([h, s, l]) {
  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = l - c / 2
  const [r, g, b] =
    h < 60
      ? [c, x, 0]
      : h < 120
        ? [x, c, 0]
        : h < 180
          ? [0, c, x]
          : h < 240
            ? [0, x, c]
            : h < 300
              ? [x, 0, c]
              : [c, 0, x]
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255]
}
export function neonColors(color) {
  const [h, s, l] = rgbToHsl(hexToRgb(color))
  const glow =
    s < ACHROMATIC_BELOW
      ? // Light silver, or the owner's own shade when that is lighter still.
        toHex(hslToRgb([0, 0, Math.max(SILVER_LIGHTNESS, l)]))
      : toHex(hslToRgb([h, Math.max(0.85, s), 0.6]))
  const core = toHex(hexToRgb(glow).map((v) => v + (255 - v) * 0.55))
  return { glow, core }
}

// Relative luminance (WCAG), 0 = black, 1 = white.
function luminance(color) {
  const [r, g, b] = hexToRgb(color).map((v) => {
    const c = v / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function isVeryDark(color, below = 0.03) {
  return luminance(color) < below
}

// Black, navy, deep brown and the like vanish into the night basemap at any
// opacity, so the map paints them as lifted graphite with a silver edge. Map
// paint only: popups, badges and the day map keep the owner's real colour.
const NIGHT_DARK_BELOW = 0.08
const NIGHT_DARK_STYLE = Object.freeze({
  fillColor: '#3A3D46',
  fillOpacity: 0.55,
  color: '#D5D8DE',
  weight: 2.5,
  opacity: 1,
})

// The Leaflet path options to lay over a territory's own, or null for none.
export function nightDarkStyle(ownerColor, night) {
  return night && isVeryDark(ownerColor, NIGHT_DARK_BELOW)
    ? NIGHT_DARK_STYLE
    : null
}
