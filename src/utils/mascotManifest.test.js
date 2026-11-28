import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { segmentFrame, timelineFrame } from './mascotManifest'

// Asset/manifest validation for the Guru Monk sheets: every file listed
// exists, the WebP's pixel size equals cols*frameWidth x rows*frameHeight,
// stays under 4096px per side, the frame count fits the grid and the
// timelines only reference real frames. The originals live in assets-src/.
const dir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../assets/mascots/gurumonk'
)
const manifest = JSON.parse(
  fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')
)

// Real pixel size straight from the file header (sharp = same lib the build
// script uses).
const webpSize = async (file) => {
  const m = await sharp(file).metadata()
  return { w: m.width, h: m.height }
}

describe('guru monk assets', () => {
  it('has idle, idle2 and fly', () => {
    expect(Object.keys(manifest.animations).sort()).toEqual([
      'fly',
      'idle',
      'idle2',
    ])
  })
  for (const [name, a] of Object.entries(manifest.animations)) {
    it(`${name}: file exists, grid matches the image, < 4096px`, async () => {
      const file = path.join(dir, a.file)
      expect(fs.existsSync(file)).toBe(true)
      const { w, h } = await webpSize(file)
      expect(w).toBe(a.cols * a.frameWidth)
      expect(h).toBe(a.rows * a.frameHeight)
      expect(w).toBeLessThanOrEqual(4096)
      expect(h).toBeLessThanOrEqual(4096)
      expect(a.frames).toBeGreaterThan(a.cols * (a.rows - 1))
      expect(a.frames).toBeLessThanOrEqual(a.cols * a.rows)
    })
    it(`${name}: timeline frames are inside the sheet`, () => {
      for (const seg of Object.values(a.timeline)) {
        expect(seg.from).toBeGreaterThanOrEqual(0)
        expect(seg.to).toBeLessThan(a.frames)
        expect(seg.from).toBeLessThanOrEqual(seg.to)
        expect(seg.frameMs).toBeUndefined() // pace comes from `fps` only
      }
    })
    it(`${name}: plays at 24 fps (frameMs = 1000/24 = 41.67)`, () => {
      expect(a.fps).toBe(24)
      expect(1000 / a.fps).toBeCloseTo(41.667, 2)
    })
  }
  it('keeps the unbundled originals in assets-src/', () => {
    for (const f of ['idle', 'idle2', 'fly']) {
      expect(
        fs.existsSync(
          path.resolve(
            dir,
            '../../../../assets-src/gurumonk',
            `gurumonk_${f}.png`
          )
        )
      ).toBe(true)
    }
  })
})

describe('mascot timelines', () => {
  const fly = manifest.animations.fly.timeline
  const FPS = manifest.animations.fly.fps
  const at = (ms, leave = null) => timelineFrame(fly, FPS, ms, leave)

  it('fly: intro 0-11 once, hover 12-19 ping-pong, outro 20-23 once', () => {
    expect(at(0)).toBe(0)
    const introMs = (12 * 1000) / FPS // 500ms
    expect(at(introMs - 1)).toBe(11)
    expect(at(introMs)).toBe(12) // first hover frame
    const hover = Array.from({ length: 15 }, (_, i) =>
      at(introMs + (i * 1000) / FPS)
    )
    // 12..19..12 with no repeated end frames, wraps with no jump
    expect(hover).toEqual([
      12, 13, 14, 15, 16, 17, 18, 19, 18, 17, 16, 15, 14, 13, 12,
    ])
    expect(at(1e7)).toBeGreaterThanOrEqual(12) // never falls back to the intro
    expect(at(1e7)).toBeLessThanOrEqual(19)
    expect(at(1e7, 0)).toBe(20)
    expect(at(1e7, 1e6)).toBe(23) // outro holds its last frame
  })

  it('60Hz rAF timestamps: every frame shown, 2-3 vsyncs each, 24fps overall', () => {
    const vsync = 1000 / 60
    const shown = []
    // first rAF tick is t=0 (the player anchors its clock there)
    for (let i = 0; i < 60; i++) shown.push(at(i * vsync)) // 1s of vsyncs
    // intro: 0..11 in order, nothing skipped, nothing out of order
    const intro = shown.slice(0, 30) // first 0.5s
    expect([...new Set(intro)]).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
    // each frame is held 2 or 3 vsyncs (41.67ms = 2.5 vsyncs), never 1 or 4
    const holds = []
    let run = 1
    for (let i = 1; i < intro.length; i++) {
      if (intro[i] === intro[i - 1]) run++
      else {
        holds.push(run)
        run = 1
      }
    }
    for (const h of holds) expect([2, 3]).toContain(h)
    // overall rate: 24 distinct frame changes per second
    let changes = 0
    for (let i = 1; i < shown.length; i++)
      if (shown[i] !== shown[i - 1]) changes++
    expect(changes).toBeGreaterThanOrEqual(23)
    expect(changes).toBeLessThanOrEqual(25)
  })

  it('120Hz gives the same frame at the same time (no doubling)', () => {
    for (let ms = 0; ms < 2000; ms += 1000 / 120) {
      const f60 = at(Math.floor(ms / (1000 / 60)) * (1000 / 60))
      expect(Math.abs(at(ms) - f60)).toBeLessThanOrEqual(1)
    }
  })

  it('idle loops at 24fps', () => {
    expect(segmentFrame({ from: 0, to: 23 }, 24, 1000)).toBe(0)
    expect(segmentFrame({ from: 0, to: 23 }, 24, 1000 / 24)).toBe(1)
  })
})
