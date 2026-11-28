import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { segmentFrame, timelineFrameAt } from './mascotManifest'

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

// WebP VP8X / VP8L / VP8 canvas size without an image library.
function webpSize(buf) {
  const type = buf.toString('ascii', 12, 16)
  if (type === 'VP8X') {
    return {
      w: 1 + buf.readUIntLE(24, 3),
      h: 1 + buf.readUIntLE(27, 3),
    }
  }
  if (type === 'VP8L') {
    const b = buf.readUInt32LE(21)
    return { w: (b & 0x3fff) + 1, h: ((b >> 14) & 0x3fff) + 1 }
  }
  return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff }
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
    it(`${name}: file exists, grid matches the image, < 4096px`, () => {
      const file = path.join(dir, a.file)
      expect(fs.existsSync(file)).toBe(true)
      const { w, h } = webpSize(fs.readFileSync(file))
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
        expect(seg.frameMs).toBeGreaterThan(0)
      }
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
  it('fly: intro once, then the hover ping-pong, outro once on leave', () => {
    const enter = timelineFrameAt(fly, 'enter')
    expect(enter(0)).toBe(0)
    const introMs = 12 * 55
    expect(enter(introMs - 1)).toBe(11)
    expect(enter(introMs)).toBe(12) // first hover frame
    // ping-pong 12..19..12 with no repeated end frames
    const hover = Array.from({ length: 14 }, (_, i) => enter(introMs + i * 80))
    expect(hover).toEqual([
      12, 13, 14, 15, 16, 17, 18, 19, 18, 17, 16, 15, 14, 13,
    ])
    expect(enter(introMs + 14 * 80)).toBe(12) // wraps with no jump
    const leave = timelineFrameAt(fly, 'leave')
    expect(leave(0)).toBe(20)
    expect(leave(1e6)).toBe(23) // holds the last frame
  })
  it('idle loops', () => {
    expect(segmentFrame({ from: 0, to: 23, frameMs: 42 }, 42 * 24)).toBe(0)
  })
})
