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
    it(`${name}: pace comes from fps, frames = source x subdiv`, () => {
      if (name === 'fly') {
        // hand-made 48-frame meditate sheet, played as is at 16fps
        expect(a.fps).toBe(16)
        expect(a.subdiv).toBe(1)
        expect(a.frames).toBe(48)
        return
      }
      // idle sheets: 24 fps like the hero sheets, loops get subdiv-1
      // in-betweens after every source frame (incl. the wrap to frame 0)
      expect(a.fps).toBe(24)
      expect(a.subdiv).toBe(4)
      expect(a.frames).toBe(a.sourceFrames * a.subdiv)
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
  const IDLE_STEP = 1000 / 24
  const at = (ms, leave = null) => timelineFrame(fly, FPS, ms, leave)

  it('fly: intro 0-31 once, hover 32-37 ping-pong, outro 38-47 once', () => {
    expect(fly.intro).toEqual({ from: 0, to: 31 })
    expect(fly.hover).toEqual({ from: 32, to: 37, pingPong: true })
    expect(fly.outro).toEqual({ from: 38, to: 47 })
    // intro plays EVERY frame in order
    const intro = Array.from({ length: 32 }, (_, i) => at(i * STEP))
    expect(intro).toEqual(Array.from({ length: 32 }, (_, i) => i))
    expect(at(32 * STEP)).toBe(32) // first hover frame, no jump
    // hover: 32..37..32 ping-pong, no repeated end frames, then repeats
    const hover = Array.from({ length: 11 }, (_, i) => at((32 + i) * STEP))
    expect(hover.slice(0, 10)).toEqual([32, 33, 34, 35, 36, 37, 36, 35, 34, 33])
    expect(hover[10]).toBe(32) // wraps with no jump
    expect(at(1e7)).toBeGreaterThanOrEqual(32)
    expect(at(1e7)).toBeLessThanOrEqual(37)
    expect(at(1e7, 0)).toBe(38)
    expect(at(1e7, 1e6)).toBe(47) // outro holds its last frame
  })

  it('60Hz rAF timestamps: every frame shown in order, held 3 or 4 vsyncs, 16 changes/s', () => {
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
    for (const h of holds) expect([3, 4]).toContain(h)
    const changes = shown.filter((f, i) => i && f !== shown[i - 1]).length
    expect(changes).toBeGreaterThanOrEqual(31) // 32 frames in 2s
  })

  it('120Hz: still every frame, never doubled, same frame at the same time', () => {
    const vsync = 1000 / 120
    let prev = at(0)
    for (let i = 1; i < 240; i++) {
      const f = at(i * vsync)
      expect([0, 1]).toContain(f - prev)
      prev = f
    }
    expect(at(1000)).toBe(16)
  })

  it('idle loops over every frame at 24fps', () => {
    const n = manifest.animations.idle.frames
    expect(segmentFrame({ from: 0, to: n - 1 }, 24, n * IDLE_STEP)).toBe(0)
    expect(segmentFrame({ from: 0, to: n - 1 }, 24, IDLE_STEP)).toBe(1)
  })
})
