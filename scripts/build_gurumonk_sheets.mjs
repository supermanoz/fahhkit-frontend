#!/usr/bin/env node
// Builds the Guru Monk mascot sheets: assets-src/gurumonk/*.png (originals,
// not bundled) -> src/assets/mascots/gurumonk/*.webp + manifest.json.
//   node scripts/build_gurumonk_sheets.mjs
//
// - alpha <= 8/255 is zeroed (the PNGs carry ~600k pixels of invisible haze
//   that only bloats the WebP and shows as a faint fringe when scaled),
// - idle / fly are exact 181x362 grids (12x2) and are copied as-is,
// - idle2 is NOT an even grid: 2172px / 11 = 197.45px, but the frames sit at
//   a ~192.4px pitch (first gap at x=203, then every ~192px, found from the
//   alpha columns), so slicing at 197.45 drifts up to ~50px by frame 10.
//   It is re-packed here into a clean 11x2 grid of 192x362 cells,
// - lossless-ish WebP (quality 85, alphaQuality 100), every side < 4096px.
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'

const ROOT = path.resolve(import.meta.dirname, '..')
const SRC = path.join(ROOT, 'assets-src', 'gurumonk')
const OUT = path.join(ROOT, 'src', 'assets', 'mascots', 'gurumonk')
fs.mkdirSync(OUT, { recursive: true })

async function load(name) {
  const { data, info } = await sharp(path.join(SRC, name))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] <= 8) {
      data[i - 3] = data[i - 2] = data[i - 1] = data[i] = 0
    }
  }
  return { data, W: info.width, H: info.height }
}
// Glow halos on some frames run into the cell's left/right edge and would be
// cut with a hard vertical line (alpha up to ~240 right at the edge). Fade
// alpha to 0 over the outer FEATHER px of every cell side that is touched, so
// the halo ends softly instead of being sliced. Cells whose edge columns are
// empty are left untouched.
const FEATHER = 14
function featherCells(buf, W, cw, ch, cols, rows) {
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      for (const side of ['L', 'R']) {
        const edgeX = side === 'L' ? c * cw : (c + 1) * cw - 1
        let touched = false
        for (let y = r * ch; y < (r + 1) * ch && !touched; y++) {
          if (buf[(y * W + edgeX) * 4 + 3] > 24) touched = true
        }
        if (!touched) continue
        for (let k = 0; k < FEATHER; k++) {
          const x = side === 'L' ? c * cw + k : (c + 1) * cw - 1 - k
          const t = (k + 1) / (FEATHER + 1)
          const f = t * t * (3 - 2 * t)
          for (let y = r * ch; y < (r + 1) * ch; y++) {
            const i = (y * W + x) * 4 + 3
            buf[i] = Math.round(buf[i] * f)
          }
        }
      }
    }
  }
}
const save = (data, W, H, file) =>
  sharp(data, { raw: { width: W, height: H, channels: 4 } })
    .webp({ quality: 85, alphaQuality: 100, effort: 6 })
    .toFile(path.join(OUT, file))

const manifest = { mascot: 'gurumonk', animations: {} }

// idle + fly: straight copies of the 12x2 / 181x362 grids
for (const [key, file, frames] of [
  ['idle', 'gurumonk_idle', 24],
  ['fly', 'gurumonk_fly', 24],
]) {
  const { data, W, H } = await load(`${file}.png`)
  featherCells(data, W, 181, 362, 12, 2)
  await save(data, W, H, `${file}.webp`)
  manifest.animations[key] = {
    file: `${file}.webp`,
    frameWidth: 181,
    frameHeight: 362,
    cols: 12,
    rows: 2,
    frames,
  }
}

// idle2: re-pack 22 frames at their real ~192.4px pitch into 192x362 cells
{
  const { data, W } = await load('gurumonk_idle2.png')
  const CW = 192
  const CH = 362
  const COLS = 11
  const PITCH = 192.4
  const X0 = 10.7 // left edge of frame 0 (first inter-frame gap is at x=203)
  const outW = COLS * CW
  const out = Buffer.alloc(outW * CH * 2 * 4)
  for (let i = 0; i < 22; i++) {
    const r = Math.floor(i / COLS)
    const c = i % COLS
    const sx = Math.round(X0 + PITCH * i - (r ? PITCH * COLS : 0))
    for (let y = 0; y < CH; y++) {
      for (let x = 0; x < CW; x++) {
        const px = sx + x
        if (px < 0 || px >= W) continue
        const s = ((r * CH + y) * W + px) * 4
        const d = ((r * CH + y) * outW + c * CW + x) * 4
        out[d] = data[s]
        out[d + 1] = data[s + 1]
        out[d + 2] = data[s + 2]
        out[d + 3] = data[s + 3]
      }
    }
  }
  featherCells(out, outW, CW, CH, COLS, 2)
  await save(out, outW, CH * 2, 'gurumonk_idle2.webp')
  manifest.animations.idle2 = {
    file: 'gurumonk_idle2.webp',
    frameWidth: CW,
    frameHeight: CH,
    cols: COLS,
    rows: 2,
    frames: 22,
  }
}

// Playback (application logic that lives with the art so callers just name
// an animation). idle/idle2: plain loops at the source's 24fps.
// fly, by inspecting the frames:
//   0-2   standing with the staff          \
//   3-5   hands together, starting to squat  | intro (play once, 12 frames)
//   6-9   settling into the seated pose      |
//   10-11 seated, glow ring appears         /
//   12-19 hovering with the glow (bobs up, then back down) -> ping-pong
//         loop while the popup is open (the ends are not a seamless loop,
//         ping-pong has no seam at all)
//   20-23 lands, hands together, stands up   -> outro (once, on dismiss)
// Only 22-24 frames per sheet (the hero emotes have hundreds), so playing
// them at 24fps is a 1s snap-through. They are paced slower and the player
// cross-fades neighbouring frames every display refresh (see
// utils/mascotManifest.js segmentPos), which reads as smooth motion.
// The player derives the pace from `fps`; nothing else hardcodes it.
manifest.animations.fly.fps = 10 // intro 1.2s, hover bob 1.4s, outro 0.4s
manifest.animations.idle.fps = 12 // 2s loop
manifest.animations.idle2.fps = 12
manifest.animations.idle.timeline = { loop: { from: 0, to: 23 } }
manifest.animations.idle2.timeline = { loop: { from: 0, to: 21 } }
manifest.animations.fly.timeline = {
  intro: { from: 0, to: 11 },
  hover: { from: 12, to: 19, pingPong: true },
  outro: { from: 20, to: 23 },
}

fs.writeFileSync(
  path.join(OUT, 'manifest.json'),
  JSON.stringify(manifest, null, 2) + '\n'
)
console.log('wrote', OUT)
