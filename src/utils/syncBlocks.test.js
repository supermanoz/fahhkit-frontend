// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

const ugc = vi.hoisted(() => ({
  getBlockedUsers: vi.fn(),
  blockUserOnServer: vi.fn(),
  unblockUserOnServer: vi.fn(),
}))
vi.mock('../api/ugc', () => ugc)

import { syncBlockedUsers, unblockPlayer } from './syncBlocks'
import { blockLocally, getBlockedMap, isBlocked } from './blockedUsers'

beforeEach(() => {
  localStorage.clear()
  Object.values(ugc).forEach((f) => f.mockReset())
  ugc.blockUserOnServer.mockResolvedValue({})
  ugc.unblockUserOnServer.mockResolvedValue({})
})

describe('syncBlockedUsers', () => {
  it('a fresh install gets the server block list', async () => {
    ugc.getBlockedUsers.mockResolvedValue([
      { userId: 7, name: 'Ram' },
      { userId: 8, name: '' },
    ])
    expect(await syncBlockedUsers()).toBe(true)
    expect(isBlocked(7)).toBe(true)
    expect(getBlockedMap()['7']).toMatchObject({ name: 'Ram', pending: false })
    expect(isBlocked(8)).toBe(true)
  })

  it('a block the server never confirmed is kept and sent again', async () => {
    blockLocally(9, 'Sita') // pending
    ugc.getBlockedUsers.mockResolvedValue([])
    await syncBlockedUsers()
    expect(ugc.blockUserOnServer).toHaveBeenCalledWith('9')
    expect(isBlocked(9)).toBe(true)
    expect(getBlockedMap()['9'].pending).toBe(false)
  })

  it('a confirmed block the server no longer has is dropped', async () => {
    blockLocally(5, 'Old', { pending: false })
    ugc.getBlockedUsers.mockResolvedValue([])
    await syncBlockedUsers()
    expect(isBlocked(5)).toBe(false)
  })

  it('a failed fetch leaves the local list alone and never throws', async () => {
    blockLocally(9, 'Sita')
    ugc.getBlockedUsers.mockRejectedValue(new Error('down'))
    expect(await syncBlockedUsers()).toBe(false)
    expect(isBlocked(9)).toBe(true)
  })
})

describe('unblockPlayer', () => {
  it('server first, then local', async () => {
    blockLocally(7, 'Ram', { pending: false })
    expect(await unblockPlayer(7)).toBe(true)
    expect(ugc.unblockUserOnServer).toHaveBeenCalledWith(7)
    expect(isBlocked(7)).toBe(false)
  })
  it('server failure keeps the block (so a sync cannot flip it back)', async () => {
    blockLocally(7, 'Ram', { pending: false })
    ugc.unblockUserOnServer.mockRejectedValue({ status: 500 })
    expect(await unblockPlayer(7)).toBe(false)
    expect(isBlocked(7)).toBe(true)
  })
  it('404 (server never had it) still unblocks', async () => {
    blockLocally(7, 'Ram')
    ugc.unblockUserOnServer.mockRejectedValue({ status: 404 })
    expect(await unblockPlayer(7)).toBe(true)
    expect(isBlocked(7)).toBe(false)
  })
})
