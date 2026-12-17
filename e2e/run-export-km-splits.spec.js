import fs from 'node:fs'
import { test, expect } from './fixtures/base.js'

// KM Splits share card: renders the real shareCanvas.js (same code as the
// carousel preview and the PNG download) at 1080x1920 and saves screenshots
// to ./screenshots/km-splits/. Checks the pixels, not just that it ran.
const OUT = 'screenshots/km-splits'
const full = (km, pace) => ({
  km,
  distanceMeters: 1000,
  durationSeconds: pace,
  paceSecPerKm: pace,
})
const CASES = {
  mockup: [
    ...[358, 372, 365, 380, 349, 361, 375, 355, 368, 352].map((p, i) =>
      full(i + 1, p)
    ),
    {
      km: 11,
      distanceMeters: 600,
      durationSeconds: 218,
      paceSecPerKm: 363,
      partial: true,
    },
  ],
  long: Array.from({ length: 42 }, (_, i) =>
    full(i + 1, 330 + ((i * 37) % 70))
  ),
  single: [full(1, 400)],
}

test.describe('KM Splits share card', () => {
  test.beforeEach(async ({ mockedPage: page }) => {
    await page.goto('/')
  })
  fs.mkdirSync(OUT, { recursive: true })
  for (const [name, splits] of Object.entries(CASES)) {
    test(`1080x1920: ${name}`, async ({ mockedPage: page }, testInfo) => {
      if (testInfo.project.name !== 'desktop-1440') test.skip()
      const r = await page.evaluate(async (splits) => {
        const m = await import('/src/utils/shareCanvas.js')
        const blob = await m.exportShareCardBlob({
          points: [],
          variant: 'km-splits',
          splits,
        })
        const bmp = await createImageBitmap(blob)
        const c = document.createElement('canvas')
        c.width = bmp.width
        c.height = bmp.height
        const ctx = c.getContext('2d', { willReadFrequently: true })
        ctx.drawImage(bmp, 0, 0)
        const { data } = ctx.getImageData(0, 0, c.width, c.height)
        let red = 0
        let pink = 0
        for (let i = 0; i < data.length; i += 4) {
          const [R, G, B] = [data[i], data[i + 1], data[i + 2]]
          if (R > 240 && G < 25 && Math.abs(B - 58) < 15) red++
          if (R > 240 && Math.abs(G - 92) < 12 && Math.abs(B - 122) < 12) pink++
        }
        const px = (x, y) => Array.from(ctx.getImageData(x, y, 1, 1).data)
        const buf = new Uint8Array(await blob.arrayBuffer())
        let s = ''
        for (let i = 0; i < buf.length; i += 0x8000)
          s += String.fromCharCode(...buf.subarray(i, i + 0x8000))
        return {
          size: [c.width, c.height],
          red,
          pink,
          corners: [
            px(0, 0)[3],
            px(c.width - 1, 0)[3],
            px(0, c.height - 1)[3],
            px(c.width - 1, c.height - 1)[3],
          ],
          type: blob.type,
          png: btoa(s),
        }
      }, splits)
      fs.writeFileSync(`${OUT}/${name}.png`, Buffer.from(r.png, 'base64'))
      expect(r.size).toEqual([1080, 1920])
      expect(r.corners).toEqual([0, 0, 0, 0]) // all four corners: alpha 0
      expect(r.type).toBe('image/png')
      // One full km is its own fastest, so it is all hot pink.
      if (splits.length > 1) expect(r.red).toBeGreaterThan(1000)
      expect(r.pink).toBeGreaterThan(1000) // the fastest km
    })
  }
})
