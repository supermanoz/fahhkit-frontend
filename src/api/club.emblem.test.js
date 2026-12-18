import { describe, expect, it, vi } from 'vitest'

const client = vi.hoisted(() => ({
  postForm: vi.fn(async () => ({})),
  getJson: vi.fn(),
  postJson: vi.fn(),
}))
vi.mock('./client', () => client)

import { uploadClubEmblem } from './club'

describe('uploadClubEmblem', () => {
  it('posts the file as multipart field "image" to the club route', async () => {
    const file = new File(['x'], 'e.png', { type: 'image/png' })
    await uploadClubEmblem(9, file)
    const [path, form] = client.postForm.mock.calls[0]
    expect(path).toBe('/v1/club/9/upload-emblem')
    expect(form.get('image').name).toBe('e.png')
    expect(form.get('image').type).toBe('image/png')
  })
})
