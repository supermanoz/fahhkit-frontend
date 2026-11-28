import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { segmentFrame, timelineFrame, timelinePos } from './mascotManifest'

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
    it(`${name}: paced by a manifest fps (not 24: only ${'`'}few frames${'`'}, cross-faded)`, () => {
      expect(a.fps).toBeGreaterThanOrEqual(6)
      expect(a.fps).toBeLessThanOrEqual(15)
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
  const STEP = 1000 / FPS
  const at = (ms, leave = null) => timelineFrame(fly, FPS, ms, leave)
  const pos = (ms, leave = null) => timelinePos(fly, FPS, ms, leave)

  it('fly: intro 0-11 once, hover 12-19 ping-pong, outro 20-23 once', () => {
    expect(at(0)).toBe(0)
    const introMs = 12 * STEP
    expect(at(introMs - 1)).toBe(11)
    expect(at(introMs)).toBe(12) // first hover frame
    const hover = Array.from({ length: 15 }, (_, i) => at(introMs + i * STEP))
    expect(hover).toEqual([
      12, 13, 14, 15, 16, 17, 18, 19, 18, 17, 16, 15, 14, 13, 12,
    ])
    expect(at(1e7)).toBeGreaterThanOrEqual(12)
    expect(at(1e7)).toBeLessThanOrEqual(19)
    expect(at(1e7, 0)).toBe(20)
    expect(at(1e7, 1e6)).toBe(23) // outro holds its last frame
  })

  it('cross-fades: between two frames t grows 0 -> 1 toward the NEXT frame', () => {
    const p0 = pos(0)
    expect(p0).toMatchObject({ a: 0, b: 1, t: 0 })
    const mid = pos(STEP / 2)
    expect(mid.a).toBe(0)
    expect(mid.b).toBe(1)
    expect(mid.t).toBeCloseTo(0.5, 2)
    // the last intro frame fades into the first hover frame (no hard cut)
    const lastIntro = pos(11.5 * STEP)
    expect(lastIntro.a).toBe(11)
    expect(lastIntro.b).toBe(12)
    expect(lastIntro.t).toBeCloseTo(0.5, 2)
    // ping-pong fades back down on the way out
    const down = pos(12 * STEP + 7.5 * STEP)
    expect(down.a).toBe(19)
    expect(down.b).toBe(18)
    // the outro stops on its last frame
    expect(pos(1e7, 1e6)).toMatchObject({ a: 23, b: 23, t: 0 })
  })

  it('60Hz rAF timestamps: smooth - t changes on (almost) every vsync, order never goes back in the intro', () => {
    const vsync = 1000 / 60
    let prev = -1
    let changes = 0
    let last = null
    for (let i = 0; i < 60; i++) {
      const p = pos(i * vsync)
      const x = p.a + p.t
      if (x !== last) changes++
      last = x
      expect(x).toBeGreaterThanOrEqual(prev) // intro is monotonic
      prev = x
    }
    expect(changes).toBeGreaterThanOrEqual(58) // moves every refresh
  })

  it('pose depends only on time: the hover repeats every 14 steps on any screen', () => {
    const introMs = 12 * STEP
    for (let ms = introMs; ms < introMs + 14 * STEP; ms += 1000 / 120) {
      const x = pos(ms)
      const y = pos(ms + 14 * STEP)
      expect(y.a).toBe(x.a)
      expect(y.b).toBe(x.b)
      expect(y.t).toBeCloseTo(x.t, 6)
    }
  })

  it('idle loops at its fps', () => {
    expect(segmentFrame({ from: 0, to: 23 }, 12, 2000)).toBe(0)
    expect(segmentFrame({ from: 0, to: 23 }, 12, 1000 / 12)).toBe(1)
  })
})
