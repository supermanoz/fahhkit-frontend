import { CLOUD_ASPECT, CLOUD_SPRITE_PX } from './cloudField'
import { preImage } from './cssFilterMath'

// Cartoon cloud sprites, rasterised in code (no asset, no canvas, so they also
// run in tests): flat white body made of 3-5 round bumps on a flat base, a thin
// blue-gray outline (2 css px = 4 image px at pixelRatio 2), and one flat
// lavender band along the underside. No gradients. Each kind (s/m/l) also has
// a mirrored variant (a/b) so repeats don't read as copies. A matching soft
// shadow sprite shares the exact canvas, so the shadow offset scales with the
// map and never needs a pixel translate.

// Colours are written as the look we WANT on screen. The map's night look is
// a CSS filter (invert + hue-rotate ...) over the whole canvas and our layers
// sit under it, so the dark set is converted to the colour to PAINT
// (cssFilterMath.js) - painting "white clouds" directly would come out black,
// and a "dim" tint would come out lighter than the untouched zone.
const WANT = {
  light: {
    fill: [255, 255, 255],
    outline: [150, 166, 204],
    under: [222, 216, 246],
    shadow: [112, 124, 168],
    lockBody: [242, 169, 0],
    lockInk: [120, 78, 0],
    pillFill: [255, 255, 255],
    pillOutline: [170, 184, 214],
    pillShadow: [196, 192, 232],
    text: [46, 52, 100],
    tint: [176, 170, 236],
    rim: [190, 244, 255],
    mist: [236, 230, 255],
    sparkle: [255, 255, 255],
    shadowAlpha: 0.3,
    tintOpacity: 0.4,
  },
  // Night/dark map: softer lavender-white clouds so they do not glare, and a
  // dark veil outside (the night zone is near-black already; the veil only
  // ever darkens it - it must never come out LIGHTER than the clear zone -
  // and the lavender mist, clouds and rim carry the rest of the look).
  dark: {
    fill: [244, 246, 255],
    outline: [118, 130, 176],
    under: [166, 162, 212],
    shadow: [2, 3, 14],
    lockBody: [242, 169, 0],
    lockInk: [120, 78, 0],
    pillFill: [244, 246, 255],
    pillOutline: [118, 130, 176],
    pillShadow: [60, 62, 110],
    text: [46, 52, 100],
    tint: [0, 0, 10],
    rim: [190, 244, 255],
    mist: [150, 140, 220],
    sparkle: [255, 255, 255],
    shadowAlpha: 0.45,
    tintOpacity: 0.5,
  },
}
const PAINT_KEYS = Object.keys(WANT.light).filter((k) =>
  Array.isArray(WANT.light[k])
)
export const CLOUD_THEMES = {
  light: { ...WANT.light },
  dark: {
    ...WANT.dark,
    ...Object.fromEntries(PAINT_KEYS.map((k) => [k, preImage(WANT.dark[k])])),
  },
}
// What each theme is meant to look like on screen (tests check the filter
// maths against it).
export const WANTED_LOOK = WANT
export const rgbCss = (c) => `rgb(${c[0]}, ${c[1]}, ${c[2]})`

// Bumps in units of the sprite width: [cx, cy, r]; flat base at `base`.
const LAYOUTS = {
  s: {
    base: 0.58,
    bumps: [
      [0.27, 0.5, 0.17],
      [0.5, 0.37, 0.22],
      [0.74, 0.5, 0.17],
    ],
  },
  m: {
    base: 0.58,
    bumps: [
      [0.2, 0.52, 0.14],
      [0.4, 0.4, 0.2],
      [0.64, 0.42, 0.18],
      [0.82, 0.53, 0.13],
    ],
  },
  l: {
    base: 0.58,
    bumps: [
      [0.14, 0.54, 0.11],
      [0.32, 0.42, 0.16],
      [0.52, 0.32, 0.2],
      [0.72, 0.42, 0.16],
      [0.88, 0.53, 0.11],
    ],
  },
}

const clamp01 = (x) => Math.min(1, Math.max(0, x))

