#!/usr/bin/env node
// Builds the Guru Monk mascot sheets:
//   assets-src/gurumonk/*.png              originals (not bundled)
//   python3 scripts/interpolate_gurumonk_frames.py
//     -> assets-src/gurumonk/x4/*.png+json  4x frames (motion-interpolated)
//   node scripts/build_gurumonk_sheets.mjs
//     -> src/assets/mascots/gurumonk/gurumonk_{idle,idle2,fly}.webp + manifest
//
// Why interpolated: the originals have only 22-24 frames (the shop heroes have
// ~235 at 24fps, consecutive monk fly frames differ ~3x more than a hero's),
// so they either play in one second or snap between poses. With 3 in-betweens
// per pair they play at the same 24fps as the hero emotes, every frame shown,
// at the monk's own pace.
//
// - the idle2 original is not an even grid (2172/11 = 197.45px but frames sit
//   at a ~192.4px pitch); the interpolation script re-packs it to 192x362,
// - alpha <= 8/255 is zeroed (invisible haze), glow halos that touch a cell
//   side are feathered (see featherCells), lossless-ish WebP (quality 85,
//   alphaQuality 100), every side < 4096px.
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'

const ROOT = path.resolve(import.meta.dirname, '..')
const SRC = path.join(ROOT, 'assets-src', 'gurumonk')
const OUT = path.join(ROOT, 'src', 'assets', 'mascots', 'gurumonk')
fs.mkdirSync(OUT, { recursive: true })

async function load(file) {
  const { data, info } = await sharp(path.join(SRC, file))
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
const SUBDIV = 4
const FPS = 24

for (const key of ['idle', 'idle2']) {
  const meta = JSON.parse(
    fs.readFileSync(path.join(SRC, 'x4', `gurumonk_${key}_x4.json`), 'utf8')
  )
  const { data, W, H } = await load(`x4/gurumonk_${key}_x4.png`)
  featherCells(data, W, meta.frameWidth, meta.frameHeight, meta.cols, meta.rows)
  const file = `gurumonk_${key}.webp`
  await save(data, W, H, file)
  manifest.animations[key] = {
    file,
    frameWidth: meta.frameWidth,
    frameHeight: meta.frameHeight,
    cols: meta.cols,
    rows: meta.rows,
    frames: meta.frames,
    fps: FPS,
    // the originals had sourceFrames frames; every source frame k is now
    // frame k * subdiv, with subdiv-1 interpolated frames after it
    subdiv: meta.subdiv,
    sourceFrames: meta.sourceFrames,
  }
}

// fly = the hand-made meditate sheet (assets-src/gurumonk/gurumonk_fly.png,
// 16x3 grid of 136x241, 48 frames, already smooth: no interpolation, 16fps).
{
  const { data, W, H } = await load('gurumonk_fly.png')
  featherCells(data, W, 136, 241, 16, 3)
  await save(data, W, H, 'gurumonk_fly.webp')
  manifest.animations.fly = {
    file: 'gurumonk_fly.webp',
    frameWidth: 136,
    frameHeight: 241,
    cols: 16,
    rows: 3,
    frames: 48,
    fps: 16,
    subdiv: 1,
    sourceFrames: 48,
    // 0-31 stands, hands together, sits, the cloud grows -> intro, once
    // 32-37 floats on the cloud, bobbing -> ping-pong loop while open
    // 38-47 hands together, cloud gone, stands up -> outro, once, on dismiss
    timeline: {
      intro: { from: 0, to: 31 },
      hover: { from: 32, to: 37, pingPong: true },
      outro: { from: 38, to: 47 },
    },
  }
}

// Playback of idle / idle2: loop over every frame (the last fades back into
// the first).
manifest.animations.idle.timeline = {
  loop: { from: 0, to: manifest.animations.idle.frames - 1 },
}
manifest.animations.idle2.timeline = {
  loop: { from: 0, to: manifest.animations.idle2.frames - 1 },
}

fs.writeFileSync(
  path.join(OUT, 'manifest.json'),
  JSON.stringify(manifest, null, 2) + '\n'
)
console.log('wrote', OUT)
