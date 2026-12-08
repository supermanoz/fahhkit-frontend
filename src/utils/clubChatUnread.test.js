// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import {
  countUnread,
  formatUnreadBadge,
  newestMessageId,
  readLastSeen,
  writeLastSeen,
} from './clubChatUnread'

const msg = (id, senderId) => ({ id, senderId })

describe('clubChatUnread', () => {
  beforeEach(() => localStorage.clear())

  it('counts only newer messages from other people', () => {
    const list = [msg(1, 'a'), msg(2, 'b'), msg(3, 'me'), msg(4, 'b')]
    expect(countUnread(list, 1, 'me')).toBe(2)
    expect(countUnread(list, 4, 'me')).toBe(0)
  })

  it('counts nothing until a baseline exists', () => {
    expect(countUnread([msg(1, 'a')], null, 'me')).toBe(0)
  })

  it('finds the newest id numerically', () => {
    expect(newestMessageId([msg(9, 'a'), msg(10, 'a')])).toBe(10)
    expect(newestMessageId([])).toBeNull()
  })

  it('persists per club', () => {
    writeLastSeen(7, 42)
    expect(readLastSeen(7)).toBe(42)
    expect(readLastSeen(8)).toBeNull()
  })

  it('caps the badge at 99+', () => {
    expect(formatUnreadBadge(0)).toBeNull()
    expect(formatUnreadBadge(7)).toBe('7')
    expect(formatUnreadBadge(99)).toBe('99')
    expect(formatUnreadBadge(100)).toBe('99+')
  })
})
