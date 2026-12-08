// Pure helpers for the club chat (state shape, reducer, grouping, time).
import { CLUB_CHAT_PAGE_SIZE } from '../api/clubChat'

export const initialChatState = { messages: [] }

const timeOf = (m) => {
  const t = new Date(m?.sentAt).getTime()
  return Number.isFinite(t) ? t : 0
}
const sameId = (a, b) => String(a) === String(b)

// Oldest first, unique by id, only the newest CLUB_CHAT_PAGE_SIZE kept.
// Array.sort is stable, so equal timestamps keep their arrival order.
function normalize(list) {
  const seen = new Map()
  for (const m of list) {
    if (m && m.id != null) seen.set(String(m.id), m)
  }
  const sorted = [...seen.values()].sort((a, b) => timeOf(a) - timeOf(b))
  return sorted.slice(-CLUB_CHAT_PAGE_SIZE)
}

// actions:
//   { type: 'loaded', messages }  REST page - merged with anything the
//                                 socket delivered meanwhile
//   { type: 'added', message }    socket MESSAGE, or my own POST's reply
//   { type: 'deleted', id }       socket DELETED, or my own DELETE
//   { type: 'reset' }             left the club / signed out
export function clubChatReducer(state, action) {
  switch (action.type) {
    case 'loaded':
      return { messages: normalize([...state.messages, ...action.messages]) }
    case 'added': {
      const message = action.message
      if (!message || message.id == null) return state
      if (state.messages.some((m) => sameId(m.id, message.id))) return state
      return { messages: normalize([...state.messages, message]) }
    }
    case 'deleted': {
      if (!state.messages.some((m) => sameId(m.id, action.id))) return state
      return {
        messages: state.messages.filter((m) => !sameId(m.id, action.id)),
      }
    }
    case 'reset':
      return initialChatState
    default:
      return state
  }
}

// A leader / co-leader may delete anyone's message, everyone else only theirs.
export function canDeleteChatMessage(message, userId, role) {
  if (!message) return false
  if (userId != null && sameId(message.senderId, userId)) return true
  return role === 'LEADER' || role === 'CO_LEADER'
}

const dayKey = (value) => {
  const d = new Date(value)
  return Number.isNaN(d.getTime())
    ? ''
    : `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
}

// "Today" / "Yesterday" / "Mon, Mar 3" by LOCAL calendar day.
export function chatDayLabel(value, now = new Date()) {
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return ''
  const today = dayKey(now)
  const yesterday = dayKey(
    new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
  )
  const key = dayKey(d)
  if (key === today) return 'Today'
  if (key === yesterday) return 'Yesterday'
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  })
}

// "now" / "5m" / "3h" / "2d" for a bubble's timestamp.
export function chatRelativeTime(value, now = Date.now()) {
  const t = new Date(value).getTime()
  if (!Number.isFinite(t)) return ''
  const min = Math.floor((now - t) / 60000)
  if (min < 1) return 'now'
  if (min < 60) return `${min}m`
  const hr = Math.floor(min / 60)
  if (hr < 24) return `${hr}h`
  return `${Math.floor(hr / 24)}d`
}

// Messages interleaved with a { divider, label } entry wherever the local
// calendar day changes (and before the very first message).
export function withDayDividers(messages, now = new Date()) {
  const out = []
  let lastKey = null
  for (const message of messages) {
    const key = dayKey(message.sentAt)
    if (key !== lastKey) {
      out.push({
        divider: true,
        key: `day-${key}-${message.id}`,
        label: chatDayLabel(message.sentAt, now),
      })
      lastKey = key
    }
    out.push({ divider: false, key: String(message.id), message })
  }
  return out
}