// Signed distance (image px, negative inside) of the cloud body.
function bodyField(kind, mirror) {
  const W = CLOUD_SPRITE_PX[kind]
  const H = Math.round(W * CLOUD_ASPECT)
  const { bumps, base } = LAYOUTS[kind]
  const field = new Float32Array(W * H)
  for (let y = 0; y < H; y++) {
    const ny = (y + 0.5) / W
    for (let x = 0; x < W; x++) {
      const nx = (mirror ? W - x - 0.5 : x + 0.5) / W
      let d = Infinity
      for (const [cx, cy, r] of bumps) {
        d = Math.min(d, Math.hypot(nx - cx, ny - cy) - r)
      }
      field[y * W + x] = Math.max(d, ny - base) * W
    }
  }
  return { field, W, H }
}

function createCloudBody(kind, variant, theme) {
  const pal = CLOUD_THEMES[theme] ?? CLOUD_THEMES.light
  const { field, W, H } = bodyField(kind, variant === 'b')
  const ow = 4
  const band = Math.round(W * 0.09)
  const data = new Uint8Array(W * H * 4)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const d = field[y * W + x]
      const cover = clamp01(0.5 - d)
      if (cover === 0) continue
      const below = y + band < H ? field[(y + band) * W + x] : 99
      const under = clamp01(0.5 + below) // 1 where the point below is outside
      const body = clamp01(0.5 + (-d - ow))
      const i = (y * W + x) * 4
      for (let c = 0; c < 3; c++) {
        const fill = pal.fill[c] + (pal.under[c] - pal.fill[c]) * under
        data[i + c] = Math.round(
          pal.outline[c] + (fill - pal.outline[c]) * body
        )
      }
      data[i + 3] = Math.round(cover * 255)
    }
  }
  return { width: W, height: H, data }
}

// Soft, flat-colour shadow: the same silhouette dropped a little and blurred.
export function createShadowSprite(kind, variant = 'a', theme = 'light') {
  const pal = CLOUD_THEMES[theme] ?? CLOUD_THEMES.light
  const { field, W, H } = bodyField(kind, variant === 'b')
  const off = Math.round(W * 0.07)
  let a = new Float32Array(W * H)
  for (let y = off; y < H; y++) {
    for (let x = 0; x < W; x++) {
      a[y * W + x] = clamp01(0.5 - field[(y - off) * W + x])
    }
  }
  const r = Math.max(2, Math.round(W * 0.018))
  for (let pass = 0; pass < 2; pass++) {
    for (const horizontal of [true, false]) {
      const out = new Float32Array(W * H)
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          let sum = 0
          for (let k = -r; k <= r; k++) {
            const xx = horizontal ? x + k : x
            const yy = horizontal ? y : y + k
            if (xx >= 0 && xx < W && yy >= 0 && yy < H) sum += a[yy * W + xx]
          }
          out[y * W + x] = sum / (2 * r + 1)
        }
      }
      a = out
    }
  }
  const data = new Uint8Array(W * H * 4)
  for (let i = 0; i < W * H; i++) {
    data[i * 4] = pal.shadow[0]
    data[i * 4 + 1] = pal.shadow[1]
    data[i * 4 + 2] = pal.shadow[2]
    data[i * 4 + 3] = Math.round(a[i] * pal.shadowAlpha * 255)
  }
  return { width: W, height: H, data }
}

// The cloud with its soft shadow already underneath (one sprite, one layer):
// body composited over the dropped, blurred silhouette.
export function createCloudSprite(kind, variant = 'a', theme = 'light') {
  const body = createCloudBody(kind, variant, theme)
  const shadow = createShadowSprite(kind, variant, theme)
  const data = new Uint8Array(body.data.length)
  for (let i = 0; i < body.data.length; i += 4) {
    const ab = body.data[i + 3] / 255
    const as = shadow.data[i + 3] / 255
    const a = ab + as * (1 - ab)
    if (a === 0) continue
    for (let c = 0; c < 3; c++) {
      data[i + c] = Math.round(
        (body.data[i + c] * ab + shadow.data[i + c] * as * (1 - ab)) / a
      )
    }
    data[i + 3] = Math.round(a * 255)
  }
  return { width: body.width, height: body.height, data }
}

