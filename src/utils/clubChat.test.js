import { describe, expect, it } from 'vitest'
import {
  canDeleteChatMessage,
  chatDayLabel,
  chatRelativeTime,
  clubChatReducer,
  initialChatState,
  withDayDividers,
} from './clubChat'

const msg = (id, extra = {}) => ({
  id,
  senderId: 'u1',
  senderNickname: 'Ada',
  senderProfilePictureUrl: null,
  content: `hello ${id}`,
  sentAt: new Date(2026, 0, 1, 12, 0, id).toISOString(),
  ...extra,
})
const run = (state, ...actions) => actions.reduce(clubChatReducer, state)

describe('clubChatReducer', () => {
  it('adds a message', () => {
    const s = run(initialChatState, { type: 'added', message: msg(1) })
    expect(s.messages.map((m) => m.id)).toEqual([1])
  })

  it('ignores a duplicate id (socket echo of my own POST)', () => {
    const s = run(
      initialChatState,
      { type: 'added', message: msg(1) },
      { type: 'added', message: msg(1, { content: 'again' }) }
    )
    expect(s.messages).toHaveLength(1)
    expect(s.messages[0].content).toBe('hello 1')
  })

  it('treats "7" and 7 as the same id', () => {
    const s = run(
      initialChatState,
      { type: 'added', message: msg(7) },
      { type: 'added', message: msg('7') }
    )
    expect(s.messages).toHaveLength(1)
  })

  it('deletes by id and ignores unknown ids', () => {
    const base = run(
      initialChatState,
      { type: 'added', message: msg(1) },
      { type: 'added', message: msg(2) }
    )
    const s = run(base, { type: 'deleted', id: 1 })
    expect(s.messages.map((m) => m.id)).toEqual([2])
    expect(clubChatReducer(s, { type: 'deleted', id: 99 })).toBe(s)
  })

  it('keeps only the newest 50, dropping the oldest', () => {
    let s = initialChatState
    for (let i = 1; i <= 55; i++) {
      s = clubChatReducer(s, { type: 'added', message: msg(i) })
    }
    expect(s.messages).toHaveLength(50)
    expect(s.messages[0].id).toBe(6)
    expect(s.messages.at(-1).id).toBe(55)
  })

  it('caps and de-dupes a loaded page, merging earlier socket messages', () => {
    const page = Array.from({ length: 50 }, (_, i) => msg(i + 1))
    const s = run(
      initialChatState,
      { type: 'added', message: msg(51) }, // arrived before the REST page
      { type: 'loaded', messages: page }
    )
    expect(s.messages).toHaveLength(50)
    expect(s.messages[0].id).toBe(2)
    expect(s.messages.at(-1).id).toBe(51)
  })

  it('orders an out-of-order arrival by sentAt', () => {
    const s = run(
      initialChatState,
      { type: 'added', message: msg(5) },
      { type: 'added', message: msg(3) }
    )
    expect(s.messages.map((m) => m.id)).toEqual([3, 5])
  })

  it('resets', () => {
    const s = run(
      initialChatState,
      { type: 'added', message: msg(1) },
      { type: 'reset' }
    )
    expect(s.messages).toEqual([])
  })
})

describe('canDeleteChatMessage', () => {
  it('lets anyone delete their own, leaders delete any', () => {
    expect(canDeleteChatMessage(msg(1), 'u1', 'MEMBER')).toBe(true)
    expect(canDeleteChatMessage(msg(1), 'u2', 'MEMBER')).toBe(false)
    expect(canDeleteChatMessage(msg(1), 'u2', 'LEADER')).toBe(true)
    expect(canDeleteChatMessage(msg(1), 'u2', 'CO_LEADER')).toBe(true)
  })
})

describe('time helpers', () => {
  const now = new Date(2026, 0, 10, 15, 0, 0)
  it('labels days', () => {
    expect(chatDayLabel(new Date(2026, 0, 10, 1), now)).toBe('Today')
    expect(chatDayLabel(new Date(2026, 0, 9, 23), now)).toBe('Yesterday')
    expect(chatDayLabel(new Date(2026, 0, 3, 9), now)).toMatch(/Jan 3/)
  })
  it('formats relative time', () => {
    const t = now.getTime()
    expect(chatRelativeTime(t - 10_000, t)).toBe('now')
    expect(chatRelativeTime(t - 5 * 60_000, t)).toBe('5m')
    expect(chatRelativeTime(t - 3 * 3600_000, t)).toBe('3h')
    expect(chatRelativeTime(t - 2 * 86400_000, t)).toBe('2d')
  })
  it('inserts a divider when the day changes', () => {
    const a = msg(1, { sentAt: new Date(2026, 0, 9, 10).toISOString() })
    const b = msg(2, { sentAt: new Date(2026, 0, 9, 11).toISOString() })
    const c = msg(3, { sentAt: new Date(2026, 0, 10, 9).toISOString() })
    const items = withDayDividers([a, b, c], now)
    expect(items.map((i) => (i.divider ? i.label : i.message.id))).toEqual([
      'Yesterday',
      1,
      2,
      'Today',
      3,
    ])
  })
})
