import { beforeEach, describe, expect, it, vi } from 'vitest'

const client = vi.hoisted(() => ({
  postForm: vi.fn(async () => ({})),
  getJson: vi.fn(),
  postJson: vi.fn(),
}))
vi.mock('./client', () => client)
const alpha = vi.hoisted(() => ({
  EMBLEM_MAX_EDGE: 512,
  BOSS_PORTRAIT_MAX_EDGE: 768,
  prepareAlphaImage: vi.fn(),
}))
vi.mock('../utils/alphaImage', () => alpha)

import { uploadClubEmblem } from './club'
import { uploadBossPortrait } from './raidAdmin'

const prepared = new File(['p'], 'prepared.png', { type: 'image/png' })
beforeEach(() => {
  vi.clearAllMocks()
  alpha.prepareAlphaImage.mockResolvedValue(prepared)
})

describe('transparent uploads never take the JPEG path', () => {
  it('emblem: prepared at 512, sent as "image", images kept as-is', async () => {
    const original = new File(['x'], 'e.png', { type: 'image/png' })
    await uploadClubEmblem(9, original)
    expect(alpha.prepareAlphaImage).toHaveBeenCalledWith(original, {
      maxEdge: 512,
    })
    const [path, form, opts] = client.postForm.mock.calls[0]
    expect(path).toBe('/v1/club/9/upload-emblem')
    expect(form.get('image').name).toBe('prepared.png')
    expect(opts).toEqual({ keepImages: true })
  })
  it('boss portrait: prepared at 768, images kept as-is', async () => {
    await uploadBossPortrait(
      'b1',
      new File(['x'], 'b.png', { type: 'image/png' })
    )
    expect(alpha.prepareAlphaImage).toHaveBeenCalledWith(expect.any(File), {
      maxEdge: 768,
    })
    const [path, form, opts] = client.postForm.mock.calls[0]
    expect(path).toBe('/v1/boss/admin/b1/upload-portrait')
    expect(form.get('image').name).toBe('prepared.png')
    expect(opts).toEqual({ keepImages: true })
  })
  it('a too-large image is never uploaded', async () => {
    alpha.prepareAlphaImage.mockRejectedValue(new Error('Image is too large'))
    await expect(uploadClubEmblem(9, new File(['x'], 'e.png'))).rejects.toThrow(
      /too large/
    )
    expect(client.postForm).not.toHaveBeenCalled()
  })
})
