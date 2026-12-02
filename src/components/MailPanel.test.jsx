import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'

// A live message that arrives while the player is scrolled down the list must
// not move what they are reading: the sheet's scrollTop grows by exactly the
// height that was added above. jsdom has no layout, so the sheet's
// scrollHeight is driven by hand.
vi.mock('../game/ui/Toast', () => ({ useToast: () => ({ push: vi.fn() }) }))
vi.mock('../api/client', () => ({
  resolveFileUrl: (u) => u,
  toClubRoleWords: (t) => t,
}))

import MailPanel from './MailPanel'
import { MailDetailSkeleton, MAIL_SKELETON_ROWS } from './MailStates'
import { SKELETON_TIMEOUT_MS } from '../hooks/useLoadTimeout'

const base = {
  loaded: true,
  error: null,
  busyId: null,
  actionError: null,
  open: vi.fn(),
  claim: vi.fn(),
  decline: vi.fn(),
  remove: vi.fn(),
  removeAllRead: vi.fn(),
  openBroadcast: vi.fn(),
  refresh: vi.fn(),
  mailPage: 1,
  mailTotalPages: 1,
  loadingMail: false,
  goToMailPage: vi.fn(),
  broadcasts: [],
  broadcastHasMore: false,
  loadingMoreBroadcasts: false,
  loadMoreBroadcasts: vi.fn(),
}
const item = (id) => ({
  id,
  type: 'NOTICE',
  status: 'READ',
  title: `Mail ${id}`,
  body: 'Body',
  createdDate: new Date().toISOString(),
})

function setup(initialIds, scrollTop, scrollHeight) {
  const host = document.body.appendChild(document.createElement('div'))
  const view = render(
    <MailPanel mailbox={{ ...base, mail: initialIds.map(item) }} />,
    { container: host }
  )
  // The list's own scroll box (MailPanel renders it).
  const sheet = host.querySelector('.mail-panel-scroll')
  let height = scrollHeight
  Object.defineProperty(sheet, 'scrollHeight', { get: () => height })
  sheet.scrollTop = scrollTop
  // Let the hook record the starting height.
  view.rerender(<MailPanel mailbox={{ ...base, mail: initialIds.map(item) }} />)
  const update = (ids, newHeight) => {
    height = newHeight
    view.rerender(<MailPanel mailbox={{ ...base, mail: ids.map(item) }} />)
  }
  return { sheet, update }
}

afterEach(() => {
  cleanup()
  document.body.innerHTML = ''
})

describe('a live message does not jump the scroll position', () => {
  it('scrolled down: the position moves by the height that was added above', () => {
    const { sheet, update } = setup(['b', 'c'], 300, 1000)
    update(['a', 'b', 'c'], 1100) // a new message on top, 100px tall
    expect(sheet.scrollTop).toBe(400)
  })

  it('at the very top: nothing is moved, the new message is simply seen', () => {
    const { sheet, update } = setup(['b', 'c'], 0, 1000)
    update(['a', 'b', 'c'], 1100)
    expect(sheet.scrollTop).toBe(0)
  })

  it('a different page of mail (nothing carried over) is not treated as new', () => {
    const { sheet, update } = setup(['b', 'c'], 300, 1000)
    update(['x', 'y', 'z'], 1500)
    expect(sheet.scrollTop).toBe(300)
  })

  it('several new messages at once move it by the total added', () => {
    const { sheet, update } = setup(['c'], 500, 1000)
    update(['a', 'b', 'c'], 1210)
    expect(sheet.scrollTop).toBe(710)
  })
})

describe('loading states', () => {
  const show = (over = {}) =>
    render(<MailPanel mailbox={{ ...base, mail: [], ...over }} />)

  it('first paint: skeleton rows (icon, lines, time) for Inbox and News, no blank', () => {
    const { container } = show({ loaded: false })
    expect(screen.getByTestId('mail-skeleton')).toBeInTheDocument()
    expect(container.querySelectorAll('.mail-skel-row').length).toBe(
      MAIL_SKELETON_ROWS
    )
    expect(MAIL_SKELETON_ROWS).toBeGreaterThanOrEqual(5)
    expect(MAIL_SKELETON_ROWS).toBeLessThanOrEqual(6)
    expect(container.querySelectorAll('.mail-skel-time').length).toBe(
      MAIL_SKELETON_ROWS
    )
    fireEvent.click(screen.getByRole('tab', { name: /news/i }))
    expect(container.querySelectorAll('.mail-skel-news').length).toBe(
      MAIL_SKELETON_ROWS
    )
  })

  it('data arrived (or already cached in the mailbox): no skeleton', () => {
    show({ loaded: true, mail: [item('a')] })
    expect(screen.queryByTestId('mail-skeleton')).toBeNull()
    expect(screen.getByText('Mail a')).toBeInTheDocument()
  })

  it('a failed load shows the error with Retry', () => {
    const refresh = vi.fn()
    show({ loaded: true, error: 'Nope', refresh })
    expect(screen.queryByTestId('mail-skeleton')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(refresh).toHaveBeenCalled()
  })

  it('a skeleton never stays forever: after the timeout it turns into the error + Retry', () => {
    vi.useFakeTimers()
    const refresh = vi.fn()
    show({ loaded: false, refresh })
    expect(screen.getByTestId('mail-skeleton')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(SKELETON_TIMEOUT_MS + 50))
    expect(screen.queryByTestId('mail-skeleton')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(refresh).toHaveBeenCalled()
    vi.useRealTimers()
  })

  it('the message popup has a skeleton (chips, body lines, action) while it loads', () => {
    render(<MailDetailSkeleton onClose={() => {}} />)
    expect(screen.getByTestId('mail-detail-skeleton')).toBeInTheDocument()
    expect(document.querySelectorAll('.mail-skel-line').length).toBe(3)
    expect(document.querySelector('.mail-skel-action')).not.toBeNull()
  })
})
