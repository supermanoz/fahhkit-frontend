// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import {
  BOSS_PORTRAIT_MAX_EDGE,
  EMBLEM_MAX_EDGE,
  IMAGE_TOO_LARGE,
  ImageTooLargeError,
  prepareAlphaImage,
} from './alphaImage'
import { UPLOAD_MAX_BYTES } from './imageCompress'

const file = (name, type, size) => {
  const f = new File(['x'], name, { type })
  Object.defineProperty(f, 'size', { value: size })
  return f
}
const blob = (size, type = 'image/png') => {
  const b = new Blob(['x'], { type })
  Object.defineProperty(b, 'size', { value: size })
  return b
}
const deps = (over = {}) => ({
  decode: vi.fn(async () => ({ width: 2000, height: 1000, close: vi.fn() })),
  toPng: vi.fn(async () => blob(200 * 1024)),
  recompress: vi.fn(),
  ...over,
})

describe('UPLOAD_MAX_BYTES', () => {
  it('is the one 900 KB budget', () => {
    expect(UPLOAD_MAX_BYTES).toBe(900 * 1024)
  })
})

describe('prepareAlphaImage: png / webp', () => {
  it.each([
    ['png', 'image/png'],
    ['webp', 'image/webp'],
  ])('a %s at or under the limit is sent untouched', async (ext, type) => {
    const f = file(`e.${ext}`, type, UPLOAD_MAX_BYTES)
    const d = deps()
    const out = await prepareAlphaImage(f, { maxEdge: EMBLEM_MAX_EDGE, ...d })
    expect(out).toBe(f)
    expect(d.decode).not.toHaveBeenCalled()
    expect(d.recompress).not.toHaveBeenCalled()
  })

  it('a larger png is downscaled to the emblem edge and stays a png', async () => {
    const d = deps()
    const out = await prepareAlphaImage(
      file('big.png', 'image/png', 2_000_000),
      {
        maxEdge: EMBLEM_MAX_EDGE,
        ...d,
      }
    )
    expect(d.toPng).toHaveBeenCalledWith(expect.anything(), 512)
    expect(out.type).toBe('image/png')
    expect(out.name).toBe('big.png')
    expect(d.recompress).not.toHaveBeenCalled() // never the JPEG squeezer
  })

  it('a larger webp becomes a png (alpha kept), boss portraits use 768', async () => {
    const d = deps()
    const out = await prepareAlphaImage(
      file('boss.webp', 'image/webp', 2_000_000),
      {
        maxEdge: BOSS_PORTRAIT_MAX_EDGE,
        ...d,
      }
    )
    expect(d.toPng).toHaveBeenCalledWith(expect.anything(), 768)
    expect(out.type).toBe('image/png')
    expect(out.name).toBe('boss.png')
  })

  it('still over the limit after downscaling: the plain too-large message, no file', async () => {
    const d = deps({ toPng: vi.fn(async () => blob(UPLOAD_MAX_BYTES + 1)) })
    const run = prepareAlphaImage(file('big.png', 'image/png', 5_000_000), {
      maxEdge: 512,
      ...d,
    })
    await expect(run).rejects.toBeInstanceOf(ImageTooLargeError)
    await expect(run).rejects.toThrow(IMAGE_TOO_LARGE)
    expect(IMAGE_TOO_LARGE).toBe(
      'Image is too large, use a smaller or simpler image'
    )
  })

  it('an undecodable large image is the same too-large message', async () => {
    const d = deps({
      decode: vi.fn(async () => {
        throw new Error('bad')
      }),
    })
    await expect(
      prepareAlphaImage(file('x.png', 'image/png', 2_000_000), {
        maxEdge: 512,
        ...d,
      })
    ).rejects.toThrow(IMAGE_TOO_LARGE)
  })

  it('a raised limit (3 MB) sends files untouched up to it', async () => {
    const f = file('big.png', 'image/png', 2_500_000)
    const d = deps()
    const out = await prepareAlphaImage(f, {
      maxEdge: 512,
      limit: 3 * 1024 * 1024,
      ...d,
    })
    expect(out).toBe(f)
    expect(d.toPng).not.toHaveBeenCalled()
  })
})

describe('prepareAlphaImage: jpg', () => {
  it('goes through the regular recompression (it has no alpha to lose)', async () => {
    const small = new File(['x'], 'p.jpg', { type: 'image/jpeg' })
    const d = deps({ recompress: vi.fn(async (f) => f) })
    const out = await prepareAlphaImage(
      file('p.jpg', 'image/jpeg', 2_000_000),
      {
        maxEdge: 512,
        ...d,
        recompress: vi.fn(async () => small),
      }
    )
    expect(out).toBe(small)
    expect(d.toPng).not.toHaveBeenCalled()
  })
  it('a jpg that cannot be squeezed under the limit gets the too-large message', async () => {
    const huge = file('p.jpg', 'image/jpeg', UPLOAD_MAX_BYTES + 5)
    await expect(
      prepareAlphaImage(huge, {
        maxEdge: 512,
        ...deps({ recompress: vi.fn(async (f) => f) }),
      })
    ).rejects.toThrow(IMAGE_TOO_LARGE)
  })
})
