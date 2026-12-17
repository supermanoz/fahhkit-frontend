import { beforeEach, describe, expect, it, vi } from 'vitest'

const client = vi.hoisted(() => ({
  deleteJson: vi.fn().mockResolvedValue(null),
  getJson: vi.fn(),
  postJson: vi.fn(),
}))
vi.mock('./client', () => client)

import { deleteMyAccount } from './user'

beforeEach(() => client.deleteJson.mockClear())

describe('deleteMyAccount', () => {
  it('Apple account: sends X-Apple-Authorization-Code on DELETE /v1/user/me', async () => {
    await deleteMyAccount({ authorizationCode: 'abc.123' })
    expect(client.deleteJson).toHaveBeenCalledWith('/v1/user/me', {
      'X-Apple-Authorization-Code': 'abc.123',
    })
  })
  it('no code: a plain delete with no extra header', async () => {
    await deleteMyAccount()
    expect(client.deleteJson).toHaveBeenCalledWith('/v1/user/me', {})
    await deleteMyAccount({ authorizationCode: null })
    expect(client.deleteJson).toHaveBeenLastCalledWith('/v1/user/me', {})
  })
})
