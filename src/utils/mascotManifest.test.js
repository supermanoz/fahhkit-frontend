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
    it(`${name}: 24 fps (frameMs 41.67) like the hero sheets, frames = source x subdiv`, () => {
      expect(a.fps).toBe(24)
      expect(1000 / a.fps).toBeCloseTo(41.667, 2)
      expect(a.subdiv).toBe(4)
      // loops get subdiv-1 in-betweens after every source frame (incl. the
      // wrap to frame 0); the one-shot fly stops on its last source frame
      const expected =
        name === 'fly'
          ? (a.sourceFrames - 1) * a.subdiv + 1
          : a.sourceFrames * a.subdiv
      expect(a.frames).toBe(expected)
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

  it('fly: intro 0-47 once, hover 48-76 ping-pong, outro 80-92 once', () => {
    expect(fly.intro).toEqual({ from: 0, to: 47 })
    expect(fly.hover).toEqual({ from: 48, to: 76, pingPong: true })
    expect(fly.outro).toEqual({ from: 80, to: 92 })
    // every source pose (k*4) is where the old frame k was
    expect(manifest.animations.fly.subdiv * 12).toBe(48)
    // intro plays EVERY frame in order, 48 frames = 2s at 24fps
    const intro = Array.from({ length: 48 }, (_, i) => at(i * STEP))
    expect(intro).toEqual(Array.from({ length: 48 }, (_, i) => i))
    expect(at(48 * STEP)).toBe(48) // first hover frame, no jump
    // hover: 48..76..48 ping-pong, no repeated end frames, then repeats
    const hover = Array.from({ length: 57 }, (_, i) => at((48 + i) * STEP))
    const up = Array.from({ length: 29 }, (_, i) => 48 + i)
    const down = Array.from({ length: 27 }, (_, i) => 75 - i)
    expect(hover.slice(0, 56)).toEqual([...up, ...down])
    expect(hover[56]).toBe(48) // wraps with no jump
    expect(at(1e7)).toBeGreaterThanOrEqual(48)
    expect(at(1e7)).toBeLessThanOrEqual(76)
    expect(at(1e7, 0)).toBe(80)
    expect(at(1e7, 1e6)).toBe(92) // outro holds its last frame
  })

  it('60Hz rAF timestamps: every frame shown in order, held 2 or 3 vsyncs, 24 changes/s', () => {
    const vsync = 1000 / 60
    const shown = []
    for (let i = 0; i < 120; i++) shown.push(at(i * vsync)) // 2s of intro
    expect(shown[0]).toBe(0)
    for (let i = 1; i < shown.length; i++) {
      const d = shown[i] - shown[i - 1]
      expect([0, 1]).toContain(d) // never skips a frame or goes back
    }
    const holds = []
    let run = 1
    for (let i = 1; i < shown.length; i++) {
      if (shown[i] === shown[i - 1]) run++
      else {
        holds.push(run)
        run = 1
      }
    }
    for (const h of holds) expect([2, 3]).toContain(h)
    const changes = shown.filter((f, i) => i && f !== shown[i - 1]).length
    expect(changes).toBeGreaterThanOrEqual(47) // 48 frames in 2s
  })

  it('120Hz: still every frame, never doubled, same frame at the same time', () => {
    const vsync = 1000 / 120
    let prev = at(0)
    for (let i = 1; i < 240; i++) {
      const f = at(i * vsync)
      expect([0, 1]).toContain(f - prev)
      prev = f
    }
    expect(at(1000)).toBe(24)
  })

  it('idle loops over every frame at 24fps', () => {
    const n = manifest.animations.idle.frames
    expect(segmentFrame({ from: 0, to: n - 1 }, 24, n * STEP)).toBe(0)
    expect(segmentFrame({ from: 0, to: n - 1 }, 24, STEP)).toBe(1)
  })
})