// "Not rolled out yet" badge: a flat pill (outline, lavender drop shadow, a
// padlock in the left cap). The middle is the stretchable part, so MapLibre's
// icon-text-fit grows it to the label - see BADGE_IMAGE_OPTIONS.
export const BADGE_W = 80
export const BADGE_H = 44
export const BADGE_IMAGE_OPTIONS = {
  pixelRatio: 2,
  stretchX: [[40, 56]],
  content: [38, 8, 60, 36],
}
const roundBox = (px, py, cx, cy, hx, hy, r) => {
  const qx = Math.abs(px - cx) - (hx - r)
  const qy = Math.abs(py - cy) - (hy - r)
  return (
    Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) +
    Math.min(Math.max(qx, qy), 0) -
    r
  )
}
const capsule = (px, py, x0, x1, cy, r) => {
  const cx = Math.min(x1, Math.max(x0, px))
  return Math.hypot(px - cx, py - cy) - r
}
export function createBadgePill(theme = 'light') {
  const pal = CLOUD_THEMES[theme] ?? CLOUD_THEMES.light
  const W = BADGE_W
  const H = BADGE_H
  const data = new Uint8Array(W * H * 4)
  const put = (x, y, rgb, cover) => {
    if (cover <= 0) return
    const i = (y * W + x) * 4
    const a0 = data[i + 3] / 255
    const a = cover + a0 * (1 - cover)
    for (let c = 0; c < 3; c++) {
      data[i + c] = Math.round(
        (rgb[c] * cover + data[i + c] * a0 * (1 - cover)) / (a || 1)
      )
    }
    data[i + 3] = Math.round(a * 255)
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const px = x + 0.5
      const py = y + 0.5
      put(x, y, pal.pillShadow, clamp01(0.5 - capsule(px, py, 20, 60, 24, 17)))
      const d = capsule(px, py, 20, 60, 20, 17)
      put(x, y, pal.pillOutline, clamp01(0.5 - d))
      put(x, y, pal.pillFill, clamp01(0.5 - (d + 3)))
      // padlock in the left cap: shackle ring, body
      const ring = Math.abs(Math.hypot(px - 21, py - 16) - 5.5) - 1.4
      if (py < 17) put(x, y, pal.lockInk, clamp01(0.5 - ring))
      put(
        x,
        y,
        pal.lockInk,
        clamp01(0.5 - roundBox(px, py, 21, 23, 8.2, 6.8, 2.4))
      )
      put(
        x,
        y,
        pal.lockBody,
        clamp01(0.5 - roundBox(px, py, 21, 23, 6.6, 5.2, 1.6))
      )
    }
  }
  return { width: W, height: H, data }
}

// Tiny four-point twinkle.
export function createSparkleSprite(size = 32, theme = 'light') {
  const pal = CLOUD_THEMES[theme] ?? CLOUD_THEMES.light
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = Math.abs(((x + 0.5) / size) * 2 - 1)
      const ny = Math.abs(((y + 0.5) / size) * 2 - 1)
      const v = 1 - (Math.sqrt(nx) + Math.sqrt(ny))
      const i = (y * size + x) * 4
      data[i] = pal.sparkle[0]
      data[i + 1] = pal.sparkle[1]
      data[i + 2] = pal.sparkle[2]
      data[i + 3] = Math.round(clamp01(v * 5) * 255)
    }
  }
  return { width: size, height: size, data }
}

export const cloudImageId = (theme, img) => `tz-cloud-${theme}-${img}`
export const BADGE_IMAGE_ID = (theme) => `tz-badge-${theme}`
export const SPARKLE_IMAGE_ID = (theme) => `tz-sparkle-${theme}`

// Built lazily, once per page per theme (three maps share them).
const cache = new Map()
const memo = (key, make) => {
  if (!cache.has(key)) cache.set(key, make())
  return cache.get(key)
}
export const KINDS = ['s', 'm', 'l']
export const VARIANTS = ['a', 'b']
export function cloudImages(theme) {
  return KINDS.flatMap((k) =>
    VARIANTS.map((v) => ({
      id: cloudImageId(theme, k + v),
      image: memo(`c-${theme}-${k}${v}`, () => createCloudSprite(k, v, theme)),
    }))
  )
}
export const badgeImage = (theme) =>
  memo(`b-${theme}`, () => createBadgePill(theme))
export const sparkleImage = (theme) =>
  memo(`sp-${theme}`, () => createSparkleSprite(32, theme))
